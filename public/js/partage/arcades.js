// Les arcades : une galerie de pierre, la nuit, ouverte sur une planète. Chaque lumière au sol est une part égale de mes tokens, et chaque outil y a ses villes.
// La galerie est un vrai volume, calculé rayon par rayon une seule fois par format : l'épaisseur des arches, les ombres des colonnes et le reflet du dallage tombent juste.
import * as f from '../format.js';
import { chance, clamp, mix, out, seg, spring } from './toile.js';
import { split } from './multiple.js';
import { bottom, noise, title, top } from './craie.js';

const DA = { fond: '#060707', encre: '#edeae4', sourd: '#b4b4b0', eteint: '#1c1d1d', puce: '#111212', barre: '#55554f' };
const ivoire = (a) => `rgb(237 234 228 / ${clamp(a)})`, noir = (a) => `rgb(6 7 7 / ${clamp(a)})`;

/** u : le rayon de la grande arche, en points, et l'unité de tout le reste ; y : la naissance des arches ; sol : leur pied ; eye : la hauteur des yeux ; limb : le haut de la planète. arches : [centre, rayon]. */
const LAYOUT = {
  large: { u: 138, y: 216, sol: 430, eye: 380, limb: 276, R: 1500, arches: [[0, 1], [-2.17, 0.8], [2.17, 0.8]], side: 3.5, back: 5.4, base: 588, size: 108, sub: 630, cap: 23, note: 16 },
  carre: { u: 162, y: 372, sol: 650, eye: 580, limb: 452, R: 1300, arches: [[0, 1], [-2.17, 0.8], [2.17, 0.8]], side: 3.2, back: 5.4, base: 848, size: 152, sub: 906, cap: 32, note: 23 },
  haut: { u: 306, y: 650, sol: 1206, eye: 1070, limb: 812, R: 1500, arches: [[0, 1], [-2.3, 1], [2.3, 1]], side: 1.9, back: 5.4, base: 1490, size: 214, sub: 1574, cap: 44, note: 30 },
};

// --- La matière ---------------------------------------------------------------

const smooth = (a, z, x) => { const k = clamp((x - a) / (z - a)); return k * k * (3 - 2 * k); };
const fbm = (x, y, n = 4) => { let sum = 0, k = 0.5, all = 0; for (let i = 0; i < n; i++) { sum += k * noise(x, y); all += k; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; k *= 0.5; } return sum / all; };
const painted = new Map();
/** Une image peinte point par point, une fois, puis gardée. color(x, y, px) remplit px : rouge, vert, bleu, opacité. q : points par unité. */
function paint(key, w, h, q, color, fine = false) {
  const id = `${key} ${q.toFixed(2)}`;
  if (!painted.has(id)) {
    if (painted.size > 14) painted.delete(painted.keys().next().value);
    const c = document.createElement('canvas'), W = c.width = Math.round(w * q), H = c.height = Math.round(h * q), g = c.getContext('2d'), img = g.createImageData(W, H), px = [0, 0, 0, 255];
    let r = 1; const D = img.data;
    for (let y = 0, at = 0; y < H; y++) for (let x = 0; x < W; x++, at += 4) {
      color((x + 0.5) / q, (y + 0.5) / q, px);
      // Un grain d'un demi-ton : sans lui, un dégradé sombre se voit en marches une fois en vidéo.
      r = Math.imul(r, 1103515245) + 12345 | 0; const grain = ((r >>> 16) / 65536 - 0.5) * 2.2;
      D[at] = px[0] + grain; D[at + 1] = px[1] + grain; D[at + 2] = px[2] + grain; D[at + 3] = px[3];
    }
    // Les arêtes, elles seules, sont recalculées en quatre points : nettes sans escalier.
    if (fine) {
      const rows = 4 * W, edge = []; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const at = 4 * (y * W + x); let gap = 0; for (const o of [4, -4, rows, -rows]) gap = Math.max(gap, Math.abs(D[at] - D[at + o]), Math.abs(D[at + 3] - D[at + 3 + o]) / 3); if (gap > 13) edge.push(at); }
      for (const at of edge) { const x = (at / 4) % W, y = Math.floor(at / rows); let a = 0, R = 0, G = 0, B = 0; for (const [i, j] of [[0.13, 0.38], [0.62, 0.13], [0.87, 0.62], [0.38, 0.87]]) { color((x + i) / q, (y + j) / q, px); a += px[3]; R += px[0] * px[3]; G += px[1] * px[3]; B += px[2] * px[3]; } if (a) { D[at] = R / a; D[at + 1] = G / a; D[at + 2] = B / a; } D[at + 3] = a / 4; }
    }
    g.putImageData(img, 0, 0); painted.set(id, c);
  }
  return painted.get(id);
}

// --- La galerie ---------------------------------------------------------------

const THICK = 0.62, SHAFT = 0.135;
/** Le profil d'une colonne : son rayon à chaque hauteur, du sol (0) à la naissance de l'arche (top). */
function profile(y, top) {
  const base = 0.16, neck = top - 0.3;
  if (y < 0.07) return SHAFT * 1.62;
  if (y < base) { const k = (y - 0.07) / (base - 0.07); return SHAFT * (k < 0.5 ? 1.34 + 0.16 * Math.sin(k * 2 * Math.PI) : 1.12 + 0.16 * Math.sin((k - 0.5) * 2 * Math.PI)); }
  if (y < neck) return SHAFT * (1 - 0.1 * ((y - base) / (neck - base)) ** 1.6);
  if (y < neck + 0.035) return SHAFT * 1.12;
  // La corbeille s'évase sous le tailloir.
  return SHAFT * (0.94 + 0.62 * ((y - neck - 0.035) / 0.265) ** 2.1);
}
/** La scène en volume. Le mur va de z = 0 à z = THICK, l'œil est devant, à la distance back. */
function gallery(L) {
  const top = (L.sol - L.y) / L.u, cols = [], A = L.arches, seen = [...A].sort((a, b) => a[0] - b[0]), edge = seen.at(-1)[0] + seen.at(-1)[1];
  for (let i = 0; i < seen.length - 1; i++) cols.push((seen[i][0] + seen[i][1] + seen[i + 1][0] - seen[i + 1][1]) / 2);
  cols.unshift(-edge - 0.17); cols.push(edge + 0.17);
  // Appelées des millions de fois : des boucles à index et des tableaux plats, cinq fois plus rapides qu'un « for … of » qui déstructure.
  const nc = cols.length, na = A.length, AX = Float64Array.from(A, (a) => a[0]), AR = Float64Array.from(A, (a) => a[1]);
  const hollow = (x, y) => { if (y < top) { if (y > top - 0.07) for (let i = 0; i < nc; i++) if (Math.abs(x - cols[i]) < 0.2) return false; return Math.abs(x) < edge + 0.17; } const v = (y - top) * (y - top); for (let i = 0; i < na; i++) { const u = x - AX[i]; if (u * u + v < AR[i] * AR[i]) return true; } return false; };
  /** Ce qui vient du dehors : l'aube, au ras de la planète, puis sa lueur tout autour. [x, y, z, force]. */
  const rays = [[0, 0.17, 1, 0.3], [-0.035, 0.2, 1, 0.16], [0.035, 0.2, 1, 0.16]]; for (let i = 0; i < 9; i++) { const u = i / 4 - 1; rays.push([u * 0.62, 0.2 + 0.16 * (1 - u * u) + 0.05 * (i % 2), 1, 0.075 * (1 - 0.55 * Math.abs(u))]); }
  const nr = rays.length, RX = Float64Array.from(rays, (r) => r[0]), RY = Float64Array.from(rays, (r) => r[1]), RF = Float64Array.from(rays, (r) => r[3]), RN = Float64Array.from(rays, (r) => 1 / Math.hypot(r[0], r[1], 1));
  /** La part du dehors qui atteint un point, à travers les arches et entre les colonnes. */
  const light = (x, y, z, nx, ny, nz) => {
    let sum = 0;
    for (let i = 0; i < nr; i++) {
      const dx = RX[i], dy = RY[i], face = nx === null ? 1 : (nx * dx + ny * dy + nz) * RN[i]; if (face <= 0) continue;
      const t1 = THICK - z, X = x + dx * t1, Y = y + dy * t1; if (!hollow(X, Y)) continue;
      if (z < 0 && !hollow(x - dx * z, y - dy * z)) continue;
      let free = 1; const tc = THICK / 2 - z, Yc = y + dy * tc;
      if (tc > 0.02 && Yc < top) for (let j = 0; j < nc; j++) { const d = Math.abs(x + dx * tc - cols[j]) - SHAFT * 1.1, blur = 0.02 + tc * 0.035; if (d < blur) free = Math.min(free, smooth(-blur, blur, d)); }
      sum += RF[i] * face * free;
    }
    return sum;
  };
  /** Le premier objet sur un rayon, au-dessus du sol. Rend sa clarté, ou -1 si le regard sort. */
  const look = (ox, oy, oz, dx, dy, dz, fine) => {
    const at = (z) => (z - oz) / dz, x0 = ox + dx * at(0), y0 = oy + dy * at(0);
    const grain = (a, b) => 0.7 + 0.62 * (fbm(a * 5.2 + 40, b * 5.2 + 40, fine ? 4 : 2) - 0.5) * 2 * 0.62 + (fine ? 0.16 * (noise(a * 72 + 9, b * 72 + 9) - 0.5) : 0);
    if (!hollow(x0, y0)) {
      // Le tailloir, d'un bloc, porte la retombée des arches.
      if (y0 < top && y0 > top - 0.07 && Math.abs(x0) < edge + 0.4) return (0.17 + 0.16 * smooth(top - 0.03, top, y0) - 0.09 * smooth(0.012, 0, Math.abs(y0 - top + 0.026))) * grain(x0, y0);
      if (Math.abs(x0) > L.side + 0.6) return 0;
      // Le mur, vu de l'intérieur : seul le dallage éclairé lui renvoie du jour.
      let d = 9, cx = 0, r = 1; for (let i = 0; i < na; i++) { const u = x0 - AX[i], e = (y0 > top ? Math.sqrt(u * u + (y0 - top) * (y0 - top)) : Math.abs(u)) - AR[i]; if (e < d) { d = e; cx = AX[i]; r = AR[i]; } }
      if (d > 1.6) return 0.004;
      const band = 0.21, a = Math.atan2(y0 - top, x0 - cx), wedge = Math.abs((((a / Math.PI) * 15 + 60) % 1) - 0.5);
      let lit = 0.105 * Math.exp(-Math.max(0, d - band) * 1.9) * (0.45 + 0.75 * Math.exp(-Math.max(0, y0 - top * 0.4) * 0.7));
      if (y0 > top - 0.02 && d < band) {
        lit = 0.15 + 0.1 * smooth(band, 0, d); lit += 0.2 * Math.exp(-d * 70); // l'arête prend le jour
        lit *= 1 - 0.62 * smooth(0.06, 0.012, 0.5 - wedge) * smooth(0.02, 0.05, d); lit *= 1 - 0.35 * smooth(0.02, 0, Math.abs(d - band * 0.72)) + 0.25 * smooth(0.012, 0, Math.abs(d - band * 0.8));
        lit *= 0.86 + 0.28 * noise(Math.floor((a / Math.PI) * 15 + 60) * 3.7, r * 9);
      } else {
        const row = 0.34, course = (y0 / row + 50) % 1, stagger = Math.floor(y0 / row + 50) % 2 ? 0.5 : 0, joint = Math.min(Math.abs(course - 0.5) < 0.5 ? 0.5 - Math.abs(course - 0.5) : 0, 0.5 - Math.abs((((x0 / 0.82 + stagger + 50) % 1) + 1) % 1 - 0.5) * 1);
        lit *= 1 - 0.42 * smooth(0.045, 0.008, joint) * smooth(band, band + 0.05, d); lit *= 1 - 0.5 * smooth(0.04, 0, Math.abs(d - band - 0.015));
      }
      return lit * grain(x0, y0) * smooth(L.side + 0.6, L.side * 0.52, Math.abs(x0));
    }
    let hit = 9, lit = -1;
    if (Math.min(y0, oy + dy * at(THICK)) < top + 0.1) for (let j = 0; j < nc; j++) {
      const c = cols[j];
      // Une colonne ronde : on cherche son rayon à la hauteur où le regard la touche.
      let r = SHAFT, z = null, y = 0, x = 0; const px = ox - c, pz = oz - THICK / 2, aa = dx * dx + dz * dz, bb = px * dx + pz * dz;
      if (Math.abs(px * dz - pz * dx) / Math.sqrt(aa) < SHAFT * 1.75) for (let i = 0; i < 4; i++) { const q = bb * bb - aa * (px * px + pz * pz - r * r); if (q < 0) { z = null; if (r > SHAFT * 1.5) break; r = i ? r : SHAFT * 1.6; y = oy + dy * (-bb / aa); r = profile(clamp(y, 0, top), top); continue; } const s = (-bb - Math.sqrt(q)) / aa; x = ox + dx * s; y = oy + dy * s; z = oz + dz * s; r = profile(clamp(y, 0, top), top); }
      if (z !== null && y >= 0 && y < top - 0.05 && z < hit) {
        const nx = (x - c) / r, nz = (z - THICK / 2) / r, slope = (profile(Math.min(top, y + 0.01), top) - profile(Math.max(0, y - 0.01), top)) / 0.02, n = Math.hypot(1, slope), under = y > top - 0.3;
        hit = z; const veins = Math.abs(fbm(x * 3 + 7, y * 1.6 + c, 4) - 0.5) * 2;
        // Le jour rase les deux bords ; le dallage éclaire le bas.
        lit = 1.5 * light(x, y, z, nx / n, -slope / n, nz / n) + 1.05 * Math.max(0, Math.abs(nx) - 0.62) ** 1.5 * (under ? 0.8 : 1) + 0.1 * Math.exp(-y * 1.1) + 0.045 + (under ? 0.07 * Math.max(0, slope) : 0);
        if (under) { const leaf = Math.abs(Math.sin(Math.atan2(nx, -nz) * 5 + (y > top - 0.17 ? Math.PI / 2 : 0))); lit *= 0.66 + 0.5 * leaf * smooth(top - 0.3, top - 0.12, y); }
        lit *= grain(Math.atan2(nx, -nz) * 0.4 + c, y) * (1 - 0.35 * veins ** 3 * (under ? 0 : 1));
      }
    }
    // L'épaisseur de l'arche : on cherche où le regard touche la voûte.
    const x1 = ox + dx * at(THICK), y1 = oy + dy * at(THICK);
    if (!hollow(x1, y1)) {
      let a = 0, b = THICK; for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (hollow(ox + dx * at(m), oy + dy * at(m))) a = m; else b = m; }
      if (a < hit) {
        const x = ox + dx * at(a), y = oy + dy * at(a); let best = A[0]; for (const c of A) if (Math.abs(x - c[0]) - c[1] < Math.abs(x - best[0]) - best[1]) best = c;
        const nx = (best[0] - x) / best[1], ny = Math.min(0, (top - y) / best[1]), k = Math.atan2(y - top, x - best[0]), wedge = Math.abs((((k / Math.PI) * 15 + 60) % 1) - 0.5), deep = a / THICK, block = y < top;
        lit = (0.26 + 0.62 * deep ** 1.3) * (0.55 + 0.45 * smooth(-1, 0.1, ny)) * (1 - 0.4 * smooth(0.05, 0.012, 0.5 - wedge)) * (1 - 0.35 * smooth(0.02, 0, Math.abs(deep - 0.5) * THICK - 0.01)) * grain(k * 0.9, a * 1.6) + 0.02 * nx; if (block) lit = (0.1 + 0.4 * deep) * grain(x + a, y); hit = a;
      }
    }
    return lit;
  };
  return { top, light, look, hollow, cols, edge };
}
/** La pierre et le dallage. L'image laisse passer le dehors dans les ouvertures, et un peu dans le reflet. */
function stone(L, w, h) {
  const G = gallery(L), D = L.back, eye = (L.sol - L.eye) / L.u, mid = w / 2, last = L.base - L.size * 0.2;
  return (x, y, px) => {
    // Un rayon par point ; à la limite du sol, le regard rebondit.
    const dx = (x - mid) / L.u / D, dy = (L.eye - y) / L.u / D, side = smooth(L.side + 0.75, L.side * 0.62, Math.abs(x - mid) / L.u);
    if (side <= 0 || y > last + L.size * 0.7) { px[0] = 6; px[1] = px[2] = 7; px[3] = 255; return; }
    let lit, alpha = 1;
    if (y < L.sol) { lit = G.look(0, eye, -D, dx, dy, 1, true); if (lit < 0) { px[0] = px[1] = px[2] = 0; px[3] = 0; return; } lit *= side; }
    else {
      const t = eye / -dy, X = dx * t, Z = -D + t, near = -Z, vein = Math.abs(fbm(X * 1.3 + Z * 0.7 + 20, Z * 1.3 + 30, 4) - 0.5) * 2, dirt = fbm(X * 3.1 + 60, Z * 3.1 + 60, 3);
      // Des dalles en damier discret, joints compris ; ils s'effacent quand ils deviennent plus fins qu'un point.
      const size = 0.72, a = X / size + 40.5, b = Z / size + 40.18, gx = 0.5 - Math.abs((a % 1) - 0.5), gz = 0.5 - Math.abs((b % 1) - 0.5), tile = (Math.floor(a) + Math.floor(b)) % 2, w1 = 0.012 + 0.01 * near, seam = Math.max(smooth(w1 * 1.6, w1 * 0.4, gx), smooth(w1 * 2.4, w1 * 0.6, gz)) * 0.55;
      const sun = G.light(X, 0, Z, null, 0, 0), fall = Math.exp(-near * 0.46) * (1 - smooth(last - L.size * 0.55, last + L.size * 0.55, y) * 0.86);
      lit = (0.01 + 0.86 * sun) * (0.6 + 0.36 * dirt + 0.12 * tile - 0.25 * vein ** 4) * (1 - seam) * fall;
      // Le poli : plus le regard rase, plus le dallage renvoie la galerie.
      const shine = (0.62 * (1 - Math.min(1, -dy * 2.2)) ** 2.2 + 0.05) * (0.72 + 0.5 * dirt) * (1 - seam) * (tile ? 1 : 0.82), wave = (noise(X * 9, Z * 5) - 0.5) * 0.0022 * near, back = G.look(0, -eye, -D, dx + wave, -dy, 1, false);
      if (back < 0) alpha = 1 - shine * 1.15 * side; else lit += back * shine * 1.1;
      lit *= side;
    }
    // Une courbe de film : les noirs tiennent, les hautes lumières s'arrondissent.
    lit = 1 - Math.exp(-lit * 1.95); lit = clamp(lit);
    px[0] = mix(6, 240, lit); px[1] = mix(7, 236, lit); px[2] = mix(7, 227, lit); px[3] = 255 * alpha;
  };
}
/** Les rais de lumière dans l'air de la galerie. Flous par nature : une image quatre fois plus petite suffit. */
function beams(L, w) {
  const G = gallery(L), D = L.back, eye = (L.sol - L.eye) / L.u, mid = w / 2;
  return (x, y, px) => {
    const dx = (x - mid) / L.u / D, dy = (L.eye - y) / L.u / D; let sum = 0; const n = 14, end = dy < 0 ? Math.min(D, eye / -dy) : D;
    for (let i = 0; i < n; i++) { const t = end * (0.25 + 0.75 * ((i + 0.5) / n)), Z = -D + t, X = dx * t, Y = eye + dy * t; sum += G.light(X, Y, Z, null, 0, 0) * Math.exp(Z * 0.5); }
    px[0] = 237; px[1] = 234; px[2] = 228; px[3] = 255 * clamp((sum / n) * 0.3 * smooth(L.eye - L.u * 0.95, L.sol + L.u * 0.1, y) * smooth(L.side + 0.6, L.side * 0.4, Math.abs(x - mid) / L.u));
  };
}

// --- La planète ---------------------------------------------------------------

const rim = (L, x) => L.limb + L.R - Math.sqrt(Math.max(0, L.R ** 2 - x * x));
/** Le ciel, l'air de la planète, puis son sol : des mers, des terres, des voiles de nuages que l'aube accroche. */
function ground(L, w) {
  const mid = w / 2, deep = L.sol - L.limb;
  const reach = (Math.max(...L.arches.map(([c, r]) => c + r)) + 0.1) * L.u;
  return (x, y, px) => {
    if (Math.abs(x - mid) > reach) { px[0] = px[1] = px[2] = 0; px[3] = 255; return; }
    const u = x - mid, d = Math.hypot(u, y - L.limb - L.R) - L.R, e = d / L.u, sun = Math.exp(-((u / (L.u * 1.5)) ** 2)), wide = Math.exp(-((u / (L.u * 3.6)) ** 2));
    if (d > 0) {
      const air = 0.95 * Math.exp(-e * 46) * (0.3 + 0.7 * wide) + 0.3 * Math.exp(-e * 11) * (0.25 + 0.75 * wide) + 0.075 * Math.exp(-e * 3.6) * wide + 0.42 * sun * Math.exp(-e * 6.5), k = clamp(air);
      px[0] = mix(5, 243, k); px[1] = mix(6, 240, k); px[2] = mix(7, 233, k);
    } else {
      // Vue rasante : le sol se tasse en montant vers l'horizon.
      const z = -d / deep, far = 0.05 / (z + 0.055), a = (u / L.u) * (0.5 + far * 1.9), b = far * 6.5, land = smooth(0.46, 0.56, fbm(a * 0.9 + 11, b + 4, 5)), cloud = smooth(0.52, 0.8, fbm(a * 1.5 + 31, b * 1.8 + 8, 5));
      const dusk = Math.exp(-z * 7) * (0.22 + 0.78 * wide), k = clamp(0.004 + 0.02 * land + 0.6 * Math.exp(-z * 70) * wide + dusk * (0.12 + 0.42 * cloud + 0.05 * land));
      px[0] = mix(4, 240, k); px[1] = mix(5, 237, k); px[2] = mix(6, 231, k);
    }
    px[3] = 255;
  };
}
/** Une unité ronde, pour quinze cents lumières au plus : assez pour faire des villes. */
const unitFor = (tokens) => { const raw = tokens / 1500, p = 10 ** Math.floor(Math.log10(Math.max(1, raw))); return [1, 2, 5, 10].map((k) => k * p).find((v) => v >= raw * 0.9999) ?? 10 * p; };
/** Une place par lumière, toutes visibles dans les ouvertures : on peut les compter. Elles se groupent en villes, reliées par des routes. */
function lights(L, n, w) {
  const deep = L.sol - L.limb, mid = w / 2, spot = (a, z) => [mid + a * L.u, z], list = [], sees = L.arches.map(([cx, r]) => [cx * L.u, (r - 0.07) * L.u]).filter(([cx, r]) => mid + cx + r > 24 && mid + cx - r < w - 24), cities = [];
  const inside = (x, y) => x > 14 && x < w - 14 && y > rim(L, x - mid) + L.u * 0.035 && y < L.sol - L.u * 0.12 && sees.some(([cx, r]) => Math.abs(x - mid - cx) < r);
  for (let i = 0; cities.length < 46 && i < 900; i++) { const [cx, r] = sees[i % sees.length], x = mid + cx + (chance(i * 3 + 1) * 2 - 1) * r, z = 0.05 + 0.86 * chance(i * 3 + 2) ** 1.35, y = rim(L, x - mid) + z * deep; if (inside(x, y) && cities.every((c) => Math.hypot(c.x - x, (c.y - y) * 2) > L.u * (0.1 + 0.2 * z))) cities.push({ x, y, z, big: 0.25 + chance(i * 3 + 3) ** 2.4 * 2 }); }
  const all = cities.reduce((s, c) => s + c.big * (0.55 + c.z), 0), near = (c) => cities.filter((d) => d !== c).sort((a, b) => Math.hypot(a.x - c.x, (a.y - c.y) * 2) - Math.hypot(b.x - c.x, (b.y - c.y) * 2)).slice(0, 2);
  const taken = new Map(), cell = (x, y) => `${Math.round(x / 3)},${Math.round(y / 2)}`;
  for (let i = 0; list.length < n && i < n * 40; i++) {
    let pick = chance(i * 5 + 11) * all, k = 0; while (k < cities.length - 1 && pick > cities[k].big * (0.55 + cities[k].z)) pick -= cities[k].big * (0.55 + cities[k++].z);
    const c = cities[k]; if (!c) break; const kind = chance(i * 5 + 12), size = L.u * (0.03 + 0.15 * c.z) * Math.sqrt(c.big) * (1 + i / (n * 14)); let x, y;
    if (kind < 0.72) { const a = chance(i * 5 + 13) * 2 * Math.PI, r = Math.sqrt(-Math.log(1 - 0.985 * chance(i * 5 + 14))) * size; x = c.x + Math.cos(a) * r; y = c.y + Math.sin(a) * r * mix(0.24, 0.5, c.z); }
    else if (kind < 0.92) { const d = near(c)[chance(i * 5 + 15) < 0.6 ? 0 : 1]; if (!d) continue; const q = chance(i * 5 + 16), bend = Math.sin(q * Math.PI) * (d.x - c.x) * 0.06; x = mix(c.x, d.x, q); y = mix(c.y, d.y, q) + bend; }
    else { const [cx, r] = sees[i % sees.length]; x = mid + cx + (chance(i * 5 + 17) * 2 - 1) * r; y = rim(L, x - mid) + chance(i * 5 + 18) * deep; }
    if (!inside(x, y) || taken.has(cell(x, y))) continue; taken.set(cell(x, y), 1);
    const z = clamp((y - rim(L, x - mid)) / deep); list.push({ x, y, z, size: mix(0.42, 1.25, z ** 0.8) * mix(0.62, 1.3, chance(i * 5 + 19) ** 3), far: Math.hypot(x - mid, (y - L.limb) * 1.4) });
  }
  return list.sort((a, b) => a.far - b.far);
}
const lamps = new Map();
/** Une lueur peinte une fois par couleur, puis recopiée. hot : le cœur blanchit, comme une vraie lampe sur une photo. */
function lamp(color) {
  if (!lamps.has(color)) {
    const c = document.createElement('canvas'), l = c.getContext('2d'); c.width = c.height = 64;
    const ray = l.createRadialGradient(32, 32, 0, 32, 32, 32), [r, g, b] = (/\d+[\s,]+\d+[\s,]+\d+/.exec(color)?.[0] ?? '237 234 228').split(/[\s,]+/).map(Number), hot = (k) => [r, g, b].map((v) => Math.round(mix(v, 255, k))).join(' ');
    for (const [at, a, k] of [[0, 1, 0.6], [0.1, 1, 0.34], [0.18, 0.72, 0.02], [0.32, 0.22, 0], [0.6, 0.05, 0], [1, 0, 0]]) ray.addColorStop(at, `rgb(${hot(k)} / ${a})`);
    l.fillStyle = ray; l.fillRect(0, 0, 64, 64); lamps.set(color, c);
  }
  return lamps.get(color);
}

export default {
  id: 'arcades', theme: 'promethee', palette: DA, name: 'Arcades', pitch: 'Mes tokens allument la planète', length: 8, ready: 3.8,
  draw(s, F, t) {
    const { w, h, wide, format, g } = s, L = LAYOUT[format], small = s.k < 0.4, q = small ? 0.4 : clamp(s.k, 1, 1.5), u = unitFor(F.rawTokens), n = Math.max(1, Math.ceil(F.rawTokens / u)), dawn = out(seg(t, -0.2, 2.4)), move = out(seg(t, -0.2, 3.8)), cut = L.base - L.size * 0.1;
    const P = ((F.arcades ??= {})[format] ??= (() => {
      const list = lights(L, n, w), shares = split(F.share.map((x) => ({ ...x, v: x.tokens })), list.length);
      // Chaque outil a ses régions : le même nombre de lumières, mais voisines.
      const order = list.map((b, i) => [fbm(b.x / (L.u * 0.95) + 3, b.y / (L.u * 0.5) + 5, 2) + 0.075 * chance(i + 70), b]).sort((a, b) => a[0] - b[0]);
      order.forEach(([, b], i) => { b.cls = shares.find((x) => i >= x.a && i < x.z)?.cls; }); return list;
    })());
    /** Le dehors, d'un seul tenant : il sert aussi au reflet dans le dallage. */
    const outside = (dim, all) => {
      g.drawImage(paint(`globe ${format}`, w, L.sol, small ? 0.4 : Math.min(q, 1.25), ground(L, w), !small), 0, 0, w, L.sol);
      if (all) for (let i = 0; i < (wide ? 230 : 300); i++) { const x = chance(i + 40) * w, y = chance(i + 170) * L.limb; if (y > rim(L, x - w / 2) - 14) continue; g.fillStyle = ivoire((0.2 + 0.8 * chance(i + 900) ** 4) * (0.8 + 0.2 * Math.sin(t * 1.5 + i * 2.1)) * (0.4 + 0.6 * smooth(0, L.u * 0.8, rim(L, x - w / 2) - y))); const r = (0.5 + chance(i + 500) ** 5 * 0.95) * (wide ? 1 : 1.4); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
      g.globalCompositeOperation = 'lighter'; const unit = L.u * 0.062 * Math.min(1.5, Math.sqrt(900 / Math.max(200, P.length)) * 1.04);
      P.forEach((b, i) => {
        // Les villes s'allument depuis l'aube, vers nous ; plus tard, une onde les traverse dans le même sens.
        const k = spring(t - 0.35 - 1.9 * (i / P.length) ** 0.85); if (k <= 0) return;
        const wave = Math.max(0, 1 - Math.abs(i / P.length - (seg(t, 4.6, 6.4) * 1.5 - 0.25)) / 0.22), beat = 1 + 0.16 * Math.sin(t * (1.4 + chance(i)) + i * 2.4) + 0.5 * wave * wave, r = unit * b.size * k; g.globalAlpha = clamp(dim * mix(0.72, 1, b.z) * beat); g.drawImage(lamp(s.ink[b.cls] ?? DA.encre), b.x - r, b.y - r, 2 * r, 2 * r);
      });
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      // L'aube, au milieu de l'horizon.
      const flare = (x, y, r, a, flat) => { g.save(); g.translate(x, y); g.scale(1, flat); const l = g.createRadialGradient(0, 0, 0, 0, 0, r); for (const [at, k] of [[0, 1], [0.12, 0.5], [0.4, 0.12], [1, 0]]) l.addColorStop(at, `rgb(255 251 240 / ${clamp(a * k)})`); g.fillStyle = l; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore(); };
      flare(w / 2, L.limb + 2, L.u * 1.05 * mix(0.3, 1, dawn), 0.8 * dawn * dim, 0.05); flare(w / 2, L.limb, L.u * 0.62 * mix(0.4, 1, dawn), 0.62 * dawn * dim, 0.62);
    };
    // La caméra avance : la galerie grandit, la planète à peine. C'est ce décalage qui donne la profondeur.
    const step = (k, draw) => { g.save(); g.translate(w / 2, L.eye); g.scale(k, k); g.translate(-w / 2, -L.eye); draw(); g.restore(); }, far = mix(1.012, 1, move), close = mix(0.93, 1, move);
    g.save(); g.beginPath(); g.rect(0, 0, w, cut); g.clip();
    // Le reflet : le dehors retourné autour de la hauteur des yeux, un peu étiré par le poli.
    const floor = L.eye + (L.sol - L.eye) * close;
    g.save(); g.beginPath(); g.rect(0, floor - 1, w, h); g.clip(); g.translate(0, 2 * L.eye); g.scale(1, -1); outside(0.9, false); g.restore();
    g.save(); g.beginPath(); g.rect(0, 0, w, floor); g.clip(); step(far, () => outside(1, true)); g.restore();
    step(close, () => {
      const m = 0.08, W = w * (1 + 2 * m), H = cut * 1.06;
      g.drawImage(paint(`galerie ${format}`, W, H, q, (x, y, px) => wall[format](x - w * m, y, px), !small), -w * m, 0, W, H);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = dawn; g.drawImage(paint(`rais ${format}`, w, cut, small ? 0.12 : 0.25, beams(L, w)), 0, 0, w, cut); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    });
    // Quelques poussières dérivent dans la lumière.
    for (let i = 0; i < 26; i++) { const x = w / 2 + (chance(i + 610) * 2 - 1) * L.u * 2.4 + Math.sin(t * 0.5 + i) * 9, y = mix(L.y, L.sol + L.u * 0.5, (chance(i + 640) + 1 - t * 0.012 * (0.5 + chance(i + 3))) % 1); g.fillStyle = ivoire(0.34 * dawn * chance(i + 670) * (0.6 + 0.4 * Math.sin(t * 1.1 + i * 1.7))); g.beginPath(); g.arc(x, y, (0.7 + chance(i + 690)) * (wide ? 1 : 1.5), 0, 7); g.fill(); }
    g.restore();
    const dusk = g.createLinearGradient(0, cut - L.size * 1.15, 0, cut); dusk.addColorStop(0, noir(0)); dusk.addColorStop(1, noir(1)); g.fillStyle = dusk; g.fillRect(0, cut - L.size * 1.15, w, L.size * 1.15 + 1);
    const head = g.createLinearGradient(0, 0, 0, L.y * 0.62); head.addColorStop(0, noir(s.place ? 0.84 : 0.62)); head.addColorStop(1, noir(0)); g.fillStyle = head; g.fillRect(0, 0, w, L.y * 0.62);
    if (dawn < 1) { g.fillStyle = noir(0.8 * (1 - dawn)); g.fillRect(0, 0, w, h); }

    top(s, F, t);
    const o = { font: 'titre', weight: 500, tight: -0.032 }, size = s.fit(F.hero, w - 2 * s.mx, { ...o, size: L.size });
    s.count(F.hero, w / 2, L.base, t - 0.05, { ...o, size, align: 'center' });
    const say = F.amounts ? `${F.guessed ? 'estimés ' : ''}au tarif API, ${F.tokens} tokens` : `tokens avec ${F.names || 'mes agents'}`;
    title(s, say, w / 2, L.sub, { size: s.fit(say, w - 2 * s.mx, { ...o, tight: 0, weight: 400, size: L.cap }), weight: 400, tight: 0, color: DA.sourd, align: 'center', part: seg(t, 0.35, 0.9) });
    const items = F.who.map((x) => ({ name: x.name, color: s.ink[x.cls] })), key = `1 lumière = ${f.tokens(u)}${u < 1e6 ? '' : ' de'} tokens`;
    // Pour Promethee, la légende se range à gauche du rapport, au-dessus de sa clé.
    if (wide && s.place) { const y = s.line + L.note * 0.35; s.legend(items, s.mx, y - L.note * 1.6, t - 1.2, { size: L.note, max: s.Z.rapport.x - s.mx - 20, font: 'titre' }); title(s, key, s.mx, y, { weight: 400, tight: 0, size: L.note, color: '#9a9a96', part: seg(t, 1.6, 2.2) }); }
    else if (wide) { title(s, key, s.mx, h - s.my + 8, { weight: 400, tight: 0, size: L.note, color: '#9a9a96', part: seg(t, 1.6, 2.2) }); s.legend(items, w - s.mx, h - s.my + 8, t - 1.2, { size: L.note, align: 'right', max: w * 0.34, font: 'titre' }); }
    else { s.legend(items, w / 2, L.sub + L.cap * 2.2, t - 1.2, { size: L.note, align: 'center', max: w - 2 * s.mx, font: 'titre' }); if (format === 'haut') title(s, key, w / 2, L.sub + L.cap * (s.place ? 3.4 : 3.6), { weight: 400, tight: 0, size: L.note, color: '#9a9a96', align: 'center', part: seg(t, 1.6, 2.2) }); }
    bottom(s, F, t);
  },
};
const wall = Object.fromEntries(Object.entries(LAYOUT).map(([format, L]) => [format, stone(L, { large: 1280, carre: 1080, haut: 1080 }[format])]));
