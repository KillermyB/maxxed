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

// Les instants du film, les mêmes pour le dessin et pour le son. POSE : le ressort touche sa place pour la première fois.
const POSE = (Math.PI - Math.atan(1.2)) / 9, COUP = 2.35, CHUTE = 0.22, AVANCE = 2.65;
/** La ligne i sur n est ouverte, et bascule vers son vainqueur. */
const born = (i, n) => 0.35 + (1.5 * i) / n;
/** Une dernière fois, chacun tire sur la corde. TIRE : ses trois bouts de course, à mi-hauteur. */
const tug = (t, u) => { const q = t - 4.6 - 0.12 * u; return q > 0 && q < 1.7 ? 0.05 * Math.sin(q * 9) * Math.exp(-1.5 * q) * (1 - q / 1.7) : 0; };
const TIRE = [0, 1, 2].map((i) => { let at = 4.66 + (i * Math.PI) / 9; while (Math.abs(tug(at + 0.002, 0.5)) > Math.abs(tug(at, 0.5))) at += 0.002; return at; });

export default {
  id: 'duel', theme: 'outils', name: 'Duel', pitch: 'Mes deux outils, face à face', length: 7.5, ready: 3.8,
  fits: (F) => F.who.length > 1,
  /** Deux voix, une par outil, à gauche et à droite : chaque jour va à celle qui l'emporte, puis le score tombe comme une lame. */
  sons(F, k, format) {
    const D = duel(F, format === 'haut' ? 46 : 32), n = D.rows.length;
    // Une ligne sonne quand elle touche sa place, chaque voix à son pas ; un jour vide se tait. Les premières, plus douces, laissent la force au score.
    const days = D.rows.flatMap(({ a, b }, i) => (a + b > 0 ? [{ i, at: born(i, n) + POSE, u: a / (a + b) }] : []));
    for (const left of [true, false]) { const mine = days.filter((d) => d.u >= 0.5 === left); for (const [at, j] of spaced(mine.map((d) => d.at), 0.09)) {
      const { i, u } = mine[j], far = Math.abs(u - 0.5) * 2, up = Math.round(mix(0, 5, i / n)), grow = mix(0.6, 1, i / n);
      if (left) k.lame(at, { f: note(up - 5), gain: mix(0.045, 0.07, far) * grow, fall: 0.18, pan: mix(-0.2, -0.8, far) }); else k.verre(at, { f: note(up + 5), gain: mix(0.028, 0.045, far) * grow, fall: 0.16, pan: mix(0.2, 0.8, far), wet: 0.4 });
    } }
    k.nappe(0.2, (COUP - 0.2) / 0.9, [-10, -5].map((x) => note(x)), { gain: 0.06, env: (x) => (x < 0.9 ? mix(0.25, 1, (x / 0.9) ** 2) * Math.min(1, x * 12) : 1 - (x - 0.9) / 0.1) }); k.elan(COUP, 1.2, { gain: 0.09 });
    k.souffle(COUP, 0.3, { env: (x) => (1 - x) ** 2 * Math.min(1, x * 40), f: (x) => mix(7000, 1400, x), q: 1.4, gain: 0.13, pan: (D.part / 50 - 1) * 0.6 }); k.arrivee(COUP, [-10, -5, -2, 0, 3], { gain: 0.055, sol: 1.2, creux: 0.25 });
    if (D.part > 50) k.bulle(AVANCE + POSE, { f: 400, gain: 0.07, pan: format === 'large' ? 0.15 : 0.6 });
    // La corde se tend une dernière fois : une note à chaque bout de course.
    TIRE.forEach((at, i) => k.lame(at, { f: note(i % 2 ? 3 : -2), gain: 0.03 * (1 - i * 0.25), fall: 0.2, pan: i % 2 ? 0.6 : -0.6 }));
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
    s.count(first, s.mx - o.size * 0.04, L.base, t - 0.03, o); s.count(second, w - s.mx, L.base, t - 0.2, { ...o, align: 'right', color: D.part > 50 ? C.sourd : C.encre });
    [[D.a, s.mx, 'left', 0.3], [D.b, w - s.mx, 'right', 0.45]].forEach(([side, x, align, at]) => {
      const dot = L.cap * 0.62, name = { size: L.cap, weight: 600, tight: -0.02 }, own = s.width(side.name, name), money = F.amounts ? f.cost(side.cost) : '', k = spring(t - at), x0 = align === 'left' ? x : x - own - dot * 1.6 - (money ? s.width(money, { size: L.cap * 0.8 }) + L.cap * 0.5 : 0);
      if (k > 0) s.box(x0 + (dot * (1 - k)) / 2, y1 - dot - (dot * (k - 1)) / 2, dot * k, dot * k, dot * 0.24, s.ink[side.cls]);
      s.text(side.name, x0 + dot * 1.6, y1, { ...name, part: seg(t, at, at + 0.5) });
      if (money) s.text(money, x0 + dot * 1.6 + own + L.cap * 0.5, y1, { size: L.cap * 0.8, color: C.sourd, part: seg(t, at + 0.2, at + 0.7) });
    });

    // Chaque ligne part à égalité, puis bascule. Un jour sans l'un ni l'autre ne compte pas.
    const gap = wide ? 8 : 10, left = [], right = [], off = [], seam = [];
    D.rows.forEach((d, i) => {
      const y = top + step * i, at = born(i, n), all = d.a + d.b, wide2 = room * out(seg(t, at - 0.3, at + 0.05));
      if (!(all > 0)) { off.push([mid - wide2 / 2, y, wide2, bar]); return; }
      // Le contrecoup du score descend de ligne en ligne, et s'amortit.
      const back = seg(t, COUP + 0.05 + (0.5 * i) / n, COUP + 0.85 + (0.5 * i) / n), swing = Math.sin(Math.PI * 2 * back) * (1 - back) * 0.024, x = s.mx + room * clamp(mix(0.5, d.a / all, spring(t - at)) + swing + tug(t, i / n)), a = mid - wide2 / 2, z = mid + wide2 / 2;
      if (x - gap / 2 > a) left.push([a, y, Math.min(z, x - gap / 2) - a, bar]); if (z > x + gap / 2) right.push([Math.max(a, x + gap / 2), y, z - Math.max(a, x + gap / 2), bar]);
      seam.push(x);
    });
    s.cells(C.eteint, off, r); s.cells(s.ink[D.a.cls], left, r); s.cells(s.ink[D.b.cls], right, r);
    // Le score final tombe en travers de toutes les lignes : il touche le bas à COUP.
    const k = seg(t, COUP - CHUTE, COUP) ** 2;
    if (k > 0) { const x = s.mx + room * (D.part / 100 + tug(t, 0.5)), wideLine = wide ? 5 : 7; s.box(x - wideLine * 1.5, top - 12, wideLine * 3, (step * n - (step - bar) + 24) * k, 0, C.fond); s.box(x - wideLine / 2, top - 12, wideLine, (step * n - (step - bar) + 24) * k, wideLine / 2, C.encre); }
    const under = L.y + L.high + L.small * 1.9, note = { size: L.small, color: C.sourd };
    const dates = F.oneDay ? [f.hour(D.first), f.hour(D.last)] : [f.dayShort(F.from), f.dayShort(F.to)], said = D.rest.length ? `${f.list(D.rest.map((x) => x.name))} à part : ${F.money(D.rest.reduce((m, x) => m + x.cost, 0))}` : F.filtered ? 'sélection filtrée' : '';
    s.text(n > 1 ? `de haut en bas, ${F.oneDay ? `de ${dates[0]} à ${dates[1]}` : `${dates[0]} au ${dates[1]}`}` : dates[0], s.mx, under, { ...note, mono: true, size: L.small * 0.92, alpha: out(seg(t, 0.5, 0.9)) });
    if (said) s.text(said, format === 'haut' ? s.mx : w - s.mx, under + (format === 'haut' ? L.small * 1.5 : 0), { ...note, align: format === 'haut' ? 'left' : 'right', part: seg(t, 1.2, 1.8), max: format === 'haut' ? room : room * 0.48 });
    // L'avance, en citron : entre les deux nombres, ou sous eux quand ils se touchent presque.
    if (D.part > 50) {
      const size = { large: 30, carre: 32, haut: 42 }[format], lead = F.amounts ? `${f.cost(f.gap(D.a.cost, D.b.cost))} d’avance` : `${2 * D.part - 100} points d’avance`, x = s.mx + (s.width(first, o) + room - s.width(second, o)) / 2;
      s.pill(lead, wide ? x : w - s.mx, wide ? L.base - o.size * 0.36 : s.my + 44, t - AVANCE, { size, align: wide ? 'center' : 'right', turn: -0.04 });
    }
    s.foot(t, Math.sin(Math.PI * seg(t, 2.65, 3.25)));
  },
};
