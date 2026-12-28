// Les arcades : trois arches ouvertes sur une planète la nuit. Chaque lumière au sol est une part égale de mes tokens, à la couleur de son outil.
import * as f from '../format.js';
import { chance, clamp, mix, out, seg, spring } from './toile.js';
import { split, unitOf } from './multiple.js';
import { bottom, DA, fbm, finesse, lamp, noise, paint, planet, sky, smooth, title, top } from './atmosphere.js';

/** r : rayon d'une arche ; y : sa naissance ; sol : le dallage ; limb : le haut de la planète. */
const LAYOUT = {
  large: { arches: [[640, 132], [355, 100], [925, 100]], y: 196, sol: 412, limb: 262, R: 1500, fade: 560, cut: 520, base: 574, size: 104, cap: 23, sub: 616, note: 15 },
  carre: { arches: [[540, 146], [214, 126], [866, 126]], y: 352, sol: 618, limb: 432, R: 1300, fade: 620, cut: 770, base: 816, size: 148, cap: 32, sub: 876, note: 21 },
  haut: { arches: [[540, 300], [-144, 300], [1224, 300]], inset: 0.045, y: 640, sol: 1180, limb: 800, R: 1500, fade: 900, cut: 1420, base: 1476, size: 206, cap: 44, sub: 1558, note: 25 },
};
/** Distance au bord de l'ouverture : négative dedans. Sous les chapiteaux, le fût est plus mince que l'arche. */
function gap(L, cx, r, x, y, slip = 0) {
  const u = x - cx - slip, v = y - L.y - Math.abs(slip) * 0.7;
  if (v < 0) return Math.hypot(u, v) - r;
  const cap = r * 0.2, foot = L.sol - r * 0.17, wide = r * (1 + (L.inset ?? 0.09) * smooth(cap * 0.75, cap, v) * smooth(foot + r * 0.05, foot, y));
  return Math.abs(u) - wide;
}
/** La pierre : tenue dans le noir, éclairée par ce qui passe dans les ouvertures. */
function stone(L, w) {
  const unit = L.arches[0][1], mid = w / 2;
  return (x, y, px) => {
    let d = 1e9, far = 1e9, near = null;
    for (const [cx, r] of L.arches) { const e = gap(L, cx, r, x, y); if (e < d) { d = e; near = [cx, r]; } far = Math.min(far, gap(L, cx, r * 0.985, x, y, (mid - cx) * 0.055)); }
    const [cx, r] = near, grain = fbm(x / 26, y / 26, 4), veins = Math.abs(fbm(x / 70 + 9, y / 46, 4) - 0.5) * 2, fine = noise(x / 2.1, y / 2.1);
    const side = 1 - smooth(L.fade * 0.52, L.fade, Math.abs(x - mid)), rise = smooth(L.y - r * 1.75, L.y - r * 0.8, y);
    let lit = 0, alpha = 1;
    if (y < L.sol) {
      if (d < 0) {
        if (far < 0) alpha = clamp(1 - Math.min(-d, -far) * 1.1); else lit = 0.62 + 0.2 * grain - 0.12 * veins;
        if (y < L.y && far >= 0) lit *= mix(0.72, 1, smooth(0.2, 1, (L.y - y) / r));
      } else if (y > L.y - 2 && Math.abs(x - cx) > r * 0.9) {
        // Un fût rond : le jour derrière lui en éclaire les deux bords.
        const e = d / (unit * 0.2); lit = 0.1 + 0.46 * Math.exp(-e * 3.2) + 0.05 * grain;
        const v = y - L.y, cap = r * 0.2, foot = L.sol - r * 0.17;
        if (v < cap) lit = 0.2 + 0.32 * Math.exp(-e * 2) + 0.14 * smooth(cap * 0.2, 0, Math.abs(v - cap * 0.16)) - 0.12 * smooth(cap * 0.12, 0, Math.abs(v - cap * 0.42)) - 0.1 * (v > cap * 0.5 ? Math.abs(Math.sin(x / (unit * 0.045))) * 0.7 : 0);
        else if (y > foot) lit = 0.22 + 0.3 * Math.exp(-e * 2) + 0.12 * smooth(4, 0, Math.abs(y - foot - r * 0.06));
        lit *= 0.8 + 0.4 * grain;
      } else {
        // L'archivolte, ses claveaux, puis le mur.
        const band = r * 0.2, a = Math.atan2(y - L.y, x - cx), joint = Math.abs(((a / Math.PI) * 13 + 60) % 1 - 0.5), ring = d < band;
        lit = ring ? (0.13 + 0.26 * Math.exp(-d / (band * 0.32)) + 0.05 * smooth(3, 0, Math.abs(d - band * 0.86))) * (1 - 0.5 * smooth(0.055, 0, 0.5 - joint)) : 0.075 * Math.exp(-(d - band) / (r * 0.5));
        lit *= 0.62 + 0.72 * grain - 0.2 * veins;
      }
      lit *= side * mix(0.5, 1, rise);
    } else {
      // Le dallage reçoit la forme des ouvertures, de plus en plus large et de plus en plus floue.
      const z = (y - L.sol) / unit, blur = unit * (0.05 + z * 0.34); let pool = 0;
      for (const [ax, ar] of L.arches) pool = Math.max(pool, 1 - smooth(-blur, blur, Math.abs(x - mid - (ax - mid) * (1 + z * 0.2)) - ar * (1 + z * 0.22)));
      const slab = Math.min(Math.abs((((x - mid) / (1 + z * 0.5) / unit) * 1.4 + 40.5) % 1 - 0.5), 0.5), seam = smooth(0.012, 0, slab) * 0.25 + smooth(0.02, 0, Math.abs(z - 0.42)) * 0.2;
      lit = (0.03 + 0.62 * pool * Math.exp(-z * 1.9)) * (0.72 + 0.5 * grain - 0.24 * veins) * (1 - seam) * side * (1 - smooth(L.cut - unit * 0.7, L.cut, y));
    }
    lit = clamp(lit * (0.95 + 0.1 * fine));
    px[0] = mix(6, 237, lit); px[1] = mix(7, 234, lit); px[2] = mix(7, 227, lit); px[3] = 255 * alpha;
  };
}

/** Une place par lumière, dans les ouvertures et sous l'horizon : on peut donc toutes les compter. */
function lights(L, n, w) {
  const list = [], [, unit] = L.arches[0], seen = L.arches, all = seen.reduce((m, [, r]) => m + r, 0);
  let apart = unit * 0.11;
  for (let i = 0; list.length < n && i < n * 90; i++) {
    if (i && i % (n * 6) === 0) apart *= 0.7;
    let pick = chance(i * 3 + 1) * all, a = 0; while (pick > seen[a][1]) pick -= seen[a++][1];
    const [cx, r] = seen[a], x = cx + (chance(i * 3 + 2) * 2 - 1) * r * 0.9, edge = L.limb + L.R - Math.sqrt(L.R ** 2 - (x - L.arches[0][0]) ** 2), deep = chance(i * 3 + 3) ** 1.25, y = mix(edge + unit * 0.09, L.sol - unit * 0.09, deep);
    if (x > unit * 0.1 && x < w - unit * 0.1 && list.every((b) => Math.hypot(b.x - x, (b.y - y) * 1.4) > apart * (0.55 + deep * 0.6))) list.push({ x, y, z: mix(0.55, 1.25, deep), far: Math.hypot(x - L.arches[0][0], (y - L.limb) * 1.6) });
  }
  return list.sort((a, b) => a.far - b.far);
}

export default {
  id: 'arcades', theme: 'promethee', palette: DA, name: 'Arcades', pitch: 'Mes tokens allument la planète', length: 8, ready: 3.6,
  draw(s, F, t) {
    const { w, h, wide, format, g } = s, L = LAYOUT[format], u = unitOf(F.rawTokens), n = Math.max(1, Math.ceil(F.rawTokens / u)), unit = L.arches[0][1];
    // La caméra se pose : tout le décor avance d'un souffle.
    const z = mix(1.045, 1, out(seg(t, 0, 3.4))), dawn = out(seg(t, -0.3, 1.5));
    g.save(); g.translate(w / 2, L.limb); g.scale(z, z); g.translate(-w / 2, -L.limb);
    sky(s, wide ? 90 : 130, t, { top: L.y - unit, bottom: L.limb + 30, alpha: 0.62 });
    planet(s, { x: w / 2, y: L.limb, r: L.R, rise: dawn });
    const P = ((F.lights ??= {})[format] ??= lights(L, n, w)), shares = split(F.share.map((x) => ({ ...x, v: x.tokens })), P.length), order = P.map((_, i) => i).sort((a, b) => chance(a + 70) - chance(b + 70)), tone = [];
    order.forEach((at, i) => { tone[at] = shares.find((x) => i >= x.a && i < x.z)?.cls; });
    const cores = {}, side = unit * 0.034;
    P.forEach((b, i) => {
      const q = spring(t - 0.55 - 1.7 * (i / P.length) ** 0.8); if (q <= 0) return;
      const pulse = 1 + 0.1 * Math.sin(t * 1.7 + i * 2.4) * (1 - seg(t, 3.6, 5)), a = side * b.z * q, key = s.ink[tone[i]] ?? DA.encre;
      lamp(g, key, b.x, b.y, a * 3.6 * pulse, 0.8); (cores[key] ??= []).push([b.x - a / 2, b.y - a / 2, a, a]);
    });
    for (const [k, list] of Object.entries(cores)) s.cells(k, list, side * 0.28);
    g.drawImage(paint(`arcades ${format}`, w, L.cut, finesse(s, Math.min(1.5, Math.max(1, s.k))), stone(L, w)), 0, 0, w, L.cut);
    g.restore(); s.box(0, L.cut - 4, w, h, 0, DA.fond);
    // Le sol s'éclaire avec l'aube.
    if (dawn < 1) { g.fillStyle = `rgb(6 7 7 / ${0.85 * (1 - dawn)})`; g.fillRect(0, 0, w, L.cut); }

    top(s, F, t);
    const o = { font: 'titre', weight: 500, tight: -0.045 }, size = s.fit(F.hero, w - 2 * s.mx, { ...o, size: L.size });
    s.count(F.hero, w / 2, L.base, t - 0.05, { ...o, size, align: 'center' });
    const say = F.amounts ? `${F.guessed ? 'estimés ' : ''}au tarif API, ${F.tokens} tokens` : `tokens avec ${F.names || 'mes agents'}`;
    title(s, say, w / 2, L.sub, { size: s.fit(say, w - 2 * s.mx, { ...o, tight: 0, weight: 400, size: L.cap }), weight: 400, tight: 0, color: DA.sourd, align: 'center', part: seg(t, 0.35, 0.9) });
    const items = F.who.map((x) => ({ name: x.name, color: s.ink[x.cls] })), key = `1 lumière = ${f.tokens(u)}${u < 1e6 ? '' : ' de'} tokens`;
    if (wide) { s.text(key, s.mx, h - s.my + 8, { font: 'releve', weight: 400, size: L.note, color: '#9a9a96', part: seg(t, 1.6, 2.2) }); s.legend(items, w - s.mx, h - s.my + 8, t - 1.2, { size: L.note + 2, align: 'right', max: w * 0.34, font: 'titre' }); }
    else { s.legend(items, w / 2, L.sub + L.cap * 2.3, t - 1.2, { size: L.note * 1.25, align: 'center', max: w - 2 * s.mx, font: 'titre' }); if (format === 'haut') s.text(key, w / 2, L.sub + L.cap * 3.7, { font: 'releve', weight: 400, size: L.note, color: '#9a9a96', align: 'center', part: seg(t, 1.6, 2.2) }); }
    bottom(s, F, t);
  },
};
