/* =====================================================================
   ident-plus — animações da versão piloto (v2) da aula de identificação.
   Precisam, nesta ordem: anims/nova-anim.js, anims/ident-plus-dados.js
   (gerado por scripts/gerar_anim.py) e este arquivo.

   mmq-ajusta    a reta caminha até o mínimo de J(θ): resíduos ao quadrado
                 encolhem e o ponto desce o vale da superfície de custo.
   phi-monta     uma janela desliza sobre u e y; cada φ[k]ᵀ voa e vira uma
                 linha de Φ; no fim, θ̂ = Φ \ Y.
   prbs-excita   LFSR de 5 bits: os bits deslocam, o XOR realimenta, o bit
                 que sai é u[k] e a planta responde com y[k].
   mqr-converge  MQR com λ: θ̂ anda no plano (a₁, b₁), a elipse de P encolhe;
                 a planta muda no meio do ensaio.

   Paleta: lida do slide (variáveis --ip-* do rtx-plus.scss), por canvas,
   no momento da montagem. Num slide .escuro as cores mudam sozinhas.
   Cada canvas dentro de .anim-plus ganha o botão "↻ repetir".
   ===================================================================== */
(function () {
  "use strict";
  if (!window.NovaAnim || !window.IDENT_DADOS) return;
  const { fmt, clamp, ease, text, frame, register } = NovaAnim;
  const D = window.IDENT_DADOS;
  const MONO = '"JetBrains Mono", "Fira Code", Menlo, monospace';
  const SANS = '"Roboto", "Helvetica Neue", Arial, sans-serif';
  const LATO = '"Lato", "Helvetica Neue", Arial, sans-serif';
  const F = {
    lab: "500 22px " + SANS, small: "18px " + MONO, mono: "500 22px " + MONO,
    monoB: "700 26px " + MONO, big: "800 30px " + LATO, ital: "italic 26px " + LATO,
  };

  // ----- paleta do slide ------------------------------------------------
  function pal(canvas) {
    const s = getComputedStyle(canvas);
    const v = (n, d) => s.getPropertyValue(n).trim() || d;
    return {
      bg: v("--ip-bg", "#FFFFFF"), ink: v("--ip-ink", "#1F2933"), muted: v("--ip-muted", "#6B7785"),
      grid: v("--ip-grid", "#D8E3EC"), axis: v("--ip-axis", "#8796A5"),
      frio: v("--ip-frio", "#0E8FB3"), frio2: v("--ip-frio2", "#3346B8"), petro: v("--ip-petro", "#12668A"),
      quente: v("--ip-quente", "#E8743B"), quente2: v("--ip-quente2", "#B8325A"), erro: v("--ip-erro", "#D23B3B"),
      glow: parseFloat(v("--ip-glow", "0")) > 0,
    };
  }
  const rgba = (hex, a) => {
    const h = hex.replace("#", "");
    const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };

  // ----- desenho --------------------------------------------------------
  function axes(ctx, Fr, P, o = {}) {
    const b = Fr.box;
    ctx.save();
    ctx.lineWidth = 1; ctx.strokeStyle = P.grid; ctx.fillStyle = P.muted; ctx.font = F.small;
    (o.yticks || []).forEach((t) => {
      const y = Fr.y(t);
      ctx.beginPath(); ctx.moveTo(b.x, y); ctx.lineTo(b.x + b.w, y); ctx.stroke();
      ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(fmt(t, o.yd ?? 1), b.x - 10, y);
    });
    (o.xticks || []).forEach((t) => {
      const x = Fr.x(t);
      if (o.xgrid) { ctx.beginPath(); ctx.moveTo(x, b.y); ctx.lineTo(x, b.y + b.h); ctx.stroke(); }
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.fillText(fmt(t, o.xd ?? 0), x, b.y + b.h + 8);
    });
    ctx.strokeStyle = P.axis; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x, b.y + b.h); ctx.lineTo(b.x + b.w, b.y + b.h); ctx.stroke();
    ctx.font = F.ital; ctx.fillStyle = P.muted;
    if (o.xlabel) { ctx.textAlign = "right"; ctx.textBaseline = "top"; ctx.fillText(o.xlabel, b.x + b.w, b.y + b.h + 34); }
    if (o.ylabel) { ctx.textAlign = "left"; ctx.textBaseline = "bottom"; ctx.fillText(o.ylabel, b.x + 6, b.y - 8); }
    ctx.restore();
  }

  // traço com brilho opcional (slides escuros); n = nº de pontos desenhados
  function trace(ctx, Fr, xs, ys, P, o = {}) {
    const n = Math.min(o.n ?? xs.length, xs.length), i0 = o.from || 0;
    if (n - i0 < 2) return;
    ctx.save();
    ctx.beginPath(); ctx.rect(Fr.box.x - 2, Fr.box.y - 4, Fr.box.w + 4, Fr.box.h + 8); ctx.clip();
    ctx.beginPath();
    for (let i = i0; i < n; i++) {
      const px = Fr.x(xs[i]), py = Fr.y(ys[i]);
      if (i === i0) ctx.moveTo(px, py);
      else if (o.stairs) { ctx.lineTo(px, Fr.y(ys[i - 1])); ctx.lineTo(px, py); }
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = o.color; ctx.lineWidth = o.width || 3;
    ctx.globalAlpha = o.alpha ?? 1;
    ctx.setLineDash(o.dash || []);
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    if (P.glow && !o.noglow) { ctx.shadowColor = o.color; ctx.shadowBlur = 10; }
    ctx.stroke();
    ctx.restore();
  }

  function seg(ctx, x0, y0, x1, y1, o = {}) {
    ctx.save();
    ctx.globalAlpha = o.alpha ?? 1;
    ctx.strokeStyle = o.color; ctx.lineWidth = o.width || 2; ctx.setLineDash(o.dash || []);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    if (o.arrow) {
      const a = Math.atan2(y1 - y0, x1 - x0), L = o.head || 14;
      ctx.setLineDash([]); ctx.fillStyle = o.color;
      ctx.beginPath(); ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - L * Math.cos(a - 0.38), y1 - L * Math.sin(a - 0.38));
      ctx.lineTo(x1 - L * Math.cos(a + 0.38), y1 - L * Math.sin(a + 0.38));
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function disc(ctx, x, y, r, color, o = {}) {
    ctx.save();
    ctx.globalAlpha = o.alpha ?? 1;
    if (o.glow) { ctx.shadowColor = color; ctx.shadowBlur = 14; }
    ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = color; ctx.fill();
    if (o.ring) { ctx.shadowBlur = 0; ctx.lineWidth = 2.5; ctx.strokeStyle = o.ring; ctx.stroke(); }
    ctx.restore();
  }

  function rrect(ctx, x, y, w, h, r, o = {}) {
    ctx.save();
    ctx.globalAlpha = o.alpha ?? 1;
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(); }
    if (o.stroke) { ctx.lineWidth = o.lw || 2; ctx.strokeStyle = o.stroke; ctx.setLineDash(o.dash || []); ctx.stroke(); }
    ctx.restore();
  }

  const T = (ctx, s, x, y, o) => text(ctx, s, x, y, o);
  const sgn = (v, d = 2) => (v >= 0 ? "+" : "−") + fmt(Math.abs(v), d);

  // =====================================================================
  // 1. mmq-ajusta
  // =====================================================================
  register("mmq-ajusta", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const d = D["mmq-ajusta"], xs = d.x, ys = d.y, n = xs.length;
    const xm = xs.reduce((s, v) => s + v, 0) / n;
    const J = (a, b) => xs.reduce((s, x, i) => s + (ys[i] - a * x - b) ** 2, 0);
    const [a1, b1] = d.otimo, [a0, b0] = d.inicio;
    // caminho em coordenadas centradas (inclinação, valor no centro): reta no espaço bem condicionado
    const c0 = b0 + a0 * xm, c1 = b1 + a1 * xm;
    const theta = (s) => { const a = a0 + (a1 - a0) * s, c = c0 + (c1 - c0) * s; return [a, c - a * xm]; };
    const J0 = J(a0, b0);

    const L = frame({ x: 90, y: 70, w: W * 0.47 - 90, h: H - 170 }, [10, 75], [0, 5]);
    const TA = [-0.02, 0.1], TB = [-1, 4];
    const R = frame({ x: W * 0.55 + 40, y: 70, w: W * 0.45 - 60, h: H - 310 }, TA, TB);
    const NX = 110, NY = 80, cells = [];
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) {
      const a = TA[0] + (i + 0.5) / NX * (TA[1] - TA[0]), b = TB[0] + (j + 0.5) / NY * (TB[1] - TB[0]);
      const v = Math.log(J(a, b)); cells.push([i, j, v]); lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
    const M = 70;
    const path = Array.from({ length: M + 1 }, (_, i) => theta(i / M));

    return {
      duration: 11, hold: 4,
      draw(t) {
        const pts = ease(t / 1.5);
        const s = ease((t - 2) / 7);
        const [a, b] = theta(s), Jc = J(a, b);
        // --- dados e reta ---
        axes(ctx, L, P, { xticks: [10, 30, 50, 70], yticks: [0, 1, 2, 3, 4, 5], yd: 0, xlabel: "temperatura T (°C)", ylabel: "tensão V (V)" });
        xs.forEach((x, i) => {
          if (i >= Math.round(pts * n)) return;
          const px = L.x(x), py = L.y(ys[i]), ph = L.y(a * x + b), side = Math.abs(py - ph);
          if (t > 1.6) {
            ctx.save(); ctx.fillStyle = rgba(P.erro, 0.16); ctx.strokeStyle = rgba(P.erro, 0.55); ctx.lineWidth = 1.2;
            ctx.fillRect(px, Math.min(py, ph), side, side); ctx.strokeRect(px, Math.min(py, ph), side, side); ctx.restore();
            seg(ctx, px, py, px, ph, { color: P.erro, width: 2.4 });
          }
          disc(ctx, px, py, 8, P.frio, { glow: P.glow, ring: P.bg });
        });
        if (t > 1.6) trace(ctx, L, [10, 75], [a * 10 + b, a * 75 + b], P, { color: P.quente, width: 4 });
        T(ctx, "área dos quadrados = J(θ)", L.box.x + L.box.w, 34, { font: F.lab, color: P.erro, align: "right", alpha: ease((t - 1.6) / 1) });

        // --- superfície de custo ---
        const q = ease((t - 0.8) / 1.5);
        const cw = R.box.w / NX, ch = R.box.h / NY;
        ctx.save();
        cells.forEach(([i, j, v]) => {
          const z = (v - lo) / (hi - lo);
          ctx.fillStyle = rgba(P.frio, (0.62 * Math.pow(1 - z, 1.6) * q).toFixed(3));
          ctx.fillRect(R.box.x + i * cw, R.box.y + R.box.h - (j + 1) * ch, cw + 0.6, ch + 0.6);
        });
        ctx.restore();
        axes(ctx, R, P, { xticks: [0, 0.05, 0.1], xd: 2, yticks: [-1, 0, 1, 2, 3, 4], yd: 0, xlabel: "θ₁ (inclinação)", ylabel: "θ₀ (intercepto)" });
        T(ctx, "J(θ): mais claro = menor custo", R.box.x + R.box.w, 34, { font: F.lab, color: P.muted, align: "right" });
        if (t > 1.6) {
          const k = Math.round(s * M);
          trace(ctx, R, path.map((p) => p[0]), path.map((p) => p[1]), P, { color: P.quente, width: 3, n: k + 1, dash: [2, 7], noglow: true });
          disc(ctx, R.x(a), R.y(b), 10, P.quente, { glow: P.glow, ring: P.bg });
        }
        const fim = ease((t - 9) / 1);
        if (fim > 0) {
          T(ctx, "★", R.x(a1), R.y(b1) + 11, { font: "34px sans-serif", color: P.quente2, align: "center", alpha: fim });
          T(ctx, "mínimo (equações normais)", R.x(a1) - 22, R.y(b1) + 46, { font: F.lab, color: P.quente2, align: "right", alpha: fim });
        }

        // --- barra de J ---
        const bx = R.box.x, by = H - 96, bw = R.box.w;
        T(ctx, "J(θ)", bx, by - 12, { font: F.monoB, color: P.ink });
        rrect(ctx, bx, by, bw, 26, 13, { fill: rgba(P.axis, 0.18) });
        const frac = clamp(Math.log(Jc / d.J_otimo + 1) / Math.log(J0 / d.J_otimo + 1), 0.015, 1);
        rrect(ctx, bx, by, bw * frac, 26, 13, { fill: P.erro });
        T(ctx, fmt(Jc, 2), bx + bw, by - 12, { font: F.monoB, color: P.erro, align: "right" });
        T(ctx, `θ = (${fmt(a, 3)}; ${fmt(b, 2)})`, bx, by + 62, { font: F.mono, color: P.quente });
        T(ctx, `mínimo J = ${fmt(d.J_otimo, 3)}`, bx + bw, by + 62, { font: F.mono, color: P.muted, align: "right", alpha: fim });
      },
    };
  });

  // =====================================================================
  // 2. phi-monta
  // =====================================================================
  register("phi-monta", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const d = D["phi-monta"], u = d.u, y = d.y, N = y.length, k0 = d.k0;
    const ks = Array.from({ length: N }, (_, i) => i);
    const ymax = Math.max(...y.map(Math.abs)) * 1.15;
    const LW = W * 0.44;
    const U = frame({ x: 60, y: 60, w: LW - 60, h: 120 }, [0, N - 1], [-1.4, 1.4]);
    const Y = frame({ x: 60, y: 250, w: LW - 60, h: 230 }, [0, N - 1], [-ymax, ymax]);
    // escala do tempo: 6 linhas devagar, depois acelera até o fim
    const SLOW = 6, TS = 1.25, FAST = 5.5, t0 = 0.6;
    const first = 2, last = N - 1, nrows = last - first + 1;
    const rowAt = (t) => {
      const tt = t - t0;
      if (tt < 0) return { m: 0, f: 0 };
      if (tt < SLOW * TS) return { m: Math.floor(tt / TS) + 1, f: (tt % TS) / TS };
      const r = clamp((tt - SLOW * TS) / FAST, 0, 1);
      return { m: Math.min(nrows, SLOW + Math.round(ease(r) * (nrows - SLOW))), f: 1 };
    };
    const tEnd = t0 + SLOW * TS + FAST;
    // matriz
    const MX = W * 0.5, MW = W - MX - 20, cols = 5, cw = MW / cols, rh = 38, MY = 96, VIS = 9;
    const heads = ["−y[k−1]", "−y[k−2]", "u[k−1]", "u[k−2]", "y[k]"];
    const colC = [P.frio, P.frio, P.frio2, P.frio2, P.quente];
    const row = (i) => [-y[i - 1], -y[i - 2], u[i - 1], u[i - 2], y[i]];

    return {
      duration: tEnd + 3.2, hold: 5,
      draw(t) {
        const { m, f } = rowAt(t);
        const kNow = first + Math.max(m - 1, 0);
        // --- sinais ---
        axes(ctx, U, P, { yticks: [-1, 1], yd: 0, ylabel: "u[k]: PRBS" });
        axes(ctx, Y, P, { yticks: [-0.4, 0, 0.4], yd: 1, xlabel: "k", ylabel: "y[k] medido" });
        const show = Math.max(kNow + 1, 3);
        trace(ctx, U, ks, u, P, { color: P.frio2, width: 2.6, stairs: true, n: show });
        trace(ctx, Y, ks, y, P, { color: P.frio, width: 3, n: show });
        trace(ctx, U, ks, u, P, { color: P.frio2, width: 1.4, stairs: true, from: show - 1, alpha: 0.25, noglow: true });
        trace(ctx, Y, ks, y, P, { color: P.frio, width: 1.4, from: show - 1, alpha: 0.25, noglow: true });
        if (m > 0) {
          const xa = U.x(kNow - 2.5), xb = U.x(kNow - 0.5), xc = U.x(kNow + 0.5);
          ctx.save();
          ctx.fillStyle = rgba(P.frio, 0.16); ctx.fillRect(xa, U.box.y - 10, xb - xa, Y.box.y + Y.box.h - U.box.y + 20);
          ctx.fillStyle = rgba(P.quente, 0.28); ctx.fillRect(xb, U.box.y - 10, xc - xb, Y.box.y + Y.box.h - U.box.y + 20);
          ctx.restore();
          const dir = xc > U.box.x + U.box.w - 120;
          T(ctx, `k = ${k0 + kNow}`, dir ? xb - 8 : xc + 8, U.box.y - 18, { font: F.mono, color: P.quente, align: dir ? "right" : "left" });
        }
        T(ctx, "passado → regressores φ[k]", 60, H - 70, { font: F.lab, color: P.frio });
        T(ctx, "presente → alvo y[k]", 60, H - 36, { font: F.lab, color: P.quente });

        // --- matriz Φ | Y ---
        T(ctx, "Φ", MX + cw * 2, 44, { font: "italic 700 36px " + LATO, color: P.petro, align: "center" });
        T(ctx, "Y", MX + cw * 4.5, 44, { font: "italic 700 36px " + LATO, color: P.quente, align: "center" });
        heads.forEach((h, j) => T(ctx, h, MX + cw * (j + 0.5), 84, { font: F.mono, color: colC[j], align: "center" }));
        seg(ctx, MX, 94, MX + MW, 94, { color: P.axis, width: 1.5 });
        seg(ctx, MX + cw * 4, 60, MX + cw * 4, MY + rh * (VIS + 1), { color: P.axis, width: 1.5, dash: [5, 5] });
        const shown = Math.min(m, VIS);
        const start = m - shown;
        for (let r = 0; r < shown; r++) {
          const idx = start + r, i = first + idx, vals = row(i), yy = MY + rh * (r + 1) - 8;
          const isNew = idx === m - 1 && m <= SLOW;
          let alpha = 1, dx = 0, dy = 0;
          if (isNew && f < 0.75) {
            const g = ease(f / 0.75);
            dx = (U.x(i) - (MX + MW / 2)) * (1 - g); dy = (Y.box.y - yy) * (1 - g); alpha = 0.35 + 0.65 * g;
          }
          if (isNew) rrect(ctx, MX - 6 + dx, yy - 28 + dy, MW + 12, rh, 8, { fill: rgba(P.quente, 0.14), stroke: P.quente, lw: 2, alpha });
          vals.forEach((v, j) => T(ctx, sgn(v, j < 2 || j === 4 ? 3 : 0), MX + cw * (j + 0.5) + dx, yy + dy,
            { font: F.mono, color: colC[j], align: "center", alpha }));
        }
        T(ctx, `linhas de Φ: ${m}`, MX, MY + rh * (VIS + 1) + 30, { font: F.monoB, color: P.petro });
        T(ctx, `${nrows} × 4`, MX + MW, MY + rh * (VIS + 1) + 30, { font: F.mono, color: P.muted, align: "right", alpha: ease((t - tEnd + 0.5) / 0.8) });

        // --- estimativa ---
        const e = ease((t - tEnd - 0.4) / 1.2);
        if (e > 0) {
          const by = H - 170;
          rrect(ctx, MX - 6, by, MW + 12, 158, 14, { fill: rgba(P.quente, 0.10), stroke: P.quente, lw: 2, alpha: e });
          T(ctx, `θ̂ = Φ \\ Y   (todas as ${nrows} linhas)`, MX + 16, by + 38, { font: F.monoB, color: P.quente, alpha: e });
          const th = d.theta, tv = d.verdadeiro, nm = ["â₁", "â₂", "b̂₁", "b̂₂"];
          nm.forEach((s, j) => {
            const x = MX + cw * (j + 0.5);
            T(ctx, s, x, by + 78, { font: F.mono, color: P.quente, align: "center", alpha: e });
            T(ctx, fmt(th[j], j < 2 ? 3 : 4), x, by + 108, { font: F.monoB, color: P.quente, align: "center", alpha: e });
            T(ctx, `(${fmt(tv[j], j < 2 ? 3 : 4)})`, x, by + 140, { font: F.small, color: P.muted, align: "center", alpha: e });
          });
          T(ctx, "estimado", MX + cw * 4.5, by + 108, { font: F.small, color: P.quente, align: "center", alpha: e });
          T(ctx, "(verdadeiro)", MX + cw * 4.5, by + 140, { font: F.small, color: P.muted, align: "center", alpha: e });
        }
      },
    };
  });

  // =====================================================================
  // 3. prbs-excita
  // =====================================================================
  register("prbs-excita", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const d = D["prbs-excita"], n = d.n, M = d.bits.length, nb = d.nb;
    const STEP = 0.34, t0 = 0.8;
    const bx = 70, by = 96, bs = 84, gap = 14;
    const boxX = (j) => bx + j * (bs + gap);
    const xorX = (boxX(d.taps[1] - 1) + boxX(n - 1)) / 2 + bs / 2, xorY = 36;
    const outX = boxX(n - 1) + bs, plantX = W * 0.6, plantW = 330;
    const PL = frame({ x: 90, y: 330, w: W - 140, h: 110 }, [0, M * nb], [-1.4, 1.4]);
    const PY = frame({ x: 90, y: 480, w: W - 140, h: 110 }, [0, M * nb], [-1.2, 1.2]);
    const ks = Array.from({ length: M * nb + 1 }, (_, i) => i);
    const uS = d.u.concat([d.u[d.u.length - 1]]);

    return {
      duration: t0 + M * STEP + 2.5, hold: 5,
      draw(t) {
        const tt = Math.max(t - t0, 0);
        const step = Math.min(Math.floor(tt / STEP), M);
        const f = step >= M ? 1 : ease(((tt % STEP) / STEP) / 0.55);
        const st = d.estados[Math.min(step, M - 1)];
        const nxt = step + 1 < M ? d.estados[step + 1] : d.estados[0];

        // registrador
        T(ctx, `registrador de ${n} bits · x⁵ + x³ + 1 (taps 3 e 5)`, bx, by + bs + 62, { font: F.lab, color: P.muted });
        for (let j = 0; j < n; j++) {
          const tap = d.taps.includes(j + 1);
          rrect(ctx, boxX(j), by, bs, bs, 12, { fill: rgba(P.frio, 0.08), stroke: tap ? P.quente : P.axis, lw: tap ? 3 : 2 });
          T(ctx, String(j + 1), boxX(j) + bs / 2, by + bs + 26, { font: F.small, color: tap ? P.quente : P.muted, align: "center" });
        }
        // bits deslizando uma casa para a direita
        ctx.save();
        ctx.beginPath(); ctx.rect(bx - 4, by - 4, boxX(n - 1) + bs - bx + 8 + bs * f, bs + 8); ctx.clip();
        for (let j = 0; j < n; j++) {
          const x = boxX(j) + bs / 2 + f * (bs + gap) * (step < M ? 1 : 0);
          T(ctx, String(st[j]), x, by + bs / 2 + 13, { font: "700 40px " + MONO, color: st[j] ? P.frio : P.muted, align: "center" });
        }
        ctx.restore();
        if (step < M) T(ctx, String(nxt[0]), boxX(0) + bs / 2, by + bs / 2 + 13, { font: "700 40px " + MONO, color: P.quente, align: "center", alpha: f });
        // realimentação XOR
        const t1 = boxX(d.taps[1] - 1) + bs / 2, t5 = boxX(n - 1) + bs / 2;
        seg(ctx, t1, by, t1, xorY + 6, { color: P.quente, width: 2.4 });
        seg(ctx, t1, xorY + 6, xorX - 22, xorY + 6, { color: P.quente, width: 2.4, arrow: true, head: 11 });
        seg(ctx, t5, by, t5, xorY + 6, { color: P.quente, width: 2.4 });
        seg(ctx, t5, xorY + 6, xorX + 22, xorY + 6, { color: P.quente, width: 2.4, arrow: true, head: 11 });
        disc(ctx, xorX, xorY + 6, 21, P.bg, { ring: P.quente });
        T(ctx, "⊕", xorX, xorY + 17, { font: "700 32px " + SANS, color: P.quente, align: "center" });
        const x0 = boxX(0) + bs / 2;
        seg(ctx, xorX, xorY - 15, xorX, xorY - 24, { color: P.quente, width: 2.4 });
        seg(ctx, xorX, xorY - 24, x0, xorY - 24, { color: P.quente, width: 2.4 });
        seg(ctx, x0, xorY - 24, x0, by - 4, { color: P.quente, width: 2.4, arrow: true, head: 11 });
        T(ctx, "XOR", xorX + 30, xorY - 6, { font: F.small, color: P.quente });

        // saída → u[k] → planta
        const mid = by + bs / 2;
        seg(ctx, outX, mid, plantX, mid, { color: P.frio2, width: 3, arrow: true });
        T(ctx, "sai → u[k] = ±1", outX + 16, mid - 16, { font: F.mono, color: P.frio2 });
        rrect(ctx, plantX, mid - 52, plantW, 104, 14, { fill: rgba(P.frio, 0.10), stroke: P.frio, lw: 2.5 });
        T(ctx, "planta", plantX + plantW / 2, mid - 6, { font: F.big, color: P.ink, align: "center" });
        T(ctx, `1ª ordem, τ = ${fmt(d.tau, 0)} amostras`, plantX + plantW / 2, mid + 28, { font: F.small, color: P.muted, align: "center" });
        seg(ctx, plantX + plantW, mid, W - 40, mid, { color: P.frio, width: 3, arrow: true });
        T(ctx, "y[k]", W - 50, mid - 16, { font: F.mono, color: P.frio, align: "right" });

        // sinais
        const nS = Math.min(step, M) * nb + 1 + (step < M ? Math.round(f * nb) : 0);
        axes(ctx, PL, P, { yticks: [-1, 1], yd: 0, ylabel: "u[k]" });
        axes(ctx, PY, P, { yticks: [-1, 0, 1], yd: 0, ylabel: "y[k]", xticks: [0, 20, 40, 62], xlabel: "k" });
        trace(ctx, PL, ks, uS, P, { color: P.frio2, width: 3, stairs: true, n: Math.min(nS, uS.length) });
        trace(ctx, PY, ks.slice(0, -1), d.y, P, { color: P.frio, width: 3, n: Math.min(nS - 1, d.y.length) });

        const uns = d.bits.slice(0, Math.min(step + 1, M)).reduce((s, b) => s + b, 0);
        T(ctx, `bit ${Math.min(step + 1, M)} / ${M}`, W - 40, by - 64, { font: F.monoB, color: P.ink, align: "right" });
        T(ctx, `uns: ${uns}   zeros: ${Math.min(step + 1, M) - uns}`, W - 40, by - 30, { font: F.mono, color: P.muted, align: "right" });
        const fim = ease((t - t0 - M * STEP - 0.2) / 1);
        if (fim > 0) T(ctx, `período = 2⁵ − 1 = ${M} bits: depois disso a sequência se repete`, PY.box.x + PY.box.w, H - 14,
          { font: F.lab, color: P.quente, align: "right", alpha: fim });
      },
    };
  });

  // =====================================================================
  // 4. mqr-converge
  // =====================================================================
  register("mqr-converge", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const d = D["mqr-converge"], th = d.th, PP = d.P, N = th.length, kc = d.kc;
    const kk = Array.from({ length: N }, (_, i) => i + 1);
    const PL = frame({ x: 100, y: 70, w: W * 0.4 - 100, h: H - 190 }, [-1.25, 0.25], [-0.25, 1.35]);
    const R1 = frame({ x: W * 0.47 + 40, y: 70, w: W * 0.53 - 80, h: (H - 230) / 2 }, [0, N], [-1.2, 0.2]);
    const R2 = frame({ x: W * 0.47 + 40, y: 70 + (H - 230) / 2 + 70, w: W * 0.53 - 80, h: (H - 230) / 2 }, [0, N], [-0.1, 1.3]);
    // ritmo: as 40 primeiras amostras devagar (convergência), depois o resto
    const kAt = (t) => (t < 3.5 ? 1 + Math.round(39 * ease(t / 3.5)) : 40 + Math.round((N - 40) * clamp((t - 3.5) / 9, 0, 1)));

    function ellipse(k, color) {
      const [p11, p12, p22] = PP[k];
      const tr = p11 + p22, det = p11 * p22 - p12 * p12, disc0 = Math.sqrt(Math.max(tr * tr / 4 - det, 0));
      const l1 = tr / 2 + disc0, l2 = Math.max(tr / 2 - disc0, 0);
      const ang = Math.abs(p12) < 1e-14 ? (p11 >= p22 ? 0 : Math.PI / 2) : Math.atan2(l1 - p11, p12);
      const s = 2.45;           // ≈ 95 % para 2 parâmetros
      const sx = PL.box.w / (PL.xlim[1] - PL.xlim[0]), sy = PL.box.h / (PL.ylim[1] - PL.ylim[0]);
      ctx.save();
      ctx.beginPath(); ctx.rect(PL.box.x, PL.box.y, PL.box.w, PL.box.h); ctx.clip();
      ctx.beginPath();
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * 2 * Math.PI;
        const ex = s * Math.sqrt(l1) * Math.cos(a), ey = s * Math.sqrt(l2) * Math.sin(a);
        const dx = ex * Math.cos(ang) - ey * Math.sin(ang), dy = ex * Math.sin(ang) + ey * Math.cos(ang);
        const px = PL.x(th[k][0]) + dx * sx, py = PL.y(th[k][1]) - dy * sy;
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.fillStyle = rgba(color, 0.14); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
    }

    return {
      duration: 13.5, hold: 5,
      draw(t) {
        const m = Math.min(kAt(t), N), k = m - 1;
        const mudou = m >= kc;
        // --- plano dos parâmetros ---
        axes(ctx, PL, P, { xticks: [-1, -0.5, 0], xd: 1, yticks: [0, 0.5, 1], yd: 1, xgrid: true, xlabel: "â₁", ylabel: "b̂₁" });
        const pin = (p, lab, on) => {
          disc(ctx, PL.x(p[0]), PL.y(p[1]), 9, "transparent", { ring: on ? P.ink : P.axis });
          T(ctx, lab, PL.x(p[0]) + 16, PL.y(p[1]) + 8, { font: F.lab, color: on ? P.ink : P.muted });
        };
        pin(d.antes, "planta antes", !mudou);
        pin(d.depois, "planta depois", mudou);
        ellipse(k, P.quente2);
        const tail = Math.max(0, k - 80);
        trace(ctx, PL, th.map((v) => v[0]), th.map((v) => v[1]), P, { color: P.quente, width: 1.4, n: k + 1, alpha: 0.3, noglow: true });
        trace(ctx, PL, th.map((v) => v[0]), th.map((v) => v[1]), P, { color: P.quente, width: 2.4, from: tail, n: k + 1, alpha: 0.8, noglow: true });
        disc(ctx, PL.x(th[k][0]), PL.y(th[k][1]), 10, P.quente, { glow: P.glow, ring: P.bg });
        T(ctx, "elipse: incerteza de θ̂ (σ²P)", PL.box.x, H - 40, { font: F.lab, color: P.quente2 });

        // --- parâmetros no tempo ---
        [[R1, 0, "â₁", [-1, -0.5, 0]], [R2, 1, "b̂₁", [0, 0.5, 1]]].forEach(([Fr, j, nm, yt]) => {
          axes(ctx, Fr, P, { yticks: yt, yd: 1, xticks: j ? [0, 100, 200, 300, 400, 500, 600] : [], xlabel: j ? "k (amostras)" : "", ylabel: nm });
          ctx.save(); ctx.fillStyle = rgba(P.quente, 0.07);
          ctx.fillRect(Fr.x(kc), Fr.box.y, Fr.box.x + Fr.box.w - Fr.x(kc), Fr.box.h); ctx.restore();
          trace(ctx, Fr, [0, kc, kc, N], [d.antes[j], d.antes[j], d.depois[j], d.depois[j]], P, { color: P.muted, width: 2, dash: [8, 6], noglow: true });
          trace(ctx, Fr, kk, th.map((v) => clamp(v[j], Fr.ylim[0], Fr.ylim[1])), P, { color: P.quente, width: 3, n: m });
          T(ctx, `${nm} = ${fmt(th[k][j], 3)}`, Fr.box.x + Fr.box.w, Fr.box.y - 10, { font: F.mono, color: P.quente, align: "right" });
        });
        T(ctx, "a planta muda", R1.x(kc) + 10, R1.box.y + 28, { font: F.lab, color: P.quente2, alpha: mudou ? 1 : 0.45 });
        T(ctx, `k = ${m}   λ = ${fmt(d.lam, 2)}   memória ≈ ${fmt(1 / (1 - d.lam), 0)} amostras`, R2.box.x, H - 8,
          { font: F.mono, color: P.muted });
      },
    };
  });

  // ----- botão "↻ repetir" em cada animação nova ---------------------------
  function botoes() {
    document.querySelectorAll(".anim-plus canvas[data-nova-anim]").forEach((c) => {
      const host = c.parentElement;
      if (host.querySelector(".ip-replay")) return;
      const b = document.createElement("button");
      b.type = "button"; b.className = "ip-replay"; b.textContent = "↻ repetir";
      b.addEventListener("click", (e) => { e.stopPropagation(); c.dispatchEvent(new CustomEvent("nova:restart")); });
      host.appendChild(b);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", botoes);
  else botoes();
})();
