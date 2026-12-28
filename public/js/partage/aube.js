// L'aube : la carte de fin de session de Promethee, avec mes chiffres. La ligne de crête, ce sont mes journées, et le soleil se lève derrière la plus forte.
import * as f from '../format.js';
import { clamp, mix, out, seg, spring } from './toile.js';
import { bottom, corners, DA, dock, fbm, FIGURE, finesse, glow, label, labelFit, noise, paint, since, smooth, top, veil } from './atmosphere.js';

const LAYOUT = {
  large: { sol: 640, up: 104, min: 40, sun: 1.25, text: 176, line: 35, size: 216, cap: 17, card: [470, 330], dock: 612, tag: 17, body: 62 },
  carre: { sol: 960, up: 150, min: 56, sun: 1.25, text: 266, line: 47, size: 300, cap: 23, card: [650, 456], dock: 930, tag: 24, body: 78 },
  haut: { sol: 1600, up: 176, min: 90, sun: 1.3, text: 500, line: 66, size: 500, cap: 31, card: [850, 740], dock: 1650, tag: 33, body: 120 },
};
/** Ce que dit la carte : le multiple, la part remboursée, ou les tokens. */
export function told(F) {
  if (F.ratio >= 1) return { line: 'Mes abonnements, remboursés', cross: true, figure: f.fold(F.ratio), cap: F.amounts ? `${F.guessed ? '≈\u00a0' : ''}${f.cost(F.covered)} pour ${f.cost(F.paid)}` : `${F.tokens} tokens` };
  if (F.ratio > 0) return { line: 'Mes abonnements, remboursés à', figure: f.pct(F.ratio), cap: F.amounts ? `${F.guessed ? '≈\u00a0' : ''}${f.cost(F.covered)} pour ${f.cost(F.paid)}` : `${F.tokens} tokens` };
  return { line: 'Avec mes agents', figure: F.hero, cap: F.amounts ? (F.guessed ? 'estimés au tarif API' : 'au tarif API') : 'tokens utilisés' };
}
/** La crête : une hauteur pour chaque abscisse, qui passe par la dépense de chaque jour. */
function crest(list, w, L, t) {
  const most = Math.max(...list) || 1, n = list.length, slot = w / n, high = list.map((v, i) => (L.min + L.up * (v / most) ** 0.8) * mix(0.25, 1, spring(t - 0.15 - 1.1 * (i / n))));
  return (x) => {
    const at = clamp(x / slot - 0.5, 0, n - 1), i = Math.floor(at), k = at - i, a = high[i], b = high[Math.min(n - 1, i + 1)];
    return L.sol - mix(a, b, k * k * (3 - 2 * k)) - (fbm(x / 34, 3.3, 3) - 0.5) * L.min * 0.8 - (noise(x / 5, 8.1) - 0.5) * L.min * 0.16;
  };
}
/** Une silhouette en cape, debout face au soleil. (x, y) : ses pieds. */
function walker(g, x, y, h, alpha) {
  const u = h / 10; g.save(); g.globalAlpha = alpha; g.translate(x, y); g.scale(u, u); g.fillStyle = '#07090a'; g.beginPath();
  g.moveTo(-0.15, -10); g.bezierCurveTo(0.95, -10, 1.15, -8.9, 1.0, -8.1); g.bezierCurveTo(1.9, -7.6, 2.0, -5.6, 2.1, -3.6); g.bezierCurveTo(2.25, -1.8, 2.7, -0.6, 2.9, 0.4); g.lineTo(-2.5, 0.4); g.bezierCurveTo(-2.1, -1.2, -2.0, -2.8, -1.95, -4.2); g.bezierCurveTo(-1.95, -6.2, -1.9, -7.5, -1.15, -8.1); g.bezierCurveTo(-1.3, -9.1, -1.0, -10, -0.15, -10);
  g.fill(); g.restore();
}

export default {
  id: 'aube', theme: 'promethee', palette: DA, name: 'Aube', pitch: 'Mes journées dessinent la crête', length: 8, ready: 3.4,
  says: (F) => { const S = told(F); return `${S.line} ${S.cross ? '×' : ''}${S.figure}`; },
  draw(s, F, t) {
    const { w, h, wide, format, g } = s, L = LAYOUT[format], S = (F.aube ??= told(F)), all = F.bars({ large: 60, carre: 45, haut: 31 }[format]).map((b) => Object.values(b.by).reduce((n, v) => n + v.cost, 0)), list = F.oneDay ? all : since(all, (v) => v > 0), n = list.length, best = list.indexOf(Math.max(...list));
    const sx = clamp(((best + 0.5) * w) / n, w * 0.06, w * 0.94), y = crest(list, w, L, t), dawn = out(seg(t, -0.2, 2.6)), sun = L.sol - L.min - L.up * mix(0.5, L.sun, dawn), q = finesse(s, 0.5), R = Math.hypot(w, h) * 0.86;
    const air = paint(`aube air ${format}`, w, h, q, (x, yy, px) => {
      const k = clamp(yy / L.sol), warp = fbm(x / 210, yy / 90, 3), cloud = fbm(x / 260 + warp * 1.6, yy / 74 + warp, 5), v = mix(0.36, 0.72, k ** 1.5) + (cloud - 0.5) * 0.34;
      px[0] = 255 * v * mix(0.93, 1, k); px[1] = 255 * v * mix(0.98, 0.99, k); px[2] = 255 * v * mix(1.02, 0.95, k); px[3] = 255;
    });
    g.drawImage(air, 0, 0, w, h);
    // Les rayons tournent à peine, autour du soleil.
    const rays = paint(`aube rayons ${format}`, 2 * R, 2 * R, q * 0.62, (x, yy, px) => {
      const dx = x - R, dy = yy - R, r = Math.hypot(dx, dy) / R, a = Math.atan2(dy, dx), c = Math.cos(a), z = Math.sin(a), wide = fbm(c * 3.1 + 7, z * 3.1 + 7, 3), thin = fbm(c * 11 + 3, z * 11 + 3, 3), brush = fbm(x / 60, yy / 60, 3);
      const beam = smooth(0.44, 0.7, wide * 0.62 + thin * 0.46), heart = Math.exp(-((r / (0.15 + 0.1 * (thin - 0.5) + 0.05 * (brush - 0.5))) ** 2));
      px[0] = 255; px[1] = 251; px[2] = 238; px[3] = 255 * clamp(heart * 1.5 + beam * 1.05 * Math.exp(-r * 2.1) * (0.8 + 0.4 * brush) * (1 - smooth(0.8, 1, r)));
    });
    g.save(); g.translate(sx, sun); g.rotate(-0.11 * (1 - dawn) - 0.012 * t); const z = mix(0.62, 1, dawn); g.scale(z, z); g.globalAlpha = mix(0.25, 1, dawn); g.drawImage(rays, -R, -R, 2 * R, 2 * R); g.restore(); g.globalAlpha = 1;
    // Trois plans dans la brume, puis la crête.
    [[0.98, 0.5, 150, '138 147 148', 0.72], [0.64, 0.36, 110, '96 106 108', 0.82], [0.34, 0.24, 80, '56 65 67', 0.92]].forEach(([up, rough, step, tone, a], k) => {
      const l = g.createLinearGradient(0, L.sol - L.up * (up + rough * 0.6), 0, L.sol + L.min); l.addColorStop(0, `rgb(${tone} / ${a})`); l.addColorStop(1, `rgb(${tone} / ${a * 0.35})`);
      g.fillStyle = l; g.beginPath(); g.moveTo(0, h); const drift = (1 - dawn) * 26 * (3 - k); for (let x = 0; x <= w + 6; x += 6) g.lineTo(x, L.sol - L.up * (up + (fbm(x / (step * (w / 640)) + k * 13, k + 0.5, 4) - 0.5) * 2 * rough) + drift); g.lineTo(w, h); g.fill();
    });
    const flat = 0.3 * mix(0.5, 1, seg(t, 0, 1)); veil(s, [[0, flat + 0.22], [0.2, flat], [1, flat]]);
    // Le cœur du soleil reste au-dessus du voile : c'est lui qui découpe la silhouette.
    glow(g, sx, sun, L.body * 4.6 * dawn, 1, (a) => `rgb(255 250 236 / ${a})`); glow(g, sx, sun, L.body * 1.9 * dawn, 0.9, (a) => `rgb(255 253 246 / ${a})`);
    const rock = g.createLinearGradient(0, L.sol - L.up - L.min, 0, h); rock.addColorStop(0, '#1b2122'); rock.addColorStop(0.45, '#0d1011'); rock.addColorStop(1, '#060707');
    g.fillStyle = rock; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w + 3; x += 3) g.lineTo(x, y(x)); g.lineTo(w, h); g.fill();
    walker(g, sx, y(sx) + 2, L.body, out(seg(t, 0.5, 1.4)));
    // Un creux d'ombre sous les chiffres : ils se lisent même sur le soleil.
    const [cw, ch] = L.card, cy = L.text + ch / 2 - L.line * 1.2; g.save(); g.translate(w / 2, cy); g.scale(1, ch / cw); glow(g, 0, 0, cw * 0.9, 0.5, (a) => `rgb(6 7 7 / ${a})`); g.restore();

    top(s, F, t);
    corners(s, w / 2, cy, cw, ch, t - 0.05, { arm: wide ? 16 : 24 });
    const line = { font: 'phrase', weight: 400, tight: -0.005, size: L.line }, room = cw * 0.9;
    s.text(S.line, w / 2, L.text, { ...line, size: s.fit(S.line, room, line), align: 'center', part: seg(t, 0.15, 0.8) });
    const size = s.fit(S.figure, room, { ...FIGURE, size: L.size }), foot = L.text + L.size * 0.88, up = foot - (L.size - size) * 0.36;
    // La croix du multiple est fine, à la hauteur du milieu des chiffres.
    const arm = S.cross ? size * 0.15 : 0, lead = S.cross ? arm + size * 0.09 : 0, wide1 = s.width(S.figure, { ...FIGURE, size }), left = w / 2 - (wide1 + lead) / 2, k = out(seg(t, 0.25, 0.8));
    s.count(S.figure, left + lead, up, t - 0.1, { ...FIGURE, size });
    if (arm && k > 0) { const y0 = up - size * 0.355, r = (arm / 2) * k; g.strokeStyle = DA.encre; g.lineWidth = size * 0.024; g.beginPath(); g.moveTo(left + arm / 2 - r, y0 - r); g.lineTo(left + arm / 2 + r, y0 + r); g.moveTo(left + arm / 2 + r, y0 - r); g.lineTo(left + arm / 2 - r, y0 + r); g.stroke(); }
    label(s, S.cap, w / 2, foot + L.cap * 2.5 + s.dip(S.figure, size) * 0.8, { size: labelFit(s, S.cap, room, L.cap), color: DA.encre, part: seg(t, 0.5, 1.1) });
    dock(s, F.who.map((x) => ({ name: x.name, color: s.ink[x.cls] })), w / 2, L.dock, t - 1.1, { size: L.tag, max: w - 2 * s.mx });
    bottom(s, F, t);
  },
};
