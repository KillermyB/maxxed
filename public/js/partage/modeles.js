// Les modèles : une mosaïque où chaque tuile a la taille de sa part. La première tient tout, puis les autres se font une place.
import * as f from '../format.js';
import { bell, out, runs, seg, spring, mix, TAILLES } from './toile.js';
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

const TAILLE = { large: { y: 116, high: 494, n: 7, top: 190, font: 30, min: 17, pad: 24, gap: 10 }, carre: { y: 180, high: 726, n: 7, top: 230, font: 36, min: 21, pad: 30, gap: 12 }, haut: { y: 270, high: 1390, n: 9, top: 330, font: 52, min: 28, pad: 40, gap: 16 } };
/** La mosaïque d'un format : les mêmes tuiles pour le dessin et pour sa partition. */
const mosaic = (F, format) => ((F.mosaic ??= {})[format] ??= (() => {
  const L = TAILLE[format], x = format === 'large' ? 56 : 72, w = TAILLES[format][0] - 2 * x, all = F.models.filter(([, c]) => c > 0), total = all.reduce((n, [, c]) => n + c, 0), big = all.filter(([, c], i) => i < L.n && (i < 2 || c / total >= LEAST)), rest = all.slice(big.length), left = rest.reduce((n, [, c]) => n + c, 0);
  const items = big.map(([name, cost, cls], i) => ({ i, name, cost, cls, v: cost / total }));
  // Trop petits pour une tuile lisible : ils en partagent une ; s'ils ne la remplissent pas, une ligne en haut suffit.
  const few = left / total < LEAST;
  if (left > 0 && !few) items.push({ i: items.length, name: rest.length > 1 ? `${rest.length} autres` : rest[0][0], cost: left, cls: rest.length > 1 ? 's-tiers' : rest[0][2], v: left / total });
  const root = tree(items, w, L.high);
  return { L, x, w, tree: root, calm: lay(root, x, L.y, w, L.high, (n) => n.v, L.gap), n: items.length, small: few ? rest.length : 0, left: left / total, first: items[0].v };
})());
/** Les instants, partagés par le dessin et la partition. Une tuile naît, touche sa taille TOUCHE plus tard, et son chiffre se pose à la fin de sa montée. */
const TOUCHE = 0.32, GRAND = 2.2, PETIT = 1.5, TARD = 0.15, POSE = 0.15 + GRAND, POUSSE = 1.2;
const born = (S, i) => 0.12 + 1.3 * ((i - 1) / Math.max(1, S.n - 1)), settled = (S, i) => born(S, i) + TARD + 0.15 + PETIT, push = (i) => 4.3 + i * 0.07;
/** Les tuiles à l'instant t. */
function tiles(S, t) {
  // Le grand chiffre posé, une onde passe et s'amortit ; plus tard les petits poussent pour gagner de la place, et le premier la reprend.
  const grown = (i) => (i ? Math.max(0, spring((t - born(S, i)) * 0.8)) : 1), wave = (i) => seg(t, POSE + i * 0.05, 3 + i * 0.05), hum = (i) => 1 + 0.066 * Math.sin(Math.PI * 2 * wave(i)) * (1 - wave(i));
  const shove = (i) => 1 + 0.42 * (i / Math.max(1, S.n - 1)) * bell(t, push(i), push(i) + POUSSE);
  return lay(S.tree, S.x, S.L.y, S.w, S.L.high, (n) => n.v * grown(n.i) * hum(n.i) * shove(n.i), S.L.gap);
}

export default {
  id: 'modeles', theme: 'outils', name: 'Modèles', pitch: 'Qui fait le travail, à sa vraie taille', length: 7, ready: 3.2,
  fits: (F) => F.models.filter(([, c]) => c > 0).length > 1,
  /** Chaque tuile se pose avec son poids : la première est grave, les petites sont claires ; plus tard elles poussent pour gagner de la place. */
  sons(F, k, format) {
    const S = mosaic(F, format), { n } = S, pan = (i, t) => { const c = tiles(S, t).find((x) => x.i === i); return 0.75 * ((2 * (c.x + c.w / 2 - S.x)) / S.w - 1); }, left = pan(0, POSE);
    k.bloc(0.22, { f: 98, gain: 0.2, pan: left }); k.lame(0.22, { f: note(-10), gain: 0.07, fall: 0.5, pan: left });
    for (let i = 1; i < n; i++) { const at = born(S, i) + TOUCHE, o = { pan: pan(i, at) }, f = note(Math.round(mix(-5, 9, i / n))); k.souffle(at - 0.22, 0.25, { f: (x) => mix(600, 1700, x), gain: 0.045, ...o }); k.bloc(at, { f: mix(130, 260, i / n), gain: mix(0.12, 0.06, i / n), ...o }); k.lame(at, { f, gain: 0.05, fall: 0.22, ...o }); }
    const top = (POSE - 0.2) / 3.2; k.nappe(0.2, 3.2, [-10, -5, -2].map((x) => note(x)), { gain: 0.045, env: (x) => (x < top ? (x / top) ** 2 : (1 - (x - top) / (1 - top)) ** 2) });
    k.nombre(0, GRAND, { steps: runs(f.pct(S.first))[0].goal, gain: 0.026, pan: left }); k.elan(POSE, 0.9, { gain: 0.05 }); k.arrivee(POSE, [-5, 0, 3, 5], { gain: 0.05 });
    // Les petits chiffres qui se posent après le grand : un cran discret.
    for (let i = 1; i < n; i++) if (settled(S, i) > POSE + 0.1) k.cran(settled(S, i), { f: 1500, gain: 0.02, pan: pan(i, settled(S, i)) });
    const last = push(n - 1) + POUSSE;
    for (let i = 1; i < n; i++) k.bloc(push(i) + 0.02, { f: mix(150, 290, i / n), gain: 0.035, pan: pan(i, push(i)) }); k.souffle(push(1), last - push(1), { f: (x) => mix(260, 520, bell(x, 0, 1)), gain: 0.05, pan: [pan(n - 1, POSE), left] }); k.lame(last, { f: note(-10), gain: 0.04, fall: 0.4, pan: left });
  },
  draw(s, F, t) {
    const { w, wide, format, g } = s, S = mosaic(F, format), { L } = S;
    s.head(F.period, t, { from: 0.1 });
    // Avec un prénom ou un avatar, la période prend déjà cette place.
    if (S.small && !s.named) s.text(`et ${f.plural(S.small, 'autre')}, ${f.pct(S.left)}`, w - s.mx, s.my + (wide ? 64 : 88) / 2 + (wide ? 24 : 32) * 0.35, { size: wide ? 24 : 32, color: s.C.sourd, align: 'right', alpha: out(seg(t, 1.8, 2.3)) });
    // Le nom, sa taille et sa place. Une ligne ou deux : décidé une fois, sur la tuile au repos, pour qu'il ne saute pas quand elle respire.
    const label = (c, least = L.min) => { const pad = Math.min(L.pad, c.w * 0.13, c.h * 0.16), room = c.w - 2 * pad, name = { size: Math.max(least, Math.min(L.font, c.h * 0.17)), weight: 600, tight: -0.02 }; name.size = Math.max(least, s.fit(c.name, room, name)); return { pad, room, name, long: s.width(c.name, name) > room }; };
    let biggest = Infinity;
    for (const c of tiles(S, t)) {
      if (c.w < 2 || c.h < 2) continue;
      const color = s.ink[c.cls], ink = over(color), calm = label(S.calm[c.i]), { long } = calm, { pad, room, name } = label(c, long ? L.min : L.min * 0.8), q = c.i ? t - born(S, c.i) - TARD : t;
      s.box(c.x, c.y, c.w, c.h, Math.min(wide ? 16 : 22, c.h * 0.2), color);
      if (c.w < 40 || c.h < 40) continue;
      // La part en haut, le nom en bas, comme les tuiles de l'app.
      const part = f.pct(c.v), o = { weight: 600, tight: -0.05 };
      const lines = long ? c.name.split(/ (?=[^ ]*$)/) : [c.name], most = Math.min(L.top, (c.h - 2 * pad - name.size * (0.4 + 1.12 * lines.length)) / 0.78), size = Math.min(biggest, s.fit(part, room, { ...o, size: Math.max(1, most) }));
      biggest = size; // une part plus petite ne s'écrit jamais plus gros
      
      g.save(); g.beginPath(); g.rect(c.x, c.y, c.w, c.h); g.clip();
      if (size >= L.min) s.count(part, c.x + pad - size * 0.04, c.y + pad + size * 0.72, q, { ...o, size, color: ink, over: c.i ? PETIT : GRAND });
      if (c.h > name.size * 2.2) lines.forEach((x, i) => s.text(x, c.x + pad, c.y + c.h - pad - (lines.length - 1 - i) * name.size * 1.12, { ...name, color: ink, part: seg(q, 0.25, 0.75), max: room }));
      // Le montant s'efface quand la tuile se resserre, au lieu de disparaître d'un coup.
      const money = !c.i && F.amounts ? f.cost(c.cost) : '', free = (o) => o.room - s.width(c.name, o.name) - s.width(money, { size: o.name.size }) - 30, now = money ? free({ room, name }) : 0, rest = money ? free(calm) : 0; if (now > 0) s.text(money, c.x + c.w - pad, c.y + c.h - pad, { size: name.size, color: ink, align: 'right', part: seg(q, 0.45, 0.95), alpha: seg(now, 0, rest > 0 ? Math.min(40, rest) : 40) });
      g.restore();
    }
    s.foot(t, bell(t, POSE, 2.95));
  },
};
