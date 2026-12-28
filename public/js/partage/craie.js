// Les cartes Promethee × Maxxed : la nuit, la craie et le feu, dans l'esprit du rapport hebdomadaire de Promethee. Les scènes sont les nôtres et tout est dessiné ici ; de Promethee, seul le logo est repris, tel quel.
import { FORME } from '../flamme.js';
import { chance, clamp, LIEN, mix, out, seg, spring } from './toile.js';
import { dessineAvatar } from '../avatar.js';

export const DA = { fond: '#04050a', encre: '#f1efe9', sourd: '#b9b8bd', eteint: '#1c1d1d', puce: '#111212', barre: '#55554f' };
export const BRAISE = '#e9996d';
const craie = (a) => `rgb(241 239 233 / ${clamp(a)})`;

// --- La matière ---------------------------------------------------------------

const dice = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
/** Bruit doux, de 0 à 1. */
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return mix(mix(dice(i, j), dice(i + 1, j), a), mix(dice(i, j + 1), dice(i + 1, j + 1), a), b);
}
const keep = (map, key, most, make) => { if (!map.has(key)) { if (map.size >= most) map.delete(map.keys().next().value); map.set(key, make()); } return map.get(key); };

const skies = new Map();
/** Le ciel : un dégradé de haut en bas, stops en [place, rouge, vert, bleu]. Un grain d'un demi-ton évite les marches une fois en vidéo. */
export function sky(s, key, stops) {
  const { w, h, format } = s, q = s.k < 0.4 ? 0.34 : 0.75;
  s.g.drawImage(keep(skies, `${key} ${format} ${q}`, 12, () => {
    const c = document.createElement('canvas'), W = c.width = Math.round(w * q), H = c.height = Math.round(h * q), g = c.getContext('2d'), img = g.createImageData(W, H);
    for (let y = 0, at = 0; y < H; y++) {
      const v = y / H, i = Math.max(1, stops.findIndex(([p]) => p >= v)), [p, ...a] = stops[i - 1], [z, ...b] = stops[i], k = clamp((v - p) / (z - p));
      for (let x = 0; x < W; x++, at += 4) { const grain = (dice(x, y) - 0.5) * 3; for (let j = 0; j < 3; j++) img.data[at + j] = mix(a[j], b[j], k) + grain; img.data[at + 3] = 255; }
    }
    g.putImageData(img, 0, 0); return c;
  }), 0, 0, w, h);
}

/** Un trait de craie : un ruban dont les bords accrochent le grain. Rend ses deux rives, [gauche, droite] par point. */
function ribbon(pts, w, seed) {
  const step = Math.max(1.6, w * 0.95), run = [];
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i - 1], [X, Y] = pts[i], d = Math.hypot(X - x, Y - y), n = Math.max(1, Math.round(d / step));
    for (let j = i === 1 ? 0 : 1; j <= n; j++) run.push([mix(x, X, j / n), mix(y, Y, j / n), (Y - y) / (d || 1), (x - X) / (d || 1)]);
  }
  return run.map(([x, y, nx, ny], i) => {
    const off = (noise(i * 0.16, seed) - 0.5) * w * 0.95, dry = noise(i * 0.21, seed + 31), a = w * (dry > 0.8 ? 0.12 : 0.18 + 0.52 * dice(i, seed * 7 + 1)), b = w * (dry > 0.8 ? 0.12 : 0.18 + 0.52 * dice(i, seed * 7 + 2));
    return [x + nx * (off + a), y + ny * (off + a), x + nx * (off - b), y + ny * (off - b)];
  });
}
function lay(path, run, n) {
  if (n < 2) return;
  path.moveTo(run[0][0], run[0][1]); for (let i = 1; i < n; i++) path.lineTo(run[i][0], run[i][1]);
  for (let i = n - 1; i >= 0; i--) path.lineTo(run[i][2], run[i][3]);
  path.closePath();
}

const sketches = new Map();
/**
 * Un croquis : des masses noires et des traits, dans l'ordre. build reçoit le crayon ; le résultat est gardé sous sa clé.
 * mass(points, couleur, trous) ; line(points, épaisseur, { a, color }) ; tick(x, y, dx, dy, épaisseur, o) pour un trait court.
 */
export function croquis(key, build) {
  return keep(sketches, key, 40, () => {
    const ops = []; let seed = 1;
    const line = (pts, w = 2.4, { a = 1, color } = {}) => { ops.push({ run: ribbon(pts, w, seed++), ink: color ?? craie(a) }); };
    build({ line, tick: (x, y, dx, dy, w, o) => line([[x, y], [x + dx, y + dy]], w, o), mass: (pts, color = DA.fond, holes = []) => { const p = new Path2D(); for (const ring of [pts, ...holes]) { ring.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); } ops.push({ mass: p, color }); } });
    // Une fois fini, les traits voisins d'une même encre se posent d'un seul geste.
    const whole = []; let all = 0;
    for (const o of ops) { if (o.mass) { whole.push(o); continue; } o.at = all++; let last = whole.at(-1); if (last?.ink !== o.ink) whole.push(last = { ink: o.ink, path: new Path2D() }); lay(last.path, o.run, o.run.length); }
    return { ops, whole, all };
  });
}
/** k : de 0, les masses seules, à 1. Les traits se tracent l'un après l'autre. */
export function trace(g, { ops, whole, all }, k = 1) {
  if (k >= 1) { for (const o of whole) { g.fillStyle = o.color ?? o.ink; g.fill(o.mass ?? o.path, o.mass ? 'evenodd' : 'nonzero'); } return; }
  let path = null, ink = null; const flush = () => { if (path) { g.fillStyle = ink; g.fill(path); } path = null; };
  for (const o of ops) {
    if (o.mass) { flush(); g.fillStyle = o.color; g.fill(o.mass, 'evenodd'); continue; }
    const q = clamp((k * 1.35 - o.at / all) / 0.35); if (q <= 0) continue;
    if (o.ink !== ink || !path) { flush(); path = new Path2D(); ink = o.ink; }
    lay(path, o.run, Math.ceil(o.run.length * q));
  }
  flush();
}
/** Un arc, en points. */
export const arc = (x, y, rx, ry, a, z, n = 26) => Array.from({ length: n + 1 }, (_, i) => { const at = mix(a, z, i / n); return [x + Math.cos(at) * rx, y + Math.sin(at) * ry]; });

/** Le fond commun : étoiles, nuages en hachures, crêtes au loin, puis la terre noire. land : le haut du sol ; free : là où on lit, [x, y, largeur, hauteur], le ciel reste vide ; valleys : [x, demi-largeur], là où les crêtes s'effacent sous un texte. */
export function country(s, key, { land, far = 0, clouds = 5, stars = 60, seed = 0, ridge = '#1a1420', free = [], valleys = [] }) {
  const { w, h, wide, my } = s, e = wide ? 1 : 1.45, open = [[0, 0, w, my + (wide ? 44 : s.named ? 80 : 60)], ...free], shut = (x, y, len = 0) => open.some(([a, b, c, d]) => x + len > a && x < a + c && y > b && y < b + d);
  return croquis(`pays ${key} ${s.format} ${s.named} ${s.place}`, ({ line, tick, mass }) => {
    for (let i = 0; i < stars; i++) { const x = chance(i + seed) * w, y = chance(i + seed + 200) * land * 0.8, a = 0.25 + 0.45 * chance(i + seed + 400); if (shut(x - 6, y, 12)) continue; if (i % 7) tick(x, y, 1.8 * e, 0, 1.7 * e, { a }); else { tick(x - 4 * e, y, 8 * e, 0, 1.1 * e, { a }); tick(x, y - 4 * e, 0, 8 * e, 1.1 * e, { a }); } }
    for (let i = 0; i < clouds; i++) {
      const cx = ((i + 0.2 + 0.6 * chance(i + seed + 9)) / clouds) * w, cy = land * mix(0.16, 0.68, chance(i + seed + 19)), size = (wide ? 95 : 130) * mix(0.7, 1.3, chance(i + seed + 29));
      for (let r = 0; r < 7; r++) for (let j = 0; j < 4; j++) { const spread = size * Math.sin(((r + 1) / 8) * Math.PI), x = cx + (chance(i * 50 + r * 7 + j + seed) * 2 - 1) * spread, len = mix(14, 46, chance(i * 31 + r * 5 + j + seed)) * e, y = cy + (r - 3) * 6.5 * e; if (!shut(x - len / 2, y, len)) tick(x - len / 2, y, len, 0, 1.2 * e, { a: 0.3 }); }
    }
    if (far) {
      const low = (x) => valleys.reduce((k, [at, half]) => k * mix(0.07, 1, clamp((Math.abs(x - at) - half) / half) ** 2 * (3 - 2 * clamp((Math.abs(x - at) - half) / half))), 1), top = (x) => land - far * low(x) * (0.25 + 0.95 * noise(x / (w * 0.13) + seed, 3) ** 1.3 + 0.16 * noise(x / (w * 0.03) + seed, 8)), pts = []; for (let x = -4; x <= w + 12; x += 12) pts.push([x, top(x)]);
      mass([...pts, [w + 9, land + 4], [-4, land + 4]], ridge); line(pts, 1.9 * e, { a: 0.62 });
      for (let i = 0; i < w / 26; i++) { const x = chance(i + seed + 77) * w; tick(x, top(x) + 3, (chance(i + 5) - 0.3) * 6 * e, mix(6, 22, chance(i + seed + 87)) * e, 1.1 * e, { a: 0.4 }); }
    }
    const soil = []; for (let x = -4; x <= w + 12; x += 12) soil.push([x, land + (noise(x / 150 + seed, 5) - 0.5) * 9 * e]);
    mass([...soil, [w + 9, h + 4], [-4, h + 4]]); line(soil, 2.3 * e, { a: 0.9 });
  });
}
/** Les herbes et les cailloux : des traits couchés, plus longs et plus rares vers nous. free : là où on lit, [x, y, largeur, hauteur] ; la ligne du bas l'est toujours. */
export function soil(s, key, { top, bottom, n = 60, seed = 0, free = [] }) {
  const { w, h, my, wide } = s, e = wide ? 1 : 1.45, { x, y, w: rw, h: rh } = s.Z.rapport, open = [...(s.place ? [[x - 16, y - 8, rw + 32, rh + 16], s.format === 'haut' ? [0, 1744, w, 40] : [w - s.mx - 190, y - 4, 200, rh]] : [[0, h - my - 26 * e, w, 44 * e]]), ...free];
  return croquis(`sol ${key} ${s.format} ${s.place}`, ({ tick }) => {
    for (let i = 0; i < n; i++) { const d = chance(i + seed + 300) ** 1.5, x = chance(i + seed + 100) * w, y = mix(top, bottom, d), len = mix(10, 48, chance(i + seed + 500)) * mix(0.6, 1.3, d) * e; if (!open.some(([a, b, c, f]) => x + len > a && x < a + c && y > b && y < b + f)) tick(x, y, len, 0, 1.7 * e, { a: 0.85 * mix(1, 0.35, d) }); }
  });
}

/** La caméra recule d'un rien pendant que la scène se dessine : le premier plan (deep plus grand) glisse plus vite que le fond. y : la ligne qui ne bouge pas, le sol. */
export function camera(s, t, y, deep, draw) {
  const k = 1 + deep * (1 - seg(t, -0.2, 3.4)) ** 3, { g, w } = s; if (k === 1) return void draw();
  g.save(); g.translate(w / 2, y); g.scale(k, k); g.translate(-w / 2, -y); draw(); g.restore();
}
/** Un coup de vent, une fois tout posé : il passe de gauche à droite et rend tout comme il l'a trouvé. at : la place, de 0 à 1. */
export function gust(t, at = 0, from = 4.7) { const x = t - from - at * 0.7; return x > 0 && x < 1.7 ? Math.sin((Math.PI * x) / 1.7) ** 2 * (1 + 0.25 * Math.sin(x * 11)) : 0; }

// --- Le feu -------------------------------------------------------------------

const heat = new Map();
/** La chaleur autour d'un feu. */
export function halo(g, x, y, r, alpha) {
  if (!(r > 0 && alpha > 0)) return;
  const c = keep(heat, 'feu', 1, () => { const d = document.createElement('canvas'), l = d.getContext('2d'); d.width = d.height = 128; const ray = l.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [at, a] of [[0, 1], [0.2, 0.6], [0.5, 0.18], [1, 0]]) ray.addColorStop(at, `rgb(233 140 88 / ${a})`); l.fillStyle = ray; l.fillRect(0, 0, 128, 128); return d; });
  g.globalAlpha = clamp(alpha); g.drawImage(c, x - r, y - r, 2 * r, 2 * r); g.globalAlpha = 1;
}
/** Une langue de feu. lean : vers où elle penche ; la pointe danse, le pied tient. */
function tongue(g, x, y, w, h, t, seed, lean, color, wind) {
  const n = Math.max(9, Math.min(34, Math.round(h / 5))), L = [], R = [], rough = Math.min(1.5, h * 0.016);
  for (let i = 0; i <= n; i++) {
    const v = i / n, half = w * 0.92 * (v + 0.16) ** 0.62 * (1 - v) ** 1.05 * 1.36, sway = h * v * v * (lean + wind + 0.07 * Math.sin(t * 2.9 + seed - v * 3.4) + 0.03 * Math.sin(t * 5.3 + seed * 2 - v * 6)), jag = (k) => (dice(i, Math.round(seed * 9) + k) - 0.5) * 2 * rough;
    L.push([x + sway - half + jag(1), y - h * v]); R.push([x + sway + half + jag(2), y - h * v]);
  }
  g.fillStyle = color; g.beginPath(); L.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); for (let i = n; i >= 0; i--) g.lineTo(R[i][0], R[i][1]); g.fill();
  return (v) => { const i = clamp(v) * n, a = Math.floor(i), b = Math.min(n, a + 1), k = i - a; return [mix(L[a][0], L[b][0], k), mix(R[a][0], R[b][0], k), y - h * v]; };
}
/** Un feu de hauteur h, posé en (x, y). Les grands ont trois langues et des hachures, les petits l'essentiel. */
export function fire(g, x, y, h, t, seed = 0, { width = 0.46, sparks = true, slim = false, wind = 0 } = {}) {
  if (h < 2) return;
  const w = (h * width) / 2, big = h > 70;
  halo(g, x, y - h * 0.4, h * 1.15, slim ? 0.24 : 0.42);
  if (big && !slim) { tongue(g, x - w * 0.62, y, w * 0.5, h * 0.62, t, seed + 1.3, -0.2, '#b9623c', wind); tongue(g, x + w * 0.66, y, w * 0.46, h * 0.54, t, seed + 2.6, 0.22, '#b9623c', wind); }
  const edge = tongue(g, x, y, w, h, t, seed, 0, big ? '#c46d44' : '#e0875b', wind);
  if (big) {
    // Des hachures qui suivent la flamme, du pied vers la pointe.
    const n = Math.round(clamp(h / 24, 5, 13)), lines = new Path2D();
    for (let i = 1; i < n; i++) { const u = i / n, end = 0.84 - 0.62 * Math.abs(u - 0.5) * 2 + 0.08 * dice(i, 4); for (let v = 0.05; v < end; v += 0.035) { const [a, b, yy] = edge(v), px = mix(a, b, u) + (dice(i, Math.round(v * 99)) - 0.5) * h * 0.006; if (v === 0.05) lines.moveTo(px, yy); else lines.lineTo(px, yy); } }
    g.strokeStyle = '#eda37b'; g.lineWidth = Math.max(1.2, h * 0.009); g.lineJoin = 'round'; g.stroke(lines);
  }
  const heart = tongue(g, x, y, w * 0.5, h * 0.56, t * 1.1, seed + 0.7, 0, '#f2b189', wind);
  if (big) { const l = new Path2D(); for (const u of [0.26, 0.5, 0.74]) for (let v = 0.06; v < 0.82 - Math.abs(u - 0.5); v += 0.05) { const [a, b, yy] = heart(v), px = mix(a, b, u); if (v === 0.06) l.moveTo(px, yy); else l.lineTo(px, yy); } g.strokeStyle = '#fbe4d3'; g.lineWidth = Math.max(1.1, h * 0.008); g.stroke(l); }
  if (sparks) for (let i = 0; i < (big ? 6 : 2); i++) { const life = (t * 0.42 + chance(i + seed * 3)) % 1, a = Math.sin(life * Math.PI) * 0.9, px = x + (chance(i + seed * 5 + 9) - 0.5) * w * 2.2 + Math.sin(t * 1.6 + i) * w * 0.12 + h * wind * (1 + 2.4 * life), py = y - h * (0.92 + life * 0.5), l = Math.max(2.4, h * 0.035); g.globalAlpha = a; g.fillStyle = BRAISE; g.beginPath(); g.roundRect(px, py, Math.max(1.4, h * 0.012), l, 1); g.fill(); g.globalAlpha = 1; }
}

/** Les jours d'avant le premier usage laisseraient la moitié du dessin vide : on part de lui, avec une semaine au moins. */
export const since = (list, used) => list.slice(Math.max(0, Math.min(list.findIndex(used), list.length - 7)));

// --- Écrire -------------------------------------------------------------------

let flame = null;
const TITRE = { font: 'titre', weight: 500, tight: -0.022 };
/** Un texte dans la voix de Promethee. */
export const title = (s, text, x, y, o) => s.text(text, x, y, { ...TITRE, ...o });
/** Un relevé : son nom, puis son chiffre en grand. (x, y) : la ligne du chiffre. */
export function reading(s, name, figure, x, y, t, { size, small = size * 0.3, align = 'center', max = s.w - 2 * s.mx, color = DA.encre, cross = false } = {}) {
  const o = { ...TITRE, tight: -0.035 }, big = s.fit(figure, max * (cross ? 0.7 : 1), { ...o, size }), n = s.fit(name, max, { ...TITRE, weight: 400, tight: 0, size: small });
  title(s, name, x, y - big * 0.72 - small * 0.72, { size: n, weight: 400, tight: 0, align, color: DA.encre, part: seg(t, 0, 0.55) });
  // La croix du multiple est fine, à mi-hauteur des chiffres.
  const arm = cross ? big * 0.27 : 0, all = s.width(figure, { ...o, size: big }) + (cross ? arm + big * 0.13 : 0), k = out(seg(t, 0.15, 0.7));
  if (cross && k > 0) { const { g } = s, r = (arm / 2) * k, a = x - all / 2 + arm / 2, b = y - big * 0.35; g.strokeStyle = color; g.lineWidth = big * 0.05; g.lineCap = 'round'; g.beginPath(); g.moveTo(a - r, b - r); g.lineTo(a + r, b + r); g.moveTo(a + r, b - r); g.lineTo(a - r, b + r); g.stroke(); g.lineCap = 'butt'; }
  s.count(figure, cross ? x + all / 2 : x, y, t, { ...o, size: big, align: cross ? 'right' : align, color });
}
/** « 128h 30m », comme dans Promethee. */
export const spell = (seconds) => { const m = Math.round(seconds / 60), h = Math.floor(m / 60); return !h ? `${m}m` : m % 60 && h < 1000 ? `${h}h ${m % 60}m` : `${h}h`; };

function mark(s, x, y, side, alpha) { const { g } = s; if (alpha <= 0) return; g.save(); g.globalAlpha = alpha; g.translate(x, y); g.scale(side / 16, side / 16); g.fillStyle = DA.encre; g.fill(flame ??= new Path2D(FORME)); g.restore(); }
/** Les deux noms côte à côte, Promethee d'abord. La flamme se pose là où Promethee met la sienne, dans son bandeau : posté là-bas, il la recouvre et la ligne se lit pareil. Avec s.place, elle lui est laissée. */
export function both(s, x, base, t, size) {
  const { g } = s, gap = size * 0.62, cross = size * 0.5, side = size * 1.3, [cx, cy] = s.Z.bandeau.logo, k = (a) => out(seg(t, a, a + 0.5));
  if (!s.place) mark(s, cx - side / 2, cy - side / 2, side, k(0));
  x += title(s, 'Promethee', x, base, { size, alpha: k(0.06) }) + gap;
  const q = k(0.18), mid = base - size * 0.35, r = (cross / 2) * mix(0.4, 1, q);
  if (q > 0) { g.globalAlpha = q; g.strokeStyle = DA.sourd; g.lineWidth = size * 0.066; g.beginPath(); g.moveTo(x + cross / 2 - r, mid - r); g.lineTo(x + cross / 2 + r, mid + r); g.moveTo(x + cross / 2 + r, mid - r); g.lineTo(x + cross / 2 - r, mid + r); g.stroke(); g.globalAlpha = 1; }
  s.word(x + cross + gap, base, size * 1.24, t - 0.22, { pull: s.bye(t) });
}
/** Pour Promethee : à droite du bandeau et à sa hauteur, les deux noms, puis qui et quelle période. */
function besideBanner(s, F, t) {
  const { w, mx, lead, format, g } = s, [size, one, small, two] = { large: [25, 46, 18, 77], carre: [34, 72, 25, 115], haut: [42, 126, 31, 182] }[format], k = out(seg(t, 0.1, 0.5)), face = small * 1.6;
  both(s, lead, one, t, size);
  let x = lead;
  if (s.avatar) { const z = mix(0.7, 1, spring(t + 0.1)); g.save(); g.translate(x + face / 2, two - small * 0.36); g.scale(z, z); dessineAvatar(g, -face / 2, -face / 2, face, { theme: 'sombre', part: clamp(spring(t), 0, 1.08), yeux: 1 }); g.restore(); x += face + small * 0.5; }
  if (s.name) x += s.text(s.name, x, two, { font: 'titre', weight: 500, size: small, alpha: k, max: w * 0.24 }) + small * 0.6;
  s.text(F.period, x, two, { font: 'titre', weight: 400, size: small, color: DA.sourd, alpha: k, max: w - mx - x });
}
/** Haut : les deux noms, puis qui et quelle période. */
export function top(s, F, t) {
  if (s.place) return besideBanner(s, F, t);
  // Les deux noms sont à la hauteur de la flamme du bandeau ; tout le reste s'aligne sur eux.
  const { w, mx, wide, format, Z } = s, size = wide ? 25 : s.named && format === 'carre' ? 30 : 34, small = wide ? 19 : 27, base = Z.bandeau.logo[1] + size * 0.35;
  both(s, Z.bandeau.x + Z.bandeau.w + size * 0.4, base, t, size);
  const k = out(seg(t, 0.1, 0.5)), face = wide ? 40 : 60, period = { font: 'titre', weight: 400, size: small, color: DA.sourd, alpha: k };
  if (!s.named) return void s.text(F.period, w - mx, base, { ...period, align: 'right', max: w * 0.4 });
  // En hauteur, les deux noms prennent une ligne et la période passe en bas.
  const y = base; let right = w - mx;
  if (s.avatar) { const { g } = s, z = mix(0.7, 1, spring(t + 0.1)); g.save(); g.translate(right - face / 2, y - small * 0.36); g.scale(z, z); dessineAvatar(g, -face / 2, -face / 2, face, { theme: 'sombre', part: clamp(spring(t), 0, 1.08), yeux: 1 }); g.restore(); right -= face + small * 0.6; }
  if (wide) right -= s.text(F.period, right, y, { ...period, align: 'right', max: w * 0.3 }) + small * 0.9;
  if (s.name) s.text(s.name, right, y, { font: 'titre', weight: 500, size: small, align: 'right', alpha: k, max: wide ? w * 0.18 : w * 0.24 });
}
/** Bas : l'adresse, et la période quand elle n'a pas trouvé sa place en haut. */
export function bottom(s, F, t) {
  // Le rapport de Promethee prend le milieu : l'adresse passe à sa droite, ou au-dessus en vertical.
  if (s.place) { const high = s.format === 'haut', o = { font: 'titre', weight: 400, size: s.wide ? 16 : 25, color: '#a3a2a8', alpha: out(seg(t, 0.1, 0.5)) }; return void (s.format === 'carre' ? s.link(o) : s.text(LIEN, high ? s.w / 2 : s.w - s.mx, high ? 1772 : s.line + o.size * 0.35, { ...o, align: high ? 'center' : 'right' })); }
  const { w, h, mx, my, wide } = s, size = wide ? 16 : 24, base = h - my + (wide ? 8 : 6), o = { font: 'titre', weight: 400, size, color: '#a3a2a8', alpha: out(seg(t, 0.1, 0.5)) }, two = !wide && s.named;
  s.text(LIEN, two ? mx : w / 2, base, { ...o, align: two ? 'left' : 'center' });
  if (two) s.text(F.period, w - mx, base, { ...o, align: 'right', max: w * 0.5 });
}
