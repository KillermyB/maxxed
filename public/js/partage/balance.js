// La balance : d'un côté ce que je paie, de l'autre ce que mes tokens auraient coûté. Elle penche du côté du feu quand les abonnements sont remboursés.
import * as f from '../format.js';
import { clamp, pace, seg, mix, spring, tally, TAILLES } from './toile.js';
import { arc, bottom, camera, country, croquis, DA, fire, gust, reading, sky, soil, top, trace } from './craie.js';
import { note } from './son.js';

/** x : le mât ; y : le pivot ; arm : un bras ; drop : la longueur des chaînes ; foot : le bas du socle. */
const LAYOUT = {
  large: { x: 880, y: 214, arm: 215, drop: 176, pan: 86, foot: 604, land: 578, blaze: 138, at: [330, 398], size: 176, small: 25, room: 480, tag: 34, under: 80 },
  carre: { x: 540, y: 474, arm: 270, drop: 186, pan: 110, foot: 922, land: 880, blaze: 154, at: [540, 356], size: 164, small: 32, room: 900, tag: 44, under: 104 },
  haut: { x: 540, y: 800, arm: 300, drop: 330, pan: 140, foot: 1590, land: 1490, blaze: 262, at: [540, 560], size: 290, small: 44, room: 920, tag: 60, under: 142 },
};
const CIEL = [[0, 14, 15, 30], [0.4, 32, 36, 62], [0.68, 88, 70, 86], [0.9, 152, 94, 76], [1, 178, 108, 78]];

const post = (s, L) => croquis(`mat ${s.format}`, ({ line, tick, mass }) => {
  const e = s.wide ? 1 : 1.45, a = 8 * e, b = 15 * e, top0 = L.y + 10 * e, foot = L.foot - 46 * e;
  // Le fût cannelé, puis trois marches.
  mass([[L.x - a, top0], [L.x + a, top0], [L.x + b, foot], [L.x - b, foot]]);
  line([[L.x - a, top0], [L.x - b, foot]], 2.6 * e); line([[L.x + a, top0], [L.x + b, foot]], 2.6 * e);
  for (const [u, o] of [[-0.35, 0.55], [0.1, 0.8], [0.38, 1], [0.66, 1]]) line([[L.x + a * u, top0 + 12], [L.x + b * u, foot - 6]], 1.4 * e, { a: o });
  [[58, 14], [84, 16], [112, 18]].reduce((y, [half, high], i) => {
    half *= e; high *= e; mass([[L.x - half, y], [L.x + half, y], [L.x + half, y + high], [L.x - half, y + high]]);
    line([[L.x - half, y], [L.x + half, y], [L.x + half, y + high], [L.x - half, y + high], [L.x - half, y]], 2.4 * e);
    for (let x = L.x + half * 0.3; x < L.x + half - 4; x += 5.5 * e) tick(x, y + 3, 0, high * 0.72, 1.3 * e, { a: 0.8 });
    for (let j = 0; j < 4 + i; j++) tick(L.x - half * (0.85 - j * 0.24), y + high * 0.5, half * 0.12, 0, 1.4 * e, { a: 0.7 });
    return y + high;
  }, foot);
});
const beam = (s, L) => croquis(`barre ${s.format}`, ({ line, tick, mass }) => {
  const e = s.wide ? 1 : 1.45, A = L.arm, up = [], low = [];
  for (let i = 0; i <= 24; i++) { const u = (i / 24) * 2 - 1, thick = mix(15, 4, Math.abs(u) ** 0.7) * e, sag = Math.sin(Math.abs(u) * Math.PI) * -7 * e; up.push([u * A, sag - thick / 2]); low.push([u * A, sag + thick / 2]); }
  mass([...up, ...low.reverse()]); line([...up, ...low, up[0]], 2.4 * e);
  for (let x = -A * 0.86; x < A * 0.9; x += 9 * e) tick(x, -3 * e - Math.sin((Math.abs(x) / A) * Math.PI) * 7 * e, 3 * e, 5 * e, 1.3 * e, { a: 0.7 });
  const hub = arc(0, 0, 14 * e, 14 * e, 0, 7, 24); mass(hub); line(hub, 2.4 * e); line(arc(0, 0, 5 * e, 5 * e, 0, 7, 12), 2 * e);
  line([[0, -14 * e], [0, -32 * e]], 2.6 * e); const ball = arc(0, -38 * e, 6 * e, 6 * e, 0, 7, 14); mass(ball); line(ball, 2.2 * e);
});
/** Un plateau, suspendu en (0, 0). back : les chaînes seules, derrière ce qu'il porte. */
const pan = (s, L, back) => croquis(`plateau ${s.format} ${back}`, ({ line, tick, mass }) => {
  const e = s.wide ? 1 : 1.45, r = L.pan, d = L.drop;
  if (back) { for (const u of [-1, 1]) line([[0, 0], [u * r, d]], 1.9 * e); line([[0, 0], [0, d]], 1.5 * e, { a: 0.55 }); line(arc(0, 0, 6 * e, 6 * e, 0, 7, 12), 2 * e); return; }
  const cup = [[-r, d], ...arc(0, d, r, r * 0.4, Math.PI, 0, 22)]; mass(cup); line(cup, 2.6 * e); line([[-r * 1.05, d], [r * 1.05, d]], 3 * e);
  for (let i = 1; i < 15; i++) { const u = mix(-0.86, 0.94, i / 15), deep = Math.sqrt(1 - u * u) * r * 0.4; tick(u * r, d + 5 * e, -u * 3 * e, Math.max(2, deep - 10 * e) * mix(0.45, 1, i / 15), 1.4 * e, { a: mix(0.45, 1, i / 15) }); }
});
/** Une des n pièces de la pile : ce que je paie. */
const coin = (s, L, i, n) => croquis(`piece ${s.format} ${i} ${n}`, ({ line, tick, mass }) => {
  const e = s.wide ? 1 : 1.45, r = L.pan * 0.42, thick = 11 * e;
  {
    const x = ((i * 37) % 7 - 3) * 1.1 * e, y = L.drop - 3 * e - i * thick, side = [...arc(x, y - thick, r, r * 0.24, Math.PI, 0, 16), ...arc(x, y, r, r * 0.24, 0, Math.PI, 16)];
    mass(side); line([...side, side[0]], 1.9 * e); for (let j = 1; j < 8; j++) { const u = j / 8, c = Math.cos(u * Math.PI); tick(x + c * r, y - thick + Math.sin(u * Math.PI) * r * 0.24 + 2, 0, thick * 0.66, 1.2 * e, { a: 0.75 }); }
    if (i === n - 1) { const face = arc(x, y - thick, r, r * 0.24, 0, 7, 28); mass(face); line(face, 2 * e); line(arc(x, y - thick, r * 0.62, r * 0.14, 0, 7, 20), 1.3 * e, { a: 0.7 }); }
  }
});

/** Les instants que le dessin et le son partagent : le feu prend et la barre part avec lui, le plateau est au plus bas, les nombres sont au bout. */
const FEU = 1.05, BALANT = 3.7, BAS = FEU + Math.PI / BALANT, POSE = 2.9;
/** Le temps d'une chute, et celui qu'un chiffre met à se caler après son cap. */
const CHUTE = 0.2, CALE = 0.06;
/** Le multiple monte avec le feu : à peine pendant que les pièces tombent, puis en grand. */
const won = (x) => 0.12 * pace(x - 0.15, 1.1) + 0.88 * pace(x - 0.8, POSE - 0.85);
/** Quand chaque pièce part de haut : elle touche la pile une CHUTE plus tard. */
const chutes = (F) => { const n = clamp(Math.round(3 + 3 / Math.max(0.5, F.ratio)), 3, 7); return Array.from({ length: n }, (_, i) => 0.3 + (0.5 * i) / n); };

/** De quel côté on entend ce qui est en x. */
const cote = (format, x) => 0.7 * ((2 * x) / TAILLES[format][0] - 1);

export default {
  id: 'balance', theme: 'promethee', palette: DA, name: 'Balance', pitch: 'Mes abonnements face à mes tokens', length: 8, ready: 3.6,
  fits: (F) => F.ratio > 0 && !F.alone, says: (F) => (F.ratio >= 1 ? `×${f.fold(F.ratio)}` : f.pct(F.ratio)),
  /** Le vent, les pièces une à une, le feu qui prend et l'emporte, et l'accord quand le nombre se pose. */
  sons(F, k, format) {
    const L = LAYOUT[format], [left, right, middle] = [L.x - L.arm, L.x + L.arm, L.at[0]].map((x) => cote(format, x)), high = clamp(F.ratio / 3), win = F.ratio >= 1, land = POSE + CALE, wind = (t) => 0.8 * gust(t);
    const force = (t) => seg(t, FEU, 2.4) * mix(0.5, 1, high) * mix(0.5, 1, won(t)) * (1 + 0.5 * wind(t));
    k.souffle(0.2, 7.8, { env: (x) => 0.3 + 0.7 * wind(x * 7.8 + 0.2), f: (x) => 320 + 260 * wind(x * 7.8 + 0.2), gain: 0.022, pan: [-0.3, 0.3] });
    chutes(F).forEach((at, i, all) => k.piece(at + CHUTE, { pitch: 1 + 0.07 * i, gain: 0.08 + (i === all.length - 1 ? 0.02 : 0), pan: left }));
    // Le feu prend et la barre bascule : un seul souffle, éteint quand le plateau est au plus bas.
    k.souffle(FEU, BAS - FEU, { env: (x) => Math.sin(Math.PI * x ** 0.55) ** 2, f: (x) => mix(260, 1300, x), gain: 0.07, pan: right });
    k.feu(FEU, 8 - FEU, force, { gain: 0.028, pan: right });
    k.nappe(land - 1.8, 2.9, (win ? [-10, -5, -2] : [-10, -6]).map((n) => note(n)), { gain: 0.08, env: (x) => (x < 0.62 ? (x / 0.62) ** 1.5 : (1 - (x - 0.62) / 0.38) ** 2) });
    // Un cran quand le chiffre se cale ; le dernier attend l'accord.
    k.compte((t) => (t < land ? Math.min(0.998, won(t - 0.05 - CALE)) : 1), win ? F.ratio : F.ratio * 100, 0.05, land, { gain: 0.08, pan: middle }); k.elan(land, 1.1, { gain: 0.1, pan: middle });
    k.arrivee(land, win ? [-5, -2, 0, 3, 5] : [-5, -2, 0], { gain: 0.055, sol: win ? 1 : 0.5, eclat: win ? 1 : 0.4 });
  },
  draw(s, F, t) {
    const { w, h, wide, format, g } = s, L = LAYOUT[format], e = wide ? 1 : 1.45, k = seg(t, -0.15, 1.7);
    sky(s, 'balance', CIEL.map(([p, ...c]) => [p * (L.land / h), ...c]).concat([[1, 4, 5, 10]]));
    camera(s, t, L.land, 0.02, () => { trace(g, country(s, 'balance', { land: L.land, far: wide ? 74 : 120, clouds: wide ? 6 : 5, stars: 60, seed: 40, ridge: '#241a20', valleys: [-1, 1].map((u) => [L.x + u * L.arm, L.pan * 0.72]), free: [[L.at[0] - L.room / 2, L.at[1] - L.size * 1.2, L.room, L.size * 1.35], [L.x - L.arm * 1.5, L.y - 60 * e, L.arm * 3, L.land - L.y]] }), k);
    trace(g, soil(s, 'balance', { top: L.land + 12, bottom: h, n: wide ? 50 : 64, seed: 21, free: [[L.x - 130 * e, L.land, 260 * e, L.foot - L.land + 8]] }), k); });
    camera(s, t, L.land, 0.05, () => {
    // Les pièces tombent une à une et la font pencher de leur côté, à chaque choc ; puis le feu prend, et l'emporte s'il vaut plus. L'angle final suit le multiple. soft : partir sans à-coup.
    const falls = chutes(F), n = falls.length, step = (x, slow, fast, soft = 0) => (x > 0 ? 1 - Math.exp(-slow * x) * (Math.cos(fast * x) + soft * (slow / fast) * Math.sin(fast * x)) : 0);
    const coins = tally(falls.map(() => 1), (i) => falls[i] + CHUTE, 0.14);
    const rest = clamp(Math.log2(F.ratio) * 0.075, -0.2, 0.2), first = -0.11, x = Math.max(0, t - FEU), paid = falls.reduce((m, at) => m + step(t - at - CHUTE, 4.5, 9) / n, 0), wind = gust(t);
    const tilt = first * paid + (rest - first) * step(x, 2, BALANT, 1) + 0.004 * Math.sin(t * 1.3) + 0.016 * Math.sin(t * 4.2) * wind, end = (u) => [L.x + u * L.arm * Math.cos(tilt), L.y + u * L.arm * Math.sin(tilt)], lag = (rest - first) * Math.exp(-1.6 * x) * (1 - Math.exp(-6 * x)) * Math.sin(BALANT * x) * 0.4 - 0.05 * wind;
    trace(g, post(s, L), k);
    const hang = (u, load) => { const [px, py] = end(u); g.save(); g.translate(px, py); g.rotate(lag); trace(g, pan(s, L, true), k); load(); trace(g, pan(s, L, false), k); g.restore(); };
    hang(-1, () => falls.forEach((at, i) => { const q = seg(t, at, at + CHUTE); if (q <= 0) return; const down = t > 0.02 ? (1 - q * q) * L.drop * 0.95 : 0; g.save(); g.globalAlpha = clamp(q * 4); g.translate(0, -down); trace(g, coin(s, L, i, n), Math.max(k, q)); g.restore(); }));
    hang(1, () => fire(g, 0, L.drop + 4 * e, L.blaze * mix(0.5, 1, clamp(F.ratio / 3)) * Math.max(0, spring((t - FEU) * 0.62)) * mix(0.62, 1, won(t - 0.05)), t, 2, { width: 0.56, wind: 0.26 * wind }));
    g.save(); g.translate(L.x, L.y); g.rotate(tilt); trace(g, beam(s, L), k); g.restore();
    // Sous chaque plateau, ce qu'il pèse.
    if (F.amounts) for (const [u, name, v, from, rise] of [[-1, 'Payé', F.paid, 0.3, (x) => coins(x + 0.3)], [1, F.guessed ? 'Valeur estimée' : 'Valeur', F.covered, FEU, (x) => pace(x, POSE - FEU)]]) { const [px, py] = end(u); reading(s, name, f.cost(v), px, py + L.drop + L.pan * 0.4 + L.under, t - from, { size: L.tag, small: L.tag * 0.5, max: L.arm * 1.7, rise }); }
    });

    top(s, F, t);
    const over = F.ratio >= 1; reading(s, over ? 'Mes abonnements, remboursés' : 'Mes abonnements, remboursés à', over ? f.fold(F.ratio) : f.pct(F.ratio), L.at[0], L.at[1], t - 0.05, { size: L.size, small: L.small, max: L.room, cross: over, rise: won });
    bottom(s, F, t);
  },
};
