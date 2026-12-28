// Le résumé : l'image d'origine, avec tout dessus. Le total, le multiple, les jours, les projets et les modèles.
import * as f from '../format.js';
import { columns, ruler } from './egaliseur.js';
import { bell, out, seg, spring, mix } from './toile.js';
import { note } from './son.js';

export default {
  id: 'resume', theme: 'total', name: 'Résumé', pitch: 'Tout, d’un coup d’œil', length: 6.5, ready: 2.9,
  /** Tout arrive d'un coup : un glissando de colonnes, les listes qui se déroulent, et l'accord. */
  sons(F, k) {
    for (let i = 0; i < 9; i++) k.lame(0.2 + 0.033 * i, { f: note(i - 2), gain: 0.03, fall: 0.1, pan: mix(-0.8, 0.8, i / 8) });
    k.souffle(0.2, 0.5, { env: (x) => (1 - x) ** 1.5 * Math.min(1, x * 12), f: (x) => mix(500, 2600, x), gain: 0.08, pan: [-0.7, 0.7] });
    if (F.ratio >= 1) k.bulle(0.42, { f: 360, gain: 0.07, pan: 0.5 });
    for (let i = 0; i < 3; i++) for (const [side, from] of [[-0.5, 0.3], [0.5, 0.4]]) k.carreau(from + 0.24 + i * 0.09, { f: note(3 - i + (side > 0 ? 5 : 0), 587), gain: 0.022, pan: side });
    k.nappe(0.2, 3, [-10, -5, -2].map((x) => note(x)), { gain: 0.05, env: (x) => (x < 0.6 ? (x / 0.6) ** 1.6 : (1 - (x - 0.6) / 0.4) ** 2) });
    const end = k.nombre(0.03, 1.9, { gain: 0.036 }); k.elan(end, 1, { gain: 0.06 }); k.arrivee(end, [-5, -2, 0, 3, 5], { gain: 0.055 });
    for (let i = 0; i < 8; i++) k.verre(3.95 + 0.085 * i, { f: note(12 - i), gain: 0.013, fall: 0.16, pan: mix(0.8, -0.8, i / 7) });
  },
  draw(s, F, t) {
    const { w, h, C, wide, format } = s, L = {
      large: { size: 118, base: 200, cap: 23, chip: 72, y: 262, high: 190, rows: 18, max: 92, list: 520, step: 30, font: 20, n: 3, foot: 0 },
      carre: { size: 176, base: 306, cap: 32, chip: 84, y: 420, high: 260, rows: 20, max: 64, list: 792, step: 42, font: 26, n: 3 },
      haut: { size: 220, base: 420, cap: 42, chip: 116, y: 690, high: 396, rows: 25, max: 48, list: 1214, step: 51, font: 33, n: 4 },
    }[format];
    s.head(F.period, t);
    const chip = F.ratio >= 1, value = chip ? f.times(F.ratio) : '', o = { size: L.size, weight: 600, tight: -0.055 }, side = chip && format !== 'haut' ? s.width(value, { size: L.chip, weight: 600, tight: -0.04 }) + L.chip * 0.4 + 40 : 0, size = s.fit(F.hero, w - 2 * s.mx - side, o), y1 = L.base + L.cap * 1.6 + s.dip(F.hero, size);
    s.count(F.hero, s.mx - size * 0.05, L.base, t - 0.03, { ...o, size });
    s.text(`${F.amounts ? `au tarif API, ${F.tokens} tokens` : `tokens avec ${F.names || 'mes agents'}`}${F.filtered ? ', sélection filtrée' : ''}`, s.mx, y1, { size: L.cap, color: C.sourd, part: seg(t, 0.3, 0.85), max: chip && format !== 'haut' ? w * 0.56 : w - 2 * s.mx });
    if (chip) {
      const q = t - 0.35, y = format === 'haut' ? L.base + L.cap * 1.6 + L.chip * 1.3 : L.base - (L.size - L.chip) * 0.1;
      if (format === 'haut') { const bw = s.mark(value, s.mx, y, q, { size: L.chip }); s.text('le prix de mes', s.mx + bw + 26, y - L.cap * 0.95, { size: L.cap, color: C.sourd, part: seg(q, 0.2, 0.7) }); s.text('abonnements', s.mx + bw + 26, y + L.cap * 0.2, { size: L.cap, color: C.sourd, part: seg(q, 0.3, 0.8) }); }
      else { s.mark(value, w - s.mx, y, q, { size: L.chip, align: 'right' }); s.text('le prix de mes abonnements', w - s.mx, y1, { size: L.cap * 0.92, color: C.sourd, align: 'right', part: seg(q, 0.2, 0.7) }); }
    }
    const k = columns(s, F, { x: s.mx, y: L.y, w: w - 2 * s.mx, h: L.high, rows: L.rows, max: L.max, t, bw: 60, level: (i, n, goal) => goal * spring(t - 0.08 - (0.3 * i) / n) + (goal && goal < L.rows - 2 ? 2 * Math.sin(Math.PI * seg(t, 1.7 + (0.6 * i) / n, 2.2 + (0.6 * i) / n)) + 2 * bell(t, 3.8 + 0.7 * (1 - i / n), 4.4 + 0.7 * (1 - i / n)) : 0) });
    const small = L.font * 0.86, under = L.y + L.high + small * 1.5;
    ruler(s, F, k, under, small, out(seg(t, 0.4, 0.8)), [0]);
    s.legend(F.who.map((x) => ({ name: x.name, color: s.ink[x.cls] })), k.at(0) + (k.dated - s.mx) / 2, under, t - 0.6, { size: small, align: 'center', max: k.dated - s.mx - small * 12 });

    const gap = wide ? 64 : 56, two = format !== 'haut', cw = two ? (w - 2 * s.mx - gap) / 2 : w - 2 * s.mx;
    const list = (title, items, x, y, from) => {
      s.text(title, x, y, { size: L.font * 0.9, color: C.sourd, part: seg(t, from, from + 0.4) });
      const best = items[0]?.[1] || 1, o = { size: L.font * 0.95, mono: true }, room = Math.min(cw * 0.22, cw * 0.45 - Math.max(0, ...items.map(([, c]) => s.width(F.money(c), o))) - L.font);
      items.forEach(([name, cost], i) => {
        const at = from + 0.12 + i * 0.09, line = y + L.step * (i + 1.08), bar = room * (cost / best);
        s.text(name, x, line, { size: L.font, part: seg(t, at, at + 0.45), max: cw * 0.52 });
        if (room > 8) s.box(x + cw * 0.55, line - L.font * 0.5, Math.max(4, bar) * out(seg(t, at + 0.1, at + 0.75)), L.font * 0.34, L.font * 0.1, i ? C.barre : C.encre);
        s.text(F.money(cost), x + cw, line, { ...o, align: 'right', part: seg(t, at + 0.15, at + 0.5) });
      });
    };
    list(`Projets${F.guessed ? ', en partie estimés' : ''}`, F.projects.slice(0, L.n), s.mx, L.list, 0.3);
    list('Modèles', F.models.slice(0, L.n), two ? s.mx + cw + gap : s.mx, two ? L.list : L.list + L.step * (L.n + 1.35), 0.4);
    s.foot(t);
  },
};
