// Le focus et les tokens : les heures de concentration au-dessus, ce que les agents ont dépensé en dessous, sur la même ligne de temps. Réservé à qui a relié Promethee.
// Aucun titre de session n'arrive jusqu'ici : faits.js ne garde que des durées.
import * as f from '../format.js';
import { cells } from '../charts.js';
import { FORME } from '../flamme.js';
import { sourceClass } from '../sources.js';
import { PIC, bell, flash, out, seg, spring, mix } from './toile.js';
import { note, spaced } from './son.js';

/** Durée en tête d'affiche : « 3 h 10 », « 45 min », « 128 h ». */
const spell = (s) => (s < 172800 ? f.duration(s * 1000).replace(/\u00a000$/, '') : `${f.int(s / 3600)}\u00a0h`);
let flame = null;

/** Une journée se découpe en heures, une période en jours ; au-delà, en semaines. Chaque colonne : { from, to, seconds, by }, from et to en colonnes. */
export function slices(F, max) {
  const { focus } = F;
  if (F.oneDay) {
    const used = F.days.flatMap((d) => (d.cost > 0 ? [d.hour, d.hour + 1] : [])).concat(focus.spans.flat());
    let a = Math.floor(Math.min(...used)), z = Math.ceil(Math.max(...used));
    while (z - a < 8) { if (z < 24) z++; if (z - a < 8 && a > 0) a--; }
    return { a, z, list: F.days.slice(a, z).map((d) => ({ by: d.by })), spans: focus.spans.map(([p, q]) => [p - a, q - a]) };
  }
  const list = F.bars(max);
  // Même découpage que les colonnes de tokens : les jours de l'une sont ceux de l'autre.
  return { a: 0, z: list.length, list: list.map((b) => ({ ...b, seconds: F.days.reduce((n, d, i) => n + (d.date >= b.from && d.date <= b.to ? focus.days[i] ?? 0 : 0), 0) })), spans: null };
}

export default {
  id: 'focus', theme: 'rythme', name: 'Focus', pitch: 'Mes heures de focus et mes tokens, ensemble', length: 7, ready: 3.4,
  fits: (F) => !!F.focus,
  /** Le trait balaie la ligne de temps : les heures de focus en verre, les tokens en bois, ensemble. */
  sons(F, k, format) {
    const { list, spans } = slices(F, { large: 92, carre: 62, haut: 46 }[format]), n = list.length, cost = list.map((b) => Object.values(b.by).reduce((m, v) => m + v.cost, 0)), most = Math.max(...cost) || 1, held = list.map((b, i) => (spans ? spans.reduce((m, [p, q]) => m + Math.max(0, Math.min(q, i + 1) - Math.max(p, i)), 0) * 3600 : b.seconds)), long = Math.max(...held) || 1;
    k.souffle(0.45, 2.1, { env: (x) => bell(x, 0, 1) ** 0.5, f: (x) => mix(900, 2800, x), q: 2.2, gain: 0.035, pan: [-0.85, 0.85] });
    const play = (from, over, soft) => { for (const [at, i] of spaced(list.map((_, i) => from + (over * i) / n), soft ? 0.11 : 0.066)) { const pan = mix(-0.8, 0.8, i / n), a = held[i] / long, b = cost[i] / most; if (a > 0) k.verre(at + 0.03, { f: note(Math.round(mix(5, 12, a))), gain: mix(0.018, 0.034, a) * (soft ? 0.4 : 1), fall: 0.22, pan }); if (b > 0) k.lame(at + 0.05, { f: note(Math.round(mix(-7, 2, b))), gain: mix(0.028, 0.055, b) * (soft ? 0.35 : 1), fall: 0.17, pan }); } };
    k.lame(0.22, { f: note(-5), gain: 0.05, fall: 0.3 }); k.nombre(0.1, 2.4, { gain: 0.02 }); play(0.5, 2, false);
    k.nappe(0.4, 3.4, [-10, -5, -2].map((x) => note(x)), { gain: 0.042, env: (x) => (x < 0.62 ? (x / 0.62) ** 2 : (1 - (x - 0.62) / 0.38) ** 2) });
    k.elan(2.52, 1, { gain: 0.055 }); k.arrivee(2.52, [-5, -2, 0, 3, 5], { gain: 0.055 }); k.bulle(2.58, { f: 400, gain: 0.05, pan: 0.2 }); play(4, 1.4, true);
  },
  draw(s, F, t) {
    const { w, h, C, wide, format, g } = s, { focus } = F, L = {
      large: { size: 116, base: 212, cap: 24, y: 334, up: 72, gap: 20, down: 168, rows: 12, tag: 18, max: 92, pill: 30 },
      carre: { size: 138, base: 292, cap: 30, y: 630, up: 74, gap: 22, down: 184, rows: 10, tag: 24, max: 62, pill: 42 },
      haut: { size: 236, base: 460, cap: 42, y: 1000, up: 160, gap: 48, down: 440, rows: 19, tag: 31, max: 46, pill: 46 },
    }[format];
    s.head(F.period, t);

    // Les deux nombres : le temps, puis tous les tokens de la période, le même total que dans l'app. Ce qui est parti pendant le focus est dit à part.
    const time = spell(focus.seconds), o = { size: L.size, weight: 600, tight: -0.055 }, room = w - 2 * s.mx, about = focus.guessed ? 'environ ' : '', during = (focus.guessed ? '≈\u00a0' : '') + (F.amounts ? f.cost(focus.cost) : f.tokens(focus.tokens));
    const rate = focus.perHour > 0 && (F.amounts ? `${f.axisCost(focus.perHour)} l’heure` : `${f.tokens(focus.tokens / (focus.seconds / 3600))} tokens l’heure`);
    const stacked = !wide, half = stacked ? room : room / 2 - 20, size = Math.min(s.fit(time, half, o), s.fit(F.hero, half, o)), second = stacked ? L.base + size * (format === 'haut' ? 1.42 : 1.36) : L.base, x2 = stacked ? s.mx : w - s.mx, side = stacked ? 'left' : 'right';
    // Une virgule descend sous la ligne : les deux légendes côte à côte s'alignent sur la plus basse.
    const dip = stacked ? null : Math.max(s.dip(time, size), s.dip(F.hero, size));
    s.count(time, s.mx - size * 0.05, L.base, t - 0.1, { ...o, size, over: 2.4 });
    s.text(rate ? `de focus, à ${about}${rate}` : 'de focus', s.mx, L.base + (dip ?? s.dip(time, size)) + L.cap * 1.6, { size: L.cap, color: C.sourd, part: seg(t, 0.35, 0.8) });
    s.count(F.hero, x2 - (stacked ? size * 0.05 : 0), second, t - 0.1, { ...o, size, align: side, over: 2.4 });
    s.text(`${F.amounts ? 'de tokens' : 'tokens'} en tout${F.filtered ? ', sélection filtrée' : F.cloud ? ', cloud compris' : ''}`, x2, second + (dip ?? s.dip(F.hero, size)) + L.cap * 1.6, { size: L.cap, color: C.sourd, align: side, part: seg(t, 0.75, 1.25) });

    const k = slices(F, L.max), n = k.list.length, slot = room / n, air = Math.min(slot * 0.2, 14), bw = slot - air, floor = L.y + L.up, top = floor + L.gap, pitch = L.down / L.rows, ch = pitch * 0.74, r = Math.min(ch * 0.34, bw * 0.3), at = (i) => s.mx + slot * i + air / 2;
    // Le temps avance de gauche à droite : tout naît à son passage.
    const sweep = seg(t, 0.5, 2.5), edge = sweep * n, born = (i) => 0.5 + (2 * i) / n;
    s.layer('piste', () => { if (k.spans) s.box(s.mx, L.y, room, L.up, 16, C.eteint); else s.cells(C.eteint, k.list.map((_, i) => [at(i), L.y, bw, L.up]), Math.min(8, bw * 0.24)); s.cells(C.eteint, k.list.flatMap((_, i) => Array.from({ length: L.rows }, (_, c) => [at(i), top + c * pitch + (pitch - ch) / 2, bw, ch])), r); });

    // En haut, le focus : des blocs à l'heure exacte pour une journée, une barre par jour sinon.
    if (k.spans) {
      for (const [p, q] of k.spans) { const z = Math.min(q, edge); if (z > p) { const x = s.mx + p * slot, bwide = Math.max(4, (z - p) * slot - 2); s.box(x, L.y, bwide, L.up, 16, C.encre); } }
    } else {
      const most = Math.max(...k.list.map((b) => b.seconds)) || 1;
      k.list.forEach((b, i) => { if (!(b.seconds > 0)) return; const high = Math.max(5, L.up * (b.seconds / most)) * Math.min(1.06, Math.max(0, spring(t - born(i)))) * (1 - 0.3 * bell(t, 4 + (1.4 * (i + 0.5)) / n, 4.4 + (1.4 * (i + 0.5)) / n)); if (high > 0) s.box(at(i), floor - high, bw, high, Math.min(8, bw * 0.24), C.encre); });
    }
    // En dessous, les tokens : ils tombent du focus vers le bas, un étage à la fois, à la couleur de leur outil.
    const cost = (b) => Object.values(b.by).reduce((m, v) => m + v.cost, 0), peak = Math.max(...k.list.map(cost)), unit = peak / L.rows || 1, by = {};
    k.list.forEach((b, i) => {
      const level = L.rows * Math.max(0, spring(t - born(i) - 0.12));
      for (const [key, from, to] of cells(b.by, 'cost', unit)) for (let c = from; c < Math.min(to, L.rows); c++) if (c < level) (by[sourceClass(key)] ??= []).push([at(i), top + c * pitch + (pitch - ch) / 2, bw, ch]);
    });
    for (const [cls, list] of Object.entries(by)) s.cells(s.ink[cls], list, r);
    // Le temps repasse une fois : chaque jour s'éclaire quand il le croise.
    const later = seg(t, 4, 5.4);
    k.list.forEach((b, i) => { const glow = flash(t, 4 + (1.4 * (i + 0.5)) / n); if (glow < 0.02) return; const list = []; for (const [, from, to] of cells(b.by, 'cost', unit)) for (let c = from; c < Math.min(to, L.rows); c++) list.push([at(i), top + c * pitch + (pitch - ch) / 2, bw, ch]); g.globalAlpha = 0.6 * glow; s.cells('#ffffff', list, r); g.globalAlpha = 1; });
    for (const sweep of [seg(t, 0.5, 2.5), later]) if (sweep > 0 && sweep < 1) { g.globalAlpha = Math.min(1, 6 * sweep, 6 * (1 - sweep)); s.box(s.mx + sweep * room - 2, L.y - 12, 4, L.up + L.gap + L.down + 24, 2, PIC); g.globalAlpha = 1; }

    // Les deux étages se nomment : la flamme de Promethee pour le focus, les pastilles pour les outils.
    const line = L.y - L.tag * 1.15, mark = L.tag * 1.25, q = out(seg(t, 0.2, 0.6));
    if (q > 0) { g.save(); g.globalAlpha = q; g.translate(s.mx, line - mark * 0.86); g.scale(mark / 16, mark / 16); g.fillStyle = C.encre; g.fill(flame ??= new Path2D(FORME)); g.restore(); g.globalAlpha = 1; }
    s.text('Promethee', s.mx + mark * 1.35, line, { size: L.tag * 1.1, weight: 600, tight: -0.02, alpha: q });
    if (F.who.length) s.legend(F.who.map((x) => ({ name: x.name, color: s.ink[x.cls] })), w - s.mx, line, t - 0.7, { size: L.tag * 1.1, align: 'right', max: room * 0.7 });
    const foot = top + L.down + L.tag * 1.6, note = { size: L.tag, mono: true, color: C.sourd, alpha: out(seg(t, 0.4, 0.8)) };
    if (F.oneDay) { const every = [1, 2, 3, 4, 6].find((e) => slot * e >= L.tag * 4.2) ?? 6; for (let i = 0; i <= n; i += every) if (i === 0 || i === n || n - i >= every * 0.75) s.text(f.hour(k.a + i), s.mx + slot * i, foot, { ...note, align: i === 0 ? 'left' : i === n ? 'right' : 'center' }); }
    else { s.text(f.dayShort(F.from), s.mx, foot, note); if (F.to !== F.from) s.text(f.dayShort(F.to), w - s.mx, foot, { ...note, align: 'right' }); }

    // Ce qui est parti pendant le focus, posé entre les deux nombres.
    if (focus.tokens > 0) {
      const said = `${during}${F.amounts ? '' : ' tokens'} en focus`, x = stacked ? w - s.mx : s.mx + (s.width(time, { ...o, size }) + room - s.width(F.hero, { ...o, size })) / 2, y = L.base - size * (stacked ? 0.34 : 0.36), tag = { size: L.pill, weight: 600, tight: -0.02 };
      const free = stacked ? room - s.width(time, { ...o, size }) - 40 : room - s.width(time, { ...o, size }) - s.width(F.hero, { ...o, size }) - 60, wanted = s.width(said, tag) + L.pill * 0.9;
      if (free > wanted * 0.55) s.pill(said, x, y, t - 2.5, { size: L.pill * Math.min(1, free / wanted), align: stacked ? 'right' : 'center', turn: -0.04 });
    }
    s.foot(t, Math.sin(Math.PI * seg(t, 2.5, 3.1)));
  },
};
