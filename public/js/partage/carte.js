// La carte : la semaine est une carte à collectionner. Son dos flotte, se retourne, et la face montre une rosace où chaque pétale est un jour.
import * as f from '../format.js';
import { cells } from '../charts.js';
import { sourceClass } from '../sources.js';
import { CLOUD, dayCost, GLYPHS, priced, rank } from './semaine.js';
import { chance, clamp, inks, mix, NUIT, out, PIC, seg, spring, SUR_PIC, bell, TAILLES } from './toile.js';
import { note } from './son.js';

/** La carte est le même objet de jour comme de nuit. */
const FACE = '#1b1b1b', ETEINT = '#2c2c2c', BORD = '#3a3a3a', ENCRE = NUIT.encre, SOURD = '#a3a3a0';
/** Où va chaque chose. Dans la carte, les mesures partent de son coin, à l'échelle u. */
const DEBOUT = { rank: [36, 38, 9.2], title: 37, rose: [212, 314, 152], best: [36, 388, 556, 31, 20], clear: [[0, 0, 424, 132], [0, 500, 424, 592]] };
const LAYOUT = {
  large: { card: { x: 800, y: 44, w: 424, h: 592, u: 1, ...DEBOUT }, hero: { base: 372, size: 270, room: 690 }, cap: 32, chip: { x: 56, base: 574, size: 88, cap: 28, beside: true, room: 690 } },
  carre: { card: { x: 72, y: 430, w: 936, h: 506, u: 1, rank: [520, 48, 11], title: 50, rose: [253, 253, 196], best: [520, 888, 458, 46, 30], clear: [[500, 0, 936, 186], [500, 356, 936, 506]] }, hero: { base: 324, size: 194, room: 936 }, cap: 34, chip: { size: 118 } },
  haut: { card: { x: 147, y: 596, w: 786, h: 1098, u: 786 / 424, ...DEBOUT }, hero: { base: 446, size: 250, room: 936 }, cap: 42, chip: { size: 146 } },
};
/** Un pétale par jour, et un de plus pour le cloud sans jour précis. Les carreaux d'un pétale vont du cœur vers le bord, et du milieu vers les côtés. */
function rose(format, count) {
  const { card: { rose: [cx, cy, R], u, w, h } } = LAYOUT[format], p = R / 11.6, heart = R - 9 * p, turn = (Math.PI * 2) / count, petals = Array.from({ length: count }, () => []), field = [];
  for (let ring = 0; heart + ring * p < Math.hypot(w, h) / u; ring++) for (let i = 0; i < count; i++) {
    const r = heart + (ring + 0.5) * p, n = Math.max(1, Math.floor((turn * r - p * 0.45) / p)), row = [];
    for (let j = 0; j < n; j++) { const a = -Math.PI / 2 + i * turn + ((j - (n - 1) / 2) * p) / r; row.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, a, ring, mid: Math.abs(j - (n - 1) / 2), i }); }
    row.sort((a, b) => a.mid - b.mid);
    if (ring < 9) petals[i].push(...row); else if (ring > 10) field.push(...row);
  }
  return { cx, cy, R, p, turn, petals, field, most: petals[0].length };
}
/** Où s'écrit l'initiale d'un jour ; « cloud », plus long, s'éloigne un peu. */
function spot({ cx, cy, R, p, turn }, i) { const a = -Math.PI / 2 + i * turn, r = R + p * (i < 7 ? 1.15 : 2.3); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; }
/** Des carreaux tournés vers le cœur, d'une même couleur, en un seul remplissage. */
function tiles(g, color, list, side, alpha = 1) {
  if (!list.length) return;
  g.globalAlpha = alpha; g.fillStyle = color; g.beginPath();
  for (const { x, y, a, z = 1 } of list) {
    const h = (side * z) / 2, c = Math.cos(a) * h, s = Math.sin(a) * h, k = 0.56, at = (i, j) => [x + i * c - j * s, y + i * s + j * c];
    g.moveTo(...at(-k, -1)); g.lineTo(...at(k, -1)); g.quadraticCurveTo(...at(1, -1), ...at(1, -k)); g.lineTo(...at(1, k)); g.quadraticCurveTo(...at(1, 1), ...at(k, 1)); g.lineTo(...at(-k, 1)); g.quadraticCurveTo(...at(-1, 1), ...at(-1, k)); g.lineTo(...at(-1, -k)); g.quadraticCurveTo(...at(-1, -1), ...at(-k, -1));
  }
  g.fill(); g.globalAlpha = 1;
}

// Les instants que le dessin et le son partagent.
/** Tout se pose à HIT : la carte, la dépense et le multiple. GROW : ce que le ressort met à atteindre sa taille. */
const HIT = 2, GROW = 0.252;
/** Le retournement : il prend son élan à GO, passe par la tranche à EDGE, touche à plat à HIT, puis dépasse un rien et revient. */
const EDGE = HIT - 0.218, GO = EDGE - 0.4;
/** Le compteur part à COUNT, le multiple à MARK, et son encre touche son bord à OPEN. Le dernier chiffre met 0,06 s à finir son tour. */
const COUNT = 0.03, MARK = 0.6, OPEN = MARK + 0.23, OVER = HIT - 0.06 - COUNT - 0.15, TIMES = HIT - 0.06 - MARK - 0.2;
/** Une colonne du dos part à column(c), et son sommet s'allume RISEN plus tard. */
const column = (c) => 0.12 + c * 0.03, RISEN = 0.21;
/** La touche de lime du meilleur jour. */
const BEST = HIT + 0.5;
/** Le reflet balaie la carte en biais. front : où il en est ; glint : quand il passe sur la diagonale, de 0 à 1. */
const SHINE = 2.8, AGAIN = 0.3, SWEEP = 0.95, SLOPE = 0.55, front = (q, w, h) => mix(-90, w + h * SLOPE + 90, q), glint = (u, w, h) => (SWEEP * (mix(14 + 14 * SLOPE, w - 14 + (h - 14) * SLOPE, u) + 90)) / (w + h * SLOPE + 180);
/** De quel côté on entend ce qui est en x sur la carte, de 0 à 1. */
const cote = (format, x) => { const { card: L } = LAYOUT[format]; return 0.8 * ((2 * (L.x + x * L.w)) / TAILLES[format][0] - 1); };
/** Les jours de la semaine et leurs carreaux allumés ; tops : l'instant où chaque pétale a fini de s'ouvrir. */
function bloom(format, W) {
  const all = [...W.days, ...(W.apart > 0 ? [{ by: { [CLOUD]: { cost: W.apart } }, cost: W.apart }] : [])], Z = rose(format, all.length), unit = Math.max(...all.map((d) => d.cost), 1e-9) / Z.most, lit = {}, tops = all.map(() => 0);
  all.forEach((d, i) => { for (const [key, a, z] of cells(d.by, 'cost', unit)) Z.petals[i].slice(a, z).forEach((c) => { const from = HIT - 0.2 + i * 0.06 + c.ring * 0.035 + c.mid * 0.012; (lit[sourceClass(key)] ??= []).push({ ...c, from }); tops[i] = Math.max(tops[i], from + GROW / 1.3); }); });
  return { all, Z, lit, tops };
}
function turned(t) {
  if (t < GO) return 0;
  if (t < EDGE) return 0.5 * ((t - GO) / (EDGE - GO)) ** 2.6;
  const q = t - EDGE, v = 1.3 / (EDGE - GO);
  return q > 1.6 ? 1 : 1 - Math.exp(-7 * q) * (0.5 * Math.cos(7.5 * q) + ((3.5 - v) / 7.5) * Math.sin(7.5 * q));
}
const swell = (t, a, z) => (1 - Math.cos(2 * Math.PI * seg(t, a, z))) / 2;

/** Ce que la semaine met sur sa carte. Plus le rang est haut, plus elle est rare : son bord, sa trame et ses reflets. */
function print(s, F) {
  const W = F.week, { all, Z, lit } = bloom(s.format, W), L = s.place && s.wide ? { ...LAYOUT.large.card, y: 58 } : LAYOUT[s.format].card, R = rank(F), w = L.w / L.u, h = L.h / L.u;
  const rare = [2, 2.7, 3.6, 4.6, 5.6].filter((x) => R.reach >= x).length, ink = s.light ? inks(false, Object.keys(s.ink)) : s.ink, at = W.best ? W.days.indexOf(W.best) : -1;
  // La trame prolonge la rosace jusqu'au bord, sans toucher aux textes.
  const names = all.map((_, i) => spot(Z, i)), reach = [0, 2, 4, 7, 14, 26][rare], field = Z.field.map((c) => {
    const free = Math.min(...L.clear.map(([a, b, x, y]) => Math.hypot(Math.max(a - c.x, 0, c.x - x), Math.max(b - c.y, 0, c.y - y)))) / Z.p, edge = Math.min(c.x, w - c.x, c.y, h - c.y) - 24;
    return { ...c, z: Math.min(reach && 1 - (c.ring - 11) / reach, clamp((free - 0.3) / 2.4), clamp(edge / 6), names.some(([x, y], i) => Math.hypot((c.x - x) / (i < 7 ? 1 : 2.4), c.y - y) < Z.p * 1.25) ? 0 : 1) };
  }).filter((c) => c.z > 0.22);
  // Le bord fait le tour depuis le coin du rang. Dès le rang S, ses carreaux sont ceux de la semaine, à la part de chaque outil.
  const inset = 14, nx = Math.round((w - 2 * inset) / 9.4), ny = Math.round((h - 2 * inset) / 9.4), frame = Array.from({ length: 2 * (nx + ny) }, (_, i) => {
    const [x, y] = i < nx ? [i / nx, 0] : i < nx + ny ? [1, (i - nx) / ny] : i < 2 * nx + ny ? [1 - (i - nx - ny) / nx, 1] : [0, 1 - (i - 2 * nx - ny) / ny];
    return { x: mix(inset, w - inset, x), y: mix(inset, h - inset, y), a: 0 };
  }), corners = [0, nx, nx + ny, 2 * nx + ny].map((i) => frame[i]);
  const sum = {}; for (const d of all) for (const [k, v] of Object.entries(d.by)) (sum[k] ??= { cost: 0 }).cost += v.cost;
  const share = cells(sum, 'cost', all.reduce((n, d) => n + d.cost, 0) / frame.length || 1).map(([key, a, z]) => [ink[sourceClass(key)], frame.slice(a, z)]);
  const [gx, gy, gp] = L.rank, glyph = [], put = (name, dx) => GLYPHS[name].split(' ').forEach((row, r) => [...row].forEach((c, i) => c === '#' && glyph.push({ x: gx + (i + dx + 0.5) * gp, y: gy + (r + 0.5) * gp, a: 0 })));
  put(R.glyph, 0); if (R.plus) put('+', 9);
  return { L, R, Z, w, h, all, at, ink, lit, field, frame, share, corners, glyph, gp, rare, wide: gx + (R.plus ? 15 : 8) * gp };
}

/** Une image de la carte seule, gardée tant que l'échelle ne change pas. */
function sheet(s, key, draw) {
  const K = s.carte, { L } = K, was = K[key];
  if (was?.k === s.k) return was;
  const fx = (L.x * s.k) % 1, fy = (L.y * s.k) % 1, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = Math.ceil(L.w * s.k + fx); c.height = Math.ceil(L.h * s.k + fy);
  const made = (K[key] = { k: s.k, c, g, fx, fy }); if (draw) onto(s, made, draw);
  return made;
}
/** Dessine dans la carte, à ses propres mesures. */
function onto(s, { g, c, fx, fy }, draw) {
  const was = s.g, k = s.k, z = k * s.carte.L.u;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, c.width, c.height); g.setTransform(z, 0, 0, z, fx, fy);
  s.use(g, k); draw(g); s.use(was, k);
}

/** Le dos : la courbe du logo en carreaux, et la même à l'envers, comme une carte à jouer. */
const LOGO = [4, 3, 5, 4, 8, 6, 5];
function back(s, g, t) {
  const { w, h } = s.carte, across = 14 * Math.max(1, Math.round(w / h)), p = (w - 44) / across, rows = 2 * Math.floor((h - 44) / p / 2), y0 = (h - rows * p) / 2, side = p * 0.84, tall = LOGO.map((n) => Math.round(n * Math.min(1, (rows / 2 - 1) / 8))), peak = Math.max(...tall), tones = [[], [], [], [], [], []], top = [];
  for (let c = 0; c < across; c++) for (let r = 0; r < rows; r++) {
    const up = r < rows / 2, col = up ? c : across - 1 - c, far = up ? rows / 2 - 1 - r : r - rows / 2, high = tall[Math.floor(col / 2) % 7], grown = high * Math.min(1, spring(t - column(col % 14))), cell = [22 + c * p + (p - side) / 2, y0 + r * p + (p - side) / 2, side, side];
    (far >= grown - 0.5 ? tones[5] : high === peak && far === peak - 1 ? top : tones[Math.min(4, Math.max(0, Math.ceil(grown - 1.5 - far)))]).push(cell);
  }
  s.box(0, 0, w, h, 24, FACE); tones.forEach((list, i) => s.cells([ENCRE, '#bdbbb5', '#8c8b86', '#62615e', '#444442', ETEINT][i], list, side * 0.2)); s.cells(PIC, top, side * 0.2);
}

function face(s, F, g) {
  const { L, R, Z, w, h, all, at, field, frame, share, corners, glyph, gp, rare, wide } = s.carte, [bx, bz, by, big, small] = L.best;
  s.box(0, 0, w, h, 24, FACE);
  tiles(g, [FACE, '#202020', '#222222', '#262626', '#2b2b2b', '#303030'][rare], field, Z.p * 0.8); tiles(g, ETEINT, Z.petals.flat(), Z.p * 0.84);
  if (rare > 3) for (const [color, list] of share) tiles(g, color, list, 6.4); else tiles(g, [ETEINT, BORD, '#666664', '#b4b3ae'][rare], frame, 6.4);
  if (rare > 4) s.cells(PIC, corners.map(({ x, y }) => [x - 3.2, y - 3.2, 6.4, 6.4]), 1.4);
  tiles(g, ENCRE, glyph, gp * 0.87);
  // Le titre tient en deux lignes, à côté du rang.
  const cut = R.title.indexOf(' '), lines = [R.title.slice(0, cut), R.title.slice(cut + 1)], x = wide + gp * 2.2, o = { size: L.title, weight: 600, tight: -0.035, color: ENCRE }, size = Math.min(...lines.map((l) => s.fit(l, w - 52 - x, o))), mid = L.rank[1] + 5 * gp;
  lines.forEach((l, i) => s.text(l, x, mid + size * (i ? 0.93 : -0.17), { ...o, size }));
  all.forEach((_, i) => { if (i === at) return; const [x, y] = spot(Z, i); s.text(i < 7 ? f.WEEKDAYS[i][0].toUpperCase() : 'cloud', x, y + Z.p * 0.42, { size: Z.p * 1.15, weight: 600, align: 'center', color: SOURD }); });
  if (at < 0) return;
  const day = { size: big, weight: 600, tight: -0.04, color: ENCRE }, value = F.amounts ? dayCost(F.week.best) : '', name = f.WEEKDAYS[at], full = s.width(name, day) + s.width(value, day) + big * 0.6, k = Math.min(1, (bz - bx) / full);
  s.text('meilleur jour', bx, by - big * 1.12, { size: small, color: SOURD });
  s.text(name, bx, by, { ...day, size: big * k }); if (value) s.text(value, bz, by, { ...day, size: big * k, align: 'right' });
}

/** Ce qui bouge sur la face : les pétales s'ouvrent, le meilleur jour prend sa touche de lime, puis le reflet passe. */
function alive(s, g, t) {
  const { Z, w, h, at, ink, lit, field, frame, rare } = s.carte;
  for (const [cls, list] of Object.entries(lit)) tiles(g, ink[cls], list.map((c) => ({ ...c, z: spring((t - c.from) * 1.3) })).filter((c) => c.z > 0), Z.p * 0.84);
  if (at >= 0) { const k = spring(t - BEST), [x, y] = spot(Z, at), z = Z.p * 1.65 * k; s.box(x - z / 2, y - z / 2, z, z, z * 0.24, PIC); if (k > 0.3) s.text(f.WEEKDAYS[at][0].toUpperCase(), x, y + Z.p * 0.42 * k, { size: Z.p * 1.15 * k, weight: 600, align: 'center', color: SUR_PIC }); }
  for (let n = 0; n <= Math.max(0, rare - 3); n++) {
    const q = seg(t, SHINE + n * AGAIN, SHINE + n * AGAIN + SWEEP); if (q <= 0 || q >= 1) continue;
    const edge = front(q, w, h), sweep = (list, side, force) => { const bands = [[], [], []]; for (const c of list) { const d = Math.abs(c.x + c.y * SLOPE - edge + (chance(c.x * 3 + c.y) - 0.5) * 26) / 62; if (d < 1) bands[Math.floor(d * 3)].push(c); } bands.forEach((b, i) => tiles(g, ENCRE, b, side, force * [0.62, 0.36, 0.15][i])); };
    sweep(Z.petals.flat(), Z.p * 0.84, 1); sweep(field, Z.p * 0.8, 0.5); sweep(frame, 6.4, 1);
  }
}

/** Pose la carte dans l'image, vue de face ou de biais : elle est alors découpée en fines bandes, les plus proches plus hautes. */
function pose(s, { c, fx, fy }, { angle, dy, spin, zoom }) {
  const { g, k } = s, { L } = s.carte, cx = L.x + L.w / 2, cy = L.y + L.h / 2 + dy;
  g.save();
  if (!angle && !dy && !spin && zoom === 1) { g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, Math.floor(L.x * k), Math.floor(L.y * k)); g.restore(); return; }
  g.translate(cx, cy); g.rotate(spin); g.scale(zoom, zoom);
  // De profil, il en reste la tranche.
  if (Math.abs(Math.cos(angle)) < 0.03) { s.box(-L.w * 0.015, -L.h * 0.54, L.w * 0.03, L.h * 1.08, 6, BORD); g.restore(); return; }
  const cos = Math.cos(angle), sin = Math.sin(angle), D = L.w * 3.4, at = (x) => { const q = D / (D + x * sin); return [x * cos * q, q]; }, n = clamp(Math.ceil((L.w * Math.abs(cos) * k) / 3), 6, 160), step = L.w / n;
  if (Math.abs(sin) < 1e-3) g.drawImage(c, -L.w / 2 - fx / k, -L.h / 2 - fy / k, c.width / k, c.height / k);
  else {
    // Le contour est tracé d'un trait, sinon les bandes laisseraient des bords en escalier.
    const r = 24 * L.u, X = L.w / 2 - r, Y = L.h / 2 - r;
    g.beginPath();
    for (const [i, x, y] of [[0, X, Y], [1, -X, Y], [2, -X, -Y], [3, X, -Y]]) for (let j = 0; j <= 8; j++) { const a = ((i + j / 8) * Math.PI) / 2, [px, q] = at(x + Math.cos(a) * r); g.lineTo(px, (y + Math.sin(a) * r) * q); }
    g.closePath(); g.fillStyle = FACE; g.fill(); g.clip();
    for (let i = 0; i < n; i++) {
      const x = -L.w / 2 + i * step, [a] = at(x), [b] = at(x + step), [, q] = at(x + step / 2);
      const more = i < n - 1 ? 1 : 0; g.drawImage(c, fx + i * step * k, fy, step * k + more, L.h * k, Math.min(a, b), (-L.h / 2) * q, Math.abs(b - a) * (1 + more / (step * k)), L.h * q);
    }
  }
  g.restore();
}

export default {
  id: 'carte', theme: 'semaine', name: 'Carte', pitch: 'Ma semaine en carte à collectionner', length: 7.8, ready: 4.4, fits: (F) => !!F.week,
  /** Où poser le survol dans la fenêtre du bilan : 'rang', un jour (son numéro) ou 'cloud'. */
  zones(format, F) {
    const { card: L } = LAYOUT[format], n = F.week.apart > 0 ? 8 : 7, Z = rose(format, n), z = Z.R * (n === 8 ? 0.46 : 0.52), [gx, gy, gp] = L.rank, box = (x, y, w, h) => ({ x: L.x + x * L.u, y: L.y + y * L.u, w: w * L.u, h: h * L.u });
    return [['rang', box(gx, gy, (rank(F).plus ? 15 : 8) * gp, 10 * gp)], ...Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + i * Z.turn; return [i < 7 ? i : 'cloud', box(Z.cx + Math.cos(a) * Z.R * 0.66 - z / 2, Z.cy + Math.sin(a) * Z.R * 0.66 - z / 2, z, z)]; })];
  },
  /** Une carte qu'on retourne : elle arrive, prend son élan, claque en se posant, puis brille. Une carte plus rare brille plus. */
  sons(F, k, format = 'large') {
    const W = F.week, R = rank(F), rare = [2, 2.7, 3.6, 4.6, 5.6].filter((x) => R.reach >= x).length, { all, Z, tops } = bloom(format, W), most = Math.max(...all.map((d) => d.cost), 1e-9), { card: L } = LAYOUT[format], w = L.w / L.u, h = L.h / L.u, wide = format === 'large', mid = cote(format, 0.5);
    k.souffle(0.2, 0.7, { env: (x) => (1 - x) ** 1.3 * Math.min(1, x * 9), f: (x) => mix(1700, 420, x), gain: 0.18, pan: [mid + 0.2, mid - 0.1] }); for (let i = 0; i < 7; i++) k.carreau(column(2 * i + 1) + RISEN, { f: note(i, 587), gain: 0.05, fall: 0.03, pan: cote(format, (i + 0.5) / 7) });
    if (F.ratio > 0) k.bulle(OPEN, { f: 360, gain: 0.05, pan: wide ? -0.6 : 0.5 });
    k.nombre(COUNT, OVER, { gain: 0.05, pan: wide ? -0.45 : -0.25 }); k.nappe(0.2, HIT - 0.2, [-10, -5].map((x) => note(x)), { gain: 0.08, env: (x) => x ** 1.3 });
    // Le retournement siffle deux fois, de part et d'autre de la tranche.
    k.souffle(GO, EDGE - GO + 0.1, { env: (x) => x ** 1.6 * Math.min(1, (1 - x) * 8), f: (x) => mix(400, 2600, x), q: 1.2, gain: 0.17, pan: [mid + 0.25, mid - 0.25] }); k.souffle(EDGE, HIT - EDGE, { env: (x) => (1 - x) ** 0.8 * Math.min(1, x * 10), f: (x) => mix(2800, 700, x), q: 1.2, gain: 0.17, pan: [mid - 0.25, mid + 0.25] });
    k.bloc(HIT, { f: 120, gain: 0.24, dull: 2200, pan: mid }); k.arrivee(HIT, [-5, 0, 3, 5, 7, 8].slice(0, 3 + Math.min(3, rare)), { gain: 0.058, sol: mix(0.7, 1.3, rare / 5), eclat: mix(0.4, 1.4, rare / 5), fall: mix(0.8, 1.4, rare / 5), creux: 0.2 });
    // Chaque jour sonne quand son pétale est ouvert, d'autant plus haut qu'il a coûté.
    all.forEach((d, i) => { if (tops[i]) k.lame(tops[i], { f: note(Math.round(mix(-2, 8, d.cost / most))), gain: 0.034, fall: 0.16, pan: cote(format, spot(Z, i)[0] / w) }); }); if (W.best) k.bulle(BEST + GROW, { f: 440, gain: 0.055, pan: cote(format, spot(Z, W.days.indexOf(W.best))[0] / w) });
    for (let j = 0; j <= Math.max(0, rare - 3); j++) { const at = SHINE + j * AGAIN; k.souffle(at, SWEEP, { f: (x) => mix(2600, 8200, x), q: 1.8, gain: 0.055, pan: [cote(format, 0), cote(format, 1)] }); for (let i = 0; i < 8; i++) k.verre(at + glint(i / 7, w, h), { f: note(7 + i + j), gain: 0.022, fall: 0.25, pan: cote(format, i / 7) }); }
    k.souffle(this.ready, this.length - this.ready, { f: (x) => mix(350, 700, bell(x, 0, 1)), gain: 0.02, pan: [mid + 0.15, mid - 0.15] });
  },
  draw(s, F, t) {
    const { w, format, wide, C } = s, { hero: H, chip: P, cap: CAP } = LAYOUT[format], K = (s.carte ??= print(s, F));
    s.head(F.period, t, wide ? { side: 'left', edge: 776 } : {});

    // La dépense, puis le multiple quand la carte se pose.
    const has = F.ratio > 0, R = K.R, value = has ? (F.ratio >= 1 ? f.times(F.ratio) : f.pct(F.ratio)) : '', o = { size: H.size, weight: 600, tight: -0.055 }, wideOf = (z) => (has ? s.width(value, { size: z, weight: 600, tight: -0.04 }) + z * 0.4 : 0), heroOf = (z) => s.fit(F.hero, H.room - (has && !wide ? wideOf(z) + 60 : 0), o);
    // Un montant énorme rapetisse : le multiple le suit, pour que la dépense reste le plus grand chiffre.
    let chip = P.size; while (!wide && chip > 40 && heroOf(chip) < chip * 1.45) chip -= 4;
    const bw = wideOf(chip), size = heroOf(chip), y1 = H.base + CAP * (wide ? 1.7 : 1.95) + s.dip(F.hero, size);
    s.count(F.hero, s.mx - size * 0.05, H.base, t - COUNT, { ...o, size, over: OVER });
    const what = priced(F), words = has ? (F.ratio >= 1 ? 'le prix de mes abonnements' : 'de mes abonnements') : R.plus ? '≥\u00a01 jour avec mes agents' : R.glyph === '1' ? '1 jour avec mes agents' : `${R.glyph} jours avec mes agents`;
    const both = s.width(what, { size: CAP }) + (wide ? 0 : s.width(words, { size: CAP }) + 36), cap = CAP * Math.min(1, H.room / both), q = t - MARK, part = seg(q, 0.2, 0.7);
    s.text(what, s.mx, y1, { size: cap, color: C.sourd, part: seg(t, 0.3, 0.85) });
    if (!wide) { if (has) s.mark(value, w - s.mx, H.base, q, { size: chip, align: 'right', over: TIMES }); s.text(words, w - s.mx, y1, { size: cap, color: C.sourd, align: 'right', part }); }
    else if (has) { s.mark(value, P.x, P.base, q, { size: chip, over: TIMES }); s.text(words, P.x + bw + 20, P.base - P.size * 0.24, { size: s.fit(words, P.room - bw - 20, { size: P.cap }), color: C.sourd, part }); }
    else s.text(words, P.x, y1 + CAP * 1.45, { size: CAP, color: C.sourd, part });

    s.foot(t, Math.sin(Math.PI * seg(t, HIT, HIT + 0.6)));

    // La carte : le dos arrive et flotte, puis elle se retourne.
    const angle = Math.PI * turned(t) - 0.2 * swell(t, 0.6, GO + 0.16), shown = Math.cos(angle) < 0, come = out(seg(t, 0, 0.95)), calm = swell(t, this.ready, this.length), lift = Math.sin(Math.PI * clamp(turned(t)));
    // La face est prête dès la première image : la préparer en plein retournement ferait un accroc.
    const flat = sheet(s, 'face', (g) => face(s, F, g));
    let paper; const calmAt = Math.max(this.ready, SHINE + AGAIN * Math.max(0, K.rare - 3) + SWEEP);
    if (!shown) { paper = t > 1.05 ? sheet(s, 'dos', (g) => back(s, g, 9)) : sheet(s, 'page'); if (t <= 1.05) { onto(s, paper, (g) => back(s, g, t)); paper.done = false; } }
    else {
      paper = sheet(s, 'page');
      if (!(paper.done && t >= calmAt)) { onto(s, paper, (g) => { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(flat.c, 0, 0); g.restore(); alive(s, g, t); }); paper.done = t >= calmAt; }
    }
    pose(s, paper, { angle: (shown ? angle - Math.PI : angle) + 0.05 * calm, dy: (1 - come) * s.h * 0.7 - 8 * lift - 4 * calm, spin: 0.16 * (1 - come), zoom: 1 - 0.06 * lift });
  },
};
