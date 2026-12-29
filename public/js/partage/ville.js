// La ville : sept tours, une par jour. Leur hauteur est la dépense du jour, au pixel près ; leurs fenêtres allumées ont les couleurs des outils, à leur part. Celle du meilleur jour monte plus haut que toutes, et la lune porte le rang.
import * as f from '../format.js';
import { cells } from '../charts.js';
import { sourceClass } from '../sources.js';
import { bestDay, CLOUD, dayCost, GLYPHS, priced, rank } from './semaine.js';
import { chance, clamp, mix, out, PIC, seg, spring, toile } from './toile.js';
import { note, spaced, when } from './son.js';

/** sol : la ligne de terre. across : fenêtres par étage, du lundi au dimanche, les mêmes chaque semaine : la largeur ne dit rien de la dépense. top, tall : jusqu'où peut monter la plus haute. */
const SITE = {
  large: { sol: 592, across: [7, 6, 8, 7, 8, 6, 7], air: 15, top: 134, tall: 390, tag: 22, mast: 48, label: 18, hero: [176, 160, 144, 128], base: 270, cap: 26, chip: 62, words: 22, moon: 132 },
  carre: { sol: 900, across: [5, 4, 6, 5, 6, 4, 5], air: 15, top: 190, tall: 560, tag: 30, mast: 64, label: 26, hero: [196, 176, 156, 136], base: 336, cap: 34, chip: 92, words: 28, moon: 206, row: 512 },
  haut: { sol: 1656, across: [4, 3, 5, 4, 5, 3, 4], air: 15, top: 290, tall: 1000, tag: 34, mast: 80, label: 28, hero: [250, 225, 200, 170], base: 500, cap: 42, chip: 128, words: 36, moon: 262, row: 740 },
};
/** Les toits : ce que chaque colonne perd en étages. Le point le plus haut reste la hauteur du jour. Le dernier est celui du meilleur jour. */
const ROOFS = [
  (c, n) => [3, 2][n - 1 - c] ?? 0,
  (c, n) => (c === 0 || c === n - 1 ? 1 : 0),
  (c, n) => n - 1 - c,
  (c, n) => (c === 0 ? 2 : c === n - 1 ? 4 : 0),
  (c, n) => (c < n / 2 ? 3 : 0),
  (c) => c,
  (c, n) => (c >= n - 2 ? 4 : 0),
  (c, n) => [6, 2, 0][Math.min(c, n - 1 - c)] ?? 0,
];
const INKS = { nuit: { mur: '#191919', flanc: '#121212', vitre: '#262626', loin: '#101010', lueur: '#191919', astre: '#232323', sol: '#2a2a2a' }, jour: { mur: '#efefec', flanc: '#e3e3df', vitre: '#dfdfda', loin: '#f7f7f5', lueur: '#efefec', astre: '#ecece8', sol: '#d9d9d3' } };
const NUAGE = ['....##.....', '..#####.#..', '.#########.', '###########', '.#########.'];

/** Où va chaque chose. Les textes laissent la plus haute tour monter à côté d'eux quand elle le peut : on garde la composition où la ville est la plus grande. */
function plan(s, F) {
  const { w, format, mx } = s, L = SITE[format], W = F.week, R = rank(F), wide = format === 'large', n = 7, peak = W.best?.cost ?? 0, loose = W.apart > 0;
  const units = L.across.reduce((a, b) => a + b, 0) + 0.7 * n + (loose ? Math.max(...L.across) + 0.7 : 0), p = (w - 2 * mx - L.air * (n - 1 + loose)) / units;
  let x = mx;
  const lots = L.across.map((cols) => { const lot = { x, w: (cols + 0.7) * p, cols }; x += lot.w + L.air; return lot; }), cloud = loose ? { x, w: w - mx - x } : null;
  const at = W.best ? W.days.indexOf(W.best) : -1, mid = at < 0 ? 0 : lots[at].x + lots[at].w / 2;
  const tag = { size: L.tag, weight: 600, tight: -0.02 }, tagW = at < 0 ? 0 : s.width(bestDay(F), tag) + L.tag * 0.9, tagH = L.tag * 1.55;

  // Le multiple, ou à défaut le nombre de jours actifs.
  const has = F.ratio > 0, value = has ? (F.ratio >= 1 ? f.times(F.ratio) : f.pct(F.ratio)) : R.title, words = has ? (F.ratio >= 1 ? 'le prix de mes abonnements' : 'de mes abonnements') : R.plus ? '≥\u00a01 jour avec mes agents' : R.glyph === '1' ? '1 jour avec mes agents' : `${R.glyph} jours avec mes agents`;
  const big = has ? L.chip : Math.round(L.chip * 0.62), valueW = has ? s.width(value, { size: big, weight: 600, tight: -0.04 }) + big * 0.4 : s.width(value, { size: big, weight: 600, tight: -0.035 }), sideW = Math.max(valueW, s.width(words, { size: L.words }));
  const what = priced(F), heroO = { weight: 600, tight: -0.055 };

  const tries = []; let strict = true;
  /** Une composition possible, à la plus grande hauteur où rien ne se touche. moon, side : leurs coins. */
  const attempt = (size, heroX, moon, side, cost = 1) => {
    const hw = s.width(F.hero, { ...heroO, size }) - size * 0.05, capY = L.base + L.cap * 1.75 + s.dip(F.hero, size), capW = s.width(what, { size: L.cap });
    const boxes = [[heroX, L.base - size * 0.8, heroX + hw, L.base + size * 0.12], [heroX, capY - L.cap, heroX + capW, capY + L.cap * 0.35], [moon.x, moon.y, moon.x + moon.d, moon.y + moon.d], [side.x, side.base - big * 0.92, side.x + sideW, Math.max(side.base + L.words * 2.2, wide ? capY + L.words * 0.35 : 0)]];
    const free = (a, b, z, e, dx, dy) => !boxes.some((o) => a < o[2] + dx && z > o[0] - dx && b < o[3] + dy && e > o[1] - dy);
    if (strict && boxes.some((b, i) => b[0] < mx - 1 || b[2] > w - mx + 1 || boxes.some((c, j) => j > i && i + j > 1 && b[0] < c[2] + 14 && c[0] < b[2] + 14 && b[1] < c[3] + 6 && c[1] < b[3] + 6))) return;
    for (const place of at < 0 ? [0] : [0, 1, -1]) {
      const tx = place ? mid + place * (L.tag * 0.55 + tagW / 2) : clamp(mid, mx + tagW / 2, w - mx - tagW / 2), over = L.mast + (place ? 0 : tagH + 8);
      if (tx - tagW / 2 < mx - 1 || tx + tagW / 2 > w - mx + 1) continue;
      const fits = (tall) => { const top = L.sol - tall, up = top - over; return at < 0 || (up >= L.top && free(tx - tagW / 2, up, tx + tagW / 2, up + tagH, 22, L.cap * 0.62) && free(mid - 8, up, mid + 8, top, 20, L.cap * 0.7) && lots.every((lot, i) => !W.days[i].cost || free(lot.x, L.sol - (tall * W.days[i].cost) / peak, lot.x + lot.w, L.sol, 22, 26))); };
      let tall = L.tall; while (tall > 60 && !fits(tall)) tall -= 4;
      tries.push({ tall, score: tall * (size / L.hero[0]) ** 0.9 * cost * (place ? 0.97 : 1), size, heroX, capY, moon, side, place, tx, boxes });
    }
  };
  const compose = (most) => {
    const o = { ...heroO, size: most };
    if (wide) {
      const block = L.moon + 20 + sideW, size = Math.min(most, s.fit(F.hero, w - 2 * mx - block - 60, o)), hw = Math.max(s.width(F.hero, { ...heroO, size }) - size * 0.05, s.width(what, { size: L.cap })), my = L.base + L.cap * 1.75 + 6 - L.moon;
      const put = (hx, bx, cost) => attempt(size, hx, { x: bx, y: my, d: L.moon }, { x: bx + L.moon + 20, base: L.base - 4 }, cost);
      put(mx, w - mx - block, 1); put(mx, mx + hw + 64, 0.92); put(w - mx - block - 64 - hw, w - mx - block, 0.92);
      // La lune peut aussi passer seule de l'autre côté de la tour.
      const side = { base: L.base - 4 }; attempt(size, mx, { x: w - mx - L.moon, y: my, d: L.moon }, { ...side, x: mx + hw + 52 }, 0.94); attempt(size, w - mx - sideW - 52 - hw, { x: mx, y: my, d: L.moon }, { ...side, x: w - mx - sideW }, 0.94);
    } else {
      const up = Math.min(most, s.fit(F.hero, w - 2 * mx - L.moon - 40, o)), full = Math.min(most, s.fit(F.hero, w - 2 * mx, o)), low = L.chip * 0.92 + L.words * 2, row = L.row + s.dip(F.hero, full), my = row - L.chip * 0.92;
      attempt(up, mx, { x: w - mx - L.moon, y: L.base - L.moon + L.cap * 1.75, d: L.moon }, { x: mx, base: row }); attempt(up, mx, { x: w - mx - L.moon, y: L.base - L.moon + L.cap * 1.75, d: L.moon }, { x: w - mx - sideW, base: row, right: true });
      attempt(full, mx, { x: mx, y: my, d: low }, { x: mx + low + 28, base: row }, 0.8); attempt(full, mx, { x: w - mx - sideW - 28 - low, y: my, d: low }, { x: w - mx - sideW, base: row }, 0.8);
      attempt(full, mx, { x: w - mx - low, y: my, d: low }, { x: mx, base: row }, 0.8);
    }
  };
  L.hero.forEach(compose);
  // Des textes trop longs pour toutes les compositions : la plus petite, plutôt que rien.
  if (!tries.length) { strict = false; compose(L.hero.at(-1)); }
  const best = tries.reduce((a, b) => (b.score > (a?.score ?? 0) ? b : a), null);
  // Quelques étoiles, là où le ciel est vide.
  const sky = [], full = [...best.boxes, [mx, 0, w - mx, L.top], [mid - tagW - 40, 0, mid + tagW + 40, 1e4]];
  for (let i = 0; i < 40 && sky.length < 14; i++) { const x = mix(mx, w - mx, chance(i + 401)), y = mix(L.top, L.sol - best.tall * 0.72, chance(i + 477)); if (![...full, ...sky.map((o) => [o.x - 60, o.y - 40, o.x + 60, o.y + 40])].some(([a, b, c, d]) => x > a - 46 && x < c + 46 && y > b - 40 && y < d + 40)) sky.push({ x, y, luck: chance(i + 533) }); }
  if (sky.length < 5) sky.length = 0; // une étoile seule a l'air d'une poussière
  // Le nuage flotte haut, sous les textes.
  if (cloud) cloud.y = Math.min(L.sol - cloud.w * 1.15, Math.max(L.sol - best.tall * 0.72, ...best.boxes.filter((b) => b[2] > cloud.x - 20).map((b) => b[3] + 34)));
  return { L, W, R, p, lots, cloud, sky, at, mid, tagH, has, value, words, big, sideW, what, ...best };
}

const HIT = 2.2, DONE = HIT + 1.3, PAD = 0.35;
/** Les instants que le dessin et le son partagent. PLEIN : ce qu'un ressort met à toucher sa taille. MAT, FANION : le départ de l'antenne et de l'étiquette. */
const PLEIN = when(spring, 1, 0, 0.3), MAT = HIT - 0.05, LENT = 0.9, FANION = HIT + 0.18;
/** Une ligne du rang s'allume ; une fenêtre s'éteint, et se rallume RETOUR plus tard. */
const ligne = (r) => HIT + 0.1 + r * 0.03, regard = (i) => DONE + 0.7 + i * 0.62, REGARDS = 4, RETOUR = 0.75;
/** L'onde du sommet : son rayon. Elle s'éteint en touchant le coin le plus loin de la ville. */
const onde = (P, w, t) => (1 - (1 - seg(t, HIT, DONE - 0.05)) ** 2) * Math.hypot(Math.max(P.mid, w - P.mid), P.tall);
/** La grille de la lune, et la première ligne du rang. */
const lune = (R) => { const across = R.plus ? 19 : 14; return { across, dy: Math.round((across - 10) / 2) }; };
/** La part d'une tour déjà sortie de terre. Celle du meilleur jour s'arrête à mi-hauteur, puis repart et dépasse les autres. */
const grown = (i, best, t) => { const q = out(seg(t, 0.02 + i * 0.07, 0.95 + i * 0.07)); return best ? 0.42 * q + 0.58 * ((x) => x * x * (3 - 2 * x))(seg(t, 0.8, HIT)) : q; };

/** Les tours, prêtes à dessiner : murs, fenêtres, et l'instant où chacune s'allume. */
function build(s, F, P) {
  const { L, W, p } = P, gap = Math.max(2.5, p * 0.16), side = p - gap, peak = W.best?.cost || 1;
  return P.lots.map((lot, i) => {
    const d = W.days[i]; if (!(d.cost > 0)) return null;
    const best = i === P.at, high = Math.max(p * 0.45, (P.tall * d.cost) / peak), pad = Math.min(PAD * p, high * 0.25), n = Math.max(1, Math.round((high - pad) / p)), py = (high - pad) / n, top = L.sol - high, h = Math.min(side, py - gap), roof = ROOFS[best ? 7 : i];
    const lost = Array.from({ length: lot.cols }, (_, c) => (n < 7 ? 0 : Math.min(Math.floor(n * 0.36), Math.round(roof(c, lot.cols) * clamp(n / 18, 0.6, 1.6)))));
    // Une colonne au moins va jusqu'en haut : c'est elle qui dit la hauteur.
    const least = Math.min(...lost); lost.forEach((v, c) => { lost[c] = v - least; });
    const walls = [...new Set(lost)].sort((a, b) => b - a).flatMap((v) => { const runs = []; lost.forEach((q, c) => { if (q > v) return; if (runs.at(-1)?.[1] === c - 1) runs.at(-1)[1] = c; else runs.push([c, c]); }); return runs.map(([a, z]) => [lot.x + a * p, v * py, (z - a + 1 + 2 * PAD) * p]); });
    const panes = [];
    for (let k = 0; k < n; k++) for (let c = 0; c < lot.cols; c++) if (k >= lost[c]) panes.push({ x: lot.x + (PAD + c) * p + gap / 2, y: top + pad + k * py + gap / 2, h, free: (k - lost[c]) * py, luck: chance(i * 977 + k * 31 + c * 7 + 3), zone: chance(i * 53 + (k >> 1) * 11 + (c >> 1) * 5) });
    // Une fenêtre sur cinq reste éteinte : il y a toujours quelqu'un qui dort. Les couleurs se partagent celles qui restent.
    const on = panes.filter((w) => w.luck > (panes.length > 12 ? 0.2 : 0)).sort((a, b) => a.zone + a.luck * 0.35 - b.zone - b.luck * 0.35), share = cells(d.by, 'cost', d.cost / on.length);
    on.forEach((w, j) => { w.color = s.ink[sourceClass((share.find(([, a, z]) => j >= a && j < z) ?? share.at(-1))[0])]; });
    // Chaque étage s'allume juste après le passage du toit.
    const sorted = [...panes].sort((a, b) => b.free - a.free); let j = 0;
    for (let t = 0; j < sorted.length; t += 1 / 60) while (j < sorted.length && (1 - grown(i, best, t)) * high <= sorted[j].free + 0.01) { sorted[j].from = t; sorted[j].at = t + 0.12 + sorted[j].luck * 0.3; j++; }
    return { i, best, high, top, walls, panes, side };
  });
}
/** Le second plan : des immeubles éteints, d'un bord à l'autre, qui ne mesurent rien. */
function far(P, w) {
  const list = [], room = P.L.sol - P.capY, unit = P.p * 0.62; let x = -unit * 2;
  for (let i = 0; x < w; i++) { const cols = 4 + Math.floor(chance(i + 71) * 5), bw = cols * unit, bh = room * (0.2 + 0.42 * chance(i * 3 + 19)), dim = [];
    for (let k = 0; k * unit * 1.5 < bh - unit * 2; k++) for (let c = 1; c < cols - 1; c++) if (chance(i * 91 + k * 13 + c) > 0.72) dim.push([x + (c + 0.15) * unit, P.L.sol - bh + unit * (1 + k * 1.5), unit * 0.7]);
    list.push({ x, w: bw, h: bh, dim }); x += bw + unit * (chance(i + 7) > 0.6 ? 1.6 : 0.3); }
  return list;
}

/** Le plan, sans rien dessiner : pour le survol et pour le son. */
function repere(format, F) { const s = toile({ format, light: false, ink: {} }); s.use(document.createElement('canvas').getContext('2d'), 1); return { w: s.w, P: plan(s, F) }; }

export default {
  id: 'ville', theme: 'semaine', name: 'Ville', pitch: 'Ma semaine en ville, une tour par jour', length: 7.5, ready: 4, fits: (F) => !!F.week,
  /** Où poser le survol dans la fenêtre du bilan : 'rang', un jour (son numéro) ou 'cloud'. */
  zones(format, F) {
    const { P } = repere(format, F), foot = P.L.sol + P.L.label * 2.1, box = (x, w, high) => ({ x, y: foot - high, w, h: high });
    return [['rang', { x: P.moon.x, y: P.moon.y, w: P.moon.d, h: P.moon.d }], ...P.lots.map((l, i) => [i, box(l.x, l.w, P.L.label * 2.1 + Math.max(P.p * 2, (P.tall * P.W.days[i].cost) / (P.W.best?.cost || 1)))]), ...(P.cloud ? [['cloud', box(P.cloud.x, P.cloud.w, P.L.label * 2.1 + P.L.sol - P.cloud.y)]] : [])];
  },
  /** Le chantier monte étage par étage, chaque toit se pose, la plus haute tour finit seule, l'onde fait tinter les autres, et la nuit s'installe. */
  sons(F, k, format = 'large') {
    const { w, P } = repere(format, F), W = P.W, best = P.at, most = W.best?.cost || 1, side = (x) => 0.8 * ((2 * x) / w - 1), pans = P.lots.map((l) => side(l.x + l.w / 2)), up = P.lots.map((_, i) => i).filter((i) => W.days[i].cost > 0);
    // Un étage s'entend quand il est sorti de terre. Le dernier de la plus haute tour, c'est l'arrivée.
    const floors = up.flatMap((i) => { const n = Math.max(1, Math.round(9 * (W.days[i].cost / most))); return Array.from({ length: i === best ? n - 1 : n }, (_, j) => ({ i, j, roof: i !== best && j === n - 1, at: when((t) => grown(i, i === best, t), Math.min(0.985, (j + 1) / n), 0, HIT) })); });
    const roofs = floors.filter((x) => x.roof), rest = floors.filter((x) => !x.roof && roofs.every((o) => Math.abs(o.at - x.at) >= 0.048));
    k.souffle(0.2, 7.3, { env: () => 1, f: (x) => 300 + 60 * Math.sin(x * 14), gain: 0.016, pan: [-0.5, 0.5] });
    for (const { i, j, roof, at } of [...roofs, ...spaced(rest.map((x) => x.at), 0.048).map(([, m]) => rest[m])]) { const pan = pans[i]; k.bloc(at, { f: 120 + 13 * j, gain: roof ? 0.058 : 0.05 + (i === best ? 0.012 * j : 0), pan, dull: 1500 }); k.carreau(at, { f: note(j + (i % 3) - 2), gain: i === best ? 0.045 : 0.024, pan }); }
    k.nappe(0.3, 3.9, [-10, -5, -2].map((x) => note(x)), { gain: 0.055, env: (x) => (x < 0.49 ? (x / 0.49) ** 2 : (1 - (x - 0.49) / 0.51) ** 1.6) }); k.elan(HIT, 1.2, { gain: 0.08, pan: best < 0 ? 0 : pans[best] * 0.6 });
    k.arrivee(HIT, [-5, 0, 3, 5, 7], { gain: 0.058, sol: 1.1, eclat: 1.2, fall: 1.2, creux: 0.25 });
    // Le bas du rang s'allume.
    k.verre(ligne(lune(P.R).dy + 9) + 0.1, { f: note(8), gain: 0.018, fall: 0.25, pan: side(P.moon.x + P.moon.d / 2) });
    if (best >= 0) {
      k.souffle(HIT, 1.2, { env: (x) => (1 - x) ** 1.5 * Math.min(1, x * 14), f: (x) => mix(3200, 700, x), gain: 0.06 });
      // Le feu de l'antenne, l'étiquette, puis chaque tour que l'onde traverse.
      k.verre(MAT + LENT * PLEIN, { f: note(5), gain: 0.02, fall: 0.25, pan: pans[best] }); k.bulle(FANION + PLEIN, { f: 430, gain: 0.045, pan: side(P.tx) });
      up.filter((i) => i !== best).map((i) => { const l = P.lots[i]; return [when((t) => onde(P, w, t), Math.hypot(l.x + l.w / 2 - P.mid, P.tall * (1 - W.days[i].cost / most)), HIT, DONE - 0.05), i]; }).sort((a, b) => a[0] - b[0]).forEach(([at, i], n) => k.verre(at, { f: note(5 + ((n * 3 + 3) % 8)), gain: 0.018, fall: 0.25, pan: pans[i] }));
      // Son feu bat encore deux fois.
      for (const n of [2, 1]) k.verre(this.length - (n * (this.length - this.ready)) / 2, { f: note(10), gain: 0.012, fall: 0.8, pan: pans[best] });
    }
    // Plus tard, quelqu'un éteint, quelqu'un rallume.
    if (up.length) for (let i = 0; i < REGARDS; i++) { const at = regard(i), pan = pans[up[Math.floor(chance(i + 21) * up.length)]]; k.cran(at, { f: 900, gain: 0.026, pan }); k.cran(at + RETOUR, { f: 1250, gain: 0.02, pan }); }
  },
  draw(s, F, t) {
    const { w, h, C, light, format, g } = s, P = (s.ville ??= plan(s, F)), { L, W, R, p } = P, K = INKS[light ? 'jour' : 'nuit'], towers = (P.towers ??= build(s, F, P)), back = (P.back ??= far(P, w)), sol = L.sol, still = t >= DONE;
    const paint = (color, list, r, alpha = 1) => { if (alpha <= 0) return; g.globalAlpha = alpha; s.cells(color, list, r); g.globalAlpha = 1; };
    const star = towers[P.at];

    const city = (t, still = t >= DONE) => {
      const g = s.g, rise = 1 - out(seg(t, 0, 1.3));
      g.save(); g.beginPath(); g.rect(0, 0, w, sol); g.clip();
      s.cells(K.loin, back.map((b) => [b.x, sol - b.h * (1 - rise * 0.6), b.w, b.h + 20]), 4);
      s.cells(K.lueur, back.flatMap((b) => b.dim.map(([x, y, z]) => [x, y + b.h * rise * 0.6, z, z])), 2);
      const flank = [], wall = [], glass = [], lit = {};
      for (const T of towers) {
        if (!T) continue;
        const down = (1 - grown(T.i, T.best, t)) * T.high;
        for (const [x, y, bw] of T.walls) { flank.push([x + p, T.top + y + down + p * 0.4, bw - p + L.air * 0.55, T.high]); wall.push([x, T.top + y + down, bw, T.high + 20]); }
        for (const o of T.panes) {
          if (!still && t < o.from) continue;
          const q = !o.color ? 0 : still ? 1 : seg(t, o.at, o.at + 0.22);
          if (q < 1) glass.push([o.x, o.y, T.side, o.h]);
          if (q > 0) { const z = q === 1 ? 1 : mix(0.3, 1, out(q)), ww = T.side * z, hh = o.h * z; (lit[o.color] ??= []).push([o.x + (T.side - ww) / 2, o.y + (o.h - hh) / 2, ww, hh]); }
        }
      }
      s.cells(K.flanc, flank, 3); s.cells(K.mur, wall, 4); s.cells(K.vitre, glass, p * 0.17);
      for (const [color, list] of Object.entries(lit)) s.cells(color, list, p * 0.17);
      g.restore();
      // Un jour sans dépense : un petit parc, sans tour ni lumière.
      const park = [], tree = [[0, 0], [-1, 1], [0, 1], [1, 1], [-1, 2], [0, 2], [1, 2], [0, 3]];
      P.lots.forEach((lot, i) => { if (!towers[i]) for (const [at, z] of [[0.24, 1], [0.5, 0.72], [0.74, 0.9]]) { const u = p * 0.4 * z * out(seg(t, 0.2 + i * 0.07 + at * 0.4, 0.8 + i * 0.07 + at * 0.4)); if (u > 0) for (const [c, r] of tree) park.push([lot.x + lot.w * at + (c - 0.42) * u, sol - (r + 0.92) * u, u * 0.84, u * 0.84]); } });
      s.cells(K.sol, park, 2);
      const road = []; for (let x = s.mx % p - p; x < w; x += p) road.push([x + p * 0.08, sol + 4, p * 0.84, 4]);
      s.cells(K.sol, road, 1.5);
    };
    // La ville finie est prête dès la première image : aucun à-coup quand le calme arrive.
    if (P.k !== s.k) { P.k = s.k; s.layer('ville', () => city(DONE)); s.box(0, 0, w, h, 0, C.fond); }
    if (still) s.layer('ville', () => {}); else city(t);

    // Le chantier fini, une onde part du sommet et traverse toute la ville, second plan compris.
    if (star && t > HIT && !still) {
      const q = seg(t, HIT, DONE - 0.05), ring = onde(P, w, t), thick = p * 6, waves = {};
      const pass = (x, y, bw, bh, force) => { const near = 1 - Math.abs(Math.hypot(x - P.mid, y - star.top) - ring) / thick; if (near > 0) (waves[Math.ceil(near * 4) * force] ??= []).push([x, y, bw, bh]); };
      for (const T of towers) if (T) for (const o of T.panes) if (t > o.at || !o.color) pass(o.x, o.y, T.side, o.h, o.color ? 0.09 : 0.2);
      for (const b of back) for (const [x, y, z] of b.dim) pass(x, y, z, z, 0.1);
      for (const [force, list] of Object.entries(waves)) paint(C.encre, list, p * 0.17, force * (1 - q * q));
    }
    // Le calme : une fenêtre s'éteint puis se rallume, le temps d'un regard.
    if (still) for (let i = 0; i < REGARDS; i++) {
      const T = towers.filter(Boolean)[Math.floor(chance(i + 21) * towers.filter(Boolean).length)], lamps = T?.panes.filter((x) => x.color) ?? [], o = lamps[Math.floor(chance(i + 33) * lamps.length)], from = regard(i), a = Math.min(out(seg(t, from, from + 0.25)), 1 - out(seg(t, from + RETOUR, from + RETOUR + 0.25)));
      if (o) paint(K.vitre, [[o.x, o.y, T.side, o.h]], p * 0.17, a);
    }

    // L'antenne du meilleur jour, son feu citron, et son étiquette.
    if (star) {
      const k = spring((t - MAT) / LENT), u = p * 0.42, foot = star.top, steps = Math.floor((L.mast - p * 0.62) / u), mast = [];
      for (let i = 0; i < steps; i++) if (k * steps > i) { const z = u * mix(1, 0.6, i / steps) * 0.86; mast.push([P.mid - z / 2, foot - (i + 1) * u * k, z, u * 0.8]); }
      s.cells(C.barre, mast, 2);
      const b = p * 0.62 * clamp(k, 0, 1.1), y = foot - (L.mast - p * 0.31) * k, beat = t < DONE ? 1 : mix(1, 0.7 + 0.3 * Math.cos(((t - this.length) / (this.length - this.ready)) * 4 * Math.PI), seg(t, DONE, DONE + 0.4));
      if (k > 0) paint(PIC, [[P.mid - b / 2, y - b / 2, b, b]], b * 0.22, beat);
      const q = t - FANION, ty = P.place ? foot - L.mast + P.tagH / 2 : foot - L.mast - 8 - P.tagH / 2;
      s.pill(bestDay(F), P.tx, ty - 26 * (1 - spring(q)) ** 2, q, { size: L.tag });
    }

    // Le nuage : ce qui n'a pas de jour flotte à côté de la ville, sans hauteur à lire.
    if (P.cloud) {
      const u = P.cloud.w / 11, q = out(seg(t, 0.5, 1.5)), x = P.cloud.x + (1 - q) * u * 2, y = P.cloud.y, list = [];
      NUAGE.forEach((row, r) => [...row].forEach((c, i) => { const z = c === '#' ? spring(seg(t, 0.5 + chance(i * 7 + r) * 0.5, 1.2 + chance(i * 7 + r) * 0.5)) : 0; if (z > 0) list.push([x + (i + 0.5 - 0.42 * z) * u, y + (r + 0.5 - 0.42 * z) * u, u * 0.84 * z, u * 0.84 * z]); }));
      s.cells(s.ink[sourceClass(CLOUD)], list, u * 0.17);
      if (F.amounts) { const o = { size: L.label * 1.15, weight: 600 }, text = dayCost({ by: { [CLOUD]: 1 }, cost: W.apart }); s.text(text, P.cloud.x + P.cloud.w / 2, y + 5 * u + L.label * 1.7, { ...o, size: s.fit(text, P.cloud.w, o), align: 'center', alpha: out(seg(t, 1, 1.5)) }); }
    }

    if (!light) for (const o of P.sky) { const z = p * mix(0.18, 0.3, o.luck); paint(C.encre, [[o.x, o.y, z, z]], z * 0.2, out(seg(t, 0.3 + o.luck, 0.9 + o.luck)) * (0.22 + 0.14 * Math.cos(((t - this.length) / (this.length - this.ready)) * 2 * Math.PI * (o.luck > 0.5 ? 2 : 1) + (o.luck > 0.3 ? 0 : Math.PI)))); }

    // La lune : ses carreaux se posent du centre au bord, le rang s'y allume avec l'antenne.
    const { x: mx, y: my, d } = P.moon, { across, dy } = lune(R), m = d / across, glyph = new Map(), put = (name, dx, dy) => GLYPHS[name].split(' ').forEach((row, r) => [...row].forEach((c, i) => c === '#' && glyph.set(`${i + dx},${r + dy}`, 1)));
    const gw = R.plus ? 15 : 8, dx = Math.round((across - gw) / 2); put(R.glyph, dx, dy); if (R.plus) put('+', dx + 9, dy);
    const disc = [], letter = [];
    for (let r = 0; r < across; r++) for (let c = 0; c < across; c++) {
      const away = Math.hypot(c + 0.5 - across / 2, r + 0.5 - across / 2) / (across / 2), mark = glyph.has(`${c},${r}`); if (away > 1.02 && !mark) continue;
      const q = spring(seg(t, 0.25 + away * 0.45, 0.85 + away * 0.45)), z = m * 0.84 * q, on = mark ? out(seg(t, ligne(r), ligne(r) + 0.3)) : 0, box = (z) => [mx + (c + 0.5) * m - z / 2, my + (r + 0.5) * m - z / 2, z, z];
      if (away <= 1.02 && q > 0 && on < 1) disc.push(box(z)); if (on > 0) letter.push(box(m * 0.84 * mix(0.5, 1, on)));
    }
    s.cells(K.astre, disc, m * 0.17); s.cells(C.encre, letter, m * 0.17);

    // Sous chaque tour, son jour.
    const names = P.lots.map((_, i) => f.WEEKDAYS[i]).concat(P.cloud ? 'cloud' : []), spots = [...P.lots, ...(P.cloud ? [P.cloud] : [])], size = Math.min(...names.map((x, i) => s.fit(x, spots[i].w * 0.98, { size: L.label, weight: 600 })));
    names.forEach((x, i) => s.text(x, spots[i].x + spots[i].w / 2, sol + 10 + size * 1.5, { size, weight: i === P.at ? 600 : 500, color: i === P.at ? C.encre : C.sourd, align: 'center', alpha: out(seg(t, 0.1 + i * 0.07, 0.5 + i * 0.07)) }));

    s.head(F.period, t);
    // Le montant et le multiple se posent ensemble, avec le dernier étage.
    s.count(F.hero, P.heroX - P.size * 0.05, L.base, t - 0.03, { size: P.size, weight: 600, tight: -0.055, over: HIT - 0.18 });
    s.text(P.what, P.heroX, P.capY, { size: L.cap, color: C.sourd, part: seg(t, 0.3, 0.85) });
    const q = t - 0.6, S = P.side, sx = S.right ? S.x + P.sideW : S.x, align = S.right ? 'right' : 'left';
    if (P.has) s.mark(P.value, sx, S.base, q, { size: P.big, align, over: HIT - 0.8 }); else s.text(P.value, sx, S.base, { size: P.big, weight: 600, tight: -0.035, align, part: seg(q, 0, 0.6) });
    s.text(P.words, sx, format === 'large' ? P.capY : S.base + L.words * 1.95, { size: L.words, color: C.sourd, align, part: seg(q, 0.2, 0.75) });
    s.foot(t, Math.sin(Math.PI * seg(t, HIT, HIT + 0.6)));
  },
};
