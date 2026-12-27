// Les jours : un point par jour, une colonne par semaine. L'histoire est la régularité, pas l'argent.
import * as f from '../format.js';
import { clamp, mix, out, seg, spring, PIC } from './toile.js';
import { sourceClass, sourceRank } from '../sources.js';

/** Place de chaque point dans sa grille. Une journée seule devient 24 heures, de haut en bas puis de gauche à droite.
 *  weeks : semaines par colonne, pour qu'une année remplisse aussi un format haut. */
function place(F, weeks = 1) {
  if (F.oneDay) return { cols: 6, rows: 4, at: (i) => [Math.floor(i / 4), i % 4] };
  const first = (f.parseDay(F.days[0].date).getDay() + 6) % 7, short = F.days.length <= 7;
  if (short) return { cols: F.days.length, rows: 1, at: (i) => [i, 0] };
  const rows = 7 * weeks;
  return { cols: Math.ceil((first + F.days.length) / rows), rows, at: (i) => [Math.floor((first + i) / rows), (first + i) % rows] };
}

export default {
  id: 'jours', name: 'Jours', pitch: 'Ma régularité, point par point', length: 7.5, ready: 4,
  draw(s, F, t) {
    const { w, h, C, wide, format, g } = s, n = F.days.length; let P = place(F);
    // Peu de semaines : les points à côté du texte. Beaucoup : le texte au-dessus, les points sur toute la largeur.
    const beside = P.rows > 1 && P.cols <= { large: 17, carre: 6, haut: 0 }[format], base = { large: beside ? 356 : 248, carre: 342, haut: 460 }[format], cap = { large: 34, carre: 40, haut: 50 }[format], most1 = { large: beside ? 270 : 180, carre: 230, haut: 300 }[format];
    const R = beside ? (wide ? { x: 600, y: 120, w: 624, h: 484 } : { x: 520, y: 400, w: 488, h: 536 }) : { large: { x: 56, y: 330, w: 1168, h: 262 }, carre: { x: 72, y: 610, w: 936, h: 326 }, haut: { x: 72, y: 820, w: 936, h: 830 } }[format];
    const cell = (p) => Math.min(R.w / p.cols, R.h / p.rows);
    if (P.rows === 7) P = [1, 2, 3].map((k) => place(F, k)).reduce((a, b) => (cell(b) > cell(a) ? b : a));
    const step = Math.min(R.w / P.cols, R.h / P.rows), sx = Math.min(R.w / P.cols, step * 1.25), sy = Math.min(R.h / P.rows, step * 1.25), most = Math.min(sx, sy) * 0.46;
    const x0 = R.x + (R.w - sx * P.cols) / (beside ? 1 : 2), y0 = R.y + (R.h - sy * P.rows) / 2;
    const costs = F.days.map((d) => d.cost).filter((c) => c > 0).sort((a, b) => a - b), ref = costs[Math.floor(costs.length * 0.95)] || 1;
    const when = (i) => 0.02 + (0.6 * i) / Math.max(1, n - 1), spot = (i) => { const [c, r] = P.at(i); return [x0 + sx * (c + 0.5), y0 + sy * (r + 0.5)]; };

    s.head(F.period, t);
    // La plus longue série : une gélule par semaine, qui se remplit jour après jour.
    const run = F.streak, shown = run.n > 1 ? run.n * out(seg(t, 1.35, 2.35)) : 0;
    if (shown > 0) {
      const byCol = new Map();
      for (let k = 0; k < Math.ceil(shown); k++) { const [c, r] = P.at(run.from + k), part = Math.min(1, shown - k), key = P.rows === 1 ? 'r' : c; if (!byCol.has(key)) byCol.set(key, { a: P.at(run.from + k), z: [c, r], part }); else Object.assign(byCol.get(key), { z: [c, r], part }); }
      g.strokeStyle = C.encre; g.lineCap = 'round'; g.lineWidth = Math.max(1.5, most * 0.12);
      for (const { a, z, part } of byCol.values()) {
        const e = most * 1.13, flat = P.rows === 1, len = flat ? (z[0] - a[0] - 1 + part) * sx : (z[1] - a[1] - 1 + part) * sy, ax = x0 + sx * (a[0] + 0.5), ay = y0 + sy * (a[1] + 0.5);
        g.beginPath(); g.roundRect(ax - e, ay - e, 2 * e + (flat ? Math.max(0, len) : 0), 2 * e + (flat ? 0 : Math.max(0, len)), e); g.stroke();
      }
    }
    // Chaque point est partagé entre ses fournisseurs, comme une colonne vue de dessus.
    const ring = seg(t, 2.6, 3.9), from = F.best >= 0 ? spot(F.best) : [R.x, R.y], reach = Math.hypot(R.w, R.h) * 1.1, faint = [], groups = {};
    F.days.forEach((d, i) => {
      let [x, y] = spot(i); const q = spring(t - when(i));
      if (ring > 0 && ring < 1) { const dx = x - from[0], dy = y - from[1], far = Math.hypot(dx, dy) || 1, band = Math.max(0, 1 - Math.abs(far - ring * reach) / (most * 2.6)) * (1 - ring); x += (dx / far) * band * most * 0.55; y += (dy / far) * band * most * 0.55; }
      if (!(d.cost > 0)) { faint.push([x, y, most * 0.16 * Math.min(1, q)]); return; }
      const r = most * mix(0.3, 1, Math.min(1, Math.sqrt(d.cost / ref))) * Math.max(0, q), parts = Object.entries(d.by).filter(([, v]) => v.cost > 0).sort(([a], [z]) => sourceRank(a) - sourceRank(z)), all = parts.reduce((m, [, v]) => m + v.cost, 0);
      let sum = 0;
      for (const [key, v] of parts) {
        const lo = y + r - 2 * r * (sum / all); sum += v.cost; const hi = y + r - 2 * r * (sum / all), a = Math.acos(clamp((lo - y) / r, -1, 1)), z = Math.acos(clamp((hi - y) / r, -1, 1));
        (groups[sourceClass(key)] ??= []).push([x, y, r, a, z]);
      }
    });
    g.fillStyle = C.barre; g.beginPath(); for (const [x, y, r] of faint) if (r > 0) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); } g.fill();
    // Tranche d'un disque entre deux hauteurs : deux arcs symétriques autour de la verticale.
    for (const [cls, list] of Object.entries(groups)) {
      g.fillStyle = s.ink[cls]; g.beginPath();
      for (const [x, y, r, a, z] of list) if (r > 0.1) { g.moveTo(x + r * Math.sin(a), y + r * Math.cos(a)); g.arc(x, y, r, Math.PI / 2 - a, Math.PI / 2 - z, true); g.arc(x, y, r, Math.PI / 2 + z, Math.PI / 2 + a, true); g.closePath(); }
      g.fill();
    }
    // Le plus gros jour : un anneau citron autour du point, et son étiquette à côté du texte.
    if (F.best >= 0 && t > 2.5) {
      const [x, y] = spot(F.best), q = spring(t - 2.5); g.strokeStyle = PIC; g.lineWidth = Math.max(3, most * 0.2) * q;
      g.beginPath(); g.arc(x, y, most * mix(1.7, 1.02, q), 0, 7); g.stroke();
    }

    const [a, b] = F.oneDay ? ['heure', 'heures'] : ['jour', 'jours'], hero = f.int(F.active), word = F.active < 2 ? a : b, whole = s.width(hero, { size: most1, weight: 600, tight: -0.05 }) + most1 * 0.1 + s.width(word, { size: most1 * 0.36, weight: 600, tight: -0.03 }), big = Math.min(most1, (most1 * (beside && wide ? x0 - s.mx - 34 : w - 2 * s.mx)) / whole), o = { size: big, weight: 600, tight: -0.05 }, wide1 = s.width(hero, o);
    s.count(hero, s.mx - big * 0.04, base, t - 0.03, o);
    s.text(word, s.mx + wide1 + big * 0.1, base, { size: big * 0.36, weight: 600, tight: -0.03, part: seg(t, 0.25, 0.7) });
    s.text(`sur ${F.oneDay ? 24 : f.int(n)}`, s.mx + wide1 + big * 0.1, base - big * 0.36, { size: big * 0.2, color: C.sourd, part: seg(t, 0.35, 0.8) });
    const max = beside ? R.x + R.w - sx * P.cols - s.mx - 30 : w - 2 * s.mx, detail = cap * 0.76;
    s.text(`avec ${F.names || 'mes agents'}`, s.mx, base + cap * 1.55, { size: cap, weight: 600, tight: -0.02, part: seg(t, 0.4, 0.85), max: wide && !beside ? w * 0.5 : wide ? max : w - 2 * s.mx });
    const lines = [run.n > 1 && `${run.n} ${b} d’affilée`, `${F.hero}${F.amounts ? ' au tarif API' : ' de tokens'}`].filter(Boolean), y1 = base + cap * 1.55, record = F.best >= 0 && n > 1 && `record : ${F.when(F.days[F.best])}${F.amounts ? `, ${f.cost(F.days[F.best].cost)}` : ''}`;
    if (beside || !wide) {
      lines.forEach((x, i) => s.text(x, s.mx, y1 + detail * (1.75 + 1.4 * i), { size: detail, color: C.sourd, part: seg(t, 1.35 + i * 0.25, 1.9 + i * 0.25), max }));
      if (record) s.pill(record, s.mx, y1 + detail * (1.75 + 1.4 * lines.length) + detail * 0.35, t - 2.6, { size: detail * 0.9, align: 'left' });
    } else {
      if (record) s.pill(record, w - s.mx, y1 - detail * 0.35, t - 2.6, { size: detail, align: 'right' });
      lines.toReversed().forEach((x, i) => s.text(x, w - s.mx, y1 - detail * (1.9 + 1.4 * i), { size: detail, color: C.sourd, align: 'right', part: seg(t, 1.35 + i * 0.25, 1.9 + i * 0.25), max: w * 0.4 }));
    }
    if (F.who.length > 1 && (beside || !wide)) s.legend(F.who.map((x) => ({ name: x.name, color: s.ink[x.cls] })), beside ? s.mx : w - s.mx, beside ? R.y + R.h - (wide ? 4 : 14) : y1 + detail * 1.75, t - 0.9, { size: beside && wide ? 22 : detail * 0.9, align: beside ? 'left' : 'right' });
    s.foot(t, Math.sin(Math.PI * seg(t, 2.6, 3.2)));
  },
};
