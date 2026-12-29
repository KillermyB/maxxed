// L'égaliseur : une vague passe, chaque jour retombe à sa vraie hauteur, puis les crêtes descendent se poser.
import * as f from '../format.js';
import { aside, cells } from '../charts.js';
import { sourceClass } from '../sources.js';
import { bell, chance, clamp, out, seg, spring, mix } from './toile.js';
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
const arrive = (x) => 0.02 + WAVE * x;

// Les instants, communs au dessin et au son. POSE : le grand nombre et le « × » finissent de rouler ensemble.
const OFF = 0.04, OVER = 2.1, POSE = OFF + 0.15 + OVER + 0.065, BEAT = 0.524, STEPS = 14;
/** Les deux mesures : une double croche par pas. La première finit sur POSE, la seconde sur un accord. */
const FIRST = POSE - (STEPS / 4) * BEAT, AGAIN = 4.5, END = AGAIN + (STEPS / 4) * BEAT, at = (from, u) => from + (u * BEAT) / 4;
/** Le ressort touche sa place après GROW ; le surligneur du « × » est ouvert après OPEN, sur un temps. */
const GROW = 0.252, OPEN = 0.2, CHIP = POSE - 2 * BEAT - OPEN;
/** Les jours et leur pas dans la mesure. La crête du plus grand jour d'un pas se pose sur la note, ses voisines juste après. */
function days(F, format) {
  const cost = F.bars(format === 'large' ? 92 : 64).map((b) => Object.values(b.by).reduce((m, v) => m + v.cost, 0)), n = cost.length, first = (u) => Math.floor((n * u) / STEPS);
  const lead = Array.from({ length: STEPS }, (_, u) => { let k = first(u); for (let i = k + 1; i < first(u + 1); i++) if (cost[i] > cost[k]) k = i; return k; });
  const step = (i) => Math.min(Math.ceil((STEPS * i) / n), Math.ceil((STEPS * (i + 1)) / n) - 1);
  return { cost, lead, step, most: Math.max(...cost) || 1, land: (i) => at(FIRST, step(i)) + (lead[step(i)] === i ? 0 : 0.03 + 0.06 * chance(i + 50)) };
}

export default {
  id: 'egaliseur', theme: 'rythme', name: 'Égaliseur', pitch: 'Jour par jour, comme de la musique', length: 7.5, ready: 4.2,
  /** La seule carte qui a un rythme : la vague, puis chaque jour joue sa hauteur, et deux mesures repartent à la fin. */
  sons(F, k, format) {
    const D = days(F, format), side = (u) => mix(-0.7, 0.7, (u + 0.5) / STEPS);
    // La vague : une lame quand la crête passe, de gauche à droite.
    for (let i = 0; i < 10; i++) { const x = mix(0.15, 1, i / 9); k.lame(arrive(x) + 0.13, { f: note(i), gain: 0.03, fall: 0.1, pan: mix(-0.8, 0.8, x) }); } k.souffle(0.2, 0.4, { env: (x) => (1 - x) ** 1.2 * Math.min(1, x * 14), f: (x) => mix(500, 4200, x), gain: 0.12, pan: [-0.6, 0.8] });
    // Les jours, dans l'ordre, sur des doubles croches : chaque crête se pose sur sa note, l'étiquette sur la plus haute ; un jour vide se tait.
    const tune = (from, gain) => D.lead.forEach((i, u) => { const v = (D.cost[i] ?? 0) / D.most; if (v > 0) k.lame(at(from, u), { f: note(Math.round(mix(-2, 9, v ** 0.6))), gain: gain * mix(0.7, 1.1, v) * (u % 4 ? 1 : 1.25), fall: 0.17, pan: side(u) }); });
    tune(FIRST, 0.046); for (let i = 0; i < 3; i++) k.grave(POSE - (3 - i) * BEAT, { gain: 0.1 + 0.03 * i, fall: 0.13 });
    if (F.ratio >= 1) k.bulle(CHIP + OPEN, { f: 380, gain: 0.05, pan: format === 'haut' ? -0.6 : 0.6 });
    k.nombre(OFF, OVER, { gain: 0.014 }); k.elan(POSE, 1, { gain: 0.07 }); k.arrivee(POSE, [-5, -2, 0, 3, 5], { gain: 0.055, sol: 1.1 });
    k.souffle(2.9, 1.2, { f: (x) => mix(600, 2600, x), gain: 0.03, pan: [-0.8, 0.8] });
    tune(AGAIN, 0.036); for (let i = 0; i < 4; i++) { k.grave(AGAIN + i * BEAT, { gain: i % 2 ? 0.07 : 0.13, fall: 0.13 }); k.souffle(AGAIN + (i + 0.5) * BEAT, 0.06, { env: (x) => (1 - x) ** 2, f: () => 7800, gain: 0.03, pan: 0.2 }); } k.accord(END, [-5, 0, 3].map((x) => note(x)), { gain: 0.036, fall: 0.6 });
  },
  draw(s, F, t) {
    const { w, h, C, wide, format } = s, big = { large: 164, carre: 196, haut: 230 }[format];
    const y0 = { large: 312, carre: 480, haut: 760 }[format], y1 = { large: 604, carre: 890, haut: 1630 }[format], rows = { large: 22, carre: 26, haut: 40 }[format];
    const D = days(F, format);
    const again = (i, n) => { const q = t - 2.9 - (0.7 * i) / n; return q > 0 && q < 0.55 ? Math.sin((Math.PI * q) / 0.55) : 0; };
    // Le morceau repart pour deux mesures : tout saute sur le temps, chaque jour un peu plus sur sa note, puis chacun retrouve sa hauteur avec l'accord.
    const beat = (i) => {
      const q = t - AGAIN, e = seg(q, -0.09, 0) * Math.cos((Math.PI / 2) * seg(t, AGAIN, END)) ** 0.7; if (e <= 0) return 0;
      const own = at(AGAIN, D.step(i)); return rows * e * (0.13 * (Math.cos((2 * Math.PI * q) / BEAT + 0.9 * Math.sin(i * 1.9)) + 0.5 * Math.sin(q * 7.4 + i * 0.8)) + 0.09 * bell(t, own - 0.13, own + 0.13));
    };
    const k = columns(s, F, { x: 0, y: y0, w, h: y1 - y0, rows, max: wide ? 92 : 64, t, air: 0.2, bw: 200, level(i, n, goal) {
      const q = t - arrive(i / n), top = crest(i, goal, rows);
      if (q < 0) return 0;
      if (q < 0.2) return top * out(q / 0.2);
      return clamp(goal + (top - goal) * (1 - spring(q - 0.2)) + again(i, n) * (goal ? Math.min(3, rows - goal) : 0) + (goal ? beat(i) : 0), 0, rows);
    } });
    // Les crêtes : elles restent en l'air, puis tombent l'une après l'autre sur leur colonne, en mesure, et s'y fondent.
    const caps = [];
    k.goal.forEach((goal, i) => {
      if (i === k.best) return;
      const born = arrive(i / k.goal.length) + 0.2, top = crest(i, goal, rows) + 1, land = D.land(i); if (t < born || t >= land) return;
      const from = Math.max(born + 0.04, land - Math.sqrt((top - goal) / (4.32 * rows))), n = mix(top, goal, seg(t, from, land) ** 2);
      if (n > goal + 0.4) caps.push([k.at(i), k.topOf(Math.max(n, k.now[i] + 0.35)) - k.ch * 0.2, k.bw, Math.max(3, k.ch * 0.4)]);
    });
    s.cells(C.barre, caps, 3);
    const tag = k.best < 0 ? Infinity : at(FIRST, D.step(k.best)) - GROW;
    if (t > tag) {
      const q = t - tag, goal = k.goal[k.best], y = k.topOf(Math.max(k.now[k.best], goal)), cx = k.at(k.best) + k.bw / 2, size = wide ? 24 : 32, label = F.amounts ? f.cost(k.peak) : 'mon record', half = s.width(label, { size, weight: 600 }) / 2 + size;
      s.pill(label, clamp(cx, s.mx + half - 20, w - s.mx - half + 20), y - size * 1.05 - 26 * (1 - spring(q)) ** 2, q, { size });
    }
    ruler(s, F, { ...k, at: (i) => Math.max(s.mx, k.at(i)), end: k.end, loose: k.loose && k.loose - s.mx, data: k.data, bw: 0 }, y1 + (wide ? 30 : 46), wide ? 18 : 25, out(seg(t, 0.4, 0.8)));

    s.head(F.period, t);
    const base = { large: 230, carre: 316, haut: 440 }[format], o = { size: big, weight: 600, tight: -0.055 };
    const chip = F.ratio >= 1, chipSize = { large: 92, carre: 84, haut: 110 }[format], chipText = chip ? f.times(F.ratio) : '';
    const beside = format !== 'haut', room = w - 2 * s.mx - (chip && beside ? s.width(chipText, { size: chipSize, weight: 600 }) + 90 : 0) - (wide ? 170 : 0), size = s.fit(F.hero, room, o), dip = s.dip(F.hero, size);
    const grown = s.count(F.hero, s.mx - size * 0.05, base, t - OFF, { ...o, size, over: OVER });
    const cap = { large: 26, carre: 34, haut: 42 }[format], short = F.amounts ? (F.guessed ? 'estimés au tarif API' : 'au tarif API') : 'tokens utilisés', unit = F.amounts ? `${F.guessed ? 'estimés ' : ''}au tarif API, ${F.tokens} tokens` : `tokens avec ${F.names || 'mes agents'}`;
    if (wide) {
      // Le repère du sommet passe devant la légende, jamais derrière : elle est posée au-dessus du plan.
      const free = w - 2 * s.mx - s.width(F.hero, { ...o, size }) - 56 - (chip ? s.width(chipText, { size: chipSize, weight: 600 }) + 50 : 0);
      s.text(s.width(unit, { size: cap }) > free ? short : unit, s.mx + grown + 26, base, { size: cap, color: C.sourd, part: seg(t, 0.35, 0.85) });
    } else s.text(chip && beside && s.width(unit, { size: cap }) > w * 0.44 ? short : unit, s.mx, base + dip + cap * 1.6, { size: cap, color: C.sourd, part: seg(t, 0.35, 0.85), max: w - 2 * s.mx });
    if (chip) {
      const q = t - CHIP, over = POSE - 0.065 - CHIP - 0.2; // le « × » se pose avec le grand nombre
      if (beside) { s.mark(chipText, w - s.mx, base, q, { size: chipSize, align: 'right', over }); if (!wide) s.text('le prix de mes abonnements', w - s.mx, base + dip + cap * 1.6, { size: cap * 0.92, color: C.sourd, align: 'right', part: seg(q, 0.2, 0.7) }); }
      else { const y = base + cap * 1.6 + chipSize * 1.4, bw = s.mark(chipText, s.mx, y, q, { size: chipSize, over }); s.text('le prix de', s.mx + bw + 24, y - cap * 0.72 - 6, { size: cap, color: C.sourd, part: seg(q, 0.15, 0.6) }); s.text('mes abonnements', s.mx + bw + 24, y + 6, { size: cap, color: C.sourd, part: seg(q, 0.25, 0.7) }); }
    }
    s.foot(t, again(k.goal.length - 1, k.goal.length));
  },
};
