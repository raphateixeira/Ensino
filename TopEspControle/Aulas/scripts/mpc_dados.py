"""MPC didático (Aula 4): funções de apoio e gerador dos dados das animações.

Planta de 2ª ordem pouco amortecida (ζ = 0,25, ωn = 1,2 rad/s, ganho 1),
discretizada com ZOH em Ts = 0,25 s: a mesma da animação `mpc` (anims/mpc.js).

Custo (u como variável de decisão, horizonte N):
    J(U) = Σ_{i=1..N} (r[k+i] − ŷ[k+i])² + λ Σ_{i=0..N−1} (u[k+i] − u[k+i−1])²
    Ŷ = F x[k] + G U          (predição)
    U* = argmin J,  u_min ≤ u ≤ u_max   (QP; sem restrição: U* = −H⁻¹ f)

Uso:  python3 TopEspControle/Aulas/scripts/mpc_dados.py   → anims/mpc-dados.js
"""
import json
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.optimize import minimize

AQUI = Path(__file__).resolve().parent
SAIDA = AQUI.parent / "anims" / "mpc-dados.js"

ZETA, WN, TS = 0.25, 1.2, 0.25


def planta(zeta=ZETA, wn=WN, Ts=TS):
    """Modelo discreto x[k+1] = A x + B u, y = C x (x = [posição, velocidade])."""
    Ac = np.array([[0, 1], [-wn**2, -2 * zeta * wn]])
    Bc = np.array([[0], [wn**2]])
    Cc = np.array([[1, 0]])
    A, B, C, _, _ = signal.cont2discrete((Ac, Bc, Cc, np.zeros((1, 1))), Ts, method="zoh")
    return A, B.ravel(), C.ravel()


def matrizes_predicao(A, B, C, N):
    """Ŷ = F x + G U: F (N×n) e G (N×N, triangular inferior de Markov)."""
    n = A.shape[0]
    F = np.zeros((N, n))
    G = np.zeros((N, N))
    Ai = np.eye(n)
    marc = []
    for i in range(N):
        marc.append(C @ Ai @ B)          # C A^i B
        Ai = A @ Ai
        F[i] = C @ Ai                    # C A^(i+1)
    for i in range(N):
        for j in range(i + 1):
            G[i, j] = marc[i - j]
    return F, G


def custo_quadratico(F, G, x, R, u_ant, lam):
    """J(U) = ½ Uᵀ H U + fᵀ U + c  (H, f, c com o fator ½ embutido)."""
    N = G.shape[1]
    D = np.eye(N) - np.eye(N, k=-1)      # diferenças: (DU)_i = u_i − u_{i−1}
    e1 = np.zeros(N); e1[0] = 1.0
    erro_livre = F @ x - R               # previsão com U = 0, menos a referência
    H = 2 * (G.T @ G + lam * D.T @ D)
    f = 2 * (G.T @ erro_livre - lam * D.T @ e1 * u_ant)
    c = erro_livre @ erro_livre + lam * u_ant**2
    return H, f, c


def resolve(H, f, umin=-np.inf, umax=np.inf, U0=None, Aineq=None, bineq=None):
    """QP com limites em caixa (L-BFGS-B, gradiente exato) e, opcionalmente, Aineq U ≤ bineq
    (SLSQP). Sem limites: fórmula fechada."""
    if Aineq is not None:
        N = len(f)
        U0 = np.clip(np.linalg.solve(H, -f), umin, umax) if U0 is None else U0
        r = minimize(lambda U: 0.5 * U @ H @ U + f @ U, U0, jac=lambda U: H @ U + f, method="SLSQP",
                     bounds=[(umin, umax)] * N, options=dict(ftol=1e-12, maxiter=500),
                     constraints=[dict(type="ineq", fun=lambda U: bineq - Aineq @ U, jac=lambda U: -Aineq)])
        return r.x
    if np.isinf(umin) and np.isinf(umax):
        return np.linalg.solve(H, -f)
    N = len(f)
    U0 = np.clip(np.linalg.solve(H, -f), umin, umax) if U0 is None else U0
    r = minimize(lambda U: 0.5 * U @ H @ U + f @ U, U0, jac=lambda U: H @ U + f,
                 bounds=[(umin, umax)] * N, method="L-BFGS-B", options=dict(ftol=1e-14, gtol=1e-10))
    return r.x


def malha_fechada(ref, N=15, lam=0.1, umin=-np.inf, umax=np.inf, empurrao=None, recorta=False, kmax=40, ymax=None):
    """Horizonte deslizante. recorta=True: resolve sem restrição e só depois satura u (o 'jeito errado')."""
    A, B, C = planta()
    F, G = matrizes_predicao(A, B, C, N)
    x, u_ant = np.zeros(2), 0.0
    hist = dict(y=[], u=[], pred=[], plano=[], r=[])
    for k in range(kmax):
        if empurrao and k == empurrao[0]:
            x = x + np.array([empurrao[1], 0.0])
        R = np.array([ref(k + i) for i in range(1, N + 1)])
        H, f, _ = custo_quadratico(F, G, x, R, u_ant, lam)
        if recorta:
            U = np.clip(resolve(H, f), umin, umax)
        elif ymax is not None:                       # Ŷ = F x + G U ≤ ymax
            U = resolve(H, f, umin, umax, Aineq=G, bineq=ymax - F @ x)
        else:
            U = resolve(H, f, umin, umax)
        hist["y"].append(float(C @ x)); hist["r"].append(ref(k))
        hist["pred"].append((F @ x + G @ U).tolist()); hist["plano"].append(U.tolist())
        u = U[0]
        hist["u"].append(float(u))
        x = A @ x + B * u
        u_ant = u
    return hist


def r4(v):
    return np.round(np.asarray(v, float), 4).tolist()


if __name__ == "__main__":
    A, B, C = planta()
    degrau = lambda k: 1.0                     # degrau em k = 0

    # 1. futuros: a partir de um instante, quatro planos candidatos e seus custos
    N, lam = 20, 0.1
    F, G = matrizes_predicao(A, B, C, N)
    x0 = np.array([0.0, 0.0]); R = np.ones(N)
    H, f, c = custo_quadratico(F, G, x0, R, 0.0, lam)
    J = lambda U: float(0.5 * U @ H @ U + f @ U + c)
    Uot = resolve(H, f)
    cand = [("fraco: u = 0,5", np.full(N, 0.5)),
            ("óbvio: u = 1", np.ones(N)),
            ("forte: u = 2 e depois 1", np.r_[np.full(3, 2.0), np.ones(N - 3)]),
            ("ótimo (MPC)", Uot)]
    futuros = dict(N=N, Ts=TS, lam=lam, cands=[dict(nome=nm, U=r4(U), Y=r4(F @ x0 + G @ U), J=round(J(U), 3))
                                                for nm, U in cand])

    # 2. horizonte: malha fechada com limite em u e um empurrão em k = 22
    lim = (0.0, 1.3)
    h = malha_fechada(degrau, N=15, lam=0.1, umin=lim[0], umax=lim[1], empurrao=(22, -0.45), kmax=40)
    horizonte = dict(N=15, Ts=TS, umin=lim[0], umax=lim[1], kpush=22, **{k: (r4(v) if k in ("y", "u", "r") else [r4(p) for p in v]) for k, v in h.items()})

    # 3. restrições: sem limite (impossível) × recortar u depois × QP com limites em u e em y
    lim2, YMAX = (0.0, 1.2), 1.02
    a = malha_fechada(degrau, N=15, lam=0.02, umin=lim2[0], umax=lim2[1], recorta=True, kmax=36)
    b = malha_fechada(degrau, N=15, lam=0.02, umin=lim2[0], umax=lim2[1], kmax=36, ymax=YMAX)
    livre = malha_fechada(degrau, N=15, lam=0.02, kmax=36)
    sat = dict(Ts=TS, umin=lim2[0], umax=lim2[1], ymax=YMAX,
               recorta=dict(y=r4(a["y"]), u=r4(a["u"]), plano0=r4(np.clip(livre["plano"][2], *lim2))),
               qp=dict(y=r4(b["y"]), u=r4(b["u"]), plano0=r4(b["plano"][2])),
               livre=dict(y=r4(livre["y"]), u=r4(livre["u"]), plano0=r4(livre["plano"][2])))
    ultra = lambda y: 100 * (max(y) - 1)
    print(f"sobressinal: recorta {ultra(a['y']):.1f} %   QP {ultra(b['y']):.1f} %   livre {ultra(livre['y']):.1f} % (u máx {max(livre['u']):.2f})")

    # 4. qp-caixa: N = 2 para enxergar J(u1, u2); a caixa encolhe
    F2, G2 = matrizes_predicao(A, B, C, 2)
    H2, f2, c2 = custo_quadratico(F2, G2, np.zeros(2), np.ones(2), 0.0, 0.05)
    Ulivre = np.linalg.solve(H2, -f2)
    ums = np.linspace(max(Ulivre) * 1.15, 0.6, 50)
    traj = [resolve(H2, f2, 0.0, um).tolist() for um in ums]
    qp = dict(H=r4(H2), f=r4(f2), c=round(float(c2), 4), livre=r4(Ulivre), umax=r4(ums), otimo=[r4(t) for t in traj])

    # números citados nos slides
    numeros = dict(J=[cd["J"] for cd in futuros["cands"]], Ulivre_max=round(float(max(livre["u"])), 2),
                   sob_recorta=round(ultra(a["y"]), 1), sob_qp=round(ultra(b["y"]), 1),
                   ymax_qp=round(max(b["y"]), 3), umax_qp=round(max(b["u"]), 3))
    dados = {"futuros": futuros, "horizonte": horizonte, "saturacao": sat, "qp-caixa": qp, "numeros": numeros}
    SAIDA.write_text("/* Gerado por scripts/mpc_dados.py — não editar à mão. */\nwindow.MPC_DADOS = "
                     + json.dumps(dados, separators=(",", ":"), ensure_ascii=False) + ";\n")
    print(SAIDA.name, f"{SAIDA.stat().st_size / 1024:.0f} kB")
    print("custos dos candidatos:", numeros["J"])
    print("U livre (N=2):", Ulivre.round(3), " umax de", ums[0].round(2), "a", ums[-1])
