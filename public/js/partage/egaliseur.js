// L'égaliseur : une vague passe, chaque jour retombe à sa vraie hauteur, puis les crêtes descendent se poser.
import * as f from '../format.js';
import { aside, cells } from '../charts.js';
import { sourceClass } from '../sources.js';
import { chance, clamp, out, seg, spring, mix } from './toile.js';
import { note } from './son.js';

/** Colonnes de cellules, avec à droite ce qui n'a pas de date. level(i, n, but) : hauteur du moment, en cellules. */
export function columns(s, F, { x, y, w, h, rows, max, t, level, air = 0.24, bw: most = 64 }) {
  const data = F.bars(max), sum = (b) => Object.values(b.by).reduce((n, v) => n + v.cost, 0), peak = Math.max(...data.map(sum), 0);
  const side = aside(F.loose, peak, rows, data.length), unit = side.unit || 1, gutter = side.columns ? w * 0.022 : 0;
  const slot = (w - gutter) / (data.length + side.columns), bw = Math.min(most, slot * (1 - air)), pitch = h / rows, ch = pitch * 0.74, r = Math.min(ch * 0.32, bw * 0.3), bottom = y + h;
  const at = (i) => x + slot * (i + 0.5) - bw / 2, cell = (i, n) => [at(i), bottom - (n + 1) * pitch + (pitch - ch) / 2, bw, ch];
  const by = {}, goal = [], now = [];
  data.forEach((b, i) => {
    const lit = cells(b.by, 'cost', unit); goal[i] = lit.at(-1)?.[2] ?? 0; now[i] = level(i, data.length, goal[i], rows);
    const top = Math.round(now[i]), over = lit.at(-1)?.[0];
    for (let n = 0; n < Math.min(top, rows); n++) { const hit = lit.find(([, a, z]) => n >= a && n < z)?.[0] ?? over; if (hit !== undefined) (by[sourceClass(hit)] ??= []).push(cell(i, n)); }
  });
  s.layer('eteintes', () => s.cells(s.C.eteint, data.flatMap((_, i) => Array.from({ length: rows }, (_, n) => cell(i, n))), r));
  for (const [cls, list] of Object.entries(by)) s.cells(s.ink[cls], list, r);
  const end = x + slot * data.length + gutter, block = Math.round(side.count * out(seg(t, 0.5, 1.4)));
  s.cells(s.ink['s-claudecloud'], Array.from({ length: block }, (_, n) => [end + slot * (Math.floor(n / rows) + 0.5) - bw / 2, bottom - ((n % rows) + 1) * pitch + (pitch - ch) / 2, bw, ch]), r);
  const best = peak > 0 ? data.findIndex((b) => sum(b) === peak) : -1;
  return { data, goal, now, at, bw, pitch, ch, r, bottom, best, slot, end, dated: end - gutter, loose: side.columns ? w - (end - x) : 0, topOf: (n) => bottom - n * pitch, peak };
}
/** Dates sous les colonnes. */
export function ruler(s, F, k, y, size, alpha, hours = [0, 6, 12, 18]) {
  const o = { size, mono: true, color: s.C.sourd, alpha }, x0 = k.at(0);
  if (F.oneDay) { for (const hr of hours) s.text(f.hour(hr), k.at(hr), y, o); return s.text(f.hour(23), k.at(23) + k.bw, y, { ...o, align: 'right' }); }
  s.text(f.dayShort(F.from), x0, y, o);
  const last = k.at(k.data.length - 1) + k.bw, room = !k.loose || k.loose > size * 7;
  if (room && F.from !== F.to) s.text(f.dayShort(F.to), last, y, { ...o, align: 'right' });
  if (k.loose) s.text(k.loose > size * 14 ? 'Claude cloud, sans date' : 'sans date', k.end + k.loose, y, { ...o, align: 'right' });
}

const WAVE = 0.34; // le temps que la vague traverse l'image
const crest = (i, goal, rows) => Math.min(rows, Math.max(goal * 1.12, rows * (0.3 + 0.5 * chance(i))));

export default {
  id: 'egaliseur', theme: 'rythme', name: 'Égaliseur', pitch: 'Jour par jour, comme de la musique', length: 7.5, ready: 4.2,
  /** La seule carte qui a un rythme : la vague, puis chaque jour joue sa hauteur, et deux mesures repartent à la fin. */
  sons(F, k, format) {
    const cost = F.bars(format === 'large' ? 92 : 64).map((b) => Object.values(b.by).reduce((m, v) => m + v.cost, 0)), n = cost.length, most = Math.max(...cost) || 1, pick = (u, z) => { const i = Math.floor((n * u) / z), part = cost.slice(i, Math.max(i + 1, Math.floor((n * (u + 1)) / z))); return Math.max(0, ...part) / most; };
    for (let i = 0; i < 10; i++) k.lame(0.2 + 0.022 * i, { f: note(i), gain: 0.03, fall: 0.1, pan: mix(-0.8, 0.8, i / 9) }); k.souffle(0.2, 0.45, { env: (x) => (1 - x) ** 1.2 * Math.min(1, x * 14), f: (x) => mix(500, 4200, x), gain: 0.12, pan: [-0.8, 0.8] });
    // Les jours, dans l'ordre, sur des doubles croches ; un jour vide se tait.
    const beat = 0.524, tune = (from, steps, gain) => { for (let i = 0; i < steps; i++) { const v = pick(i, steps); if (v > 0) k.lame(from + (i * beat) / 4, { f: note(Math.round(mix(-2, 9, v ** 0.6))), gain: gain * mix(0.7, 1.1, v) * (i % 4 ? 1 : 1.25), fall: 0.17, pan: mix(-0.7, 0.7, i / steps) }); } };
    tune(2.33 - 3.5 * beat, 14, 0.046); for (let i = 0; i < 3; i++) k.grave(2.33 - (3 - i) * beat, { gain: 0.1 + 0.03 * i, fall: 0.13 });
    if (F.ratio >= 1) k.bulle(1.42, { f: 380, gain: 0.05, pan: 0.6 });
    k.nombre(0.04, 2.2, { gain: 0.014 }); k.elan(2.33, 1, { gain: 0.07 }); k.arrivee(2.33, [-5, -2, 0, 3, 5], { gain: 0.055, sol: 1.1 });
    k.souffle(2.9, 1.2, { f: (x) => mix(600, 2600, x), gain: 0.03, pan: [-0.8, 0.8] });
    tune(4.5, 14, 0.036); for (let i = 0; i < 4; i++) { k.grave(4.5 + i * beat, { gain: i % 2 ? 0.07 : 0.13, fall: 0.13 }); k.souffle(4.5 + (i + 0.5) * beat, 0.06, { env: (x) => (1 - x) ** 2, f: () => 7800, gain: 0.03, pan: 0.2 }); } k.accord(4.5 + 3.5 * beat, [-5, 0, 3].map((x) => note(x)), { gain: 0.036, fall: 0.6 });
  },
  draw(s, F, t) {
    const { w, h, C, wide, format } = s, big = { large: 164, carre: 196, haut: 230 }[format];
    const y0 = { large: 312, carre: 480, haut: 760 }[format], y1 = { large: 604, carre: 890, haut: 1630 }[format], rows = { large: 22, carre: 26, haut: 40 }[format];
    const arrive = (i, n) => 0.02 + (WAVE * i) / n;
    const again = (i, n) => { const q = t - 2.9 - (0.7 * i) / n; return q > 0 && q < 0.55 ? Math.sin((Math.PI * q) / 0.55) : 0; };
    // Le morceau repart pour deux mesures, puis chaque jour retrouve sa hauteur.
    const beat = (i) => { const q = t - 4.5; return q > 0 && q < 1.7 ? rows * 0.13 * Math.sin((Math.PI * q) / 1.7) * (Math.sin(q * 12 + i * 1.9) + 0.6 * Math.sin(q * 7.4 + i * 0.8)) : 0; };
    const k = columns(s, F, { x: 0, y: y0, w, h: y1 - y0, rows, max: wide ? 92 : 64, t, air: 0.2, bw: 200, level(i, n, goal) {
      const q = t - arrive(i, n), top = crest(i, goal, rows);
      if (q < 0) return 0;
      if (q < 0.2) return top * out(q / 0.2);
      return clamp(goal + (top - goal) * (1 - spring(q - 0.2)) + again(i, n) * (goal ? Math.min(3, rows - goal) : 0) + (goal ? beat(i) : 0), 0, rows);
    } });
    // Les crêtes : elles restent en l'air un instant, puis tombent sur leur colonne et s'y fondent.
    const caps = [];
    k.goal.forEach((goal, i) => {
      if (i === k.best) return;
      const q = t - arrive(i, k.goal.length) - 0.2, top = crest(i, goal, rows) + 1; if (q < 0) return;
      const n = Math.max(goal, top - 9 * rows * 0.16 * Math.max(0, q - 0.12 - 0.25 * chance(i + 50)) ** 2 * 3);
      if (n > goal + 0.4) caps.push([k.at(i), k.topOf(Math.max(n, k.now[i] + 0.35)) - k.ch * 0.2, k.bw, Math.max(3, k.ch * 0.4)]);
    });
    s.cells(C.barre, caps, 3);
    if (k.best >= 0 && t > 0.75) {
      const q = t - 0.75, goal = k.goal[k.best], y = k.topOf(Math.max(k.now[k.best], goal)), cx = k.at(k.best) + k.bw / 2, size = wide ? 24 : 32, label = F.amounts ? f.cost(k.peak) : 'mon record', half = s.width(label, { size, weight: 600 }) / 2 + size;
      s.pill(label, clamp(cx, s.mx + half - 20, w - s.mx - half + 20), y - size * 1.05 - 26 * (1 - spring(q)) ** 2, q, { size });
    }
    ruler(s, F, { ...k, at: (i) => Math.max(s.mx, k.at(i)), end: k.end, loose: k.loose && k.loose - s.mx, data: k.data, bw: 0 }, y1 + (wide ? 30 : 46), wide ? 18 : 25, out(seg(t, 0.4, 0.8)));

    s.head(F.period, t);
    const base = { large: 230, carre: 316, haut: 440 }[format], o = { size: big, weight: 600, tight: -0.055 };
    const chip = F.ratio >= 1, chipSize = { large: 92, carre: 84, haut: 110 }[format], chipText = chip ? f.times(F.ratio) : '';
    const beside = format !== 'haut', room = w - 2 * s.mx - (chip && beside ? s.width(chipText, { size: chipSize, weight: 600 }) + 90 : 0) - (wide ? 170 : 0), size = s.fit(F.hero, room, o), dip = s.dip(F.hero, size);
    const grown = s.count(F.hero, s.mx - size * 0.05, base, t - 0.04, { ...o, size, over: 2.2 });
    const cap = { large: 26, carre: 34, haut: 42 }[format], short = F.amounts ? (F.guessed ? 'estimés au tarif API' : 'au tarif API') : 'tokens utilisés', unit = F.amounts ? `${F.guessed ? 'estimés ' : ''}au tarif API, ${F.tokens} tokens` : `tokens avec ${F.names || 'mes agents'}`;
    if (wide) {
      // Le repère du sommet passe devant la légende, jamais derrière : elle est posée au-dessus du plan.
      const free = w - 2 * s.mx - s.width(F.hero, { ...o, size }) - 56 - (chip ? s.width(chipText, { size: chipSize, weight: 600 }) + 50 : 0);
      s.text(s.width(unit, { size: cap }) > free ? short : unit, s.mx + grown + 26, base, { size: cap, color: C.sourd, part: seg(t, 0.35, 0.85) });
    } else s.text(chip && beside && s.width(unit, { size: cap }) > w * 0.44 ? short : unit, s.mx, base + dip + cap * 1.6, { size: cap, color: C.sourd, part: seg(t, 0.35, 0.85), max: w - 2 * s.mx });
    if (chip) {
      const q = t - 1.35;
      if (beside) { s.mark(chipText, w - s.mx, base, q, { size: chipSize, align: 'right' }); if (!wide) s.text('le prix de mes abonnements', w - s.mx, base + dip + cap * 1.6, { size: cap * 0.92, color: C.sourd, align: 'right', part: seg(q, 0.2, 0.7) }); }
      else { const y = base + cap * 1.6 + chipSize * 1.4, bw = s.mark(chipText, s.mx, y, q, { size: chipSize }); s.text('le prix de', s.mx + bw + 24, y - cap * 0.72 - 6, { size: cap, color: C.sourd, part: seg(q, 0.15, 0.6) }); s.text('mes abonnements', s.mx + bw + 24, y + 6, { size: cap, color: C.sourd, part: seg(q, 0.25, 0.7) }); }
    }
    s.foot(t, again(k.goal.length - 1, k.goal.length));
  },
};
