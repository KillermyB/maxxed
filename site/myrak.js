/* Le logo Myrak du pied de page vit comme sur myrak.ch. Partagé par l’accueil et la page Nouveautés, qui donnent leurs outils. */
export function signature({ $, $$, still, fine, clamp, act, once, play }) {
  const link = $(".myrak"), mark = $("svg", link), dot = $(".point", mark);
  const glyphs = $$("path", mark).filter((p) => p !== dot).map((el) => ({ el, b: el.getBBox(), lift: 0, tilt: 0 })).sort((a, b) => a.b.x - b.b.x);
  const o = dot.getBBox(), home = { x: o.x + o.width / 2, y: o.y + o.height / 2 }, r = o.width / 2, lag = { x: 0, y: 0, s: 1 };
  let at = null, hopping = false;
  if (still) link.classList.add("la");
  else {
    /* Au survol : une vague, puis chaque lettre se penche vers le pointeur et le point le suit avec un peu de retard. */
    const lean = (now, dt) => {
      const e = 1 - Math.exp(-dt * 10.5), f = 1 - Math.exp(-dt * 8);
      let busy = false;
      const ease = (s, k, to, by) => { s[k] += (to - s[k]) * by; if (Math.abs(to - s[k]) > 0.01) busy = true; else s[k] = to; };
      for (const g of glyphs) {
        const d = at ? (at.x - g.b.x - g.b.width / 2) / 286 : 0, pull = at ? Math.exp(-((d / 0.11) ** 2)) : 0;
        ease(g, "lift", pull * 11, e); ease(g, "tilt", clamp(d * 9, -1, 1) * pull * 7, e);
        g.el.style.translate = `0 ${(-g.lift).toFixed(2)}px`; g.el.style.rotate = `${g.tilt.toFixed(2)}deg`;
      }
      if (!hopping) {
        const near = at ? Math.exp(-((Math.hypot(at.x - home.x, at.y - home.y) / 40) ** 2)) : 0;
        ease(lag, "x", at ? clamp((at.x - home.x) * 0.05, -7, 5) : 0, f); ease(lag, "y", at ? clamp((at.y - home.y) * 0.12, -9, 3) : 0, f); ease(lag, "s", 1 + near * 0.08, f);
        dot.style.translate = `${lag.x.toFixed(2)}px ${lag.y.toFixed(2)}px`; dot.style.scale = lag.s.toFixed(3);
      }
      return busy;
    };
    const wave = () => glyphs.forEach((g, i) => g.el.animate([
      { transform: "translateY(0) scale(1, 1)" }, { transform: "translateY(-12px) scale(.94, 1.08)", offset: 0.38 },
      { transform: "translateY(1px) scale(1.06, .92)", offset: 0.7 }, { transform: "translateY(0) scale(1, 1)" },
    ], { duration: 620, delay: i * 70, easing: "cubic-bezier(.3, .7, .4, 1)" }));
    /* Le point saute de lettre en lettre, k a r y m, puis revient d'un grand bond à sa place. */
    const hop = () => {
      if (hopping) return;
      hopping = true;
      lag.x = lag.y = 0; lag.s = 1; dot.style.translate = dot.style.scale = "";
      const stops = [{ x: 0, y: 0 }, ...[...glyphs].reverse().map((g) => ({ x: g.b.x + g.b.width / 2 - home.x, y: g.b.y - r - home.y, ms: 340, lift: 14, g })), { x: 0, y: 0, ms: 760, lift: 30 }];
      const total = stops.reduce((s, p) => s + (p.ms || 0), 0), xs = [], ys = [];
      let t = 0;
      stops.slice(1).forEach((to, i) => {
        const was = stops[i], a = t / total, b = (t + to.ms) / total;
        t += to.ms;
        xs.push({ offset: a, transform: `translateX(${was.x.toFixed(2)}px)` });
        ys.push({ offset: a, transform: `translateY(${was.y.toFixed(2)}px)`, easing: "cubic-bezier(.25, .6, .45, 1)" }, { offset: (a + b) / 2, transform: `translateY(${(Math.min(was.y, to.y) - to.lift).toFixed(2)}px)`, easing: "cubic-bezier(.55, 0, .75, .4)" });
        setTimeout(play, t - 8, "hop", i, !to.g);
        if (to.g) to.g.el.animate([{ transform: "scale(1, 1)" }, { transform: "scale(1.05, .9)", offset: 0.3 }, { transform: "scale(1, 1)" }], { duration: 320, delay: t - 10, easing: "cubic-bezier(.3, .7, .4, 1)" });
      });
      xs.push({ offset: 1, transform: "translateX(0px)" }); ys.push({ offset: 1, transform: "translateY(0px)" });
      dot.animate(xs, { duration: total });
      dot.animate(ys, { duration: total, composite: "add" }).finished.catch(() => {}).then(() => {
        dot.animate([{ transform: "scale(1.25, .75)" }, { transform: "scale(.94, 1.06)", offset: 0.45 }, { transform: "scale(1, 1)" }], { duration: 300, easing: "ease-out" });
        hopping = false; act(lean);
      });
    };
    const units = (e) => { const b = mark.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * 286, y: ((e.clientY - b.top) / b.height) * 87 }; };
    if (fine) {
      link.addEventListener("pointerenter", (e) => { at = units(e); wave(); if (!hopping) play("wave"); setTimeout(hop, 480); act(lean); });
      link.addEventListener("pointermove", (e) => { at = units(e); act(lean); }, { passive: true });
      link.addEventListener("pointerleave", () => { at = null; act(lean); });
    }
    link.addEventListener("focus", () => { if (link.matches(":focus-visible")) hop(); });
    /* À l'arrivée : les lettres montent une à une, le point tombe en dernier, puis fait son tour. */
    once(link, () => {
      link.classList.add("la"); play("rise");
      const rise = { duration: 900, easing: "cubic-bezier(.34, 1.4, .64, 1)", fill: "backwards" };
      mark.animate([{ clipPath: "inset(-60% -10% 0 -10%)" }, { clipPath: "inset(-60% -10% 0 -10%)" }], { duration: 1300 });
      glyphs.forEach((g, i) => g.el.animate([{ translate: "0 150%" }, { translate: "0 0" }], { ...rise, delay: i * 90 }));
      dot.animate([{ translate: "0 -240%", opacity: 0 }, { opacity: 1, offset: 0.2 }, { translate: "0 0", opacity: 1 }], { duration: 700, delay: 620, easing: "cubic-bezier(.3, 1.7, .55, 1)", fill: "backwards" });
      setTimeout(hop, 1700);
    }, 0.6);
  }
}
