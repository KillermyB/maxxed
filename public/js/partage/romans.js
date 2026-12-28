// Les romans : les tokens rangés sur des étagères. Un livre vaut toujours le même nombre de romans, écrit sur l'image.
import * as f from '../format.js';
import { split } from './multiple.js';
import { PIC, bell, chance, clamp, inout, out, seg, spring, mix } from './toile.js';
import { note, spaced } from './son.js';

/** Un roman de 300 pages fait environ 90 000 mots, et un mot français un peu plus d'un token. */
export const ROMAN = 120000;
/** Combien de romans vaut un livre dessiné : un compte rond, pour 24 à 90 livres. */
export const perBook = (n) => { let u = 1; for (let i = 0; n / u > 90; i++) u *= [2, 2.5, 2][i % 3]; return u; };

/** Range n livres sur les étagères : { shelf, x, w, h } en unités d'étagère, tous de largeur voisine et jamais deux fois pareils. */
export function shelve(n, shelves, room) {
  const per = Math.ceil(n / shelves), out = [];
  for (let k = 0; k < n; k++) out.push({ shelf: Math.floor(k / per), fat: 0.72 + 0.62 * chance(k + 7), high: 0.76 + 0.24 * chance(k + 91) });
  // Une étagère pleine l'est jusqu'au bord ; la dernière garde la même épaisseur de livre et de quoi laisser pencher le dernier.
  const fat = (i) => out.filter((b) => b.shelf === i).reduce((m, b) => m + b.fat, 0), usual = Array.from({ length: shelves }, (_, i) => fat(i)).reduce((a, b) => Math.max(a, b), 9); let at = 0, was = -1, unit = 0;
  for (const b of out) { if (b.shelf !== was) { at = 0; was = b.shelf; unit = b.shelf < shelves - 1 ? room / fat(b.shelf) : room / Math.max(usual, fat(b.shelf) * 1.08); } b.x = at; b.w = b.fat * unit; at += b.w; }
  return out;
}

export default {
  id: 'romans', theme: 'total', name: 'Romans', pitch: 'Tout ce que mes agents ont lu, en livres', length: 7.5, ready: 3.8,
  fits: (F) => F.rawTokens >= 10 * ROMAN,
  /** Les livres se rangent un à un, chacun son poids, le dernier s'appuie ; puis quelqu'un en feuillette trois. */
  sons(F, k) {
    const novels = Math.round(F.rawTokens / ROMAN), n = Math.max(1, Math.round(novels / perBook(novels))), land = (i) => 0.26 + 1.75 * (i / n) ** 0.85, pan = (i) => 0.45 + 0.4 * Math.sin(i * 0.9), last = land(n - 1);
    for (let i = 0; i < 3; i++) k.souffle(0.2 + i * 0.1, 0.3, { f: (x) => mix(500, 1100, x), gain: 0.03, pan: [0, 0.8] });
    for (const [at, i] of spaced(Array.from({ length: n }, (_, i) => land(i)), 0.058)) { const heavy = chance(i + 12); k.bloc(at, { f: mix(210, 118, heavy), dull: mix(1500, 800, heavy), gain: mix(0.06, 0.11, i / n) * mix(0.8, 1.15, heavy), pan: pan(i) }); k.lame(at, { f: note(Math.round(mix(-5, 5, i / n))), gain: 0.018, fall: 0.12, pan: pan(i) }); }
    k.nappe(0.3, 3.2, [-10, -5, -3].map((x) => note(x)), { gain: 0.04, env: (x) => (x < 0.58 ? (x / 0.58) ** 2 : (1 - (x - 0.58) / 0.42) ** 2) });
    const end = k.nombre(0.03, 2.2, { gain: 0.016, pan: -0.4 }), pose = Math.max(end, last + 0.1); k.elan(pose, 0.9, { gain: 0.05 }); k.arrivee(pose, [-5, -2, 0, 3, 5], { gain: 0.05 });
    // Un pouce court sur les dos.
    for (let i = 0; i < 13; i++) k.carreau(2.78 + i * 0.048, { f: mix(900, 1500, i / 12), gain: 0.014, fall: 0.012, pan: mix(0, 0.8, i / 12) });
    if (n > 3) for (let i = 0; i < 3; i++) { const p = mix(0.1, 0.8, i / 2); k.souffle(4.62 + i * 0.4, 0.42, { f: (x) => mix(1500, 3400, x), q: 0.7, gain: 0.05, pan: p }); k.bloc(5.5 + i * 0.4, { f: 150 + 14 * i, gain: 0.07, pan: p }); }
  },
  draw(s, F, t) {
    const { w, h, C, wide, format, g } = s, R = { large: { x: 640, y: 116, w: 584, h: 488, shelves: 3 }, carre: { x: 72, y: 560, w: 936, h: 356, shelves: 2 }, haut: { x: 72, y: 860, w: 936, h: 830, shelves: 3 } }[format];
    const S = (F.novels ??= {})[format] ??= (() => { const novels = Math.round(F.rawTokens / ROMAN), u = perBook(novels), n = Math.max(1, Math.round(novels / u)), shelves = n > 14 ? R.shelves : n > 5 ? Math.min(2, R.shelves) : 1; return { novels, u, n, shelves, books: shelve(n, shelves, R.w), shares: split(F.share.map((x) => ({ ...x, v: x.tokens })), n) }; })();
    s.head(F.period, t);
    const tall = R.h / S.shelves, plank = wide ? 8 : 12, born = (k) => 0.04 + 1.75 * (k / S.n) ** 0.85;
    for (let i = 0; i < S.shelves; i++) { const k = out(seg(t, 0.02 + i * 0.1, 0.5 + i * 0.1)), y = R.y + tall * (i + 1) - plank; s.box(R.x, y, R.w * k, plank, plank / 2, C.encre); }
    S.books.forEach((b, k) => {
      const q = t - born(k); if (q <= 0) return;
      const last = k === S.n - 1, floor = R.y + tall * (b.shelf + 1) - plank - 2, high = (tall - plank - (wide ? 20 : 26)) * b.high, gap = Math.min(3, b.w * 0.12), bw = b.w - gap, fall = clamp(q / 0.24), drop = (1 - fall * fall) * Math.min(130, tall * 0.7), squash = 1 - 0.07 * Math.sin(Math.PI * seg(q, 0.22, 0.42));
      const cls = S.shares.find((p) => k >= p.a && k < p.z)?.cls, color = s.ink[cls] ?? C.encre, wave = 14 * bell(t, 2.7 + 0.6 * (k / S.n), 2.95 + 0.6 * (k / S.n));
      // Puis quelqu'un hésite : trois livres sortent à moitié du rang, l'un après l'autre.
      const pick = [0.22, 0.52, 0.8].findIndex((u) => Math.round(u * (S.n - 1)) === k), hop = wave + (pick < 0 || last ? 0 : Math.min(tall * 0.24, Math.max(10, tall - plank - high - 6)) * inout(bell(t, 4.5 + pick * 0.4, 5.6 + pick * 0.4)));
      // Il tombe de derrière la planche du dessus.
      g.save(); g.beginPath(); g.rect(R.x - 4, R.y + tall * b.shelf - (b.shelf ? 0 : 40), R.w + 8, tall + (b.shelf ? 0 : 40)); g.clip(); g.globalAlpha = clamp(q / 0.08); g.translate(R.x + b.x, floor - drop - hop);
      // Le dernier livre n'a pas de voisin pour le tenir : il penche.
      const room = R.w - b.x - b.w;
      if (last && S.n > 1 && room > high * 0.12) g.rotate(-0.13 * spring(q - 0.3)); // appuyé sur son voisin de gauche
      if (last && S.n > 1 && room > high * 0.12) g.translate(high * 0.13 * Math.max(0, spring(q - 0.3)), 0);
      g.scale(1, squash);
      const alpha = g.globalAlpha; s.box(0, -high, bw, high, Math.min(5, bw * 0.2), color);
      // Deux filets sur le dos, à la couleur du fond ; le dernier rangé porte un signet citron.
      if (bw > 7) { const line = Math.max(2, high * 0.018), where = 0.1 + 0.08 * chance(k + 33); g.globalAlpha = alpha * 0.55; s.box(0, -high * (1 - where), bw, line, 0, C.fond); s.box(0, -high * (0.12 + 0.05 * chance(k + 5)), bw, line, 0, C.fond); g.globalAlpha = alpha; }
      if (last && t > born(k) + 0.4) { const z = spring(q - 0.4); s.box(bw * 0.28, -high, bw * 0.44, high * 0.34 * z, 0, PIC); }
      g.restore(); g.globalAlpha = 1;
    });

    const L = { large: { size: 210, base: 316, cap: 44, small: 24, room: 540 }, carre: { size: 220, base: 330, cap: 44, small: 27, room: 936 }, haut: { size: 340, base: 510, cap: 74, small: 40, room: 936 } }[format];
    const hero = f.int(S.novels), o = { size: L.size, weight: 600, tight: -0.055 }, size = s.fit(hero, L.room, o);
    s.count(hero, s.mx - size * 0.05, L.base, t - 0.03, { ...o, size, over: 2.2 });
    const y1 = L.base + L.cap * 1.35, lines = ['lus, relus et écrits par mes agents', `${F.tokens}${/M|Md$/.test(F.tokens) ? ' de' : ''} tokens${F.amounts ? `, ${F.hero} au tarif API` : ''}${F.filtered ? ', sélection filtrée' : ''}`], key = `1 livre = ${S.u > 1 ? `${f.int(S.u)} romans` : '1 roman'}, à ${f.int(ROMAN)} tokens le roman`;
    s.text('romans', s.mx, y1, { size: L.cap, weight: 600, tight: -0.03, part: seg(t, 0.3, 0.7) });
    lines.forEach((l, i) => s.text(l, s.mx, y1 + L.small * (1.7 + 1.45 * i), { size: L.small, color: C.sourd, part: seg(t, 0.6 + 0.2 * i, 1.2 + 0.2 * i), max: L.room }));
    const ly = R.y + R.h - 4;
    if (wide) { s.text(key, s.mx, ly - 40, { size: 17, mono: true, color: C.sourd, part: seg(t, 1.5, 2.1), max: L.room }); if (F.who.length > 1) s.legend(F.who.map((x) => ({ name: x.name, color: s.ink[x.cls] })), s.mx, ly, t - 1, { size: 20, max: L.room }); }
    else { s.text(key, s.mx, y1 + L.small * 4.5, { size: L.small * 0.8, mono: true, color: C.sourd, part: seg(t, 1.3, 1.9), max: L.room }); }
    s.foot(t, Math.sin(Math.PI * seg(t, 2.7, 3.3)));
  },
};
