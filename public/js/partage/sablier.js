// Le sablier : mon focus coule d'en haut et nourrit le feu de mes tokens. Réservé à qui a relié Promethee.
// Comme pour « Focus », aucun titre de session n'arrive jusqu'ici : seulement des durées.
import * as f from '../format.js';
import { chance, clamp, mix, out, seg, bell } from './toile.js';
import { arc, bottom, BRAISE, camera, country, croquis, DA, fire, noise, reading, sky, soil, spell, top, trace } from './craie.js';
import { note } from './son.js';

/** x : son axe ; a, z : le dessus et le dessous du verre ; r : la largeur d'une ampoule. */
const LAYOUT = {
  large: { x: 800, a: 176, z: 566, r: 104, land: 584, at: [330, 398], size: 150, small: 25, room: 470, tag: 40, side: 150 },
  carre: { x: 540, a: 440, z: 900, r: 124, land: 900, at: [540, 340], size: 140, small: 32, room: 900, tag: 50, side: 180 },
  haut: { x: 540, a: 740, z: 1530, r: 206, land: 1510, at: [540, 500], size: 210, small: 44, room: 920, tag: 62, side: 250 },
};
const CIEL = [[0, 15, 17, 32], [0.36, 34, 38, 66], [0.64, 82, 66, 84], [0.88, 160, 106, 86], [1, 186, 122, 90]];
/** La demi-largeur du verre à la hauteur v, de 0 en haut à 1 en bas. */
const glass = (L, v) => { const u = Math.abs(v - 0.5) * 2; return L.r * (0.05 + 0.95 * Math.sin(clamp(u / 0.72) * (Math.PI / 2)) ** 1.6 * (u > 0.72 ? Math.cos(((u - 0.72) / 0.28) * 0.62) : 1)); };
const edge = (L, a, z, side, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const v = mix(a, z, i / n); return [L.x + side * glass(L, v), mix(L.a, L.z, v)]; });

const body = (s, L) => croquis(`sablier ${s.format}`, ({ mass }) => mass([...edge(L, 0, 1, -1), ...edge(L, 1, 0, 1)], 'rgb(6 7 14 / 0.72)'));
const frame = (s, L) => croquis(`monture ${s.format}`, ({ line, tick, mass }) => {
  const e = s.wide ? 1 : 1.45, W = L.r * 1.26, thick = 20 * e;
  line(edge(L, 0, 1, -1), 2.5 * e); line(edge(L, 0, 1, 1), 2.5 * e);
  // Un reflet à gauche, l'ombre à droite.
  for (const [a, z] of [[0.1, 0.3], [0.64, 0.86]]) line(edge(L, a, z, -0.82, 14), 1.4 * e, { a: 0.55 });
  for (let i = 0; i < 26; i++) { const v = i < 13 ? mix(0.05, 0.36, i / 12) : mix(0.64, 0.96, (i - 13) / 12), r = glass(L, v), y = mix(L.a, L.z, v); tick(L.x + r * 0.84, y, r * 0.12, 0, 1.3 * e, { a: 0.6 }); }
  for (const side of [-1, 1]) {
    const x = L.x + side * W * 0.93, p = 7 * e; mass([[x - p, L.a], [x + p, L.a], [x + p, L.z], [x - p, L.z]]); line([[x - p, L.a], [x - p, L.z]], 2.3 * e); line([[x + p, L.a], [x + p, L.z]], 2.3 * e);
    for (let y = L.a + 10; y < L.z - 24 * e; y += 30 * e) { tick(x + p * 0.4, y, 0, 22 * e, 1.3 * e, { a: 0.8 }); if (((y / 30) | 0) % 3 === 0) tick(x - p, y, 2 * p, 0, 1.5 * e, { a: 0.8 }); }
    for (const v of [0.06, 0.5, 0.94]) { const y = mix(L.a, L.z, v), knob = arc(x, y, p * 1.6, p * 0.9, 0, 7, 18); mass(knob); line(knob, 2 * e); }
  }
  for (const [y, half] of [[L.a - thick, W * 1.16], [L.z, W * 1.16]]) {
    const box = [[L.x - half, y], [L.x + half, y], [L.x + half, y + thick], [L.x - half, y + thick]]; mass(box); line([...box, box[0]], 2.7 * e);
    for (let x = L.x - half + 6, i = 0; x < L.x + half - 4; x += 6.5 * e, i++) if (x > L.x + half * 0.2 || i % 4 === 0) tick(x, y + 4 * e, 0, thick * mix(0.35, 0.66, (i * 0.37) % 1), 1.3 * e, { a: 0.8 });
  }
});
/** Ce qui reste en haut : une masse de braise hachurée, creusée au milieu. */
function sand(g, L, level, t, e) {
  const y0 = mix(L.a, L.z, level), dip = L.r * 0.14, pts = edge(L, level, 0.5, 1, 30); g.save(); g.beginPath(); g.moveTo(L.x - glass(L, level), y0); g.quadraticCurveTo(L.x, y0 + dip * 2, L.x + glass(L, level), y0); for (const [x, y] of pts) g.lineTo(x, y); for (const [x, y] of edge(L, 0.5, level, -1, 30)) g.lineTo(x, y); g.closePath(); g.fillStyle = '#c46d44'; g.fill(); g.clip();
  // Les grains descendent vers le col.
  g.strokeStyle = '#f0ab84'; g.lineWidth = 1.5 * e; g.beginPath();
  for (let i = 0; i < 90; i++) { const u = (i * 0.618) % 1 * 2 - 1, v = mix(level, 0.5, ((i * 0.377) % 1 + t * 0.05) % 1), r = glass(L, v) * 0.92, y = mix(L.a, L.z, v); g.moveTo(L.x + u * r, y); g.lineTo(L.x + u * r * 0.93, y + 9 * e); }
  g.stroke(); g.restore();
  g.strokeStyle = '#fbe4d3'; g.lineWidth = 2 * e; g.beginPath(); g.moveTo(L.x - glass(L, level), y0); g.quadraticCurveTo(L.x, y0 + dip * 2, L.x + glass(L, level), y0); g.stroke();
}
/** Les instants que le dessin et le son partagent : il touche le sol, rebondit, le filet atteint le fond, les nombres se posent. */
const POSE = 0.88, REBOND = POSE + Math.PI / 17, TOUCHE = 1.02, FIN = 2.6;
/** Son angle : un demi-tour, il finit sur un coin, tombe à plat, puis se balance un rien. */
function angle(t) {
  if (t >= POSE) return 0.03 * Math.exp(-6 * (t - POSE)) * Math.sin(17 * (t - POSE));
  const x = seg(t, -0.05, POSE), y = 2 - 2 * x; return -Math.PI * (x < 0.5 ? 1 - 8 * x ** 4 : (0.88 * y ** (4 / 0.88) + 0.12 * y * (2 - y)) / 2);
}
/** Le feu prend quand le filet touche le fond ; plus tard, il enfle un instant. */
const burning = (t) => out(seg(t, TOUCHE, 2.9)), swell = (t) => Math.sin(Math.PI * seg(t, 4.8, 6.2)) ** 2;
/** Le chiffre : ce qu'une heure de focus coûte en tokens ; sans token, le focus seul. */
function told(F) {
  const { focus } = F, hours = focus.seconds / 3600;
  if (F.amounts && focus.perHour > 0) return ['Tokens par heure de focus', f.cost(focus.perHour)];
  if (!F.amounts && focus.tokens > 0) return ['Tokens par heure de focus', f.tokens(focus.tokens / hours)];
  return ['Mon focus', spell(focus.seconds)];
}

export default {
  id: 'sablier', theme: 'promethee', palette: DA, name: 'Sablier', pitch: 'Ce que coûte une heure de focus', length: 8, ready: 3.6,
  fits: (F) => !!F.focus, says: (F) => told(F).join(', '),
  /** Il se retourne, touche le sol, le sable coule, et le feu qu'il nourrit monte avec le nombre. */
  sons(F, k, format) {
    const burn = (t) => burning(t) * (1 + 0.35 * swell(t)), pan = format === 'large' ? 0.2 : 0, turn = (x) => x ** 0.63;
    // Le souffle est au plus fort quand il tourne le plus vite, et finit sur le choc.
    k.souffle(0.2, POSE - 0.2, { env: (x) => Math.sin(Math.PI * turn(x)) ** 2.2, f: (x) => mix(260, 900, bell(turn(x), 0, 1)), gain: 0.09, pan: [pan - 0.35, pan + 0.25] });
    k.bloc(POSE + 0.005, { f: 105, gain: 0.24, pan }); k.carreau(POSE + 0.01, { f: 390, gain: 0.05, fall: 0.03, pan }); k.carreau(REBOND + 0.005, { f: 420, gain: 0.018, fall: 0.025, pan });
    k.sable(POSE, 8 - POSE, (t) => seg(t, POSE, TOUCHE) * (1 - 0.45 * seg(t, 2.6, 4)), { gain: 0.042, pan });
    if (F.focus.cost > 0) { k.souffle(TOUCHE, 0.8, { env: (x) => Math.sin(Math.PI * x ** 0.5) ** 2, f: (x) => mix(260, 1100, x), gain: 0.045, pan }); k.feu(TOUCHE, 8 - TOUCHE, burn, { gain: 0.016, pan }); }
    k.nappe(0.9, 3.4, [-10, -5, -2].map((x) => note(x)), { gain: 0.05, env: (x) => (x < 0.56 ? (x / 0.56) ** 1.8 : (1 - (x - 0.56) / 0.44) ** 2) });
    // Le dernier chiffre roule encore un instant après FIN : l'accord tombe quand il se pose.
    const end = FIN + 0.05; k.nombre(0.05, FIN - 0.2, { gain: 0.032, steps: 22, pan: format === 'large' ? -0.35 : 0 }); k.elan(end, 1, { gain: 0.05 }); k.arrivee(end, [-5, -2, 0, 3, 5], { gain: 0.055 });
  },
  draw(s, F, t) {
    const { w, h, wide, format, g } = s, L = LAYOUT[format], e = wide ? 1 : 1.45, { focus } = F, k = seg(t, -0.15, 1.7), burn = burning(t);
    sky(s, 'sablier', CIEL.map(([p, ...c]) => [p * (L.land / h), ...c]).concat([[1, 4, 5, 10]]));
    camera(s, t, L.land, 0.02, () => { trace(g, country(s, 'sablier', { land: L.land, far: wide ? 84 : 130, clouds: wide ? 6 : 5, stars: 60, seed: 140, ridge: '#1f1822', free: [[L.at[0] - L.room / 2, L.at[1] - L.size * 1.25, L.room, L.size * 1.45], wide ? [L.x - L.r * 1.5, L.a - 40, w, L.z - L.a] : [0, L.a - 50, w, L.z - L.a]] }), k);
    trace(g, soil(s, 'sablier', { top: L.land + 14, bottom: h, n: wide ? 46 : 60, seed: 81, free: [[L.x - L.r * 1.6, L.land, L.r * 3.2, L.z - L.land + 40 * e]] }), k); });
    // On le retourne : il se soulève, fait un demi-tour et se repose. Le sable repart d'en haut.
    // Penché, il s'appuie sur son coin ; en l'air, il s'éloigne un peu : ses coins ne passent pas sur le chiffre.
    const mid = mix(L.a, L.z, 0.5), lean = angle(t), tilt = Math.min(Math.abs(lean), Math.PI - Math.abs(lean)), half = (L.z - L.a) / 2 + 20 * e, wing = L.r * 1.462, z = t < POSE ? 1 - (wide ? 0.05 : 0.2) * Math.sin(tilt) : 1, lift = z * Math.hypot(half, wing) * Math.cos(Math.max(0, Math.atan2(wing, half) - tilt)) - half;
    camera(s, t, L.land, 0.05, () => {
    g.save(); g.translate(L.x, mid - lift); g.rotate(lean); g.scale(z, z); g.translate(-L.x, -mid);
    trace(g, body(s, L)); sand(g, L, mix(0.1, 0.24, burn), t, e);
    // Le filet, puis le feu qu'il nourrit.
    const foot = L.z - 6 * e, surge = 1 + 0.13 * swell(t), high = (foot - mid) * 0.72 * burn * surge, end = mix(mid - 6 * e, foot - high * 0.8, seg(t, POSE, TOUCHE) ** 1.5);
    if (t > POSE) { g.strokeStyle = BRAISE; g.lineWidth = 2.6 * e; g.setLineDash([9 * e, 5 * e]); g.lineDashOffset = -t * 90 * e; g.beginPath(); g.moveTo(L.x, mid - 6 * e); g.lineTo(L.x + (noise(t * 3, 1) - 0.5) * 2, end); g.stroke(); g.setLineDash([]); }
    if (focus.cost > 0 && burn > 0) { g.save(); g.beginPath(); for (const [i, [x, y]] of [...edge(L, 0.5, 1, -1), ...edge(L, 1, 0.5, 1)].entries()) if (i) g.lineTo(x, y); else g.moveTo(x, y); g.clip(); fire(g, L.x, foot, high, t, 4, { width: 0.72 }); g.restore(); }
    trace(g, frame(s, L), k); g.restore();
    // Un peu de poussière quand il touche le sol.
    const puff = seg(t, POSE, 1.52); if (puff > 0 && puff < 1) { g.fillStyle = DA.encre; for (let i = 0; i < 14; i++) { const side = i % 2 ? 1 : -1, far = L.r * (1.46 + (0.15 + 0.55 * chance(i + 5)) * out(puff)), y = L.z + 18 * e - 26 * e * chance(i + 40) * Math.sin(Math.PI * puff); g.globalAlpha = 0.6 * (1 - puff) * (0.4 + 0.6 * chance(i + 70)); g.fillRect(L.x + side * far, y, mix(5, 15, chance(i + 90)) * e, 1.7 * e); } g.globalAlpha = 1; }
    });

    top(s, F, t);
    const [name, figure] = told(F); reading(s, name, figure, L.at[0], L.at[1], t - 0.05, { size: L.size, small: L.small, max: L.room, over: FIN - 0.2 });
    if (name === 'Mon focus') return void bottom(s, F, t);
    // À côté de chaque ampoule, son total.
    const o = { size: L.tag, small: L.tag * 0.5, align: 'left', max: w - s.mx * 0.6 - L.x - L.r - L.side * 0.3 }, x = L.x + L.r * 1.26 + 40 * e;
    if (wide) { reading(s, 'Focus', spell(focus.seconds), x, mix(L.a, L.z, 0.27), t - 0.95, { ...o, over: FIN - 1.1 }); reading(s, focus.guessed && F.amounts ? 'Tokens, estimés' : 'Tokens', F.amounts ? f.cost(focus.cost) : f.tokens(focus.tokens), x, mix(L.a, L.z, 0.8), t - 0.95, { ...o, over: FIN - 1.1 }); }
    else { const c = { ...o, align: 'center', max: L.x - L.r * 1.46 - 50 }, left = (L.x - L.r * 1.46) / 2 + 14, y = mix(L.a, L.z, format === 'haut' ? 0.5 : 0.46); reading(s, 'Focus', spell(focus.seconds), left, y, t - 0.95, { ...c, over: FIN - 1.1 }); reading(s, focus.guessed && F.amounts ? 'Tokens, estimés' : 'Tokens', F.amounts ? f.cost(focus.cost) : f.tokens(focus.tokens), w - left, y, t - 0.95, { ...c, over: FIN - 1.1 }); }
    bottom(s, F, t);
  },
};
