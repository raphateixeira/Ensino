/* =====================================================================
   MPC com horizonte deslizante numa planta de 2ª ordem subamortecida.
   A cada instante: prediz a saída no horizonte, resolve um QP com
   limites na entrada (gradiente projetado acelerado — FISTA), aplica só
   o primeiro movimento e desliza o horizonte.

     min  Σ (y[k+i] − r[k+i])² + λ Σ (u[k+i] − u[k+i−1])²
     s.a. x[k+1] = A x[k] + B u[k],   u_min ≤ u ≤ u_max

   Parâmetros: data-np="16" data-lambda="0.1" data-umin="0" data-umax="1.3"
               data-step="0.35" (segundos reais por passo de amostragem)
   ===================================================================== */
NovaAnim.register("mpc", ({ ctx, W, H, data }) => {
  const { C, FONT, fmt, text, frame, axes, line, dot, seg, legend, ease } = NovaAnim;
  const Np = parseInt(data.np || "16", 10), lam = parseFloat(data.lambda || "0.1");
  const umin = parseFloat(data.umin || "0"), umax = parseFloat(data.umax || "1.3");
  const stepT = parseFloat(data.step || "0.35");
  const Ts = 0.25, z = 0.25, wn = 1.2, K = 72;
  const ref = (k) => (k < 4 ? 0 : k < 40 ? 1 : 0.4);

  // --- Discretização exata o suficiente: RK4 em 20 subpassos ---
  const f = (x, u) => [x[1], -2 * z * wn * x[1] - wn * wn * x[0] + wn * wn * u];
  function step(x, u) {
    const h = Ts / 20;
    for (let s = 0; s < 20; s++) {
      const k1 = f(x, u), k2 = f([x[0] + h / 2 * k1[0], x[1] + h / 2 * k1[1]], u);
      const k3 = f([x[0] + h / 2 * k2[0], x[1] + h / 2 * k2[1]], u);
      const k4 = f([x[0] + h * k3[0], x[1] + h * k3[1]], u);
      x = [x[0] + h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
           x[1] + h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])];
    }
    return x;
  }
  const A = [step([1, 0], 0), step([0, 1], 0)];          // colunas de A
  const B = step([0, 0], 1);
  const Ax = (x) => [A[0][0] * x[0] + A[1][0] * x[1], A[0][1] * x[0] + A[1][1] * x[1]];

  // --- Matrizes de predição: Y = Φx + ΓU ---
  const Phi = [], G = Array.from({ length: Np }, () => new Array(Np).fill(0));
  {
    let e1 = [1, 0], e2 = [0, 1];
    for (let i = 0; i < Np; i++) { e1 = Ax(e1); e2 = Ax(e2); Phi.push([e1[0], e2[0]]); }
    for (let j = 0; j < Np; j++) {              // resposta a um impulso em u_j
      let x = [B[0], B[1]];
      for (let i = j; i < Np; i++) { G[i][j] = x[0]; x = Ax(x); }
    }
  }
  // H = ΓᵀΓ + λ DᵀD
  const Hm = Array.from({ length: Np }, (_, i) => Array.from({ length: Np }, (_, j) => {
    let s = 0; for (let k = 0; k < Np; k++) s += G[k][i] * G[k][j];
    const d = i === j ? (i < Np - 1 ? 2 : 1) : Math.abs(i - j) === 1 ? -1 : 0;
    return s + lam * d;
  }));
  const L = Math.max(...Hm.map((row) => row.reduce((s, v) => s + Math.abs(v), 0)));

  function solve(x, k, uprev, U0) {
    const R = Array.from({ length: Np }, (_, i) => ref(k + i + 1));
    const c = Phi.map((ph, i) => ph[0] * x[0] + ph[1] * x[1] - R[i]);       // Φx − R
    const g = Array.from({ length: Np }, (_, j) => {                       // Γᵀ(Φx−R) − λDᵀd0
      let s = 0; for (let i = 0; i < Np; i++) s += G[i][j] * c[i];
      return s - (j === 0 ? lam * uprev : 0);
    });
    const proj = (v) => Math.min(umax, Math.max(umin, v));
    let U = U0.slice(), Y = U.slice(), tk = 1;
    for (let it = 0; it < 400; it++) {
      const grad = Y.map((_, i) => Hm[i].reduce((s, h, j) => s + h * Y[j], 0) + g[i]);
      const Un = Y.map((v, i) => proj(v - grad[i] / L));
      const tn = (1 + Math.sqrt(1 + 4 * tk * tk)) / 2;
      Y = Un.map((v, i) => v + ((tk - 1) / tn) * (v - U[i]));
      U = Un; tk = tn;
    }
    const Yp = c.map((ci, i) => ci + R[i] + G[i].reduce((s, gij, j) => s + gij * U[j], 0));
    let J = 0;
    Yp.forEach((yi, i) => (J += (yi - R[i]) ** 2));
    U.forEach((ui, i) => (J += lam * (ui - (i ? U[i - 1] : uprev)) ** 2));
    return { U, Yp, J };
  }

  // --- Malha fechada pré-calculada (determinística) ---
  const hist = [];
  {
    let x = [0, 0], uprev = 0, U = new Array(Np).fill(0);
    for (let k = 0; k < K; k++) {
      const sol = solve(x, k, uprev, U);
      hist.push({ y: x[0], u: sol.U[0], ...sol });
      uprev = sol.U[0];
      x = step(x, uprev);
      U = sol.U.slice(1).concat([sol.U[Np - 1]]);              // warm start
    }
  }

  // --- Geometria ---
  const right = 380, x0 = 70, w = W - x0 - right - 30, Tend = (K + Np) * Ts;
  const Fy = frame({ x: x0, y: 50, w, h: 290 }, [0, Tend], [-0.1, 1.5]);
  const Fu = frame({ x: x0, y: 430, w, h: 200 }, [0, Tend], [-0.3, 1.7]);
  const px = x0 + w + 60;
  const tk = (k) => k * Ts;
  const xt = Array.from({ length: K + Np + 1 }, (_, k) => tk(k));
  const rr = xt.map((_, k) => ref(k));

  return {
    duration: K * stepT, hold: 4,
    draw(t) {
      const kf = Math.min(t / stepT, K - 1e-6), k = Math.floor(kf), fr = kf - k;
      const S = hist[k], a = ease(fr / 0.35);

      // horizonte
      [Fy, Fu].forEach((F) => {
        ctx.save(); ctx.fillStyle = "rgba(27,54,93,0.05)";
        ctx.fillRect(F.x(tk(k)), F.box.y, F.x(tk(k + Np)) - F.x(tk(k)), F.box.h); ctx.restore();
      });
      text(ctx, "horizonte de predição", Fy.x(tk(k)) + 10, Fy.box.y + 22, { font: FONT.ital, color: C.navy, alpha: 0.7 });

      // ---- saída ----
      axes(ctx, Fy, { yticks: [0, 0.5, 1], xticks: [0, 5, 10, 15, 20], ylabel: "saída" });
      line(ctx, Fy, xt, rr, { stairs: true, color: C.ink, width: 2, dash: [8, 6], alpha: 0.75 });
      line(ctx, Fy, xt, hist.map((h) => h.y), { n: k + 1, color: C.d, width: 3.2 });
      const yp = [S.y].concat(S.Yp), tp = Array.from({ length: Np + 1 }, (_, i) => tk(k + i));
      line(ctx, Fy, tp, yp, { color: C.d, width: 2.6, dash: [7, 6], alpha: a });
      yp.forEach((v, i) => i && dot(ctx, Fy.x(tp[i]), Fy.y(v), { r: 3.5, color: C.d, alpha: 0.6 * a }));
      dot(ctx, Fy.x(tk(k)), Fy.y(S.y), { color: C.d });
      legend(ctx, [{ label: "r", color: C.ink, dash: [8, 6] }, { label: "y medido", color: C.d },
        { label: "y predito", color: C.d, dash: [7, 6] }], x0 + w - 470, 32);

      // ---- entrada ----
      axes(ctx, Fu, { yticks: [0, 0.5, 1, 1.5], xticks: [0, 5, 10, 15, 20], xlabel: "t (s)", ylabel: "controle" });
      [umin, umax].forEach((b, i) => {
        seg(ctx, Fu.box.x, Fu.y(b), Fu.box.x + Fu.box.w, Fu.y(b), { color: C.rose, dash: [3, 6], width: 1.6 });
        text(ctx, i ? "u máx" : "u mín", Fu.box.x + Fu.box.w - 6, Fu.y(b) + (i ? -8 : 24), { font: FONT.sans, color: C.rose, align: "right" });
      });
      const tu = Array.from({ length: k + 1 }, (_, i) => tk(i));
      line(ctx, Fu, tu, hist.slice(0, k + 1).map((h) => h.u), { stairs: true, extend: tk(k + 1), color: C.b, width: 3 });
      const tU = Array.from({ length: Np }, (_, i) => tk(k + i));
      line(ctx, Fu, tU, S.U, { stairs: true, extend: tk(k + Np), color: C.b, width: 2.4, dash: [7, 6], alpha: 0.6 * a });
      seg(ctx, Fu.x(tk(k)), Fu.y(S.U[0]), Fu.x(tk(k + 1)), Fu.y(S.U[0]), { color: C.navy, width: 5 });
      text(ctx, "aplica só este", Fu.x(tk(k + 1)) + 8, Fu.y(S.U[0]) - 12, { font: FONT.ital, color: C.navy, alpha: k < 30 ? 1 : 0.6 });
      legend(ctx, [{ label: "u aplicado", color: C.b }, { label: "u planejado", color: C.b, dash: [7, 6] }], x0 + w - 380, 412);

      // agora
      [Fy, Fu].forEach((F) => seg(ctx, F.x(tk(k)), F.box.y, F.x(tk(k)), F.box.y + F.box.h, { color: C.rose, width: 1.6, alpha: 0.7 }));

      // ---- painel ----
      const active = S.U.some((v) => v >= umax - 1e-3 || v <= umin + 1e-3);
      text(ctx, "MPC", px, 70, { font: FONT.title, color: C.navy });
      text(ctx, `Np = ${Np}   λ = ${fmt(lam, 2)}   Ts = ${fmt(Ts, 2)} s`, px, 104, { font: FONT.ital, color: C.grey });
      text(ctx, "k", px, 170, { font: FONT.ital, color: C.ink });
      text(ctx, String(k), px + 270, 170, { font: FONT.sansB, align: "right" });
      text(ctx, "J*", px, 214, { font: FONT.ital, color: C.ink });
      text(ctx, fmt(S.J, 3), px + 270, 214, { font: FONT.sansB, align: "right" });
      text(ctx, "u*[k|k]", px, 258, { font: FONT.ital, color: C.navy });
      text(ctx, fmt(S.U[0], 3), px + 270, 258, { font: FONT.sansB, color: C.navy, align: "right" });
      text(ctx, active ? "restrição ativa no plano" : "sem restrição ativa", px, 302,
        { font: FONT.sansM, color: active ? C.rose : C.muted });
      seg(ctx, px, 336, px + 270, 336, { color: C.rule, width: 1 });
      ["1. prediz y no horizonte", "2. resolve o QP com limites", "3. aplica só o 1º movimento", "4. desliza o horizonte"]
        .forEach((s, i) => text(ctx, s, px, 380 + i * 38, { font: FONT.serif, color: C.ink }));
    },
  };
}, {
  lambda: { label: "λ",     min: 0.01, max: 2,   step: 0.01, value: 0.1, digits: 2 },
  np:     { label: "Np",    min: 3,    max: 30,  step: 1,    value: 16,  digits: 0 },
  umax:   { label: "u máx", min: 1.0,  max: 2.0, step: 0.05, value: 1.3, digits: 2 },
});
