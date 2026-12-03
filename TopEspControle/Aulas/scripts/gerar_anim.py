"""Gera anims/ident-plus-dados.js: os dados das animações de ident-plus.js.

Tudo vem das funções de scripts/ident.py (PRBS por LFSR, regressores do ARX,
mínimos quadrados), com sementes fixas. Rode de qualquer pasta:

    python3 TopEspControle/Aulas/scripts/gerar_anim.py

Animações alimentadas:
  mmq-ajusta    pontos da calibração, ótimo de mínimos quadrados, palpite inicial
  phi-monta     u, y da planta de 2ª ordem do exemplo; θ̂ do ARX(2,2,1)
  prbs-excita   estados do LFSR (5 bits), sequência ±1 e resposta de 1ª ordem
  mqr-converge  MQR com λ: história de θ̂ e de P (2×2); a planta muda no meio
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy import signal

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
import ident as I  # noqa: E402

SAIDA = AQUI.parent / "anims" / "ident-plus-dados.js"


def r(x, d=4):
    return np.round(np.asarray(x, float), d).tolist()


# ---------------------------------------------------------------------------
# 1. mmq-ajusta — mesma calibração do slide "Na prática" (semente 12)
# ---------------------------------------------------------------------------
rng = np.random.default_rng(12)
T = np.array([15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70.0])
Vm = 0.05 * T + 0.5 + rng.normal(0, 0.15, T.size)
A = np.column_stack((T, np.ones_like(T)))
th_ls, *_ = np.linalg.lstsq(A, Vm, rcond=None)
mmq = dict(x=r(T, 1), y=r(Vm), otimo=r(th_ls, 5), inicio=[0.0, 3.4],
           J_otimo=float(np.sum((Vm - A @ th_ls) ** 2)),
           cond_A=float(np.linalg.cond(A)), cond_AtA=float(np.linalg.cond(A.T @ A)))

# ---------------------------------------------------------------------------
# 2. phi-monta — planta de 2ª ordem do exemplo (K, ζ, ωn, Ts) com PRBS
# ---------------------------------------------------------------------------
K, xi, wn, Ts = 0.6, 0.7, 3.2, 0.1
Gz = signal.cont2discrete(([K * wn**2], [1, 2 * xi * wn, wn**2]), Ts, method="zoh")
num, den = np.squeeze(Gz[0]), Gz[1]
u = I.prbs(7, nb=5)
y = signal.dlsim((num, den, Ts), u)[1].ravel()
y = y + np.random.default_rng(1).normal(0, 0.01, y.size)
a_h, b_h = I.arx(u, y, 2, 2, 1)
JAN = slice(40, 160)          # trecho mostrado (a PRBS começa com bits iguais)
phi = dict(u=r(u[JAN], 3), y=r(y[JAN], 4), k0=JAN.start, N=int(y.size),
           theta=r(np.r_[a_h, b_h], 4), verdadeiro=r(np.r_[den[1:], num[1:]], 4))

# ---------------------------------------------------------------------------
# 3. prbs-excita — LFSR de 5 bits (x^5 + x^3 + 1), Nb = 2, planta de 1ª ordem
# ---------------------------------------------------------------------------
n, taps = 5, I.TAPS[5]
reg, estados, bits = [1] * n, [], []
for _ in range(2**n - 1):
    estados.append(reg[:])
    bits.append(reg[-1])
    fb = 0
    for t in taps:
        fb ^= reg[t - 1]
    reg = [fb] + reg[:-1]
nb, tau = 2, 3.0
uu = np.repeat(2 * np.array(bits) - 1.0, nb)
p = np.exp(-1 / tau)
u2 = np.r_[uu, uu]                            # dois períodos: mostra o 2º (regime)
yy = signal.lfilter([0, 1 - p], [1, -p], u2)[uu.size:]
assert np.allclose(uu, I.prbs(n, nb)), "LFSR diferente de ident.prbs"
prbs = dict(n=n, taps=list(taps), nb=nb, tau=tau, estados=estados, bits=bits,
            u=r(uu, 0), y=r(yy, 4))

# ---------------------------------------------------------------------------
# 4. mqr-converge — y[k] = 0,9 y[k−1] + 0,5 u[k−1] + e → (0,75; 1,0) em k = 300
#    Convenção de Ljung (ident.regressores): θ = [a1, b1] com a1 = −0,9.
# ---------------------------------------------------------------------------
N, kc, lam, delta, sig = 600, 300, 0.98, 1e3, 0.05
rng = np.random.default_rng(3)
uq = np.r_[I.prbs(6, 4), I.prbs(6, 4), I.prbs(6, 4)][:N]
yq = np.zeros(N)
for k in range(1, N):
    a, b = (0.9, 0.5) if k < kc else (0.75, 1.0)
    yq[k] = a * yq[k - 1] + b * uq[k - 1] + sig * rng.normal()
Phi, Y = I.regressores(uq, yq, 1, 1, 1)
TH_ref, _ = I.mqr(Phi, Y, lam=lam, delta=delta)
th, P = np.zeros(2), delta * np.eye(2)
TH, PP = [], []
for ph, yk in zip(Phi, Y):                    # as mesmas 4 linhas de ident.mqr, guardando P
    eps = yk - ph @ th
    L = P @ ph / (lam + ph @ P @ ph)
    th = th + L * eps
    P = (P - np.outer(L, ph @ P)) / lam
    TH.append(th.copy()); PP.append([P[0, 0], P[0, 1], P[1, 1]])
TH = np.array(TH)
assert np.allclose(TH, TH_ref), "MQR diferente de ident.mqr"
mqr = dict(lam=lam, kc=kc, sigma=sig, u=r(uq, 0), y=r(yq, 4),
           th=r(TH, 4), P=np.round(np.array(PP) * sig**2, 8).tolist(),
           antes=[-0.9, 0.5], depois=[-0.75, 1.0])

dados = {"mmq-ajusta": mmq, "phi-monta": phi, "prbs-excita": prbs, "mqr-converge": mqr}
SAIDA.write_text(
    "/* Gerado por scripts/gerar_anim.py — não editar à mão. */\n"
    "window.IDENT_DADOS = " + json.dumps(dados, separators=(",", ":"), ensure_ascii=False) + ";\n")
print(f"{SAIDA.name}: {SAIDA.stat().st_size / 1024:.0f} kB")
print("cond(A) =", round(mmq["cond_A"]), " cond(AᵀA) =", round(mmq["cond_AtA"]))
print("θ̂ ARX(2,2,1) =", phi["theta"], " verdadeiro =", phi["verdadeiro"])
print("MQR fim =", TH[-1].round(3), " antes da mudança =", TH[kc - 2].round(3))
