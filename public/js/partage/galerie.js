// Le décor des arcades, calculé rayon par rayon : la galerie de pierre, ses rais de lumière et la planète. Rien que des nombres, ni page ni canvas :
// galerie-worker.js le fait à côté, sans figer la fenêtre. Le même décor donne toujours les mêmes points.
import { clamp, mix, noise } from './nombres.js';

/** u : le rayon de la grande arche, en points, et l'unité de tout le reste ; y : la naissance des arches ; sol : leur pied ; eye : la hauteur des yeux ; limb : le haut de la planète. arches : [centre, rayon]. */
export const LAYOUT = {
  large: { u: 138, y: 216, sol: 430, eye: 380, limb: 276, R: 1500, arches: [[0, 1], [-2.17, 0.8], [2.17, 0.8]], side: 3.5, back: 5.4, base: 588, size: 108, sub: 630, cap: 23, note: 16 },
  carre: { u: 162, y: 372, sol: 650, eye: 580, limb: 452, R: 1300, arches: [[0, 1], [-2.17, 0.8], [2.17, 0.8]], side: 3.2, back: 5.4, base: 848, size: 152, sub: 906, cap: 32, note: 23 },
  haut: { u: 306, y: 650, sol: 1206, eye: 1070, limb: 812, R: 1500, arches: [[0, 1], [-2.3, 1], [2.3, 1]], side: 1.9, back: 5.4, base: 1490, size: 214, sub: 1574, cap: 44, note: 30 },
};

const WIDE = { large: 1280, carre: 1080, haut: 1080 };

// --- La matière ---------------------------------------------------------------

export const smooth = (a, z, x) => { const k = clamp((x - a) / (z - a)); return k * k * (3 - 2 * k); };
export const fbm = (x, y, n = 4) => { let sum = 0, k = 0.5, all = 0; for (let i = 0; i < n; i++) { sum += k * noise(x, y); all += k; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; k *= 0.5; } return sum / all; };
/** Une image peinte point par point. color(x, y, px) remplit px : rouge, vert, bleu, opacité. q : points par unité. */
function paint(w, h, q, color, fine) {
  const W = Math.round(w * q), H = Math.round(h * q), px = [0, 0, 0, 255];
  let r = 1; const D = new Uint8ClampedArray(4 * W * H);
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
  return { W, H, data: D };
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

export const rim = (L, x) => L.limb + L.R - Math.sqrt(Math.max(0, L.R ** 2 - x * x));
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

/** Le bas de ce qui se voit de la galerie. */
export const low = (L) => L.base - L.size * 0.1;
/** Ce qui se calcule, et sa place dans l'image : la galerie déborde un peu, pour que la caméra puisse avancer. */
export const SLIP = 0.08;
export const place = (name, format) => { const L = LAYOUT[format], w = WIDE[format]; return { globe: [0, w, L.sol], galerie: [-w * SLIP, w * (1 + 2 * SLIP), low(L) * 1.06], rais: [0, w, low(L)] }[name]; };
/** Un des trois morceaux : { W, H, data }. small : une vignette, sans arêtes adoucies. */
export function decor(name, format, q, small) {
  const L = LAYOUT[format], w = WIDE[format], [x0, W, H] = place(name, format);
  if (name === 'globe') return paint(W, H, q, ground(L, w), !small);
  if (name === 'rais') return paint(W, H, q, beams(L, w), false);
  const wall = stone(L, w); return paint(W, H, q, (x, y, px) => wall(x + x0, y, px), !small);
}
