/* =====================================================================
   Animações em canvas para correção do fator de potência (base: nova-anim.js).

     "fasores-correcao"  fasores de corrente: carga I_L (atrasada de θ1),
                         capacitor I_C (+90°) e fonte I_s = I_L + I_C.
                         Parâmetro ao vivo: c (μF). Dados: p (W), v (V
                         eficaz), f (Hz), fp1, cmax (μF)
     "fp-retorno"        retorno decrescente: fração do banco necessário
                         Qc(fp2)/Qc(1) e corrente I2/I1 em função do fp
                         desejado. Parâmetros ao vivo: fp1, fp2

   Uso:
     ::: {style="height: 640px"}
     <canvas class="nova-canvas" data-nova-anim="fasores-correcao" data-controls="c"></canvas>
     :::
     <script src="anims/nova-anim.js"></script>
     <script src="anims/correcao.js"></script>
   ===================================================================== */
(function () {
  "use strict";
  const { C, FONT, fmt, ease, clamp, text, frame, axes, line, dot, seg, legend, register } = NovaAnim;
  const MATH = (px) => `italic ${px}px "Source Serif 4", Georgia, serif`;
  const NUM = (px, w = 600) => `${w} ${px}px "Inter", sans-serif`;
  const deg = Math.PI / 180;

  // seta (linha + ponta preenchida)
  function vec(ctx, x0, y0, x1, y1, color, o = {}) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 2) return;
    const a = Math.atan2(y1 - y0, x1 - x0), L = Math.min(o.head || 18, len * 0.6);
    ctx.save();
    ctx.globalAlpha = o.alpha == null ? 1 : o.alpha;
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = o.width || 4; ctx.lineCap = "round";
    ctx.setLineDash(o.dash || []);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - Math.cos(a) * L * 0.6, y1 - Math.sin(a) * L * 0.6); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - L * Math.cos(a - 0.38), y1 - L * Math.sin(a - 0.38));
    ctx.lineTo(x1 - L * Math.cos(a + 0.38), y1 - L * Math.sin(a + 0.38));
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // -------------------------------------------------------------------
  register("fasores-correcao", ({ ctx, W, H, data }) => {
    const P = parseFloat(data.p || "10000"), V = parseFloat(data.v || "220"), f = parseFloat(data.f || "60");
    const fp1 = parseFloat(data.fp1 || "0.7"), Cuf = parseFloat(data.c || "379");
    const Cmax = parseFloat(data.cmax || "800");
    const w = 2 * Math.PI * f, th1 = Math.acos(fp1);
    const IL = P / (V * fp1), ILp = IL * fp1, ILq = IL * Math.sin(th1);   // ILq: parcela atrasada
    const IC = w * Cuf * 1e-6 * V, ICmax = w * Cmax * 1e-6 * V;
    const Isq = IC - ILq, Is = Math.hypot(ILp, Isq);                       // Isq > 0: adiantada
    const fp2 = ILp / Is;
    const Cunit = (ILq / (w * V)) * 1e6;

    // fasores em escala única (ângulos verdadeiros), eixo real = V
    const box = { x: 70, y: 40, w: W * 0.56 - 70, h: H - 90 };
    const xr = [-0.08 * ILp, ILp * 1.32], yr = [-ILq * 1.12, Math.max(ICmax - ILq, 0.25 * ILq) * 1.1];
    const s = Math.min(box.w / (xr[1] - xr[0]), box.h / (yr[1] - yr[0]));
    const ox = box.x - xr[0] * s, oy = box.y + yr[1] * s;
    const X = (u) => ox + u * s, Y = (u) => oy - u * s;

    return {
      duration: 5, hold: 6,
      draw(t) {
        const aV = ease(t / 0.8), aL = ease((t - 0.8) / 1.0), aC = ease((t - 2) / 1.4), aS = ease((t - 3.6) / 1.0);
        // eixos
        seg(ctx, box.x, oy, box.x + box.w, oy, { color: C.rule, width: 1.5 });
        seg(ctx, ox, box.y, ox, box.y + box.h, { color: C.rule, width: 1.5 });
        // V (referência; comprimento só ilustrativo)
        vec(ctx, ox, oy, ox + (box.x + box.w - 20 - ox) * aV, oy, C.a, { width: 4, alpha: 0.85 });
        text(ctx, "V (referência)", box.x + box.w - 20, oy - 16, { font: MATH(26), color: C.a, align: "right", alpha: aV });
        // I_L
        if (aL > 0) {
          vec(ctx, ox, oy, X(ILp * aL), Y(-ILq * aL), C.b, { width: 5 });
          text(ctx, "I_L", X(ILp * 0.5) - 18, Y(-ILq * 0.5) + 30, { font: MATH(30), color: C.b, align: "right", alpha: aL });
          // ângulo θ1
          ctx.save(); ctx.globalAlpha = aL; ctx.strokeStyle = C.b; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(ox, oy, 70, 0, th1); ctx.stroke(); ctx.restore();
          text(ctx, "θ₁", ox + 86 * Math.cos(th1 / 2), oy + 86 * Math.sin(th1 / 2), { font: MATH(24), color: C.b, baseline: "middle", alpha: aL });
        }
        // I_C a partir da ponta de I_L (soma vetorial)
        if (aC > 0) {
          const q = -ILq + IC * aC;
          vec(ctx, X(ILp), Y(-ILq), X(ILp), Y(q), C.e, { width: 5 });
          text(ctx, "I_C", X(ILp) + 18, Y((q - ILq) / 2), { font: MATH(30), color: C.e, baseline: "middle", alpha: aC });
        }
        // I_s
        if (aS > 0) {
          vec(ctx, ox, oy, X(ILp), Y(Isq), C.navy, { width: 6, alpha: aS });
          const lx = X(ILp * 0.5), ly = Y(Isq * 0.5);
          text(ctx, "I_s", lx, ly + (Isq >= 0 ? -16 : 34), { font: MATH(32), color: C.navy, align: "center", alpha: aS });
          // linha tracejada do fp unitário
          seg(ctx, X(ILp), oy, X(ILp), oy, {});
        }

        // painel
        const x0 = W * 0.6, w2 = W - x0 - 20, c2 = x0 + w2;
        text(ctx, `P = ${fmt(P / 1000, 1)} kW   V = ${fmt(V, 0)} V   fp₁ = ${fmt(fp1, 2)}`, x0, 56, { font: FONT.sansM, color: C.grey });
        const row = (lab, val, y, color = C.ink, big = false) => {
          text(ctx, lab, x0, y, { font: MATH(28), color });
          text(ctx, val, c2, y, { font: NUM(big ? 32 : 28), color, align: "right" });
        };
        row("C", fmt(Cuf, 0) + " μF", 120, C.e, true);
        row("|I_L|  carga", fmt(IL, 1) + " A", 180, C.b);
        row("|I_C| = ωCV", fmt(IC, 1) + " A", 228, C.e);
        seg(ctx, x0, 256, c2, 256, { color: C.rule, width: 1.5 });
        row("|I_s|  fonte", fmt(Is, 1) + " A", 304, C.navy, true);
        row("fp na fonte", fmt(fp2, 3), 352, C.navy);
        const nat = Math.abs(Isq) < 0.01 * IL ? "unitário" : Isq < 0 ? "atrasado (indutivo)" : "adiantado (capacitivo)";
        text(ctx, nat, c2, 392, { font: FONT.ital, color: Isq > 0.01 * IL ? C.e : C.grey, align: "right" });

        // barras de corrente: carga × fonte
        const by = 440, bw = w2, bh = 26, imax = IL;
        ctx.save(); ctx.fillStyle = C.b; ctx.globalAlpha = 0.25; ctx.fillRect(x0, by, bw, bh); ctx.restore();
        ctx.save(); ctx.fillStyle = C.navy; ctx.globalAlpha = 0.85; ctx.fillRect(x0, by + 36, bw * clamp(Is / imax, 0, 1.2), bh); ctx.restore();
        text(ctx, "carga", x0 + 8, by + 19, { font: FONT.sans, color: C.ink });
        text(ctx, "fonte", x0 + 8, by + 55, { font: FONT.sans, color: "#fff" });
        text(ctx, `corrente da rede: ${fmt(100 * Is / IL, 0)} % da corrente da carga`, x0, by + 108, { font: FONT.sansM, color: C.grey });
        text(ctx, `fp unitário com C ≈ ${fmt(Cunit, 0)} μF`, x0, by + 146, { font: FONT.ital, color: C.muted });
      },
    };
  }, {
    c: { label: "C", min: 0, max: 800, step: 1, value: 379, digits: 0, unit: "μF" },
  });

  // -------------------------------------------------------------------
  register("fp-retorno", ({ ctx, W, H, data }) => {
    const fp1 = parseFloat(data.fp1 || "0.7");
    const fp2 = Math.max(fp1, parseFloat(data.fp2 || "0.95"));
    const tn = (fp) => Math.tan(Math.acos(fp));
    const qfrac = (fp) => (tn(fp1) - tn(fp)) / tn(fp1);     // fração do banco p/ fp unitário
    const ifrac = (fp) => fp1 / fp;                          // I2/I1 com o mesmo P
    const N = 300, xs = [], q = [], ii = [];
    for (let k = 0; k <= N; k++) {
      const x = fp1 + (1 - fp1) * (k / N);
      xs.push(x); q.push(100 * qfrac(x)); ii.push(100 * ifrac(Math.min(x, 1)));
    }
    const box = { x: 90, y: 60, w: W * 0.6 - 90, h: H - 140 };
    const F = frame(box, [fp1, 1], [0, 105]);
    const ticks = [];
    for (let x = Math.ceil(fp1 * 20) / 20; x <= 1.0001; x += 0.05) ticks.push(+x.toFixed(2));

    return {
      duration: 4, hold: 6,
      draw(t) {
        const n = Math.round(clamp(t / 3, 0, 1) * N) + 1;
        axes(ctx, F, { yticks: [0, 25, 50, 75, 100], yfmt: (u) => u + " %", xticks: ticks, xd: 2, xlabel: "fp desejado (fp₂)" });
        line(ctx, F, xs, q, { n, color: C.e, width: 3.6 });
        line(ctx, F, xs, ii, { n, color: C.navy, width: 3.6, dash: [12, 8] });
        legend(ctx, [
          { label: "banco necessário (% do banco p/ fp = 1)", color: C.e },
          { label: "corrente da rede (% da inicial)", color: C.navy, dash: [12, 8] },
        ], box.x + 10, 24);
        const a = ease((t - 3) / 0.8);
        if (a > 0) {
          seg(ctx, F.x(fp2), box.y, F.x(fp2), box.y + box.h, { color: C.muted, width: 2, dash: [6, 6], alpha: a });
          dot(ctx, F.x(fp2), F.y(100 * qfrac(fp2)), { color: C.e, r: 8, alpha: a });
          dot(ctx, F.x(fp2), F.y(100 * ifrac(fp2)), { color: C.navy, r: 8, alpha: a });
        }
        // painel
        const x0 = W * 0.65, w2 = W - x0 - 20, c2 = x0 + w2;
        text(ctx, `de fp₁ = ${fmt(fp1, 2)} até fp₂ = ${fmt(fp2, 2)}`, x0, 110, { font: FONT.sansB, color: C.navy });
        text(ctx, "banco", x0, 170, { font: MATH(28), color: C.e });
        text(ctx, fmt(100 * qfrac(fp2), 0) + " %", c2, 170, { font: NUM(30), color: C.e, align: "right" });
        text(ctx, "corrente", x0, 218, { font: MATH(28), color: C.navy });
        text(ctx, fmt(100 * ifrac(fp2), 0) + " %", c2, 218, { font: NUM(30), color: C.navy, align: "right" });
        text(ctx, "perdas R·I²", x0, 266, { font: MATH(28), color: C.grey });
        text(ctx, fmt(100 * ifrac(fp2) ** 2, 0) + " %", c2, 266, { font: NUM(30), color: C.grey, align: "right" });
        seg(ctx, x0, 300, c2, 300, { color: C.rule, width: 1.5 });
        if (fp2 < 0.999) {
          const dq = 100 * (1 - qfrac(fp2)), di = 100 * (ifrac(fp2) - ifrac(1));
          text(ctx, `ir de ${fmt(fp2, 2)} a 1,00 custa`, x0, 348, { font: FONT.sansM, color: C.grey });
          text(ctx, `+${fmt(dq, 0)} % de banco`, x0, 392, { font: NUM(28), color: C.e });
          text(ctx, `para −${fmt(di, 1)} p.p. de corrente`, x0, 432, { font: NUM(28), color: C.navy });
        } else {
          text(ctx, "fp unitário: banco completo", x0, 348, { font: FONT.ital, color: C.grey });
        }
      },
    };
  }, {
    fp1: { label: "fp₁", min: 0.5, max: 0.9, step: 0.01, value: 0.7, digits: 2 },
    fp2: { label: "fp₂", min: 0.8, max: 1, step: 0.01, value: 0.95, digits: 2 },
  });
})();
