"""Controle digital (Aula 2): exemplo único da aula e gerador dos dados das animações.

Exemplo que atravessa a aula inteira:
    planta  G(s) = 2 / ((s + 1)(s + 2))            (ganho DC 1, grau relativo 2)
    PID     C:  u = Kp e + I + D,  I[k] = I[k−1] + Ki Ts e[k]   (Euler para trás)
                D[k] = (Tf D[k−1] − Kd (y[k] − y[k−1])) / (Tf + Ts)   (derivada na medida, filtrada)
    Kp = 4, Ki = 3, Kd = 0,8, Tf = 0,05;  Ts nominal = 0,1 s
A planta é simulada "contínua": ZOH exato com passo fino dt = Ts/M, e o controlador
só atualiza a cada Ts (segurador de ordem zero na saída).

Uso:  python3 TopEspControle/Aulas/scripts/digital_dados.py   → anims/digital-dados.js
Os números citados nos slides saem daqui (impressos no fim) e são conferidos com assert.
"""
import json
from pathlib import Path

import numpy as np
from scipy import signal

AQUI = Path(__file__).resolve().parent
SAIDA = AQUI.parent / "anims" / "digital-dados.js"

NUM, DEN = [2.0], [1.0, 3.0, 2.0]
KP, KI, KD, TF = 4.0, 3.0, 0.8, 0.05
TS = 0.1


def planta_zoh(dt):
    """Planta discretizada com ZOH exato no passo dt (espaço de estados)."""
    A, B, C, D, _ = signal.cont2discrete(signal.tf2ss(NUM, DEN), dt, method="zoh")
    return A, B, C


def malha(Ts, T=6.0, M=20, umin=-np.inf, umax=np.inf, antiwindup=False, r=1.0):
    """Malha fechada amostrada: PID digital a cada Ts, planta contínua (passo Ts/M)."""
    A, B, C = planta_zoh(Ts / M)
    x = np.zeros((2, 1))
    I = D = y_ant = 0.0
    t, y, u_fino, k_t, k_y, k_u, k_udes = [], [], [], [], [], [], []
    for k in range(int(round(T / Ts))):
        yk = (C @ x).item()
        e = r - yk
        D = (TF * D - KD * (yk - y_ant)) / (TF + Ts)
        y_ant = yk
        I_novo = I + KI * Ts * e
        u_des = KP * e + I_novo + D
        u = min(max(u_des, umin), umax)
        if not (antiwindup and u != u_des):       # integração condicional
            I = I_novo
        k_t.append(k * Ts); k_y.append(yk); k_u.append(u); k_udes.append(u_des)
        for m in range(M):
            t.append((k * M + m) * Ts / M); y.append((C @ x).item()); u_fino.append(u)
            x = A @ x + B * u
            if abs(x).max() > 1e3:
                break
        if abs(x).max() > 1e3:
            break
    return dict(t=np.array(t), y=np.array(y), u=np.array(u_fino),
                kt=np.array(k_t), ky=np.array(k_y), ku=np.array(k_u), kudes=np.array(k_udes))


def raio_espectral(Ts):
    """Raio espectral da malha fechada amostrada (estado: planta ZOH, I, D, y_ant).
    Estável ⇔ raio < 1. É o critério de estabilidade usado na aula."""
    A, B, C = planta_zoh(Ts)
    B, C = B.ravel(), C.ravel()
    a, b = TF / (TF + Ts), KD / (TF + Ts)
    rD = np.r_[-b * C, 0, a, b]                     # D[k+1]
    rI = np.r_[-KI * Ts * C, 1, 0, 0]               # I[k+1]
    ru = np.r_[-KP * C, 0, 0, 0] + rI + rD          # u[k]
    M = np.zeros((5, 5))
    M[0:2, 0:2] = A
    M[0:2, :] += np.outer(B, ru)
    M[2], M[3], M[4] = rI, rD, np.r_[C, 0, 0, 0]
    return max(abs(np.linalg.eigvals(M)))


def metricas(t, y):
    sob = 100 * (y.max() - 1)
    tr = t[np.argmax(y >= 0.9)] - t[np.argmax(y >= 0.1)]
    fora = np.where(abs(y - 1) > 0.02)[0]
    tacom = t[fora[-1]] if len(fora) else 0.0
    return sob, tr, tacom


def r4(v):
    return np.round(np.asarray(v, float), 4).tolist()


def amostra(t, y, n=360):
    """Reduz para ~n pontos (para o canvas)."""
    idx = np.unique(np.linspace(0, len(t) - 1, n).astype(int))
    return r4(t[idx]), r4(y[idx])


if __name__ == "__main__":
    # ---------- 1. a planta discreta no Ts nominal -------------------------
    numz, denz, _ = signal.cont2discrete((NUM, DEN), TS, method="zoh")
    numz = np.trim_zeros(np.ravel(numz), "f")
    zeros, polos = np.roots(numz), np.roots(denz)
    assert np.allclose(sorted(polos), sorted(np.exp(np.array([-1, -2]) * TS)))   # z = e^{sTs}
    assert abs(np.polyval(numz, 1) / np.polyval(denz, 1) - 1) < 1e-9               # ganho DC preservado
    assert len(zeros) == 1 and -1 < zeros[0] < 0                                    # zero de amostragem

    # ---------- 2. 1ª ordem: ZOH exato × Euler ----------------------------
    a = 2.0
    n1, d1, _ = signal.cont2discrete(([a], [1, a]), TS, method="zoh")
    p_exato, b_exato = np.exp(-a * TS), 1 - np.exp(-a * TS)
    assert np.isclose(-d1[1], p_exato) and np.isclose(np.ravel(n1)[-1], b_exato)
    p_euler = 1 - a * TS
    p_euler_grande = 1 - a * 1.1                    # Ts = 1,1 s: aTs > 2 → instável
    assert abs(p_euler_grande) > 1 and abs(np.exp(-a * 1.1)) < 1

    # ---------- 3. polo de teste nos três mapeamentos ----------------------
    s0, T0 = complex(-2, 4), 0.25
    mapas = dict(exato=np.exp(s0 * T0), frente=1 + s0 * T0, tras=1 / (1 - s0 * T0),
                 tustin=(1 + s0 * T0 / 2) / (1 - s0 * T0 / 2))
    assert abs(mapas["frente"]) > 1 and abs(mapas["tras"]) < 1 and abs(mapas["tustin"]) < 1

    # ---------- 4. "contínuo" de referência e varredura de Ts ---------------
    ref = malha(0.002, M=2)
    sob_c, tr_c, tacom_c = metricas(ref["t"], ref["y"])
    Ls = signal.TransferFunction(np.polymul([KD + KP * TF, KP + KI * TF, KI], NUM),
                                 np.polymul([TF, 1, 0], DEN))
    w = np.logspace(-2, 3, 20000)
    _, mag, _ = signal.bode(Ls, w)
    wc = w[np.argmin(abs(mag))]                     # cruzamento de ganho (aprox.: D no erro)
    regra = (tr_c / 10, tr_c / 5)                   # 5 a 10 amostras no tempo de subida
    assert regra[0] < TS < regra[1]
    assert 0.15 <= wc * TS <= 0.5 * 1.5             # Åström–Wittenmark: ωc Ts ≈ 0,15–0,5

    tss = np.round(np.arange(0.02, 1.0001, 0.02), 2)
    varre = []
    for Ts in tss:
        s = malha(Ts)
        est = bool(raio_espectral(Ts) < 1)
        sob = 100 * (s["y"].max() - 1)
        fora = np.where(abs(s["y"] - 1) > 1.5)[0]        # instável: a curva para ao sair da escala
        if not est and len(fora):
            corte = fora[0] + 1
            tcut = s["t"][min(corte, len(s["t"]) - 1)]
            s["t"], s["y"] = s["t"][:corte], s["y"][:corte]
            m = s["kt"] <= tcut
            s["kt"], s["ku"] = s["kt"][m], s["ku"][m]
        tt, yy = amostra(s["t"], s["y"])
        varre.append(dict(Ts=float(Ts), t=tt, y=yy, kt=r4(s["kt"]), ku=r4(np.clip(s["ku"], -20, 20)),
                          sob=round(float(sob), 1), estavel=est))
    sob_de = {v["Ts"]: v["sob"] for v in varre}
    Ts_instavel = min(v["Ts"] for v in varre if not v["estavel"])
    assert raio_espectral(0.80) < 1 < raio_espectral(0.82)       # fronteira em Ts ≈ 0,815 s
    assert sob_de[0.1] < sob_de[0.3] < sob_de[0.5]
    tc, yc = amostra(ref["t"], ref["y"])

    # a recursão em fórmula fechada do slide "Python ao vivo" bate com o simulador
    def recursao(Ts, T=6):
        p1, p2 = np.exp(-Ts), np.exp(-2 * Ts)
        a1, a2, b1, b2 = -(p1 + p2), p1 * p2, 1 - 2 * p1 + p2, p1 * p2 - 2 * p2 + p1
        y, u, I, Dd = [0.0, 0.0], [0.0, 0.0], 0.0, 0.0
        for _ in range(int(round(T / Ts))):
            yk = -a1 * y[-1] - a2 * y[-2] + b1 * u[-1] + b2 * u[-2]
            e = 1 - yk
            Dd = (TF * Dd - KD * (yk - y[-1])) / (TF + Ts)
            I += KI * Ts * e
            y.append(yk); u.append(KP * e + I + Dd)
        return np.array(y[2:])
    for Ts in (0.1, 0.3):
        assert np.allclose(recursao(Ts), malha(Ts)["ky"], atol=1e-9)
    s_ = 1j * w
    Lw = (KP + KI / s_ + KD * s_ / (TF * s_ + 1)) * 2 / ((s_ + 1) * (s_ + 2))
    mf = 180 + np.degrees(np.angle(Lw[np.argmin(abs(abs(Lw) - 1))]))

    # o pid(4, 3, 0.8, 0.05) do MATLAB deriva o ERRO (e c2d usa Tustin): sobressinal menor
    Cn, Cd = [KD + KP * TF, KP + KI * TF, KI], [TF, 1, 0]
    t_c, y_c = signal.step((np.polymul(Cn, NUM), np.polyadd(np.polymul(Cd, DEN), np.polymul(Cn, NUM))),
                           T=np.linspace(0, 8, 8000))
    nc, dc, _ = signal.cont2discrete((Cn, Cd), TS, method="bilinear")
    Ln, Ld = np.polymul(np.ravel(nc), np.ravel(signal.cont2discrete((NUM, DEN), TS, method="zoh")[0])), \
        np.polymul(dc, signal.cont2discrete((NUM, DEN), TS, method="zoh")[1])
    _, y_d = signal.dstep((Ln, np.polyadd(Ld, Ln), TS), n=100)
    sob_matlab_c, sob_matlab_d = 100 * (y_c.max() - 1), 100 * (np.ravel(y_d[0]).max() - 1)

    # ---------- 5. windup --------------------------------------------------
    UMAX = 1.3
    sem = malha(TS, T=8, umin=0, umax=UMAX)
    com = malha(TS, T=8, umin=0, umax=UMAX, antiwindup=True)
    sob_sem, sob_com = 100 * (sem["y"].max() - 1), 100 * (com["y"].max() - 1)
    assert sob_sem > 2 * sob_com
    wind = dict(umax=UMAX, Ts=TS,
                sem=dict(t=amostra(sem["t"], sem["y"])[0], y=amostra(sem["t"], sem["y"])[1],
                         kt=r4(sem["kt"]), ku=r4(sem["ku"]), kudes=r4(np.clip(sem["kudes"], -5, 6)), sob=round(sob_sem, 1)),
                com=dict(t=amostra(com["t"], com["y"])[0], y=amostra(com["t"], com["y"])[1],
                         kt=r4(com["kt"]), ku=r4(com["ku"]), kudes=r4(np.clip(com["kudes"], -5, 6)), sob=round(sob_com, 1)))

    numeros = dict(Gz_num=r4(numz), Gz_den=r4(denz), zero=round(float(zeros[0].real), 4),
                   polos=r4(np.sort(polos.real)[::-1]), a=a, p_exato=round(p_exato, 4), b_exato=round(b_exato, 4),
                   p_euler=round(p_euler, 4), p_euler_11=round(p_euler_grande, 2), p_exato_11=round(np.exp(-a * 1.1), 3),
                   mapas={k: [round(v.real, 3), round(v.imag, 3), round(abs(v), 3)] for k, v in mapas.items()},
                   sob_c=round(sob_c, 1), tr_c=round(tr_c, 2), tacom_c=round(tacom_c, 2), wc=round(wc, 2),
                   wcTs=round(wc * TS, 2), regra=[round(regra[0], 3), round(regra[1], 3)],
                   sob_Ts={str(k): sob_de[k] for k in (0.02, 0.1, 0.2, 0.3, 0.4, 0.5)}, Ts_instavel=Ts_instavel,
                   sob_sem=round(sob_sem, 1), sob_com=round(sob_com, 1), mf=round(float(mf), 1),
                   sob_matlab_c=round(float(sob_matlab_c), 1), sob_matlab_d=round(float(sob_matlab_d), 1))

    dados = dict(ganhos=dict(Kp=KP, Ki=KI, Kd=KD, Tf=TF, Ts=TS), continuo=dict(t=tc, y=yc),
                 varre=varre, windup=wind, numeros=numeros)
    SAIDA.write_text("/* Gerado por scripts/digital_dados.py — não editar à mão. */\nwindow.DIGITAL_DADOS = "
                     + json.dumps(dados, separators=(",", ":"), ensure_ascii=False) + ";\n")
    print(SAIDA.name, f"{SAIDA.stat().st_size / 1024:.0f} kB")
    for k, v in numeros.items():
        print(f"  {k}: {v}")
