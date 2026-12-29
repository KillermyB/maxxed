// Un palier débloqué : son aura en grand, le chiffre au cœur. Un dessin par famille ; il ne vient qu'avec la rubrique Records.
import * as f from '../format.js';
import { aura, HEART, partAt, PITCH, zoom } from '../aura.js';
import { AURAS, deed, FAMILIES, figure } from '../paliers.js';
import { sides, sourceClass } from '../sources.js';
import { bell, mix, out, seg, spring, TAILLES } from './toile.js';
import { note } from './son.js';

const NAMES = { serie: 'Série', jour: 'Meilleur jour', total: 'Tokens' };
const PITCHES = { serie: 'Ma plus longue série, en aura', jour: 'Mon plus gros jour, en aura', total: 'Tous mes tokens, en aura' };

// Les instants que le dessin et la partition partagent. Un ressort touche sa taille PLEIN secondes après son départ.
const PLEIN = 0.252, TOUR = 0.42, born = (ring, at) => 0.06 + ring * 0.16 + at * TOUR;
const OFF = 0.03, OVER = 2.34, POSE = OFF + 0.15 + OVER + 0.06; // le dernier chiffre finit de tourner
const PILL = 2.6, ONDES = [[2.6, 3.8], [4.5, 5.8]], LARGE = 0.13, radius = (ring) => HEART + (ring + 0.5) * PITCH;
/** Le front d'une onde, et l'instant où il passe à un rayon. */
const DEDANS = HEART * 0.6, DEHORS = 1.25, passe = (at, [a, z]) => a + ((z - a) * (at - DEDANS)) / (DEHORS - DEDANS);
/** L'angle d'un carreau : sa couronne finit de tourner, puis se balance avec la seconde onde. */
const angle = (a, ring, t) => a + (ring % 2 ? -1 : 1) * (0.16 * bell(t, 4.4, 6) ** 2 - (1 - out(seg(t, 0.1, 2.4))) * 1.1);
const place = (format, level) => { const [w] = TAILLES[format], { x, y, r } = { large: { x: w - 56 - 282, y: 352, r: 282 }, carre: { x: w / 2, y: 446, r: 292 }, haut: { x: w / 2, y: 690, r: 462 } }[format]; return { w, x, y, most: r, r: r * zoom(level) }; };

const make = (id) => ({
  id: `palier-${id}`, theme: 'records', name: NAMES[id], pitch: PITCHES[id], length: 7.5, ready: 4, fits: (F) => !!F.records?.[id],
  /** Pour un lecteur d'écran. */
  says: (F) => `${AURAS[F.records[id].level - 1]}, ${id === 'jour' && !F.amounts ? `palier ${F.records[id].level} sur ${F.records[id].of}` : deed(F.records[id], F.records.unit)}`,
  /** Les couronnes s'ouvrent l'une après l'autre, une voix de plus à chacune : plus l'aura est haute, plus l'arrivée est grande. */
  sons(F, k, format) {
    const { level } = F.records[id], u = (level - 1) / (AURAS.length - 1), notes = [-5, 0, 3, 5, 7, 8, 10].slice(0, Math.max(3, level));
    const { w, x, r } = place(format, level), side = (u) => ((x + u * r) / w) * 2 - 1;
    for (let ring = 0; ring < level; ring++) {
      const n = 5 + ring * 2, edge = radius(ring), way = ring % 2 ? 1 : -1;
      for (let j = 0; j < n; j++) { const at = born(ring, j / n) + PLEIN; k.verre(at, { f: note(ring * 2 + (j % 3)), gain: 0.03 * mix(1, 0.6, ring / 7), fall: 0.26, pan: side(edge * Math.cos(angle((j / n) * 2 * Math.PI - Math.PI / 2, ring, at))) }); }
      k.souffle(born(ring, 0), TOUR + PLEIN, { f: (u) => mix(400, 1200 + 300 * ring, u), gain: 0.04, pan: [side(edge * way), side(-edge * way)] });
    }
    k.nappe(0.2, 4.2, [-10, -5, -2, 0].map((x) => note(x)), { gain: mix(0.06, 0.09, u), env: (x) => (x < 0.54 ? (x / 0.54) ** 1.4 : (1 - (x - 0.54) / 0.46) ** 1.6) });
    k.nombre(OFF, OVER, { gain: 0.05, pan: side(0) }); k.elan(POSE, 1.3, { gain: mix(0.05, 0.1, u) }); k.arrivee(POSE, notes, { gain: 0.055, sol: mix(0.7, 1.4, u), eclat: mix(0.5, 1.4, u), fall: mix(0.8, 1.5, u), creux: 0.25 });
    // L'onde s'entend quand elle entre dans la première couronne ; l'étiquette, quand elle touche sa taille.
    const entre = passe(radius(0) - LARGE, ONDES[0]); k.souffle(entre, ONDES[0][1] - entre, { env: (u) => (1 - u) ** 1.4 * Math.min(1, u * 12), f: (u) => mix(700, 2600, u), gain: 0.06, pan: [side(-0.3), side(0.3)] });
    k.bulle(PILL + PLEIN, { f: 420, gain: 0.045, pan: { large: -0.68, carre: 0.6, haut: -0.42 }[format] });
    const [from, to] = ONDES[1]; k.souffle(from, to - from, { f: (u) => mix(400, 1800, u), gain: 0.04, pan: side(0) });
    for (let ring = 0; ring < level; ring++) k.verre(passe(radius(ring), ONDES[1]), { f: note(3 + ring), gain: 0.022, fall: 0.25, pan: side(radius(ring) * (ring % 2 ? -0.7 : 0.7)) });
  },
  draw(s, F, t) {
    const { C, wide, format, g } = s, B = F.records[id], unit = F.records.unit, hush = id === 'jour' && !F.amounts;
    const { w, x, y, most, r } = place(format, B.level);
    s.head(F.period, t, wide ? { edge: x - most - 20, side: 'left' } : {});

    // Les couronnes s'ouvrent depuis le cœur en tournant, puis une onde les traverse quand l'étiquette tombe.
    const wave = seg(t, ...ONDES[1]) || seg(t, ...ONDES[0]), front = mix(DEDANS, DEHORS, wave), by = new Map();
    for (const c of aura(B.level)) {
      const k = Math.max(0, spring(t - born(c.ring, c.at))); if (k <= 0) continue;
      const ring = radius(c.ring), push = wave > 0 && wave < 1 ? Math.max(0, 1 - Math.abs(ring - front) / LARGE) * (1 - wave) : 0;
      const a = angle(c.a, c.ring, t), far = r * (ring * mix(0.72, 1, Math.min(k, 1.06)) + push * 0.05), side = r * PITCH * 0.72 * c.z * k * (1 + push * 0.5), color = s.ink[sourceClass(partAt(B.parts, c.at))];
      if (!by.has(color)) by.set(color, []);
      by.get(color).push([x + Math.cos(a) * far, y + Math.sin(a) * far, a, side / 2]);
    }
    for (const [color, list] of by) {
      g.fillStyle = color; g.beginPath();
      for (const [cx, cy, a, e] of list) { const c = Math.cos(a) * e, n = Math.sin(a) * e; g.moveTo(cx + c - n, cy + n + c); g.lineTo(cx + c + n, cy + n - c); g.lineTo(cx - c + n, cy - n - c); g.lineTo(cx - c - n, cy - n + c); g.closePath(); }
      g.fill();
    }

    // Le chiffre et son unité tiennent dans le cœur.
    const [value, word] = hush ? [f.int(B.level), `sur ${B.of}`] : figure(B, unit), o = { weight: 600, tight: -0.05 }, size = s.fit(value, r * HEART * 1.5, { ...o, size: r * 0.42 }), small = r * 0.115;
    const base = y + size * 0.36 - small * 0.45;
    s.count(value, x, base, t - OFF, { ...o, size, align: 'center', over: OVER });
    s.text(word, x, base + small * 1.35, { size: small, weight: 500, color: C.sourd, align: 'center', part: seg(t, 0.4, 0.8) });

    // Le nom de l'aura, ce qu'elle demande, et le jour où elle est tombée.
    const left = s.mx, room = wide ? x - most - left - 24 : w - 2 * left, title = AURAS[B.level - 1], big = s.fit(title, format === 'carre' ? room * 0.6 : room, { ...o, size: { large: 128, carre: 116, haut: 190 }[format] }), plain = { large: 30, carre: 32, haut: 48 }[format];
    const top = { large: 330, carre: 858, haut: 1330 }[format];
    s.text(title, left - big * 0.04, top, { ...o, size: big, part: seg(t, 0.25, 0.85) });
    const about = hush ? (unit === 'semaine' ? 'ma plus grosse semaine' : 'mon plus gros jour') : deed(B, unit), line = { size: plain, weight: 600, tight: -0.02 };
    line.size = s.fit(about, room, line);
    s.text(about, left, top + plain * 1.75, { ...line, part: seg(t, 0.6, 1.1) });
    const rank = hush ? '' : `palier ${B.level} sur ${B.of}`, when = `atteint le ${f.dayYear(B.date)}`, quiet = { size: plain * 0.82, color: C.sourd };
    if (format === 'carre') {
      s.text(rank, w - left, top + plain * 1.75, { ...quiet, align: 'right', part: seg(t, 0.8, 1.3) });
      s.pill(when, w - left, top - plain * 0.6, t - PILL, { size: plain * 0.86, align: 'right' });
    } else {
      s.text(rank, left, top + plain * 3.1, { ...quiet, part: seg(t, 0.8, 1.3) });
      s.pill(when, left, top + plain * (hush ? 3.5 : 4.7), t - PILL, { size: plain * 0.86, align: 'left' });
      const who = sides(B.parts.filter(([, share]) => share > 0.02).map(([key, cost]) => ({ key, cost, label: key }))).map((p) => F.who.find((x) => x.name === p.name || x.id === p.id) ?? p);
      if (who.length > 1) s.legend(who.map((x) => ({ name: x.name, color: s.ink[x.cls] })), left, wide ? 582 : top + plain * 7, t - 0.9, { size: wide ? 20 : 30, max: room });
    }
    s.foot(t, Math.sin(Math.PI * seg(t, 2.6, 3.2)));
  },
});
export const PALIERS = FAMILIES.map(make);
