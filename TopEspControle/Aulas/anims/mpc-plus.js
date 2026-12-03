/* =====================================================================
   mpc-plus — animações da Aula 4 (controle preditivo, do zero).
   Precisam, nesta ordem: anims/nova-anim.js, anims/mpc-dados.js (gerado
   por scripts/mpc_dados.py) e este arquivo.

   futuros    quatro planos de controle candidatos → quatro futuros → quatro
              custos; o MPC escolhe o de menor custo.
   horizonte  horizonte deslizante em malha fechada: prediz, planeja, aplica
              só o 1º movimento, desliza; um empurrão no meio do ensaio.
   restricoes sem limite (u impossível) × recortar u depois × MPC com limites
              em u e em y: só o último respeita o teto de y.
   qp-caixa   J(u₁, u₂) em curvas de nível e a caixa dos limites encolhendo:
              o ótimo restrito desliza pela borda.

   Paleta lida das variáveis --hz-* do tema (mpc-tema.scss), por canvas.
   Cada canvas dentro de .anim-plus ganha o botão "↻ repetir".
   ===================================================================== */
(function () {
  "use strict";
  if (!window.NovaAnim || !window.MPC_DADOS) return;
  const { fmt, clamp, ease, text, frame, register } = NovaAnim;
  const D = window.MPC_DADOS;
  const MONO = '"JetBrains Mono", Menlo, monospace';
  const SANS = '"Inter", "Helvetica Neue", Arial, sans-serif';
  const GROT = '"Space Grotesk", "Inter", sans-serif';
  const F = {
    lab: "500 22px " + SANS, lab2: "500 20px " + SANS, small: "18px " + MONO, mono: "500 22px " + MONO,
    monoB: "700 26px " + MONO, tit: "700 30px " + GROT, ital: "italic 24px " + SANS,
  };

  function pal(canvas) {
    const s = getComputedStyle(canvas);
    const v = (n, d) => s.getPropertyValue(n).trim() || d;
    return {
      bg: v("--hz-bg", "#FBF9F4"), ink: v("--hz-ink", "#1D2530"), muted: v("--hz-muted", "#6B7280"),
      grid: v("--hz-grid", "#E4DED2"), axis: v("--hz-axis", "#9AA1AB"), ref: v("--hz-ref", "#E08A1E"),
      u: v("--hz-u", "#6A4BD8"), y: v("--hz-y", "#13998E"), lim: v("--hz-lim", "#D7443E"), teal: v("--hz-teal", "#0E4D4F"),
    };
  }
  const rgba = (hex, a) => {
    const n = parseInt(hex.replace("#", ""), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const T = (ctx, s, x, y, o) => text(ctx, s, x, y, o);

  function axes(ctx, Fr, P, o = {}) {
    const b = Fr.box;
    ctx.save();
    ctx.lineWidth = 1; ctx.strokeStyle = P.grid; ctx.fillStyle = P.muted; ctx.font = F.small;
    (o.yticks || []).forEach((t) => {
      const y = Fr.y(t);
      ctx.beginPath(); ctx.moveTo(b.x, y); ctx.lineTo(b.x + b.w, y); ctx.stroke();
      ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.fillText(fmt(t, o.yd ?? 1), b.x - 10, y);
    });
    (o.xticks || []).forEach((t) => {
      const x = Fr.x(t);
      if (o.xgrid) { ctx.beginPath(); ctx.moveTo(x, b.y); ctx.lineTo(x, b.y + b.h); ctx.stroke(); }
      ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.fillText(fmt(t, o.xd ?? 0), x, b.y + b.h + 8);
    });
    ctx.strokeStyle = P.axis; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x, b.y + b.h); ctx.lineTo(b.x + b.w, b.y + b.h); ctx.stroke();
    ctx.font = F.ital; ctx.fillStyle = P.muted;
    if (o.xlabel) { ctx.textAlign = "right"; ctx.textBaseline = "top"; ctx.fillText(o.xlabel, b.x + b.w, b.y + b.h + 34); }
    if (o.ylabel) { ctx.textAlign = "left"; ctx.textBaseline = "bottom"; ctx.fillText(o.ylabel, b.x + 6, b.y - 8); }
    ctx.restore();
  }

  function trace(ctx, Fr, xs, ys, o = {}) {
    const n = Math.min(o.n ?? xs.length, xs.length), i0 = o.from || 0;
    if (n - i0 < 1) return;
    ctx.save();
    ctx.beginPath(); ctx.rect(Fr.box.x - 2, Fr.box.y - 6, Fr.box.w + 4, Fr.box.h + 10); ctx.clip();
    ctx.beginPath();
    for (let i = i0; i < n; i++) {
      const px = Fr.x(xs[i]), py = Fr.y(ys[i]);
      if (i === i0) ctx.moveTo(px, py);
      else if (o.stairs) { ctx.lineTo(px, Fr.y(ys[i - 1])); ctx.lineTo(px, py); }
      else ctx.lineTo(px, py);
    }
    if (o.stairs && o.extend != null) ctx.lineTo(Fr.x(o.extend), Fr.y(ys[n - 1]));
    ctx.strokeStyle = o.color; ctx.lineWidth = o.width || 3; ctx.globalAlpha = o.alpha ?? 1;
    ctx.setLineDash(o.dash || []); ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.stroke(); ctx.restore();
  }
  function seg(ctx, x0, y0, x1, y1, o = {}) {
    ctx.save(); ctx.globalAlpha = o.alpha ?? 1;
    ctx.strokeStyle = o.color; ctx.lineWidth = o.width || 2; ctx.setLineDash(o.dash || []);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    if (o.arrow) {
      const a = Math.atan2(y1 - y0, x1 - x0), L = o.head || 14;
      ctx.setLineDash([]); ctx.fillStyle = o.color; ctx.beginPath(); ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - L * Math.cos(a - 0.4), y1 - L * Math.sin(a - 0.4));
      ctx.lineTo(x1 - L * Math.cos(a + 0.4), y1 - L * Math.sin(a + 0.4)); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  function disc(ctx, x, y, r, color, o = {}) {
    ctx.save(); ctx.globalAlpha = o.alpha ?? 1;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
    if (color) { ctx.fillStyle = color; ctx.fill(); }
    if (o.ring) { ctx.lineWidth = o.lw || 2.5; ctx.strokeStyle = o.ring; ctx.stroke(); }
    ctx.restore();
  }
  function box(ctx, x, y, w, h, o = {}) {
    ctx.save(); ctx.globalAlpha = o.alpha ?? 1;
    if (o.fill) { ctx.fillStyle = o.fill; ctx.fillRect(x, y, w, h); }
    if (o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = o.lw || 2; ctx.setLineDash(o.dash || []); ctx.strokeRect(x, y, w, h); }
    ctx.restore();
  }
  // faixa hachurada (zona proibida)
  function hatch(ctx, x, y, w, h, color, alpha = 0.35) {
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = rgba(color, 0.06); ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = rgba(color, alpha); ctx.lineWidth = 1.5;
    for (let s = -h; s < w + h; s += 14) { ctx.beginPath(); ctx.moveTo(x + s, y + h); ctx.lineTo(x + s + h, y); ctx.stroke(); }
    ctx.restore();
  }

  // =====================================================================
  // 1. futuros
  // =====================================================================
  register("futuros", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const d = D.futuros, N = d.N, Ts = d.Ts, C = d.cands;
    const tt = Array.from({ length: N + 1 }, (_, i) => i * Ts);
    const LW = W * 0.62;
    const Fy = frame({ x: 80, y: 60, w: LW - 80, h: H * 0.42 }, [0, N * Ts], [0, 1.6]);
    const Fu = frame({ x: 80, y: 60 + H * 0.42 + 90, w: LW - 80, h: H * 0.26 }, [0, N * Ts], [0, 2.2]);
    const BX = LW + 90, BW = W - BX - 30, BY = 90, BH = 64, GAP = 40;
    const Jmax = Math.max(...C.map((c) => c.J));
    const tones = [P.axis, "#B39B6E", "#C27C6E", P.y];
    const dash = [[4, 7], [12, 7], [3, 5], []];
    const SEG = 2.2, t0 = 0.6, best = C.length - 1;

    return {
      duration: t0 + SEG * C.length + 1.8, hold: 5,
      draw(t) {
        axes(ctx, Fy, P, { yticks: [0, 0.5, 1, 1.5], xticks: [0, 1, 2, 3, 4, 5], ylabel: "saída prevista ŷ" });
        axes(ctx, Fu, P, { yticks: [0, 1, 2], yd: 0, xticks: [0, 1, 2, 3, 4, 5], xlabel: "tempo à frente (s)", ylabel: "plano de controle U" });
        seg(ctx, Fy.box.x, Fy.y(1), Fy.box.x + Fy.box.w, Fy.y(1), { color: P.ref, width: 2.5, dash: [10, 7] });
        T(ctx, "referência r", Fy.box.x + Fy.box.w, Fy.y(1) - 10, { font: F.lab, color: P.ref, align: "right" });
        T(ctx, "agora", Fy.box.x + 8, Fy.box.y + Fy.box.h - 12, { font: F.lab2, color: P.muted });

        const fim = ease((t - t0 - SEG * C.length) / 1);
        C.forEach((c, i) => {
          const s0 = t0 + i * SEG, p = clamp((t - s0) / (SEG * 0.6), 0, 1);
          if (p <= 0) return;
          const isBest = i === best, n = Math.max(2, Math.round(ease(p) * (N + 1)));
          const fade = !isBest && fim > 0 ? 1 - 0.6 * fim : (t > s0 + SEG && !isBest ? 0.75 : 1);
          const Y = [0].concat(c.Y);
          trace(ctx, Fy, tt, Y, { color: tones[i], width: isBest ? 4.5 : 2.8, dash: dash[i], n, alpha: fade });
          trace(ctx, Fu, tt.slice(0, N), c.U, { color: isBest ? P.u : tones[i], width: isBest ? 4 : 2.4, dash: dash[i], stairs: true, extend: N * Ts, n: Math.min(n, N), alpha: fade });
          // barra de custo
          const by = BY + i * (BH + GAP), q = ease((t - s0 - SEG * 0.5) / 0.8);
          T(ctx, c.nome, BX, by - 10, { font: F.lab, color: isBest ? P.teal : P.ink, alpha: Math.max(q, 0.0001) });
          if (q > 0) {
            box(ctx, BX, by, BW * 0.68 * (c.J / Jmax) * q, BH * 0.6, { fill: isBest ? P.y : rgba(tones[i] === P.axis ? "#9AA1AB" : tones[i], 0.85) });
            T(ctx, `J = ${fmt(c.J, 2)}`, BX + BW * 0.68 * (c.J / Jmax) * q + 12, by + BH * 0.42, { font: F.mono, color: P.ink, alpha: q, baseline: "middle" });
          }
        });
        T(ctx, "custo J de cada futuro (menor = melhor)", BX, BY - 50, { font: F.lab, color: P.muted });
        if (fim > 0) {
          const by = BY + best * (BH + GAP);
          box(ctx, BX - 12, by - 40, BW + 24, BH + 40, { stroke: P.ref, lw: 3, alpha: fim });
          T(ctx, "★ menor custo: é este que o MPC escolhe", BX, H - 30, { font: F.lab, color: P.ref, alpha: fim });
        }
      },
    };
  });

  // =====================================================================
  // 2. horizonte
  // =====================================================================
  register("horizonte", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const d = D.horizonte, N = d.N, Ts = d.Ts, K = d.y.length;
    const tk = (k) => k * Ts, Tend = (K + N) * Ts;
    const PW = 330, LW = W - PW - 40;
    const Fy = frame({ x: 80, y: 56, w: LW - 80, h: H * 0.42 }, [0, Tend], [-0.1, 1.5]);
    const Fu = frame({ x: 80, y: 56 + H * 0.42 + 84, w: LW - 80, h: H * 0.28 }, [0, Tend], [-0.2, 1.7]);
    // ritmo: 4 passos devagar (explicação), depois mais rápido
    const SLOW = 4, TS1 = 1.4, TS2 = 0.32;
    const kAt = (t) => (t < SLOW * TS1 ? { k: Math.floor(t / TS1), f: (t % TS1) / TS1 }
      : { k: Math.min(K - 1, SLOW + Math.floor((t - SLOW * TS1) / TS2)), f: ((t - SLOW * TS1) % TS2) / TS2 });
    const dur = SLOW * TS1 + (K - SLOW) * TS2;
    const xt = Array.from({ length: K + N + 1 }, (_, k) => tk(k));

    return {
      duration: dur + 0.5, hold: 5,
      draw(t) {
        let { k, f } = kAt(Math.min(t, dur - 1e-6));
        const a = k < SLOW ? ease(f / 0.5) : 1;
        // faixa do horizonte
        [Fy, Fu].forEach((Fr) => box(ctx, Fr.x(tk(k)), Fr.box.y, Fr.x(tk(k + N)) - Fr.x(tk(k)), Fr.box.h, { fill: rgba(P.y, 0.07) }));
        T(ctx, `horizonte: N = ${N} passos à frente`, Fy.x(tk(k)) + 10, Fy.box.y + 24, { font: F.lab2, color: P.y });

        axes(ctx, Fy, P, { yticks: [0, 0.5, 1], xticks: [0, 2, 4, 6, 8, 10, 12], ylabel: "saída y" });
        axes(ctx, Fu, P, { yticks: [0, 0.5, 1, 1.5], xticks: [0, 2, 4, 6, 8, 10, 12], xlabel: "t (s)", ylabel: "entrada u" });
        trace(ctx, Fy, [0, Tend], [1, 1], { color: P.ref, width: 2.5, dash: [10, 7] });
        // limites de u
        [d.umin, d.umax].forEach((b, i) => {
          seg(ctx, Fu.box.x, Fu.y(b), Fu.box.x + Fu.box.w, Fu.y(b), { color: P.lim, width: 1.8, dash: [4, 6] });
          T(ctx, i ? "u máx" : "u mín", Fu.box.x + Fu.box.w - 4, Fu.y(b) + (i ? -8 : 24), { font: F.lab2, color: P.lim, align: "right" });
        });
        hatch(ctx, Fu.box.x, Fu.box.y, Fu.box.w, Fu.y(d.umax) - Fu.box.y, P.lim, 0.25);

        // passado
        trace(ctx, Fy, xt, d.y, { color: P.y, width: 4, n: k + 1 });
        trace(ctx, Fu, xt, d.u, { color: P.u, width: 4, stairs: true, n: k, extend: tk(k) });
        // futuro: predição e plano
        const Yp = [d.y[k]].concat(d.pred[k]), tp = Array.from({ length: N + 1 }, (_, i) => tk(k + i));
        trace(ctx, Fy, tp, Yp, { color: P.y, width: 3, dash: [8, 7], alpha: a });
        trace(ctx, Fu, tp.slice(0, N), d.plano[k], { color: P.u, width: 2.6, dash: [8, 7], stairs: true, extend: tk(k + N), alpha: 0.75 * a });
        // o primeiro movimento
        const u0 = d.plano[k][0];
        seg(ctx, Fu.x(tk(k)), Fu.y(u0), Fu.x(tk(k + 1)), Fu.y(u0), { color: P.ref, width: 7 });
        if (k < 12) T(ctx, "aplica só este", Fu.x(tk(k + 1)) + 10, Fu.y(u0) - 12, { font: F.lab, color: P.ref });
        // agora
        [Fy, Fu].forEach((Fr) => seg(ctx, Fr.x(tk(k)), Fr.box.y - 6, Fr.x(tk(k)), Fr.box.y + Fr.box.h, { color: P.ink, width: 1.6, alpha: 0.6 }));
        disc(ctx, Fy.x(tk(k)), Fy.y(d.y[k]), 8, P.y, { ring: P.bg });
        T(ctx, "agora", Fy.x(tk(k)) + 6, Fy.box.y - 14, { font: F.lab2, color: P.ink, align: "center" });
        // empurrão
        if (k >= d.kpush) {
          const xp = Fy.x(tk(d.kpush));
          seg(ctx, xp, Fy.y(1.42), xp, Fy.y(d.y[d.kpush]) - 12, { color: P.lim, width: 3, arrow: true });
          T(ctx, "empurrão!", xp + 8, Fy.y(1.38), { font: F.lab, color: P.lim });
        }

        // painel
        const px = LW + 20;
        T(ctx, "a cada Ts:", px, 80, { font: F.tit, color: P.teal });
        const passos = ["1. mede y", "2. prevê o futuro", "3. otimiza o plano", "4. aplica o 1º movimento", "5. desliza e repete"];
        const ativo = k < SLOW ? Math.min(4, Math.floor(f * 5)) : -1;
        passos.forEach((s, i) => T(ctx, s, px, 132 + i * 42, { font: F.lab, color: i === ativo ? P.ref : P.ink }));
        seg(ctx, px, 360, px + PW - 30, 360, { color: P.grid, width: 1.5 });
        T(ctx, "planos calculados", px, 404, { font: F.lab2, color: P.muted });
        T(ctx, String(k + 1), px + PW - 30, 404, { font: F.monoB, color: P.ink, align: "right" });
        T(ctx, "movimentos planejados", px, 446, { font: F.lab2, color: P.muted });
        T(ctx, String((k + 1) * N), px + PW - 30, 446, { font: F.monoB, color: P.u, align: "right" });
        T(ctx, "movimentos aplicados", px, 488, { font: F.lab2, color: P.muted });
        T(ctx, String(k + 1), px + PW - 30, 488, { font: F.monoB, color: P.ref, align: "right" });
      },
    };
  });

  // =====================================================================
  // 3. restricoes
  // =====================================================================
  register("restricoes", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const d = D.saturacao, Ts = d.Ts, K = d.qp.y.length;
    const xt = Array.from({ length: K + 1 }, (_, k) => k * Ts), Tend = K * Ts;
    const LW = W * 0.68;
    const Fy = frame({ x: 80, y: 60, w: LW - 80, h: H * 0.44 }, [0, Tend], [0, 1.2]);
    const Fu = frame({ x: 80, y: 60 + H * 0.44 + 86, w: LW - 80, h: H * 0.26 }, [0, Tend], [-0.2, 3.6]);
    const fases = [
      { k: "livre", nome: "sem limites", cor: P.axis, dash: [4, 7], nota: `u chega a ${fmt(Math.max(...d.livre.u), 1)}: o atuador não entrega` },
      { k: "recorta", nome: "plano livre, u recortado", cor: "#C27C6E", dash: [12, 7], nota: `y passa do teto: sobressinal de ${fmt(100 * (Math.max(...d.recorta.y) - 1), 1)} %` },
      { k: "qp", nome: "MPC com limites em u e y", cor: P.y, dash: [], nota: `pico ${fmt(Math.max(...d.qp.y), 3)}: encosta no teto e não passa` },
    ];
    const SEG = 3.4, t0 = 0.5;
    return {
      duration: t0 + SEG * 3 + 1, hold: 5,
      draw(t) {
        axes(ctx, Fy, P, { yticks: [0, 0.5, 1], xticks: [0, 2, 4, 6, 8], ylabel: "saída y" });
        axes(ctx, Fu, P, { yticks: [0, 1.2, 3], xticks: [0, 2, 4, 6, 8], xlabel: "t (s)", ylabel: "entrada u" });
        // teto de y e caixa de u
        hatch(ctx, Fy.box.x, Fy.box.y, Fy.box.w, Fy.y(d.ymax) - Fy.box.y, P.lim);
        seg(ctx, Fy.box.x, Fy.y(d.ymax), Fy.box.x + Fy.box.w, Fy.y(d.ymax), { color: P.lim, width: 2.4 });
        T(ctx, `teto: y ≤ ${fmt(d.ymax, 2)}`, Fy.box.x + Fy.box.w - 6, Fy.y(d.ymax) - 30, { font: F.lab, color: P.lim, align: "right" });
        trace(ctx, Fy, [0, Tend], [1, 1], { color: P.ref, width: 2, dash: [10, 7] });
        hatch(ctx, Fu.box.x, Fu.box.y, Fu.box.w, Fu.y(d.umax) - Fu.box.y, P.lim);
        seg(ctx, Fu.box.x, Fu.y(d.umax), Fu.box.x + Fu.box.w, Fu.y(d.umax), { color: P.lim, width: 2.4 });
        T(ctx, `u máx = ${fmt(d.umax, 1)}`, Fu.box.x + Fu.box.w - 6, Fu.y(d.umax) - 10, { font: F.lab, color: P.lim, align: "right" });

        fases.forEach((fz, i) => {
          const s0 = t0 + i * SEG, p = clamp((t - s0) / (SEG * 0.65), 0, 1);
          if (p <= 0) return;
          const S = d[fz.k], n = Math.max(2, Math.round(ease(p) * K));
          const atual = t < s0 + SEG || i === 2;
          const al = atual ? 1 : 0.4, wy = i === 2 ? 4.5 : 3;
          trace(ctx, Fy, xt, S.y, { color: fz.cor, width: wy, dash: fz.dash, n, alpha: al });
          trace(ctx, Fu, xt, S.u, { color: i === 2 ? P.u : fz.cor, width: wy, dash: fz.dash, stairs: true, n, alpha: al });
          // painel
          const py = 90 + i * 150, px = LW + 40, q = ease((t - s0 - SEG * 0.55) / 0.6);
          seg(ctx, px, py, px + 44, py, { color: fz.cor, width: 4, dash: fz.dash });
          T(ctx, fz.nome, px + 56, py + 7, { font: F.lab, color: P.ink });
          T(ctx, fz.nota, px, py + 46, { font: F.lab2, color: i === 2 ? P.teal : (i === 1 ? P.lim : P.muted), alpha: Math.max(q, 0) });
        });
        // marca o ponto que fura o teto
        if (t > t0 + SEG * 1.7) {
          const y = d.recorta.y, i = y.indexOf(Math.max(...y));
          disc(ctx, Fy.x(xt[i]), Fy.y(y[i]), 13, null, { ring: P.lim, lw: 3, alpha: t > t0 + SEG * 2 ? 0.5 : 1 });
        }
        const fim = ease((t - t0 - SEG * 2.8) / 0.8);
        if (fim > 0) { T(ctx, "o MPC trata o limite", LW + 40, H - 76, { font: F.lab, color: P.ref, alpha: fim }); T(ctx, "no planejamento, não depois", LW + 40, H - 40, { font: F.lab, color: P.ref, alpha: fim }); }
      },
    };
  });

  // =====================================================================
  // 4. qp-caixa
  // =====================================================================
  register("qp-caixa", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const d = D["qp-caixa"], Hm = d.H, f = d.f, c = d.c, U0 = d.livre, M = d.umax.length;
    const J = (u1, u2) => 0.5 * (Hm[0][0] * u1 * u1 + 2 * Hm[0][1] * u1 * u2 + Hm[1][1] * u2 * u2) + f[0] * u1 + f[1] * u2 + c;
    const Jmin = J(U0[0], U0[1]);
    const S = Math.min(H - 120, W * 0.5);
    const Fr = frame({ x: 90, y: 40, w: S, h: S }, [-0.3, 3.9], [-0.3, 3.9]);
    // elipses de nível: (U−U0)ᵀ H (U−U0) / 2 = L − Jmin
    const a = Hm[0][0], b = Hm[0][1], cc = Hm[1][1];
    const tr = a + cc, det = a * cc - b * b, dsc = Math.sqrt(tr * tr / 4 - det);
    const l1 = tr / 2 + dsc, l2 = tr / 2 - dsc;
    const ang = Math.abs(b) < 1e-12 ? 0 : Math.atan2(l1 - a, b);
    // níveis pelo tamanho no gráfico: semieixo menor de 0,25 a 3,2 unidades de u
    const niveis = [0.25, 0.5, 0.8, 1.2, 1.7, 2.3, 3.2].map((r) => 0.5 * l2 * r * r);
    function elipse(L, color, w, alpha) {
      const r1 = Math.sqrt(2 * L / l1), r2 = Math.sqrt(2 * L / l2);
      ctx.save(); ctx.beginPath(); ctx.rect(Fr.box.x, Fr.box.y, Fr.box.w, Fr.box.h); ctx.clip();
      ctx.beginPath();
      for (let i = 0; i <= 90; i++) {
        const th = i / 90 * 2 * Math.PI, ex = r1 * Math.cos(th), ey = r2 * Math.sin(th);
        const ux = U0[0] + ex * Math.cos(ang) - ey * Math.sin(ang), uy = U0[1] + ex * Math.sin(ang) + ey * Math.cos(ang);
        i ? ctx.lineTo(Fr.x(ux), Fr.y(uy)) : ctx.moveTo(Fr.x(ux), Fr.y(uy));
      }
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.globalAlpha = alpha; ctx.stroke(); ctx.restore();
    }
    const t0 = 1.6, SH = 7;
    return {
      duration: t0 + SH + 0.5, hold: 5,
      draw(t) {
        const s = clamp((t - t0) / SH, 0, 1), i = Math.round(s * (M - 1));
        const um = d.umax[i], opt = d.otimo[i];
        axes(ctx, Fr, P, { xticks: [0, 1, 2, 3], yticks: [0, 1, 2, 3], yd: 0, xgrid: true, xlabel: "u₁ (agora)", ylabel: "u₂ (próximo)" });
        niveis.forEach((L, j) => elipse(L, P.y, 2, 0.25 + 0.5 * (1 - j / niveis.length)));
        // caixa permitida
        box(ctx, Fr.x(0), Fr.y(um), Fr.x(um) - Fr.x(0), Fr.y(0) - Fr.y(um), { fill: rgba(P.u, 0.10), stroke: P.lim, lw: 3 });
        T(ctx, "região permitida", Fr.x(0) + 10, Fr.y(um) + 28, { font: F.lab2, color: P.u });
        // ótimos
        T(ctx, "★", Fr.x(U0[0]), Fr.y(U0[1]) + 12, { font: "34px sans-serif", color: P.axis, align: "center" });
        T(ctx, "mínimo sem limites", Fr.x(U0[0]) + 22, Fr.y(U0[1]) - 14, { font: F.lab2, color: P.muted });
        const ativo = um < Math.max(U0[0], U0[1]) - 1e-3;
        if (ativo) elipse(J(opt[0], opt[1]) - Jmin, P.ref, 3, 0.9);
        disc(ctx, Fr.x(opt[0]), Fr.y(opt[1]), 11, P.ref, { ring: P.bg });

        // painel
        const px = Fr.box.x + Fr.box.w + 90;
        T(ctx, "N = 2: só dois movimentos", px, 90, { font: F.tit, color: P.teal });
        T(ctx, "J(u₁, u₂) é uma tigela;", px, 140, { font: F.lab, color: P.ink });
        T(ctx, "as elipses são curvas de mesmo custo", px, 172, { font: F.lab, color: P.ink });
        T(ctx, "limite:  0 ≤ u ≤ u máx", px, 236, { font: F.mono, color: P.lim });
        T(ctx, `u máx = ${fmt(um, 2)}`, px, 280, { font: F.monoB, color: P.lim });
        T(ctx, `ótimo  = (${fmt(opt[0], 2)}; ${fmt(opt[1], 2)})`, px, 330, { font: F.monoB, color: P.ref });
        T(ctx, `custo  = ${fmt(J(opt[0], opt[1]), 3)}`, px, 372, { font: F.mono, color: P.ink });
        T(ctx, ativo ? "restrição ativa: o ótimo fica na borda," : "a caixa contém o mínimo: nada muda",
          px, 432, { font: F.lab, color: ativo ? P.lim : P.muted });
        if (ativo) T(ctx, "no ponto da caixa que toca a menor elipse", px, 464, { font: F.lab, color: P.lim });
      },
    };
  });

  // ----- botão "↻ repetir" ---------------------------------------------
  function botoes() {
    document.querySelectorAll(".anim-plus canvas[data-nova-anim]").forEach((cv) => {
      const host = cv.parentElement;
      if (host.querySelector(".hz-replay")) return;
      const b = document.createElement("button");
      b.type = "button"; b.className = "hz-replay"; b.textContent = "↻ repetir";
      b.addEventListener("click", (e) => { e.stopPropagation(); cv.dispatchEvent(new CustomEvent("nova:restart")); });
      host.appendChild(b);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", botoes);
  else botoes();
})();
