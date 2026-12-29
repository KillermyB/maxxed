// Le résumé : l'image d'origine, avec tout dessus. Le total, le multiple, les jours, les projets et les modèles.
import * as f from '../format.js';
import { columns, ruler } from './egaliseur.js';
import { bell, out, seg, spring, mix } from './toile.js';
import { note } from './son.js';

/** Les instants que le dessin et le son partagent. x : la place d'une colonne, de 0 à 1. */
const MONTE = 1.9, TOURNE = 0.18 + MONTE, POSE = TOURNE + 0.03; // le dernier chiffre tourne, puis il est en place
const OUVRE = 0.45, OUVERT = OUVRE + 0.23; // l'encre du multiple part, puis touche son bord
const debout = (x) => 0.08 + 0.3 * x, DEBOUT = 0.25; // une colonne pousse, et atteint sa hauteur DEBOUT plus tard
const retour = (x) => 3.8 + 0.7 * x, CRETE = 0.17; // la dernière vague, comptée depuis la droite, et sa crête
const LISTES = [0.3, 0.365], ligne = (from, i) => from + 0.12 + 0.13 * i, CALE = 0.42; // projets et modèles s'alternent ; barre et montant se calent ensemble
const combien = (format) => (format === 'haut' ? 4 : 3);

export default {
  id: 'resume', theme: 'total', name: 'Résumé', pitch: 'Tout, d’un coup d’œil', length: 6.5, ready: 2.9,
  /** Tout arrive d'un coup : un glissando de colonnes, les listes qui se déroulent, et l'accord. */
  sons(F, k, format) {
    const haut = format === 'haut';
    k.souffle(0.2, 0.5, { env: (x) => (1 - x) ** 1.5 * Math.min(1, x * 12), f: (x) => mix(500, 2600, x), gain: 0.08, pan: [-0.7, 0.7] });
    for (let i = 0; i < 9; i++) k.lame(debout(i / 8) + DEBOUT, { f: note(i - 2), gain: 0.03, fall: 0.1, pan: mix(-0.8, 0.8, i / 8) });
    if (F.ratio >= 1) k.bulle(OUVERT, { f: 360, gain: 0.07, pan: haut ? -0.6 : 0.75 });
    [F.projects, F.models].forEach((items, m) => items.slice(0, combien(format)).forEach((_, i) => k.carreau(ligne(LISTES[m], i) + CALE, { f: note(3 - i + m * 5, 587), gain: 0.022, pan: haut ? 0.2 : m - 0.5 })));
    k.nappe(0.2, (POSE - 0.2) / 0.6, [-10, -5, -2].map((x) => note(x)), { gain: 0.05, env: (x) => (x < 0.6 ? (x / 0.6) ** 1.6 : (1 - (x - 0.6) / 0.4) ** 2) });
    k.nombre(0.03, MONTE, { gain: 0.036, pan: { large: -0.5, carre: -0.4, haut: -0.25 }[format] }); k.elan(POSE, 1, { gain: 0.06 }); k.arrivee(POSE, [-5, -2, 0, 3, 5], { gain: 0.055 });
    for (let i = 0; i < 8; i++) k.verre(retour(i / 7) + CRETE, { f: note(12 - i), gain: 0.013, fall: 0.16, pan: mix(0.8, -0.8, i / 7) });
  },
  draw(s, F, t) {
    const { w, h, C, wide, format } = s, L = {
      large: { size: 118, base: 200, cap: 23, chip: 72, y: 262, high: 190, rows: 18, max: 92, list: 520, step: 30, font: 20 },
      carre: { size: 176, base: 306, cap: 32, chip: 84, y: 420, high: 260, rows: 20, max: 64, list: 792, step: 42, font: 26 },
      haut: { size: 220, base: 420, cap: 42, chip: 116, y: 690, high: 396, rows: 25, max: 48, list: 1214, step: 51, font: 33 },
    }[format];
    s.head(F.period, t);
    const chip = F.ratio >= 1, value = chip ? f.times(F.ratio) : '', o = { size: L.size, weight: 600, tight: -0.055 }, side = chip && format !== 'haut' ? s.width(value, { size: L.chip, weight: 600, tight: -0.04 }) + L.chip * 0.4 + 40 : 0, size = s.fit(F.hero, w - 2 * s.mx - side, o), y1 = L.base + L.cap * 1.6 + s.dip(F.hero, size);
    s.count(F.hero, s.mx - size * 0.05, L.base, t - 0.03, { ...o, size, over: MONTE });
    s.text(`${F.amounts ? `au tarif API, ${F.tokens} tokens` : `tokens avec ${F.names || 'mes agents'}`}${F.filtered ? ', sélection filtrée' : ''}`, s.mx, y1, { size: L.cap, color: C.sourd, part: seg(t, 0.3, 0.85), max: chip && format !== 'haut' ? w * 0.56 : w - 2 * s.mx });
    if (chip) {
      const q = t - OUVRE, over = TOURNE - OUVRE - 0.2, y = format === 'haut' ? L.base + L.cap * 1.6 + L.chip * 1.3 : L.base - (L.size - L.chip) * 0.1;
      if (format === 'haut') { const bw = s.mark(value, s.mx, y, q, { size: L.chip, over }); s.text('le prix de mes', s.mx + bw + 26, y - L.cap * 0.95, { size: L.cap, color: C.sourd, part: seg(q, 0.2, 0.7) }); s.text('abonnements', s.mx + bw + 26, y + L.cap * 0.2, { size: L.cap, color: C.sourd, part: seg(q, 0.3, 0.8) }); }
      else { s.mark(value, w - s.mx, y, q, { size: L.chip, align: 'right', over }); s.text('le prix de mes abonnements', w - s.mx, y1, { size: L.cap * 0.92, color: C.sourd, align: 'right', part: seg(q, 0.2, 0.7) }); }
    }
    const k = columns(s, F, { x: s.mx, y: L.y, w: w - 2 * s.mx, h: L.high, rows: L.rows, max: L.max, t, bw: 60, level: (i, n, goal) => goal * spring(t - debout(i / n)) + (goal && goal < L.rows - 2 ? 2 * bell(t, POSE + (0.33 * i) / n, POSE + 0.45 + (0.33 * i) / n) + 2 * bell(t, retour(1 - i / n), retour(1 - i / n) + 0.6) : 0) });
    const small = L.font * 0.86, under = L.y + L.high + small * 1.5;
    ruler(s, F, k, under, small, out(seg(t, 0.4, 0.8)), [0]);
    s.legend(F.who.map((x) => ({ name: x.name, color: s.ink[x.cls] })), k.at(0) + (k.dated - s.mx) / 2, under, t - 0.6, { size: small, align: 'center', max: k.dated - s.mx - small * 12 });

    const gap = wide ? 64 : 56, two = format !== 'haut', cw = two ? (w - 2 * s.mx - gap) / 2 : w - 2 * s.mx, n = combien(format);
    const list = (title, items, x, y, from) => {
      s.text(title, x, y, { size: L.font * 0.9, color: C.sourd, part: seg(t, from, from + 0.4) });
      const best = items[0]?.[1] || 1, o = { size: L.font * 0.95, mono: true }, room = Math.min(cw * 0.22, cw * 0.45 - Math.max(0, ...items.map(([, c]) => s.width(F.money(c), o))) - L.font);
      items.forEach(([name, cost], i) => {
        const at = ligne(from, i), line = y + L.step * (i + 1.08), bar = room * (cost / best);
        s.text(name, x, line, { size: L.font, part: seg(t, at, at + 0.45), max: cw * 0.52 });
        if (room > 8) s.box(x + cw * 0.55, line - L.font * 0.5, Math.max(4, bar) * out(seg(t, at + 0.1, at + 0.65)), L.font * 0.34, L.font * 0.1, i ? C.barre : C.encre);
        s.text(F.money(cost), x + cw, line, { ...o, align: 'right', part: seg(t, at + 0.15, at + 0.5) });
      });
    };
    list(`Projets${F.guessed ? ', en partie estimés' : ''}`, F.projects.slice(0, n), s.mx, L.list, LISTES[0]);
    list('Modèles', F.models.slice(0, n), two ? s.mx + cw + gap : s.mx, two ? L.list : L.list + L.step * (n + 1.35), LISTES[1]);
    s.foot(t);
  },
};
