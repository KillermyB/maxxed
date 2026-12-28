// Le duel : les deux outils les plus utilisés tirent chacun de leur côté, un jour par ligne. Les autres sont dits à part, jamais mêlés au score.
import * as f from '../format.js';
import { providerOf } from '../sources.js';
import { mix, out, seg, spring, clamp, PIC } from './toile.js';
import { note, spaced } from './son.js';

/** Les deux premiers, le plus fort à gauche : { sides, part (celle du premier, en entier), rows: [{ from, to, a, b }], rest }. */
export function duel(F, max) {
  const [a, b, ...rest] = F.who.toSorted((x, y) => y.cost - x.cost), part = Math.round((100 * a.cost) / (a.cost + b.cost));
  let rows = F.bars(max).map((d) => { const of = (side) => Object.entries(d.by).reduce((n, [k, v]) => n + (providerOf(k) === side.id ? v.cost : 0), 0); return { a: of(a), b: of(b) }; });
  // Une journée ne garde que ses heures utiles, du premier appel au dernier.
  let first = 0, last = rows.length;
  if (F.oneDay) { const used = rows.flatMap((d, i) => (d.a + d.b > 0 ? [i] : [])); first = Math.min(...used); last = used.at(-1) + 1; rows = rows.slice(first, last); }
  return { a, b, part, rows, rest, first, last };
}

export default {
  id: 'duel', theme: 'outils', name: 'Duel', pitch: 'Mes deux outils, face à face', length: 7.5, ready: 3.8,
  fits: (F) => F.who.length > 1,
  /** Deux voix, une par outil, à gauche et à droite : chaque jour va à celle qui l'emporte, puis le score tombe comme une lame. */
  sons(F, k, format) {
    const D = duel(F, format === 'haut' ? 46 : 32), n = D.rows.length;
    for (const [at, i] of spaced(D.rows.map((_, i) => 0.35 + (1.5 * i) / n), 0.07)) {
      const { a, b } = D.rows[i]; if (!(a + b > 0)) continue; const u = a / (a + b), left = u >= 0.5, far = Math.abs(u - 0.5) * 2, up = Math.round(mix(0, 5, i / n));
      if (left) k.lame(at, { f: note(up - 5), gain: mix(0.045, 0.07, far), fall: 0.18, pan: mix(-0.2, -0.8, far) }); else k.verre(at, { f: note(up + 5), gain: mix(0.028, 0.045, far), fall: 0.16, pan: mix(0.2, 0.8, far), wet: 0.4 });
    }
    k.nappe(0.3, 2.2, [-10, -5].map((x) => note(x)), { gain: 0.06, env: (x) => (x < 0.9 ? (x / 0.9) ** 2 : 1 - (x - 0.9) / 0.1) }); k.elan(2.3, 1.2, { gain: 0.09 });
    k.souffle(2.3, 0.3, { env: (x) => (1 - x) ** 2 * Math.min(1, x * 40), f: (x) => mix(7000, 1400, x), q: 1.4, gain: 0.13 }); k.arrivee(2.34, [-10, -5, -2, 0, 3], { gain: 0.055, sol: 1.2, creux: 0.25 });
    if (D.part > 50) k.bulle(2.7, { f: 400, gain: 0.07 });
    // La corde se tend une dernière fois.
    for (let i = 0; i < 4; i++) k.lame(4.68 + i * 0.35, { f: note(i % 2 ? 3 : -2), gain: 0.03 * (1 - i * 0.2), fall: 0.2, pan: i % 2 ? 0.6 : -0.6 });
  },
  draw(s, F, t) {
    const { w, h, C, wide, format, g } = s, L = {
      large: { size: 156, base: 234, cap: 28, y: 310, high: 276, max: 32, small: 20 },
      carre: { size: 220, base: 342, cap: 38, y: 456, high: 416, max: 32, small: 25 },
      haut: { size: 260, base: 484, cap: 46, y: 640, high: 960, max: 46, small: 32 },
    }[format];
    const D = (F.duel ??= {})[format] ??= duel(F, L.max), room = w - 2 * s.mx, mid = w / 2, n = D.rows.length, step = Math.min(L.high / n, format === 'haut' ? 96 : 64), top = L.y + (L.high - step * n) / 2, bar = step - Math.min(step * 0.2, 8), r = Math.min(9, bar * 0.36);
    s.head(s.place && s.named && !wide ? '' : F.period, t, { side: wide ? 'right' : 'left' }); // ailleurs que dans le format large, l'avance prend le coin droit
    const first = f.pct(D.part / 100), second = f.pct(1 - D.part / 100), o = { size: L.size, weight: 600, tight: -0.055 }, both = s.width(first, o) + s.width(second, o); o.size = Math.floor(L.size * Math.min(1, (room - (wide ? 300 : 60)) / both));
    const y1 = L.base + L.cap * 1.45;
    s.count(first, s.mx - o.size * 0.04, L.base, t - 0.03, o); s.count(second, w - s.mx, L.base, t - 0.18, { ...o, align: 'right', color: D.part > 50 ? C.sourd : C.encre });
    [[D.a, s.mx, 'left', 0.3], [D.b, w - s.mx, 'right', 0.45]].forEach(([side, x, align, at]) => {
      const dot = L.cap * 0.62, name = { size: L.cap, weight: 600, tight: -0.02 }, own = s.width(side.name, name), money = F.amounts ? f.cost(side.cost) : '', k = spring(t - at), x0 = align === 'left' ? x : x - own - dot * 1.6 - (money ? s.width(money, { size: L.cap * 0.8 }) + L.cap * 0.5 : 0);
      if (k > 0) s.box(x0 + (dot * (1 - k)) / 2, y1 - dot - (dot * (k - 1)) / 2, dot * k, dot * k, dot * 0.24, s.ink[side.cls]);
      s.text(side.name, x0 + dot * 1.6, y1, { ...name, part: seg(t, at, at + 0.5) });
      if (money) s.text(money, x0 + dot * 1.6 + own + L.cap * 0.5, y1, { size: L.cap * 0.8, color: C.sourd, part: seg(t, at + 0.2, at + 0.7) });
    });

    // Chaque ligne part à égalité, puis bascule. Un jour sans l'un ni l'autre ne compte pas.
    const gap = wide ? 8 : 10, left = [], right = [], off = [], seam = [];
    // Une dernière fois, chacun tire sur la corde ; le score tremble et tient.
    const tug = (u) => { const q = t - 4.6 - 0.12 * u; return q > 0 && q < 1.7 ? 0.05 * Math.sin(q * 9) * Math.exp(-1.5 * q) * (1 - q / 1.7) : 0; };
    D.rows.forEach((d, i) => {
      const y = top + step * i, born = 0.35 + (1.5 * i) / n, all = d.a + d.b, wide2 = room * out(seg(t, born - 0.3, born + 0.05));
      if (!(all > 0)) { off.push([mid - wide2 / 2, y, wide2, bar]); return; }
      const swing = Math.sin(Math.PI * 2 * seg(t, 2.6 + (0.5 * i) / n, 3.3 + (0.5 * i) / n)) * 0.018, x = s.mx + room * clamp(mix(0.5, d.a / all, spring(t - born)) + swing + tug(i / n)), a = mid - wide2 / 2, z = mid + wide2 / 2;
      if (x - gap / 2 > a) left.push([a, y, Math.min(z, x - gap / 2) - a, bar]); if (z > x + gap / 2) right.push([Math.max(a, x + gap / 2), y, z - Math.max(a, x + gap / 2), bar]);
      seam.push(x);
    });
    s.cells(C.eteint, off, r); s.cells(s.ink[D.a.cls], left, r); s.cells(s.ink[D.b.cls], right, r);
    // Le score final, tracé en travers de toutes les lignes.
    const q = t - 2.3;
    if (q > 0) { const x = s.mx + room * (D.part / 100 + tug(0.5)), k = out(seg(q, 0, 0.5)), wideLine = wide ? 5 : 7; s.box(x - wideLine * 1.5, top - 12, wideLine * 3, (step * n - (step - bar) + 24) * k, 0, C.fond); s.box(x - wideLine / 2, top - 12, wideLine, (step * n - (step - bar) + 24) * k, wideLine / 2, C.encre); }
    const under = L.y + L.high + L.small * 1.9, note = { size: L.small, color: C.sourd };
    const dates = F.oneDay ? [f.hour(D.first), f.hour(D.last)] : [f.dayShort(F.from), f.dayShort(F.to)], said = D.rest.length ? `${f.list(D.rest.map((x) => x.name))} à part : ${F.money(D.rest.reduce((m, x) => m + x.cost, 0))}` : F.filtered ? 'sélection filtrée' : '';
    s.text(n > 1 ? `de haut en bas, ${F.oneDay ? `de ${dates[0]} à ${dates[1]}` : `${dates[0]} au ${dates[1]}`}` : dates[0], s.mx, under, { ...note, mono: true, size: L.small * 0.92, alpha: out(seg(t, 0.5, 0.9)) });
    if (said) s.text(said, format === 'haut' ? s.mx : w - s.mx, under + (format === 'haut' ? L.small * 1.5 : 0), { ...note, align: format === 'haut' ? 'left' : 'right', part: seg(t, 1.2, 1.8), max: format === 'haut' ? room : room * 0.48 });
    // L'avance, en citron : entre les deux nombres, ou sous eux quand ils se touchent presque.
    if (D.part > 50) {
      const size = { large: 30, carre: 32, haut: 42 }[format], lead = F.amounts ? `${f.cost(f.gap(D.a.cost, D.b.cost))} d’avance` : `${2 * D.part - 100} points d’avance`, x = s.mx + (s.width(first, o) + room - s.width(second, o)) / 2;
      s.pill(lead, wide ? x : w - s.mx, wide ? L.base - o.size * 0.36 : s.my + 44, q - 0.35, { size, align: wide ? 'center' : 'right', turn: -0.04 });
    }
    s.foot(t, Math.sin(Math.PI * seg(t, 2.65, 3.25)));
  },
};
