/* =====================================================================
   digital-plus — animações da Aula 2 (controle digital).
   Precisam, nesta ordem: anims/nova-anim.js, anims/digital-dados.js (gerado
   por scripts/digital_dados.py) e este arquivo.

   amostragem   sinal contínuo → instantes kTs → amostras → escada do D/A
   aliasing     senoide de f Hz amostrada a 10 Hz; acima de fs/2 as amostras
                "mentem" (data-mode="manual" + data-controls="f": ao vivo)
   zoh          a escada do ZOH ≈ o sinal atrasado de Ts/2
   mapa-sz      z = e^{sTs}: eixo real, eixo jω, σ constante e o "dar a volta"
   polos-z      onde está o polo em z × como a sequência responde
   metodos      Euler para frente / para trás / Tustin: para onde vai o
                semiplano esquerdo e um polo de teste
   ts-efeito    o mesmo PID discretizado com Ts crescente (dados do Python;
                data-mode="manual" + data-controls="ts": ao vivo)
   windup       PID com atuador saturado, sem e com anti-windup
   quantizacao  o mesmo sinal com 2, 3, 4, 6 e 8 bits

   Paleta lida das variáveis --dg-* do tema (digital-tema.scss), por canvas.
   Cada canvas dentro de .anim-plus ganha o botão "↻ repetir".
   ===================================================================== */
(function () {
  "use strict";
  if (!window.NovaAnim || !window.DIGITAL_DADOS) return;
  const { fmt, clamp, ease, text, frame, register } = NovaAnim;
  const D = window.DIGITAL_DADOS;
  const MONO = '"IBM Plex Mono", Menlo, monospace';
  const SANS = '"IBM Plex Sans", "Helvetica Neue", Arial, sans-serif';
  const COND = '"IBM Plex Sans Condensed", "IBM Plex Sans", sans-serif';
  const F = {
    lab: "500 22px " + SANS, lab2: "500 20px " + SANS, small: "18px " + MONO, mono: "500 22px " + MONO,
    monoB: "600 26px " + MONO, big: "700 58px " + COND, tit: "700 30px " + COND, ital: "italic 22px " + SANS,
  };

  function pal(canvas) {
    const s = getComputedStyle(canvas);
    const v = (n, d) => s.getPropertyValue(n).trim() || d;
    return {
      bg: v("--dg-bg", "#FCFCFA"), ink: v("--dg-ink", "#14213D"), muted: v("--dg-muted", "#5C6779"),
      grid: v("--dg-grid", "#D9E0EA"), axis: v("--dg-axis", "#98A2B3"), ct: v("--dg-ct", "#2563EB"),
      dt: v("--dg-dt", "#EA6A12"), hw: v("--dg-hw", "#7048E8"), ctrl: v("--dg-ctrl", "#2F9E44"),
      pl: v("--dg-pl", "#0B7285"), al: v("--dg-al", "#D6336C"),
    };
  }
  const rgba = (hex, a) => {
    const n = parseInt(hex.replace("#", ""), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const T = (ctx, s, x, y, o) => text(ctx, s, x, y, o);
  const lerp = (a, b, s) => a + (b - a) * s;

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
    const y0 = o.zero != null ? Fr.y(o.zero) : b.y + b.h;
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x, b.y + b.h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x, y0); ctx.lineTo(b.x + b.w, y0); ctx.stroke();
    ctx.font = F.ital; ctx.fillStyle = P.muted;
    if (o.xlabel) { ctx.textAlign = "right"; ctx.textBaseline = "top"; ctx.fillText(o.xlabel, b.x + b.w, b.y + b.h + 32); }
    if (o.ylabel) { ctx.textAlign = "left"; ctx.textBaseline = "bottom"; ctx.fillText(o.ylabel, b.x + 6, b.y - 8); }
    ctx.restore();
  }
  function clipTo(ctx, Fr) { ctx.beginPath(); ctx.rect(Fr.box.x - 2, Fr.box.y - 6, Fr.box.w + 4, Fr.box.h + 12); ctx.clip(); }
  function trace(ctx, Fr, xs, ys, o = {}) {
    const n = Math.min(o.n ?? xs.length, xs.length);
    if (n < 2) return;
    ctx.save(); clipTo(ctx, Fr);
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const px = Fr.x(xs[i]), py = Fr.y(ys[i]);
      if (i === 0) ctx.moveTo(px, py);
      else if (o.stairs) { ctx.lineTo(px, Fr.y(ys[i - 1])); ctx.lineTo(px, py); }
      else ctx.lineTo(px, py);
    }
    if (o.stairs && o.extend != null) ctx.lineTo(Fr.x(o.extend), Fr.y(ys[n - 1]));
    ctx.strokeStyle = o.color; ctx.lineWidth = o.width || 3; ctx.globalAlpha = o.alpha ?? 1;
    ctx.setLineDash(o.dash || []); ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.stroke(); ctx.restore();
  }
  // curva de uma função f(x) em [x0, x1]
  function curve(ctx, Fr, f, x0, x1, o = {}) {
    const N = o.N || 400, xs = [], ys = [];
    for (let i = 0; i <= N; i++) { const x = x0 + ((x1 - x0) * i) / N; xs.push(x); ys.push(f(x)); }
    trace(ctx, Fr, xs, ys, o);
  }
  // amostras como "pirulitos"
  function stems(ctx, Fr, xs, ys, o = {}) {
    const n = Math.min(o.n ?? xs.length, xs.length), base = Fr.y(o.base ?? 0);
    ctx.save(); clipTo(ctx, Fr); ctx.globalAlpha = o.alpha ?? 1;
    for (let i = 0; i < n; i++) {
      const x = Fr.x(xs[i]), y = Fr.y(ys[i]);
      ctx.strokeStyle = o.color; ctx.lineWidth = o.lw || 2.5;
      ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = o.color; ctx.beginPath(); ctx.arc(x, y, o.r || 7, 0, 2 * Math.PI); ctx.fill();
    }
    ctx.restore();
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
  function cross(ctx, x, y, color, s = 11, lw = 4) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.stroke();
    ctx.restore();
  }
  function hatch(ctx, x, y, w, h, color, alpha = 0.35) {
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = rgba(color, 0.06); ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = rgba(color, alpha); ctx.lineWidth = 1.5;
    for (let s = -h; s < w + h; s += 14) { ctx.beginPath(); ctx.moveTo(x + s, y + h); ctx.lineTo(x + s + h, y); ctx.stroke(); }
    ctx.restore();
  }
  // lista de etapas à direita; a etapa `atual` acende
  function etapas(ctx, P, x, y, itens, atual, o = {}) {
    const dy = o.dy || 62;
    itens.forEach((it, i) => {
      const on = i === atual, feito = i < atual, al = on ? 1 : feito ? 0.75 : 0.3;
      ctx.save(); ctx.globalAlpha = al;
      ctx.fillStyle = it.cor; ctx.fillRect(x, y + i * dy - 16, 8, 30);
      ctx.restore();
      T(ctx, it.t, x + 22, y + i * dy, { font: on ? "600 22px " + SANS : F.lab2, color: on ? P.ink : P.muted, alpha: al, baseline: "middle" });
      if (it.s) T(ctx, it.s, x + 22, y + i * dy + 26, { font: "18px " + SANS, color: P.muted, alpha: on ? 1 : 0, baseline: "middle" });
    });
  }
  // plano complexo com círculo unitário
  function planoZ(ctx, Fr, P, o = {}) {
    const b = Fr.box;
    ctx.save();
    ctx.strokeStyle = P.grid; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(b.x, Fr.y(0)); ctx.lineTo(b.x + b.w, Fr.y(0)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(Fr.x(0), b.y); ctx.lineTo(Fr.x(0), b.y + b.h); ctx.stroke();
    if (o.disco !== false) {
      ctx.beginPath(); ctx.arc(Fr.x(0), Fr.y(0), Fr.x(1) - Fr.x(0), 0, 2 * Math.PI);
      if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(); }
      ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.fillStyle = P.muted; ctx.font = F.small; ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText("1", Fr.x(1) + 6, Fr.y(0) + 6); ctx.fillText("−1", Fr.x(-1) - 30, Fr.y(0) + 6);
    ctx.font = F.ital; ctx.textAlign = "right"; ctx.fillText(o.xl || "Re z", b.x + b.w, Fr.y(0) + 8);
    ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillText(o.yl || "Im z", Fr.x(0) + 8, b.y);
    ctx.restore();
  }

  // =====================================================================
  // 1. amostragem
  // =====================================================================
  register("amostragem", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const y = (t) => 1 - Math.exp(-0.7 * t) * (Math.cos(2 * t) + 0.35 * Math.sin(2 * t));
    const Ts = 0.4, K = 15, LW = W - 380;
    const Fr = frame({ x: 80, y: 50, w: LW - 110, h: H - 150 }, [0, 6], [-0.05, 1.5]);
    const kt = Array.from({ length: K + 1 }, (_, k) => k * Ts), ky = kt.map(y);
    const itens = [
      { t: "1 · sinal contínuo y(t)", s: "existe em todo instante", cor: P.ct },
      { t: "2 · instantes t = k·Ts", s: "o relógio do A/D", cor: P.hw },
      { t: "3 · amostras y[k] = y(kTs)", s: "só isso entra no computador", cor: P.dt },
      { t: "4 · D/A segura o valor", s: "a escada (ZOH) vai para a planta", cor: P.hw },
    ];
    return {
      duration: 10.5, hold: 4,
      draw(t) {
        axes(ctx, Fr, P, { yticks: [0, 0.5, 1, 1.5], xticks: [0, 1, 2, 3, 4, 5, 6] });
        T(ctx, "t (s)", Fr.box.x + Fr.box.w + 14, Fr.box.y + Fr.box.h + 8, { font: F.ital, color: P.muted, baseline: "top" });
        const fase = t < 1.8 ? 0 : t < 3 ? 1 : t < 6.6 ? 2 : 3;
        const aC = t < 6.6 ? 1 : lerp(1, 0.25, ease((t - 6.6) / 0.9));
        curve(ctx, Fr, y, 0, 6 * clamp(t / 1.6, 0, 1), { color: P.ct, width: 3.5, alpha: aC, N: 300 });
        const q2 = clamp((t - 1.8) / 1.1, 0, 1);
        if (q2 > 0) {
          const nk = Math.ceil(q2 * (K + 1));
          for (let k = 0; k < nk; k++) {
            seg(ctx, Fr.x(kt[k]), Fr.box.y, Fr.x(kt[k]), Fr.box.y + Fr.box.h, { color: P.hw, width: 1.5, dash: [4, 6], alpha: 0.55 });
            T(ctx, String(k), Fr.x(kt[k]), Fr.box.y + Fr.box.h + 52, { font: "16px " + MONO, color: P.hw, align: "center" });
          }
          T(ctx, "k", Fr.box.x - 24, Fr.box.y + Fr.box.h + 52, { font: "italic 18px " + MONO, color: P.hw });
        }
        const q3 = clamp((t - 3) / 3.3, 0, 1);
        if (q3 > 0) stems(ctx, Fr, kt, ky, { color: P.dt, n: Math.ceil(q3 * (K + 1)) });
        const q4 = clamp((t - 7.4) / 2.4, 0, 1);
        if (q4 > 0) trace(ctx, Fr, kt, ky, { color: P.hw, width: 3.5, stairs: true, n: Math.max(2, Math.ceil(q4 * (K + 1))), extend: q4 >= 1 ? 6 : null });
        T(ctx, `Ts = ${fmt(Ts, 1)} s`, Fr.box.x + 10, Fr.box.y + 6, { font: F.mono, color: P.hw, alpha: q2 });
        etapas(ctx, P, LW + 10, 90, itens, fase, { dy: 86 });
        if (t > 9.8) T(ctx, "entre duas amostras,", LW + 10, H - 160, { font: "600 22px " + SANS, color: P.ink, alpha: ease((t - 9.8) / 0.6) });
        if (t > 9.8) T(ctx, "o computador não sabe nada", LW + 10, H - 130, { font: "600 22px " + SANS, color: P.ink, alpha: ease((t - 9.8) / 0.6) });
      },
    };
  });

  // =====================================================================
  // 2. aliasing (varredura ou ao vivo)
  // =====================================================================
  register("aliasing", ({ canvas, ctx, W, H, data }) => {
    const P = pal(canvas);
    const fs = 10, manual = data.mode === "manual", dur = manual ? 0.4 : 17;
    const Ft = frame({ x: 80, y: 40, w: W - 460, h: H * 0.46 }, [0, 1], [-1.3, 1.3]);
    const Fs = frame({ x: 80, y: H * 0.46 + 150, w: W - 460, h: 60 }, [0, 20], [0, 1]);
    const PX = W - 330;
    return {
      duration: dur, hold: 3,
      draw(t) {
        const f = manual ? parseFloat(data.f || "3") : 0.5 + 19 * clamp(t / dur, 0, 1);
        const m = Math.round(f / fs), fe = f - m * fs, fa = Math.abs(fe), engana = m >= 1 && fa > 0.05;
        axes(ctx, Ft, P, { yticks: [-1, 0, 1], xticks: [0, 0.2, 0.4, 0.6, 0.8, 1], xd: 1, xlabel: "t (s)", zero: 0 });
        curve(ctx, Ft, (x) => Math.sin(2 * Math.PI * f * x), 0, 1, { color: P.ct, width: 2.5, N: 1200, alpha: 0.8 });
        const kt = Array.from({ length: 11 }, (_, k) => k / fs), ky = kt.map((x) => Math.sin(2 * Math.PI * f * x));
        if (engana) curve(ctx, Ft, (x) => Math.sin(2 * Math.PI * fe * x), 0, 1, { color: P.al, width: 3.5, dash: [12, 8], N: 400 });
        stems(ctx, Ft, kt, ky, { color: P.dt, r: 8 });
        // eixo de frequência
        const b = Fs.box, yb = b.y + b.h;
        ctx.save();
        ctx.fillStyle = rgba(P.ctrl, 0.10); ctx.fillRect(Fs.x(0), b.y, Fs.x(5) - Fs.x(0), b.h);
        ctx.restore();
        hatch(ctx, Fs.x(5), b.y, Fs.x(20) - Fs.x(5), b.h, P.al, 0.18);
        seg(ctx, b.x, yb, b.x + b.w, yb, { color: P.axis, width: 1.5 });
        [0, 5, 10, 15, 20].forEach((v) => {
          seg(ctx, Fs.x(v), yb, Fs.x(v), yb + 8, { color: P.axis, width: 1.5 });
          T(ctx, String(v), Fs.x(v), yb + 14, { font: F.small, color: P.muted, align: "center" });
        });
        T(ctx, "f (Hz)", b.x + b.w, yb + 44, { font: F.ital, color: P.muted, align: "right" });
        seg(ctx, Fs.x(5), b.y - 20, Fs.x(5), yb, { color: P.al, width: 2.5, dash: [8, 6] });
        T(ctx, "fs/2 = 5 Hz", Fs.x(5), b.y - 26, { font: F.lab2, color: P.al, align: "center" });
        T(ctx, "fs = 10 Hz", Fs.x(10), b.y - 26, { font: F.lab2, color: P.hw, align: "center" });
        T(ctx, "faixa que as amostras representam", Fs.x(0) + 8, b.y + 22, { font: "18px " + SANS, color: P.ctrl });
        seg(ctx, Fs.x(f), yb, Fs.x(f), b.y - 2, { color: P.ct, width: 5, arrow: true, head: 16 });
        if (engana) {
          seg(ctx, Fs.x(fa), yb, Fs.x(fa), b.y - 2, { color: P.al, width: 5, arrow: true, head: 16 });
          ctx.save(); ctx.strokeStyle = rgba(P.al, 0.7); ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
          ctx.beginPath(); ctx.moveTo(Fs.x(f), b.y - 8);
          ctx.quadraticCurveTo((Fs.x(f) + Fs.x(fa)) / 2, b.y - 80, Fs.x(fa), b.y - 8); ctx.stroke(); ctx.restore();
        }
        // painel
        T(ctx, "sinal", PX, 56, { font: F.lab2, color: P.muted });
        T(ctx, `f = ${fmt(f, 1)} Hz`, PX, 124, { font: F.big, color: P.ct });
        T(ctx, "amostrado a fs = 10 Hz", PX, 160, { font: F.lab2, color: P.hw });
        T(ctx, "as amostras parecem", PX, 222, { font: F.lab2, color: P.muted });
        T(ctx, `${fmt(engana ? fa : f, 1)} Hz`, PX, 290, { font: F.big, color: engana ? P.al : P.dt });
        T(ctx, engana ? "ALIASING: outra senoide," : (f > 4.6 ? "no limite: fs/2 é o teto" : "fiel: f < fs/2"), PX, 336,
          { font: "600 22px " + SANS, color: engana ? P.al : P.ctrl });
        if (engana) T(ctx, "mesmas amostras", PX, 364, { font: "600 22px " + SANS, color: P.al });
        T(ctx, "— contínuo  ● amostras", PX, H - 70, { font: "18px " + SANS, color: P.muted });
        if (engana) T(ctx, "- - o que o computador “vê”", PX, H - 42, { font: "18px " + SANS, color: P.al });
      },
    };
  }, { f: { label: "f do sinal", min: 0.5, max: 20, step: 0.1, value: 3, digits: 1, unit: "Hz" } });

  // =====================================================================
  // 3. zoh: a escada é o sinal atrasado de meio período
  // =====================================================================
  register("zoh", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const u = (t) => Math.sin(1.6 * t) + 0.25 * Math.sin(3.7 * t + 0.5);
    const Ts = 0.4, LW = W - 380, K = Math.floor(6 / Ts) + 1;
    const Fr = frame({ x: 80, y: 40, w: LW - 110, h: H - 130 }, [0, 6], [-1.5, 1.5]);
    const kt = Array.from({ length: K }, (_, k) => k * Ts), ku = kt.map(u);
    const wc = D.numeros.wc, g = (ts) => (wc * ts / 2) * 180 / Math.PI;
    return {
      duration: 8.5, hold: 4,
      draw(t) {
        axes(ctx, Fr, P, { yticks: [-1, 0, 1], xticks: [0, 1, 2, 3, 4, 5, 6], xlabel: "t (s)", zero: 0 });
        curve(ctx, Fr, u, 0, 6 * clamp(t / 1.4, 0, 1), { color: P.ct, width: 3, alpha: t > 5 ? 0.35 : 1 });
        const q = clamp((t - 1.6) / 2.4, 0, 1);
        if (q > 0) {
          const n = Math.max(2, Math.ceil(q * K));
          stems(ctx, Fr, kt, ku, { color: P.dt, n, r: 6, lw: 0, alpha: 0.9 });
          trace(ctx, Fr, kt, ku, { color: P.hw, width: 4, stairs: true, n, extend: q >= 1 ? 6 : null });
        }
        const q3 = clamp((t - 4.6) / 1.6, 0, 1);
        if (q3 > 0) curve(ctx, Fr, (x) => u(x - Ts / 2), Ts / 2, Ts / 2 + (6 - Ts / 2) * q3, { color: P.ink, width: 3, dash: [10, 7] });
        const PX = LW + 10;
        T(ctx, "— u[k] calculado", PX, 70, { font: F.lab2, color: P.dt });
        T(ctx, "— escada do D/A (ZOH)", PX, 104, { font: F.lab2, color: P.hw, alpha: q > 0 ? 1 : 0.3 });
        T(ctx, "- - u(t − Ts/2)", PX, 138, { font: F.lab2, color: P.ink, alpha: q3 > 0 ? 1 : 0.3 });
        const q4 = ease((t - 6.4) / 0.8);
        if (q4 > 0) {
          T(ctx, "a escada é, em média,", PX, 210, { font: "600 22px " + SANS, color: P.ink, alpha: q4 });
          T(ctx, "o sinal atrasado de Ts/2", PX, 238, { font: "600 22px " + SANS, color: P.ink, alpha: q4 });
          T(ctx, "fase extra: −ω·Ts/2", PX, 300, { font: F.monoB, color: P.al, alpha: q4 });
          T(ctx, `em ωc = ${fmt(wc, 1)} rad/s:`, PX, 356, { font: F.lab2, color: P.muted, alpha: q4 });
          T(ctx, `Ts = 0,1 s → −${fmt(g(0.1), 0)}°`, PX, 392, { font: F.mono, color: P.ink, alpha: q4 });
          T(ctx, `Ts = 0,3 s → −${fmt(g(0.3), 0)}°`, PX, 426, { font: F.mono, color: P.ink, alpha: q4 });
          T(ctx, `Ts = 0,8 s → −${fmt(g(0.8), 0)}°`, PX, 460, { font: F.mono, color: P.al, alpha: q4 });
          T(ctx, "sai da margem de fase", PX, 500, { font: F.lab2, color: P.muted, alpha: q4 });
        }
      },
    };
  });

  // =====================================================================
  // 4. mapa-sz: z = e^{sTs}
  // =====================================================================
  register("mapa-sz", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const PI = Math.PI, hS = H - 110, kS = hS / 8.6;
    const Fs = frame({ x: 110, y: 40, w: 4.6 * kS, h: hS }, [-3.6, 1.0], [-1.2, 7.4]);
    const zx = Fs.box.x + Fs.box.w + 150, zS = Math.min(hS, 520);
    const Fz = frame({ x: zx, y: 40 + (hS - zS) / 2, w: zS, h: zS }, [-1.6, 1.6], [-1.6, 1.6]);
    const PX = zx + zS + 50;
    const cam = [
      { cor: P.ct, s: (p) => [lerp(-3.4, 0.5, p), 0], t: "eixo real: σ < 0 → 0 < z < 1", n: "s = 0 vai em z = 1" },
      { cor: P.hw, s: (p) => [0, PI * p], t: "eixo jω → círculo unitário", n: "ω = ωs/2 cai em z = −1" },
      { cor: P.ctrl, s: (p) => [-0.7, PI * p], t: "σ fixo → círculo de raio e^{σTs}", n: "mais à esquerda, menor o raio" },
      { cor: P.al, s: (p) => [-0.7, PI + PI * p], t: "acima de ωs/2: dá a volta", n: "cai onde já havia outro polo" },
    ];
    const SEG = 3.2;
    return {
      duration: SEG * cam.length + 0.5, hold: 4,
      draw(t) {
        // semiplano esquerdo ↔ disco
        ctx.save(); ctx.fillStyle = rgba(P.ctrl, 0.07);
        ctx.fillRect(Fs.box.x, Fs.box.y, Fs.x(0) - Fs.box.x, Fs.box.h); ctx.restore();
        const b = Fs.box;
        seg(ctx, b.x, Fs.y(0), b.x + b.w, Fs.y(0), { color: P.grid, width: 1 });
        seg(ctx, Fs.x(0), b.y, Fs.x(0), b.y + b.h, { color: P.ink, width: 2 });
        [[PI, "ωs/2 = π/Ts"], [2 * PI, "ωs"]].forEach(([w, l]) => {
          seg(ctx, b.x, Fs.y(w), b.x + b.w, Fs.y(w), { color: P.al, width: 1.5, dash: [8, 6] });
          T(ctx, l, b.x + 8, Fs.y(w) - 8, { font: "18px " + MONO, color: P.al });
        });
        T(ctx, "plano s", b.x, b.y - 12, { font: F.tit, color: P.ct });
        T(ctx, "σ", b.x + b.w - 4, Fs.y(0) + 10, { font: F.ital, color: P.muted, align: "right", baseline: "top" });
        T(ctx, "jω", Fs.x(0) + 8, b.y + 6, { font: F.ital, color: P.muted, baseline: "top" });
        T(ctx, "estável", b.x + 10, b.y + b.h - 14, { font: F.lab2, color: P.ctrl });
        planoZ(ctx, Fz, P, { fill: rgba(P.ctrl, 0.07) });
        T(ctx, "plano z", Fz.box.x, Fz.box.y - 12, { font: F.tit, color: P.dt });
        T(ctx, "z = e^(s·Ts)", (b.x + b.w + Fz.box.x) / 2 + 10, H / 2 + 70, { font: F.monoB, color: P.ink, align: "center" });
        seg(ctx, b.x + b.w + 40, H / 2 + 90, Fz.box.x - 20, H / 2 + 90, { color: P.ink, width: 2.5, arrow: true });
        cam.forEach((c, i) => {
          const p = clamp((t - i * SEG) / (SEG * 0.8), 0, 1);
          if (p <= 0) return;
          const cur = t < (i + 1) * SEG || i === cam.length - 1;
          const N = 120, ss = [], zs = [];
          for (let j = 0; j <= N * p; j++) {
            const [sg, w] = c.s(j / N), r = Math.exp(sg);
            ss.push([sg, w]); zs.push([r * Math.cos(w), r * Math.sin(w)]);
          }
          if (ss.length < 2) return;
          const al = cur ? 1 : 0.45;
          trace(ctx, Fs, ss.map((v) => v[0]), ss.map((v) => v[1]), { color: c.cor, width: 4, alpha: al });
          trace(ctx, Fz, zs.map((v) => v[0]), zs.map((v) => v[1]), { color: c.cor, width: i === 3 ? 6 : 4, alpha: al, dash: i === 3 ? [10, 8] : [] });
          const S = ss[ss.length - 1], Z = zs[zs.length - 1];
          if (cur) { cross(ctx, Fs.x(S[0]), Fs.y(S[1]), c.cor); cross(ctx, Fz.x(Z[0]), Fz.y(Z[1]), c.cor); }
          const py = 80 + i * 118;
          ctx.save(); ctx.globalAlpha = cur ? 1 : 0.6; ctx.fillStyle = c.cor; ctx.fillRect(PX, py - 14, 8, 64); ctx.restore();
          T(ctx, c.t, PX + 20, py, { font: (cur ? "600 " : "500 ") + "20px " + SANS, color: cur ? P.ink : P.muted });
          T(ctx, c.n, PX + 20, py + 34, { font: "18px " + SANS, color: P.muted });
        });
      },
    };
  });

  // =====================================================================
  // 5. polos-z: posição do polo × sequência
  // =====================================================================
  register("polos-z", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const zS = Math.min(H - 150, 480);
    const Fz = frame({ x: 90, y: 50, w: zS, h: zS }, [-1.5, 1.5], [-1.5, 1.5]);
    const Fk = frame({ x: zS + 230, y: 50, w: W - zS - 290, h: zS }, [-0.5, 20.5], [-2.2, 2.2]);
    const pol = (r, deg) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)];
    const casos = [
      { p: pol(0.5, 0), t: "z = 0,5: decai rápido", al: false },
      { p: pol(0.85, 0), t: "z = 0,85: decai devagar (perto de 1 = lento)", al: false },
      { p: pol(1, 0), t: "z = 1: não decai — integrador", al: false },
      { p: pol(1.06, 0), t: "z = 1,06: fora do círculo — cresce", al: true },
      { p: pol(0.7, 180), t: "z = −0,7: troca de sinal a cada amostra", al: false },
      { p: pol(0.85, 45), t: "0,85∠45°: oscila e decai (8 amostras por ciclo)", al: false },
      { p: pol(1.04, 45), t: "1,04∠45°: oscila e cresce — instável", al: true },
    ];
    const SEG = 2.6, MOV = 0.7;
    return {
      duration: SEG * casos.length, hold: 3,
      draw(t) {
        const i = Math.min(casos.length - 1, Math.floor(t / SEG)), s = ease(clamp((t - i * SEG) / MOV, 0, 1));
        const a = casos[Math.max(0, i - 1)].p, b = casos[i].p;
        const p = i === 0 ? b : [lerp(a[0], b[0], s), lerp(a[1], b[1], s)];
        const c = casos[i], cor = c.al && s > 0.95 ? P.al : P.dt;
        planoZ(ctx, Fz, P, { fill: rgba(P.ctrl, 0.07) });
        T(ctx, "plano z", Fz.box.x, Fz.box.y - 14, { font: F.tit, color: P.dt });
        cross(ctx, Fz.x(p[0]), Fz.y(p[1]), cor, 13, 5);
        if (Math.abs(p[1]) > 1e-3) cross(ctx, Fz.x(p[0]), Fz.y(-p[1]), cor, 13, 5);
        const r = Math.hypot(p[0], p[1]), th = Math.atan2(p[1], p[0]);
        T(ctx, `|z| = ${fmt(r, 2)}`, Fz.box.x, Fz.box.y + Fz.box.h + 40, { font: F.monoB, color: r > 1.001 ? P.al : P.ink });
        // sequência y[k] = Re(p^k)
        axes(ctx, Fk, P, { yticks: [-2, -1, 0, 1, 2], xticks: [0, 5, 10, 15, 20], xlabel: "k", zero: 0 });
        T(ctx, "resposta natural: y[k] = zᵏ", Fk.box.x, Fk.box.y - 14, { font: F.tit, color: P.ink });
        const ks = [], ys = [];
        for (let k = 0; k <= 20; k++) { ks.push(k); ys.push(Math.pow(r, k) * Math.cos(th * k)); }
        stems(ctx, Fk, ks, ys, { color: cor, r: 7 });
        T(ctx, c.t, Fk.box.x, Fk.box.y + Fk.box.h + 66, { font: "600 24px " + SANS, color: c.al ? P.al : P.ink, alpha: s });
        T(ctx, `${i + 1}/${casos.length}`, Fk.box.x + Fk.box.w, Fk.box.y + Fk.box.h + 66, { font: F.small, color: P.muted, align: "right" });
      },
    };
  });

  // =====================================================================
  // 6. metodos: Euler para frente / para trás / Tustin
  // =====================================================================
  register("metodos", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const zS = H - 90;
    const Fz = frame({ x: 90, y: 40, w: zS * (3.6 / 3.4), h: zS }, [-1.5, 2.1], [-1.7, 1.7]);
    const PX = Fz.box.x + Fz.box.w + 70;
    const M = D.numeros.mapas;
    const met = [
      { k: "exato", nome: "Exato (ZOH)", f: "z = e^(s·Ts)", reg: "disco", cor: P.ct, nota: "o semiplano esquerdo vira o disco" },
      { k: "frente", nome: "Euler para frente", f: "s ← (z − 1)/Ts", reg: "semi", cor: P.al, nota: "vira Re z < 1: sobra região fora do disco" },
      { k: "tras", nome: "Euler para trás", f: "s ← (z − 1)/(z·Ts)", reg: "peq", cor: P.hw, nota: "vira um disco menor: estável → estável" },
      { k: "tustin", nome: "Tustin (bilinear)", f: "s ← (2/Ts)·(z − 1)/(z + 1)", reg: "disco", cor: P.ctrl, nota: "vira exatamente o disco unitário" },
    ];
    const SEG = 3.6;
    return {
      duration: SEG * met.length + 0.6, hold: 4,
      draw(t) {
        const i = Math.min(met.length - 1, Math.floor(t / SEG)), m = met[i], q = ease((t - i * SEG) / 0.8);
        const b = Fz.box, ox = Fz.x(0), oy = Fz.y(0), R = Fz.x(1) - Fz.x(0);
        ctx.save(); ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.clip();
        ctx.globalAlpha = q;
        ctx.fillStyle = rgba(m.cor, 0.13);
        if (m.reg === "disco") { ctx.beginPath(); ctx.arc(ox, oy, R, 0, 2 * Math.PI); ctx.fill(); }
        if (m.reg === "peq") { ctx.beginPath(); ctx.arc(Fz.x(0.5), oy, R / 2, 0, 2 * Math.PI); ctx.fill(); ctx.strokeStyle = m.cor; ctx.lineWidth = 3; ctx.stroke(); }
        if (m.reg === "semi") {
          ctx.fillRect(b.x, b.y, Fz.x(1) - b.x, b.h);
          // parte fora do disco: hachurada (estável em s, instável em z)
          ctx.save(); ctx.beginPath(); ctx.rect(b.x, b.y, Fz.x(1) - b.x, b.h); ctx.arc(ox, oy, R, 0, 2 * Math.PI, true); ctx.clip("evenodd");
          hatch(ctx, b.x, b.y, Fz.x(1) - b.x, b.h, P.al, 0.4); ctx.restore();
          seg(ctx, Fz.x(1), b.y, Fz.x(1), b.y + b.h, { color: m.cor, width: 3 });
        }
        ctx.restore();
        planoZ(ctx, Fz, P, {});
        // polos de teste: os já vistos ficam
        met.forEach((mm, j) => {
          if (j > i) return;
          const z = M[mm.k], al = j === i ? q : 0.5;
          cross(ctx, Fz.x(z[0]), Fz.y(z[1]), mm.cor, 12, 4.5);
          cross(ctx, Fz.x(z[0]), Fz.y(-z[1]), mm.cor, 12, 4.5);
          if (j === i) T(ctx, `|z| = ${fmt(z[2], 2)}`, Fz.x(z[0]) + 18, Fz.y(z[1]) - 16, { font: F.mono, color: mm.cor, alpha: al });
        });
        T(ctx, "polo de teste: s = −2 ± 4j,  Ts = 0,25 s", PX, 60, { font: F.lab2, color: P.muted });
        met.forEach((mm, j) => {
          const py = 120 + j * 116, on = j === i, vis = j <= i;
          ctx.save(); ctx.globalAlpha = on ? 1 : vis ? 0.55 : 0.2; ctx.fillStyle = mm.cor; ctx.fillRect(PX, py - 18, 8, 84); ctx.restore();
          T(ctx, mm.nome, PX + 22, py, { font: on ? F.tit : "600 24px " + COND, color: vis ? P.ink : P.muted, alpha: on ? 1 : vis ? 0.7 : 0.3 });
          T(ctx, mm.f, PX + 22, py + 34, { font: "20px " + MONO, color: mm.cor, alpha: on ? 1 : vis ? 0.7 : 0.3 });
          if (on) T(ctx, mm.nota, PX + 22, py + 64, { font: "19px " + SANS, color: P.ink, alpha: q });
        });
      },
    };
  });

  // =====================================================================
  // 7. ts-efeito: o mesmo PID com Ts crescente (dados do Python)
  // =====================================================================
  register("ts-efeito", ({ canvas, ctx, W, H, data }) => {
    const P = pal(canvas);
    const V = D.varre, C = D.continuo, manual = data.mode === "manual";
    const LW = W - 360;
    const Fy = frame({ x: 80, y: 40, w: LW - 100, h: H * 0.48 }, [0, 6], [0, 2.0]);
    const Fu = frame({ x: 80, y: 40 + H * 0.48 + 70, w: LW - 100, h: H * 0.27 }, [0, 6], [-4, 9]);
    const idx = (ts) => V.reduce((bi, v, i) => (Math.abs(v.Ts - ts) < Math.abs(V[bi].Ts - ts) ? i : bi), 0);
    const seq = [0.02, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map(idx), SEG = 2.3;
    const PX = LW + 20;
    // dispersão sobressinal × Ts
    const Fd = frame({ x: PX + 40, y: H - 230, w: W - PX - 70, h: 150 }, [0, 1], [0, 120]);
    function painel(v, vistos, q) {
      T(ctx, "período de amostragem", PX, 52, { font: F.lab2, color: P.muted });
      T(ctx, `Ts = ${fmt(v.Ts, 2)} s`, PX, 122, { font: F.big, color: P.hw });
      T(ctx, `${fmt(D.numeros.tr_c / v.Ts, 1)} amostras no t. de subida`, PX, 158, { font: F.lab2, color: P.muted });
      T(ctx, "sobressinal", PX, 214, { font: F.lab2, color: P.muted });
      T(ctx, v.estavel ? `${fmt(v.sob, 1)} %` : "instável", PX, 282, { font: F.big, color: v.estavel ? (v.sob > 30 ? P.dt : P.pl) : P.al, alpha: q });
      axes(ctx, Fd, P, { yticks: [0, 50, 100], yd: 0, xticks: [0, 0.5, 1], xd: 1, xlabel: "Ts (s)" });
      T(ctx, "sobressinal (%) × Ts", Fd.box.x, Fd.box.y - 14, { font: "18px " + SANS, color: P.muted });
      vistos.forEach((j) => {
        const w = V[j];
        disc(ctx, Fd.x(w.Ts), Fd.y(Math.min(w.sob, 118)), w === v ? 8 : 5, w.estavel ? (w === v ? P.hw : P.axis) : P.al);
      });
    }
    function quadro(v, q, fantasmas) {
      axes(ctx, Fy, P, { yticks: [0, 0.5, 1, 1.5, 2], xticks: [0, 1, 2, 3, 4, 5, 6], ylabel: "saída y(t)" });
      axes(ctx, Fu, P, { yticks: [-4, 0, 4, 8], yd: 0, xticks: [0, 1, 2, 3, 4, 5, 6], xlabel: "t (s)", ylabel: "controle u (escada do D/A)", zero: 0 });
      seg(ctx, Fy.box.x, Fy.y(1), Fy.box.x + Fy.box.w, Fy.y(1), { color: P.muted, width: 1.5, dash: [6, 6] });
      trace(ctx, Fy, C.t, C.y, { color: P.ct, width: 2.5, alpha: 0.55, dash: [10, 6] });
      fantasmas.forEach((j) => trace(ctx, Fy, V[j].t, V[j].y, { color: P.axis, width: 1.5, alpha: 0.35 }));
      const n = Math.max(2, Math.ceil(q * v.t.length));
      trace(ctx, Fy, v.t, v.y, { color: v.estavel ? P.pl : P.al, width: 4, n });
      const nk = Math.max(2, Math.ceil(q * v.kt.length));
      trace(ctx, Fu, v.kt, v.ku, { color: P.hw, width: 3, stairs: true, n: nk, extend: q >= 1 ? 6 : null });
      T(ctx, "- - PID contínuo", Fy.box.x + Fy.box.w, Fy.box.y + 4, { font: "18px " + SANS, color: P.ct, align: "right" });
      T(ctx, "— PID digital", Fy.box.x + Fy.box.w, Fy.box.y + 30, { font: "18px " + SANS, color: P.pl, align: "right" });
    }
    if (manual) {
      return {
        duration: 0.5, hold: 3,
        draw() {
          const j = idx(parseFloat(data.ts || "0.1"));
          quadro(V[j], 1, []);
          painel(V[j], V.map((_, i) => i), 1);
        },
      };
    }
    return {
      duration: SEG * seq.length, hold: 4,
      draw(t) {
        const i = Math.min(seq.length - 1, Math.floor(t / SEG)), q = ease(clamp((t - i * SEG) / (SEG * 0.6), 0, 1));
        const v = V[seq[i]];
        quadro(v, q, seq.slice(Math.max(0, i - 2), i));
        painel(v, seq.slice(0, i + 1), q);
      },
    };
  }, { ts: { label: "Ts", min: 0.02, max: 1.0, step: 0.02, value: 0.1, digits: 2, unit: "s" } });

  // =====================================================================
  // 8. windup
  // =====================================================================
  register("windup", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const Wd = D.windup, LW = W - 360;
    const Fy = frame({ x: 80, y: 40, w: LW - 100, h: H * 0.42 }, [0, 8], [0, 1.4]);
    const Fu = frame({ x: 80, y: 40 + H * 0.42 + 76, w: LW - 100, h: H * 0.33 }, [0, 8], [-1, 6]);
    const SEG = 5.2;
    return {
      duration: SEG * 2 + 0.6, hold: 4,
      draw(t) {
        const f = t < SEG ? 0 : 1, q = ease(clamp((t - f * SEG) / (SEG * 0.75), 0, 1));
        axes(ctx, Fy, P, { yticks: [0, 0.5, 1], xticks: [0, 2, 4, 6, 8], ylabel: "saída y" });
        axes(ctx, Fu, P, { yticks: [0, 2, 4, 6], yd: 0, xticks: [0, 2, 4, 6, 8], xlabel: "t (s)", ylabel: "controle", zero: 0 });
        seg(ctx, Fy.box.x, Fy.y(1), Fy.box.x + Fy.box.w, Fy.y(1), { color: P.muted, width: 1.5, dash: [6, 6] });
        hatch(ctx, Fu.box.x, Fu.box.y, Fu.box.w, Fu.y(Wd.umax) - Fu.box.y, P.al, 0.25);
        seg(ctx, Fu.box.x, Fu.y(Wd.umax), Fu.box.x + Fu.box.w, Fu.y(Wd.umax), { color: P.al, width: 2.5 });
        T(ctx, `u máx = ${fmt(Wd.umax, 1)}`, Fu.box.x + Fu.box.w - 6, Fu.y(Wd.umax) + 22, { font: F.lab2, color: P.al, align: "right" });
        const desenha = (S, q, al, ycor, dash) => {
          trace(ctx, Fy, S.t, S.y, { color: ycor, width: 4, n: Math.max(2, Math.ceil(q * S.t.length)), alpha: al, dash });
          const nk = Math.max(2, Math.ceil(q * S.kt.length));
          trace(ctx, Fu, S.kt, S.kudes, { color: P.al, width: 2.5, dash: [8, 6], stairs: true, n: nk, alpha: al * 0.9 });
          trace(ctx, Fu, S.kt, S.ku, { color: P.hw, width: 3.5, stairs: true, n: nk, alpha: al });
        };
        if (f === 0) desenha(Wd.sem, q, 1, P.al, []);
        else { desenha(Wd.sem, 1, 0.25, P.al, []); desenha(Wd.com, q, 1, P.ctrl, []); }
        const PX = LW + 20;
        T(ctx, f === 0 ? "sem anti-windup" : "com anti-windup", PX, 70, { font: F.tit, color: f === 0 ? P.al : P.ctrl });
        T(ctx, "sobressinal", PX, 116, { font: F.lab2, color: P.muted });
        T(ctx, `${fmt(Math.max(0, (f === 0 ? Wd.sem : Wd.com).sob), 1)} %`, PX, 184, { font: F.big, color: f === 0 ? P.al : P.ctrl, alpha: q });
        T(ctx, "- - u que o PID pede", PX, 240, { font: F.lab2, color: P.al });
        T(ctx, "— u que o atuador entrega", PX, 272, { font: F.lab2, color: P.hw });
        const linhas = f === 0
          ? ["o integrador continua", "somando enquanto u está", "no teto: “dá corda”", "e depois tem que", "descarregar → passa do alvo"]
          : ["integração condicional:", "com u saturado, a integral", "para de somar", "", "mesmo PID, uma linha a mais"];
        linhas.forEach((l, j) => T(ctx, l, PX, 330 + j * 30, { font: "20px " + SANS, color: P.ink, alpha: q }));
      },
    };
  });

  // =====================================================================
  // 9. quantizacao
  // =====================================================================
  register("quantizacao", ({ canvas, ctx, W, H }) => {
    const P = pal(canvas);
    const x = (t) => 0.5 + 0.38 * Math.sin(2 * Math.PI * t / 2.6) + 0.07 * Math.sin(2 * Math.PI * 1.7 * t);
    const LW = W - 360;
    const Fx = frame({ x: 80, y: 40, w: LW - 100, h: H * 0.5 }, [0, 4], [0, 1]);
    const Fe = frame({ x: 80, y: 40 + H * 0.5 + 70, w: LW - 100, h: H * 0.25 }, [0, 4], [-0.2, 0.2]);
    const bits = [2, 3, 4, 6, 8], SEG = 2.4;
    return {
      duration: SEG * bits.length, hold: 4,
      draw(t) {
        const i = Math.min(bits.length - 1, Math.floor(t / SEG)), n = bits[i], L = Math.pow(2, n), q = 1 / (L - 1);
        const Q = (v) => Math.round(v / q) * q;
        axes(ctx, Fx, P, { yticks: [0, 0.5, 1], xticks: [0, 1, 2, 3, 4], ylabel: "sinal (fração da faixa do A/D)" });
        axes(ctx, Fe, P, { yticks: [-0.2, 0, 0.2], xticks: [0, 1, 2, 3, 4], xlabel: "t (s)", ylabel: "erro de quantização", zero: 0 });
        if (n <= 4) for (let l = 0; l < L; l++) seg(ctx, Fx.box.x, Fx.y(l * q), Fx.box.x + Fx.box.w, Fx.y(l * q), { color: P.hw, width: 1, alpha: 0.25 });
        curve(ctx, Fx, x, 0, 4, { color: P.ct, width: 2.5, alpha: 0.7, N: 800 });
        curve(ctx, Fx, (t2) => Q(x(t2)), 0, 4, { color: P.dt, width: 3.5, N: 1600 });
        ctx.save(); ctx.fillStyle = rgba(P.al, 0.1);
        ctx.fillRect(Fe.box.x, Fe.y(q / 2), Fe.box.w, Fe.y(-q / 2) - Fe.y(q / 2)); ctx.restore();
        curve(ctx, Fe, (t2) => Q(x(t2)) - x(t2), 0, 4, { color: P.al, width: 2, N: 1600 });
        const PX = LW + 20;
        T(ctx, "resolução do A/D", PX, 60, { font: F.lab2, color: P.muted });
        T(ctx, `${n} bits`, PX, 128, { font: F.big, color: P.dt });
        T(ctx, `2^${n} = ${L} níveis`, PX, 170, { font: F.mono, color: P.ink });
        T(ctx, `passo q = 1/${L - 1} da faixa`, PX, 204, { font: F.mono, color: P.ink });
        T(ctx, "erro sempre entre ±q/2", PX, 248, { font: F.lab2, color: P.al });
        T(ctx, "a quantização é um ruído", PX, 300, { font: "20px " + SANS, color: P.ink });
        T(ctx, "somado à medida", PX, 328, { font: "20px " + SANS, color: P.ink });
        T(ctx, "ADC de 12 bits em 3,3 V:", PX, H - 110, { font: F.lab2, color: P.muted });
        T(ctx, "q = 3,3/4095 ≈ 0,8 mV", PX, H - 76, { font: F.mono, color: P.hw });
      },
    };
  });

  // ----- botão "↻ repetir" ---------------------------------------------
  function botoes() {
    document.querySelectorAll(".anim-plus canvas[data-nova-anim]").forEach((cv) => {
      const host = cv.parentElement;
      if (host.querySelector(".dg-replay")) return;
      const b = document.createElement("button");
      b.type = "button"; b.className = "dg-replay"; b.textContent = "↻ repetir";
      b.addEventListener("click", (e) => { e.stopPropagation(); cv.dispatchEvent(new CustomEvent("nova:restart")); });
      host.appendChild(b);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", botoes);
  else botoes();
})();
