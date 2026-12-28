// Les cartes Maxxed × Promethee : leur palette, leurs lettres, leur lumière. Tout est dessiné ici, aucune image de Promethee n'est reprise ; seul son logo l'est, tel quel.
import { FORME } from '../flamme.js';
import { chance, clamp, LIEN, mix, out, seg, spring } from './toile.js';
import { dessineAvatar } from '../avatar.js';

/** Le noir et l'ivoire de promethee.io. */
export const DA = { fond: '#060707', encre: '#edeae4', sourd: '#b4b4b0', eteint: '#1c1d1d', puce: '#111212', barre: '#55554f' };
export const ivoire = (a) => `rgb(237 234 228 / ${clamp(a)})`, noir = (a) => `rgb(6 7 7 / ${clamp(a)})`;

// --- Peindre ------------------------------------------------------------------

const dice = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
/** Bruit doux, de 0 à 1. */
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return mix(mix(dice(i, j), dice(i + 1, j), a), mix(dice(i, j + 1), dice(i + 1, j + 1), a), b);
}
export function fbm(x, y, n = 4) { let sum = 0, k = 0.5, all = 0; for (let i = 0; i < n; i++) { sum += k * noise(x, y); all += k; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; k *= 0.5; } return sum / all; }
export const smooth = (a, z, x) => { const k = clamp((x - a) / (z - a)); return k * k * (3 - 2 * k); };

const painted = new Map();
/** Une matière peinte point par point, une fois, puis gardée : elle ne dépend que de sa clé. color(x, y, px) remplit px, [rouge, vert, bleu, opacité]. q : points par unité. */
export function paint(key, w, h, q, color) {
  const id = `${key}|${w}|${h}|${q}`;
  if (!painted.has(id)) {
    if (painted.size > 30) painted.delete(painted.keys().next().value);
    const c = document.createElement('canvas'), W = c.width = Math.round(w * q), H = c.height = Math.round(h * q), g = c.getContext('2d'), img = g.createImageData(W, H), px = [0, 0, 0, 255];
    for (let y = 0, at = 0; y < H; y++) for (let x = 0; x < W; x++, at += 4) {
      color((x + 0.5) / q, (y + 0.5) / q, px);
      // Un grain d'un demi-ton : sans lui, un dégradé sombre se voit en marches une fois en vidéo.
      const grain = (dice(x, y) - 0.5) * 1.6;
      img.data[at] = px[0] + grain; img.data[at + 1] = px[1] + grain; img.data[at + 2] = px[2] + grain; img.data[at + 3] = px[3];
    }
    g.putImageData(img, 0, 0); painted.set(id, c);
  }
  return painted.get(id);
}
/** La finesse d'une matière : une vignette n'a pas besoin de plus. */
export const finesse = (s, most = 1) => (s.k < 0.4 ? 0.34 : most);

/** Une lueur ronde. */
export function glow(g, x, y, r, alpha, color = ivoire) {
  if (!(r > 0 && alpha > 0)) return;
  const l = g.createRadialGradient(x, y, 0, x, y, r); for (const [at, k] of [[0, 1], [0.25, 0.55], [0.55, 0.16], [1, 0]]) l.addColorStop(at, color(alpha * k));
  g.fillStyle = l; g.fillRect(x - r, y - r, 2 * r, 2 * r);
}
const lamps = new Map();
/** La même lueur, posée des centaines de fois : elle est peinte une fois par couleur, puis recopiée. */
export function lamp(g, color, x, y, r, alpha) {
  if (!(r > 0 && alpha > 0)) return;
  if (!lamps.has(color)) {
    const c = document.createElement('canvas'), l = c.getContext('2d'); c.width = c.height = 96;
    const ray = l.createRadialGradient(48, 48, 0, 48, 48, 48), [red, green, blue] = (/\d+[\s,]+\d+[\s,]+\d+/.exec(color)?.[0] ?? '237 234 228').split(/[\s,]+/);
    for (const [at, a] of [[0, 1], [0.14, 0.72], [0.34, 0.26], [0.65, 0.06], [1, 0]]) ray.addColorStop(at, `rgb(${red} ${green} ${blue} / ${a})`);
    l.fillStyle = ray; l.fillRect(0, 0, 96, 96); lamps.set(color, c);
  }
  g.globalAlpha = clamp(alpha); g.drawImage(lamps.get(color), x - r, y - r, 2 * r, 2 * r); g.globalAlpha = 1;
}
/** Un voile à plat, ou dégradé de haut en bas : stops, [place, opacité]. */
export function veil(s, stops) { const l = s.g.createLinearGradient(0, 0, 0, s.h); for (const [at, a] of stops) l.addColorStop(at, noir(a)); s.g.fillStyle = l; s.g.fillRect(0, 0, s.w, s.h); }

/** Le bord d'une planète, éclairé par derrière. y : le haut de la courbe ; r : son rayon ; rise : de 0 à 1. */
export function planet(s, { x, y, r, rise = 1, glowing = 1, ground = 0.05 }) {
  const { g } = s, cy = y + r, high = Math.max(60, r * 0.13);
  const halo = g.createRadialGradient(x, cy, r - 2, x, cy, r + high);
  for (const [at, a] of [[0, 0.5], [0.05, 0.27], [0.18, 0.13], [0.45, 0.045], [1, 0]]) halo.addColorStop(at, ivoire(a * rise * glowing));
  g.fillStyle = halo; g.beginPath(); g.arc(x, cy, r + high, 0, 7); g.fill();
  const body = g.createRadialGradient(x, cy, r - high * 2.4, x, cy, r);
  body.addColorStop(0, `rgb(9 10 10)`); body.addColorStop(0.72, `rgb(15 16 16)`); body.addColorStop(1, `rgb(${[42, 42, 41].map((v) => Math.round(mix(12, v, rise * (ground * 20)))).join(' ')})`);
  g.fillStyle = body; g.beginPath(); g.arc(x, cy, r, 0, 7); g.fill();
  // Le trait de lumière s'ouvre depuis le milieu.
  const line = g.createLinearGradient(x - r * 0.52 * rise - 1, 0, x + r * 0.52 * rise + 1, 0); for (const [at, a] of [[0, 0], [0.3, 0.55], [0.5, 1], [0.7, 0.55], [1, 0]]) line.addColorStop(at, ivoire(a * rise));
  g.strokeStyle = line; g.lineWidth = Math.max(2, r * 0.0022); g.beginPath(); g.arc(x, cy, r, -Math.PI / 2 - 0.56, -Math.PI / 2 + 0.56); g.stroke();
}
/** Le ciel : les mêmes étoiles à chaque fois, qui respirent à peine. */
export function sky(s, n, t, { top = 0, bottom = s.h, alpha = 0.5 } = {}) {
  const { g } = s;
  for (let i = 0; i < n; i++) { const a = alpha * (0.25 + 0.75 * chance(i + 900) ** 3) * (0.82 + 0.18 * Math.sin(t * 1.4 + i * 2.1)), r = 0.7 + chance(i + 500) ** 4 * 1.5; g.fillStyle = ivoire(a); g.beginPath(); g.arc(chance(i + 40) * s.w, mix(top, bottom, chance(i + 170)), r * (s.wide ? 1 : 1.35), 0, 7); g.fill(); }
}

/** Les jours d'avant le premier usage laisseraient la moitié du dessin vide : on part de lui, avec une semaine au moins. */
export const since = (list, used) => list.slice(Math.max(0, Math.min(list.findIndex(used), list.length - 7)));

// --- Écrire -------------------------------------------------------------------

let flame = null;
const TITRE = { font: 'titre', weight: 500, tight: -0.022 };
/** Les relevés de Promethee : en capitales, espacés. */
export const label = (s, text, x, y, o) => s.text(text.toUpperCase(), x, y, { font: 'releve', weight: 400, tight: 0.15, color: DA.sourd, align: 'center', ...o });
/** La plus grande taille d'un relevé qui tient dans max. */
export const labelFit = (s, text, max, size) => s.fit(text.toUpperCase(), max, { font: 'releve', weight: 400, tight: 0.15, size });
export const FIGURE = { font: 'chiffres', weight: 400, tight: 0.012 };
/** Un texte dans la voix de promethee.io. */
export const title = (s, text, x, y, o) => s.text(text, x, y, { ...TITRE, ...o });

export function mark(s, x, y, side, { color = DA.encre, alpha = 1 } = {}) { const { g } = s; if (alpha <= 0) return; g.save(); g.globalAlpha = alpha; g.translate(x, y); g.scale(side / 16, side / 16); g.fillStyle = color; g.fill(flame ??= new Path2D(FORME)); g.restore(); }

/** Les deux noms côte à côte. Rend la largeur occupée. */
export function both(s, x, base, t, { size, align = 'left' } = {}) {
  const high = size * 1.24, first = (2017.58 * high) / 612, gap = size * 0.62, cross = size * 0.5, side = size * 0.98, name = s.width('Promethee', { ...TITRE, size }), all = first + gap + cross + gap + side + size * 0.26 + name, k = (a) => out(seg(t, a, a + 0.5));
  let at = align === 'center' ? x - all / 2 : align === 'right' ? x - all : x;
  s.word(at, base, high, t); at += first + gap;
  const q = k(0.18), { g } = s, mid = base - size * 0.35, r = (cross / 2) * mix(0.4, 1, q);
  if (q > 0) { g.globalAlpha = q; g.strokeStyle = DA.sourd; g.lineWidth = size * 0.066; g.beginPath(); g.moveTo(at + cross / 2 - r, mid - r); g.lineTo(at + cross / 2 + r, mid + r); g.moveTo(at + cross / 2 + r, mid - r); g.lineTo(at + cross / 2 - r, mid + r); g.stroke(); g.globalAlpha = 1; }
  at += cross + gap; mark(s, at, base - size * 0.83, side, { alpha: k(0.28) }); at += side + size * 0.26;
  title(s, 'Promethee', at, base, { size, alpha: k(0.34) });
  return all;
}

/** Haut : les deux noms, puis qui et quelle période. */
export function top(s, F, t) {
  const { w, mx, my, wide, format } = s, size = wide ? 25 : 34, small = wide ? 19 : 27, base = my + size * 0.92;
  if (!s.named || wide) both(s, mx, base, t, { size });
  const k = out(seg(t, 0.1, 0.5)), face = wide ? 40 : 60, period = { font: 'titre', weight: 400, size: small, color: DA.sourd, alpha: k };
  if (!s.named) return void s.text(F.period, w - mx, base, { ...period, align: 'right', max: w * 0.4 });
  // En hauteur, les deux noms prennent une ligne et la personne la suivante.
  const y = wide ? base : my + face * 0.5 + small * 0.36; let right = w - mx;
  if (!wide) { both(s, mx, y, t, { size: format === 'carre' ? 30 : 34 }); }
  if (s.avatar) { const { g } = s, z = mix(0.7, 1, spring(t + 0.1)); g.save(); g.translate(right - face / 2, y - small * 0.36); g.scale(z, z); dessineAvatar(g, -face / 2, -face / 2, face, { theme: 'sombre', part: clamp(spring(t), 0, 1.08), yeux: 1 }); g.restore(); right -= face + small * 0.6; }
  if (wide) right -= s.text(F.period, right, y, { ...period, align: 'right', max: w * 0.3 }) + small * 0.9;
  if (s.name) s.text(s.name, right, y, { font: 'titre', weight: 500, size: small, align: 'right', alpha: k, max: wide ? w * 0.18 : w * 0.24 });
}
/** Bas : l'adresse, au milieu ou de côté, et la période quand elle n'a pas trouvé sa place en haut. */
export function bottom(s, F, t, { align = 'center' } = {}) {
  const { w, h, mx, my, wide } = s, size = wide ? 15 : 22, a = out(seg(t, 0.1, 0.5)), base = h - my + (wide ? 8 : 6), o = { font: 'releve', weight: 400, size, color: '#9a9a96', alpha: a }, split = !wide && s.named;
  s.text(LIEN, split ? mx : align === 'center' ? w / 2 : align === 'right' ? w - mx : mx, base, { ...o, align: split ? 'left' : align });
  if (split) s.text(F.period, w - mx, base, { ...o, align: 'right', max: w * 0.5 });
}

/** Les quatre coins de la carte de fin de session : ils s'ouvrent depuis le centre. */
export function corners(s, x, y, w, h, t, { arm = 20 } = {}) {
  const k = out(seg(t, 0, 0.8)), { g } = s; if (k <= 0) return;
  const hw = (w / 2) * mix(0.72, 1, k), hh = (h / 2) * mix(0.72, 1, k);
  g.strokeStyle = ivoire(0.7 * k); g.lineWidth = s.wide ? 1.5 : 2; g.beginPath();
  for (const a of [-1, 1]) for (const b of [-1, 1]) { const px = x + a * hw, py = y + b * hh; g.moveTo(px - a * arm, py); g.lineTo(px, py); g.lineTo(px, py - b * arm); }
  g.stroke();
}
/** Les outils, dans le dock de la carte de session : un carreau de couleur et un nom chacun. */
export function dock(s, items, x, y, t, { size, max }) {
  if (!items.length) return;
  const o = { ...TITRE, tight: -0.01 }, wide = (z) => items.reduce((n, i) => n + z * 1.1 + s.width(i.name, { ...o, size: z }), 0) + (items.length - 1) * z * 1.15 + z * 1.7;
  size *= Math.min(1, max / wide(size)); const w = wide(size), h = size * 2.3, k = out(seg(t, 0, 0.6)), { g } = s; if (k <= 0) return;
  g.save(); g.translate(0, (1 - k) * size * 0.7); g.globalAlpha = k;
  s.box(x - w / 2, y - h / 2, w, h, h * 0.36, noir(0.62)); g.strokeStyle = ivoire(0.12); g.lineWidth = 1; g.beginPath(); g.roundRect(x - w / 2 + 0.5, y - h / 2 + 0.5, w - 1, h - 1, h * 0.36); g.stroke();
  let at = x - w / 2 + size * 0.85;
  for (const i of items) { const d = size * 0.7; g.globalAlpha = k; s.box(at, y - d / 2, d, d, d * 0.26, i.color); at += size * 1.1; at += s.text(i.name, at, y + size * 0.35, { ...o, size, alpha: k }) + size * 1.15; }
  g.restore();
}
