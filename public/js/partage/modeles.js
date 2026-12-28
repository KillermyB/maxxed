// Les modèles : une mosaïque où chaque tuile a la taille de sa part. La première tient tout, puis les autres se font une place.
import * as f from '../format.js';
import { bell, out, seg, spring, mix } from './toile.js';
import { note } from './son.js';

/** Un arbre de coupes en deux, décidé sur les parts finales : les tuiles grandissent ensuite sans jamais changer de place. */
export function tree(items, w, h) {
  if (items.length < 2) return items[0];
  const all = items.reduce((n, x) => n + x.v, 0); let k = 1, sum = items[0].v;
  while (k < items.length - 1 && Math.abs(all / 2 - sum - items[k].v) < Math.abs(all / 2 - sum)) sum += items[k++].v;
  const across = w >= h * 1.05, p = sum / all;
  return { across, a: tree(items.slice(0, k), across ? w * p : w, across ? h : h * p), b: tree(items.slice(k), across ? w * (1 - p) : w, across ? h : h * (1 - p)) };
}
const weigh = (n, v) => (n.a ? weigh(n.a, v) + weigh(n.b, v) : v(n));
function lay(n, x, y, w, h, v, gap, out = []) {
  if (!n.a) { out.push({ ...n, x, y, w, h }); return out; }
  const a = weigh(n.a, v), b = weigh(n.b, v), p = a + b > 0 ? a / (a + b) : 1, room = (n.across ? w : h) - gap * Math.min(1, 12 * (1 - p), 12 * p), cut = room * p, rest = room - cut, from = (n.across ? w : h) - rest;
  if (n.across) { lay(n.a, x, y, cut, h, v, gap, out); lay(n.b, x + from, y, rest, h, v, gap, out); } else { lay(n.a, x, y, w, cut, v, gap, out); lay(n.b, x, y + from, w, rest, v, gap, out); }
  return out;
}
/** Sous cette part, une tuile ne se lit plus. */
const LEAST = 0.035;
/** Encre noire ou papier, selon ce qui se lit sur cette couleur. */
export const over = (color) => { const [r, g, b] = color.match(/\d+/g).map(Number); return 0.299 * r + 0.587 * g + 0.114 * b > 105 ? '#171714' : '#f6f4ee'; };

export default {
  id: 'modeles', theme: 'outils', name: 'Modèles', pitch: 'Qui fait le travail, à sa vraie taille', length: 7, ready: 3.2,
  fits: (F) => F.models.filter(([, c]) => c > 0).length > 1,
  /** Chaque tuile se pose avec son poids : la première est grave, les petites sont claires ; plus tard elles poussent pour gagner de la place. */
  sons(F, k, format) {
    const all = F.models.filter(([, c]) => c > 0), total = all.reduce((m, [, c]) => m + c, 0), n = Math.min(format === 'haut' ? 10 : 8, all.filter(([, c], i) => i < 2 || c / total >= LEAST).length + (all.some(([, c], i) => i > 1 && c / total < LEAST) ? 1 : 0)), born = (i) => 0.12 + 1.3 * ((i - 1) / Math.max(1, n - 1));
    k.bloc(0.22, { f: 98, gain: 0.2, pan: -0.3 }); k.lame(0.22, { f: note(-10), gain: 0.07, fall: 0.5, pan: -0.3 });
    for (let i = 1; i < n; i++) { const at = born(i) + 0.17, pan = mix(-0.1, 0.75, i / n), f = note(Math.round(mix(-5, 9, i / n))); k.souffle(at - 0.14, 0.22, { f: (x) => mix(600, 1700, x), gain: 0.045, pan }); k.bloc(at, { f: mix(130, 260, i / n), gain: mix(0.12, 0.06, i / n), pan }); k.lame(at, { f, gain: 0.05, fall: 0.22, pan }); }
    k.nappe(0.2, 3.2, [-10, -5, -2].map((x) => note(x)), { gain: 0.045, env: (x) => (x < 0.62 ? (x / 0.62) ** 2 : (1 - (x - 0.62) / 0.38) ** 2) });
    const end = k.nombre(0, 2.2, { gain: 0.026 }); k.elan(end, 0.9, { gain: 0.05 }); k.arrivee(end, [-5, 0, 3, 5], { gain: 0.05 });
    for (let i = 1; i < n; i++) k.bloc(4.42 + i * 0.09, { f: mix(150, 290, i / n), gain: 0.035, pan: mix(-0.1, 0.75, i / n) }); k.souffle(4.3, 1.3, { f: (x) => mix(260, 520, bell(x, 0, 1)), gain: 0.05, pan: [0.5, -0.2] }); k.lame(5.5, { f: note(-10), gain: 0.04, fall: 0.4, pan: -0.3 });
  },
  draw(s, F, t) {
    const { w, h, wide, format, g } = s, L = { large: { y: 116, high: 494, n: 7, top: 190, font: 30, min: 17, pad: 24, gap: 10 }, carre: { y: 180, high: 726, n: 7, top: 230, font: 36, min: 21, pad: 30, gap: 12 }, haut: { y: 270, high: 1390, n: 9, top: 330, font: 52, min: 28, pad: 40, gap: 16 } }[format];
    const S = (F.mosaic ??= {})[format] ??= (() => {
      const all = F.models.filter(([, c]) => c > 0), total = all.reduce((n, [, c]) => n + c, 0), big = all.filter(([, c], i) => i < L.n && (i < 2 || c / total >= LEAST)), rest = all.slice(big.length), left = rest.reduce((n, [, c]) => n + c, 0);
      const items = big.map(([name, cost, cls], i) => ({ i, name, cost, cls, v: cost / total }));
      // Trop petits pour une tuile lisible : ils en partagent une ; s'ils ne la remplissent pas, une ligne en haut suffit.
      const few = left / total < LEAST;
      if (left > 0 && !few) items.push({ i: items.length, name: rest.length > 1 ? `${rest.length} autres` : rest[0][0], cost: left, cls: rest.length > 1 ? 's-tiers' : rest[0][2], v: left / total });
      return { tree: tree(items, w - 2 * s.mx, L.high), n: items.length, small: few ? rest.length : 0, left: left / total };
    })();
    s.head(F.period, t, { from: 0.1 });
    // Avec un prénom ou un avatar, la période prend déjà cette place.
    if (S.small && !s.named) s.text(`et ${f.plural(S.small, 'autre')}, ${f.pct(S.left)}`, w - s.mx, s.my + (wide ? 64 : 88) / 2 + (wide ? 24 : 32) * 0.35, { size: wide ? 24 : 32, color: s.C.sourd, align: 'right', alpha: out(seg(t, 1.8, 2.3)) });
    const born = (i) => 0.12 + 1.3 * ((i - 1) / Math.max(1, S.n - 1)), grown = (i) => (i ? Math.max(0, spring((t - born(i)) * 0.8)) : 1), hum = (i) => 1 + 0.05 * Math.sin(Math.PI * 2 * seg(t, 2.3 + i * 0.05, 3 + i * 0.05));
    // Les petits poussent pour gagner de la place ; le premier la reprend.
    const shove = (i) => 1 + 0.42 * (i / Math.max(1, S.n - 1)) * bell(t, 4.3 + i * 0.05, 5.5 + i * 0.05);
    let biggest = Infinity;
    for (const c of lay(S.tree, s.mx, L.y, w - 2 * s.mx, L.high, (n) => n.v * grown(n.i) * hum(n.i) * shove(n.i), L.gap)) {
      if (c.w < 2 || c.h < 2) continue;
      const color = s.ink[c.cls], ink = over(color), pad = Math.min(L.pad, c.w * 0.13, c.h * 0.16), q = c.i ? t - born(c.i) - 0.15 : t;
      s.box(c.x, c.y, c.w, c.h, Math.min(wide ? 16 : 22, c.h * 0.2), color);
      if (c.w < 40 || c.h < 40) continue;
      // La part en haut, le nom en bas, comme les tuiles de l'app.
      const part = f.pct(c.v), o = { weight: 600, tight: -0.05 }, room = c.w - 2 * pad, name = { size: Math.max(L.min, Math.min(L.font, c.h * 0.17)), weight: 600, tight: -0.02 };
      name.size = Math.max(L.min, s.fit(c.name, room, name));
      const lines = s.width(c.name, name) > room ? c.name.split(/ (?=[^ ]*$)/) : [c.name], most = Math.min(L.top, (c.h - 2 * pad - name.size * (0.4 + 1.12 * lines.length)) / 0.78), size = Math.min(biggest, s.fit(part, room, { ...o, size: Math.max(1, most) }));
      biggest = size; // une part plus petite ne s'écrit jamais plus gros
      
      g.save(); g.beginPath(); g.rect(c.x, c.y, c.w, c.h); g.clip();
      if (size >= L.min) s.count(part, c.x + pad - size * 0.04, c.y + pad + size * 0.72, q, { ...o, size, color: ink, over: c.i ? 1.5 : 2.2 });
      if (c.h > name.size * 2.2) lines.forEach((x, i) => s.text(x, c.x + pad, c.y + c.h - pad - (lines.length - 1 - i) * name.size * 1.12, { ...name, color: ink, part: seg(q, 0.25, 0.75), max: room }));
      const money = F.amounts ? f.cost(c.cost) : ''; if (money && !c.i && c.w - 2 * pad - s.width(c.name, name) > s.width(money, { size: name.size }) + 30) s.text(money, c.x + c.w - pad, c.y + c.h - pad, { size: name.size, color: ink, align: 'right', part: seg(q, 0.45, 0.95) });
      g.restore();
    }
    s.foot(t, Math.sin(Math.PI * seg(t, 2.3, 2.9)));
  },
};
