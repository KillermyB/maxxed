// La semaine : sept boîtes que l'usage remplit carreau par carreau, puis ces carreaux s'envolent et forment son rang, avec son aura.
import * as f from '../format.js';
import { cells } from '../charts.js';
import { sourceClass } from '../sources.js';
import { chance, clamp, inout, mix, out, PIC, seg, spring } from './toile.js';

const CLOUD = 'claude-cloud', GUESSED = ['chatgpt', 'claude-ai', CLOUD], sum = (by) => Object.values(by).reduce((n, v) => n + v.cost, 0);

/** « 412 $ », ou « ≈ 412 $ » dès qu'une source estimée y est. */
export const dayCost = (d) => (GUESSED.some((k) => d.by[k]) ? '≈\u00a0' : '') + f.cost(d.cost);

/** Ce que l'image dit de la semaine. guess : la part estimée du montant, « tout », « part » ou rien. Un fil cloud connu à la semaine près n'a pas de jour : il a sa boîte à part, et ne fait jamais un meilleur jour. */
export function week({ daily, cloud, totals }) {
  const loose = (cloud?.weekly ?? 0) + (cloud?.loose ?? 0) > 0.005;
  const days = daily.map((d) => { const by = Object.fromEntries(Object.entries(d.bySource ?? {}).filter(([k, v]) => v.cost > 0 && !(loose && k === CLOUD))); return { date: d.date, by, cost: sum(by) }; });
  const apart = loose ? daily.reduce((n, d) => n + (d.bySource?.[CLOUD]?.cost ?? 0), 0) : 0;
  const best = days.reduce((a, d) => (d.cost > (a?.cost ?? 0) ? d : a), null);
  const guessed = totals.estimatedCost ?? 0, guess = guessed > 0.005 ? (guessed >= totals.cost * 0.995 ? 'tout' : 'part') : null;
  return { days, apart, best, guess, guessed, about: GUESSED.some((k) => best?.by[k]) };
}

/** Huit carreaux sur dix : assez gras pour se lire en vignette. */
const GLYPHS = {
  S: '.######. ######## ##....## ##...... #######. .####### ......## ##....## ######## .######.',
  A: '..####.. .######. ###..### ##....## ##....## ######## ######## ##....## ##....## ##....##',
  B: '#######. ######## ##....## ##....## #######. #######. ##....## ##....## ######## #######.',
  C: '.######. ######## ##....## ##...... ##...... ##...... ##...... ##....## ######## .######.',
  D: '######.. #######. ##...### ##....## ##....## ##....## ##....## ##...### #######. ######..',
  1: '...##... ..###... .####... ...##... ...##... ...##... ...##... ...##... .######. .######.',
  2: '.######. ######## ##....## ......## ....###. ..###... .##..... ##...... ######## ########',
  3: '.######. ######## ##....## ......## ..#####. ..#####. ......## ##....## ######## .######.',
  4: '....###. ...####. ..##.##. .##..##. ##...##. ######## ######## .....##. .....##. .....##.',
  5: '######## ######## ##...... ##...... #######. ######## ......## ##....## ######## .######.',
  6: '.######. #######. ##...... ##...... #######. ######## ##....## ##....## ######## .######.',
  7: '######## ######## ......## .....##. .....##. ....##.. ....##.. ...##... ...##... ...##...',
  '+': '..##.. ..##.. ###### ###### ..##.. ..##..',
};
/** Le rang dit combien de fois les abonnements sont remboursés, rien d'autre. reach : l'aura, en carreaux. Sans abonnement, pas de rang : le nombre de jours actifs. */
const RANKS = [[10, 'S', 'Semaine mythique', 5.6], [5, 'S', 'Semaine légendaire', 4.6], [3, 'A', 'Grosse semaine', 3.6], [1.5, 'B', 'Semaine solide', 2.7], [1, 'C', 'Semaine remboursée', 2], [0, 'D', 'Semaine calme', 1.2]];
export function rank({ ratio, week: W }) {
  if (ratio > 0) { const i = RANKS.findIndex(([from]) => ratio >= from), [from, glyph, title, reach] = RANKS[i]; return { glyph, plus: i === 0, title, reach, from, to: RANKS[i - 1]?.[0] ?? null, sparks: Math.max(0, 7 - 2 * i) }; }
  const n = W.days.filter((d) => d.cost > 0).length;
  return { glyph: String(n || 1), plus: false, days: true, title: n === 7 ? 'Semaine sans pause' : n >= 5 ? 'Semaine pleine' : 'Semaine tranquille', reach: 1 + n * 0.45, sparks: n === 7 ? 3 : 0 };
}

const PLACE = { large: { x: 56, y: 382, w: 664, h: 212, across: 4 }, carre: { x: 72, y: 736, w: 936, h: 170, across: 6 }, haut: { x: 72, y: 1476, w: 936, h: 196, across: 5 } };
/** Les boîtes d'un format : la fenêtre du bilan pose ses zones de survol aux mêmes places. */
export function boxes(format, count) {
  const R = PLACE[format], air = R.w * 0.024, w = (R.w - air * (count - 1)) / count, pitch = w / R.across, rows = Math.floor(R.h / pitch), y = R.y + R.h - rows * pitch;
  return { ...R, pitch, rows, y, h: rows * pitch, list: Array.from({ length: count }, (_, i) => ({ x: R.x + i * (w + air), y, w, h: rows * pitch })) };
}
/** Où va chaque chose. clear : ce que l'aura laisse libre, pour que les textes se lisent. */
const LAYOUT = {
  large: { rank: { cx: 1000, y: 164, p: 29, room: 400 }, title: { y: 512, size: 46 }, hero: { base: 270, size: 176, room: 660 }, cap: 26, chip: { x: 776, base: 598, size: 62, cap: 24, beside: true, room: 446 }, clear: [[0, 0, 762, 720], [0, 0, 1280, 112], [0, 456, 1280, 720]] },
  carre: { rank: { cx: 806, y: 236, p: 34, room: 380 }, title: { y: 656, size: 60 }, hero: { base: 330, size: 190, room: 480 }, cap: 34, chip: { x: 72, base: 530, size: 124, cap: 34 }, clear: [[0, 0, 570, 1080], [0, 0, 1080, 166], [0, 592, 1080, 1080]] },
  haut: { rank: { cx: 540, y: 372, p: 60, room: 800 }, title: { y: 1070, size: 92 }, hero: { base: 1306, size: 200, room: 936 }, cap: 42, chip: { x: 1008, base: 1306, size: 140, cap: 42, right: true }, clear: [[0, 0, 1080, 240], [0, 974, 1080, 1920]] },
};
/** La place du rang, pour la fenêtre du bilan. */
export const seal = (format) => { const { cx, y, p } = LAYOUT[format].rank; return { x: cx - 4 * p, y, w: 8 * p, h: 10 * p }; };

/** Les carreaux du rang, du bas vers le haut, et ceux de son aura : chacun connaît son carreau du rang le plus proche. */
function sigil(R, format, w, h) {
  const { cx, y, p: most, room } = LAYOUT[format].rank, wide = R.plus ? 15 : 8, p = Math.min(most, room / wide), x0 = cx - (wide * p) / 2, y0 = y + (most - p) * 5, spots = [];
  const put = (glyph, dx, dy) => GLYPHS[glyph].split(' ').forEach((row, r) => [...row].forEach((c, i) => c === '#' && spots.push([i + dx, r + dy])));
  put(R.glyph, 0, 0); if (R.plus) put('+', 9, 0);
  spots.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const inside = (c, r) => (c >= 0 && c < 8 && r >= 0 && r < 10) || (R.plus && c >= 8 && c < 15 && r >= 0 && r < 6), field = [];
  // L'aura est une trame deux fois plus fine, en rayons : ses carreaux rapetissent en s'éloignant.
  for (let c = Math.floor(-x0 / p) - 0.25; c * p + x0 < w; c += 0.5) for (let r = Math.floor(-y0 / p) - 0.25; r * p + y0 < h; r += 0.5) {
    const x = x0 + (c + 0.5) * p, yy = y0 + (r + 0.5) * p; if (inside(c + 0.5, r + 0.5)) continue;
    let near = 0, far = 1e9;
    spots.forEach(([a, b], i) => { const dy = r - b, d = Math.hypot(c - a, dy < 0 ? dy * 0.62 : dy * 1.2); if (d < far) { far = d; near = i; } });
    // Près d'un texte, elle s'éteint avant de le toucher.
    const room = Math.min(...LAYOUT[format].clear.map(([a, b, z, e]) => Math.hypot(Math.max(a - x, 0, x - z), Math.max(b - yy, 0, yy - e)))) / p;
    const turn = Math.atan2(yy - y0 - 5 * p, x - cx), ray = 1 + 0.24 * Math.sin(turn * 12 + 1) + 0.14 * Math.sin(turn * 5 + 2);
    field.push({ x, y: yy, far: far / ray, near, luck: chance(c * 31 + r * 17 + 7), free: clamp((room - 0.2) / 1.6) });
  }
  return { p, spots: spots.map(([c, r]) => [x0 + c * p, y0 + r * p]), field, cx, cy: y0 + 5 * p };
}

const HIT = 2.15;
export default {
  id: 'semaine', theme: 'semaine', name: 'Semaine', pitch: 'Le rang de ma semaine, et mon meilleur jour', length: 7.5, ready: 4, fits: (F) => !!F.week,
  draw(s, F, t) {
    const { w, h, C, light, format } = s, W = F.week, all = [...W.days, ...(W.apart > 0 ? [{ by: { [CLOUD]: { cost: W.apart } }, cost: W.apart }] : [])], B = boxes(format, all.length), L = LAYOUT[format];
    const gap = Math.max(2.5, B.pitch * 0.13), side = B.pitch - gap, r = side * 0.2, most = B.rows * B.across, unit = Math.max(...all.map((d) => d.cost), 1e-9) / most;
    const spot = (i, k) => [B.list[i].x + (k % B.across) * B.pitch + gap / 2, B.y + B.h - (Math.floor(k / B.across) + 1) * B.pitch + gap / 2];
    const R = rank(F), Z = (s.sigil ??= sigil(R, format, w, h)), air = Z.p * 0.13, big = Z.p - air, fine = Z.p * 0.42, paint = (color, list, radius, alpha = 1) => { s.g.globalAlpha = alpha; s.cells(color, list, radius); s.g.globalAlpha = 1; };
    s.layer('boites', () => { s.cells(C.eteint, all.flatMap((_, i) => Array.from({ length: most }, (_, k) => [...spot(i, k), side, side])), r); s.cells(C.eteint, Z.spots.map(([x, y]) => [x + air / 2, y + air / 2, big, big]), big * 0.2); });

    // Le rang est fait de la semaine : ses couleurs sont celles des outils, à leur part.
    const sum7 = {}; for (const d of all) for (const [k, v] of Object.entries(d.by)) (sum7[k] ??= { cost: 0 }).cost += v.cost;
    const share = cells(sum7, 'cost', all.reduce((n, d) => n + d.cost, 0) / Z.spots.length || 1), tint = (i) => s.ink[sourceClass((share.find(([, a, z]) => i >= a && i < z) ?? share.at(-1))?.[0])];
    const push = (map, key, cell) => { (map[key] ??= []).push(cell); };

    // L'onde du choc, puis l'aura : elle respire, et monte plus haut qu'elle ne descend.
    if (t > HIT && t < HIT + 0.8) {
      const q = (t - HIT) / 0.8, ring = out(q) * Math.hypot(w, h) * 0.95, thick = Z.p * 2.2, lit = Z.field.filter((c) => Math.abs(Math.hypot(c.x - Z.cx, c.y - Z.cy) - ring) < thick * (0.4 + c.luck)).map((c) => [c.x - fine / 2, c.y - fine / 2, fine, fine]);
      paint(C.encre, lit, fine * 0.2, (light ? 0.1 : 0.16) * (1 - q));
    }
    const grown = out(seg(t, HIT - 0.05, HIT + 0.9)) * R.reach, aura = {};
    if (grown > 0) for (const c of Z.field) {
      const heat = c.free && clamp(1.25 - (c.far - 0.4 + (c.luck - 0.5) * 0.9 + Math.sin(t * 2.6 + c.luck * 9 + c.y / Z.p) * 0.28) / grown, 0, 1) * c.free, z = fine * Math.sqrt(heat);
      if (heat > 0.05) push(aura, `${tint(c.near)}|${heat > 0.6 ? 0.52 : heat > 0.3 ? 0.4 : 0.28}`, [c.x - z / 2, c.y - z / 2, z, z]);
    }
    for (const [key, list] of Object.entries(aura)) { const [color, alpha] = key.split('|'); paint(color, list, fine * 0.2, +alpha); }
    for (let i = 0; i < R.sparks; i++) {
      const life = ((t - HIT) * 0.42 + chance(i + 3)) % 1, z = big * mix(0.5, 0.2, life), x = Z.cx + (chance(i + 11) - 0.5) * Z.p * 13 + Math.sin(life * 5 + i) * Z.p * 0.5, y = Z.cy + Z.p * (3 - life * 9.5);
      if (t > HIT + 0.2 && !L.clear.some(([a, b, c, d]) => x + z > a && x < c && y + z > b && y < d)) paint(PIC, [[x, y, z, z]], z * 0.2, Math.min(1, Math.sin(Math.PI * life) * 1.6) * seg(t, HIT + 0.2, HIT + 0.6));
    }

    // Chaque jour se remplit à son tour, de bas en haut ; le meilleur finit par un petit saut.
    const at = W.best ? W.days.indexOf(W.best) : -1, by = {}, tops = [];
    all.forEach((d, i) => {
      const lit = cells(d.by, 'cost', unit), n = Math.min(most, lit.at(-1)?.[2] ?? 0), hop = i === at ? Math.sin(Math.PI * seg(t, HIT + 0.2, HIT + 0.65)) * B.pitch * 0.5 : 0;
      if (n) tops.push([i, n]);
      for (let k = 0; k < n; k++) {
        const q = seg(t, i * 0.09 + (k / most) * 0.75, 0.26 + i * 0.09 + (k / most) * 0.75); if (q <= 0) continue;
        const [x, y] = spot(i, k), cls = sourceClass(lit.find(([, a, z]) => k >= a && k < z)?.[0]), z = side * mix(0.5, 1, out(q));
        push(by, cls, [x + (side - z) / 2, y + (side - z) / 2 - (1 - q * q) * B.h * 0.5 - hop * (0.4 + 0.6 * Math.floor(k / B.across) / B.rows), z, z]);
      }
    });
    for (const [cls, list] of Object.entries(by)) s.cells(s.ink[cls], list, r);

    // Ils s'envolent des boîtes et bâtissent le rang par le bas ; le dernier posé, il frappe.
    const punch = 1 + 0.13 * (1 - spring(t - HIT)) * (t > HIT ? 1 : 0), flown = {};
    Z.spots.forEach(([x, y], i) => {
      const q = seg(t, 0.85 + (i / Z.spots.length) * 0.8, 1.32 + (i / Z.spots.length) * 0.8); if (q <= 0 || !tops.length) return;
      const [d, n] = tops[Math.floor(chance(i + 50) * tops.length)], [x0, y0] = spot(d, Math.floor(chance(i + 90) * n)), e = inout(q), z = mix(side, big, e) * punch, gx = Z.cx + (x + Z.p / 2 - Z.cx) * punch, gy = Z.cy + (y + Z.p / 2 - Z.cy) * punch;
      push(flown, tint(i), [mix(x0 + side / 2, gx, e) - z / 2, mix(y0 + side / 2, gy, e) - Math.sin(Math.PI * e) * h * 0.07 - z / 2, z, z]);
    });
    for (const [color, list] of Object.entries(flown)) s.cells(color, list, big * 0.2);
    const title = { size: L.title.size, weight: 600, tight: -0.035 }, k = spring(t - HIT);
    if (t > HIT) { const size = s.fit(R.title, L.rank.room, title), z = mix(1.5, 1, k); s.g.save(); s.g.translate(L.rank.cx, L.title.y); s.g.scale(z, z); s.text(R.title, 0, 0, { ...title, size, align: 'center', alpha: seg(t, HIT, HIT + 0.12) }); s.g.restore(); }

    // Sous chaque boîte, son jour.
    const names = all.map((_, i) => f.WEEKDAYS[i] ?? 'cloud'), label = { large: 18, carre: 26, haut: 28 }[format], size = Math.min(...names.map((x) => s.fit(x, B.list[0].w, { size: label, weight: 600 })));
    names.forEach((x, i) => s.text(x, B.list[i].x + B.list[i].w / 2, B.y + B.h + size * 1.6, { size, weight: i === at ? 600 : 500, color: i === at ? C.encre : C.sourd, align: 'center', alpha: out(seg(t, 0.1 + i * 0.09, 0.5 + i * 0.09)) }));
    if (at >= 0) {
      const o = { size: { large: 22, carre: 30, haut: 34 }[format] }, text = F.amounts ? `meilleur jour : ${dayCost(W.best)}` : 'meilleur jour', half = s.width(text, { size: o.size, weight: 600, tight: -0.02 }) / 2 + o.size * 0.45, q = t - HIT - 0.25;
      s.pill(text, clamp(B.list[at].x + B.list[at].w / 2, B.x + half, B.x + B.w - half), B.y - o.size * 0.95 - 26 * (1 - spring(q)) ** 2, q, o);
    }

    s.head(F.period, t);
    const H = L.hero, P = L.chip, chip = F.ratio > 0, value = chip ? (F.ratio >= 1 ? f.times(F.ratio) : f.pct(F.ratio)) : '', bw = chip ? s.width(value, { size: P.size, weight: 600, tight: -0.04 }) + P.size * 0.4 : 0;
    const o = { size: H.size, weight: 600, tight: -0.055 }, size1 = s.fit(F.hero, H.room - (chip && P.right ? bw + 60 : 0), o), y1 = H.base + L.cap * 1.75 + s.dip(F.hero, size1);
    s.count(F.hero, s.mx - size1 * 0.05, H.base, t - 0.03, { ...o, size: size1 });
    const what = F.amounts ? { tout: 'estimés au tarif API', part: `au tarif API, dont ${f.cost(W.guessed)} estimés` }[W.guess] ?? 'au tarif API' : { tout: 'tokens estimés', part: 'tokens, en partie estimés' }[W.guess] ?? 'tokens';
    // En vertical, les deux légendes partagent la ligne : elles rapetissent ensemble plutôt que de se toucher.
    const words = F.ratio >= 1 ? 'le prix de mes abonnements' : 'de mes abonnements', both = chip && P.right ? s.width(what, { size: L.cap }) + s.width(words, { size: L.cap }) + 36 : s.width(what, { size: L.cap }), cap = L.cap * Math.min(1, H.room / both), q = t - 0.5, part = seg(q, 0.2, 0.7);
    s.text(what, s.mx, y1, { size: cap, color: C.sourd, part: seg(t, 0.3, 0.85) });
    if (!chip) s.text(R.glyph === '1' ? '1 jour avec mes agents' : `${R.glyph} jours avec mes agents`, P.right ? w - s.mx : P.beside ? L.rank.cx : P.x, P.right ? y1 : P.beside ? P.base - 32 : y1 + P.cap * 1.4, { size: P.right ? cap : P.cap, align: P.right ? 'right' : P.beside ? 'center' : 'left', color: C.sourd, part });
    else if (P.right) { s.mark(value, w - s.mx, P.base, q, { size: P.size, align: 'right' }); s.text(words, w - s.mx, y1, { size: cap, color: C.sourd, align: 'right', part }); }
    else if (P.beside) { const size = s.fit(words, P.room - bw - 18, { size: P.cap }), x = L.rank.cx - (bw + 18 + s.width(words, { size })) / 2; s.mark(value, x, P.base, q, { size: P.size }); s.text(words, x + bw + 18, P.base - P.size * 0.26, { size, color: C.sourd, part }); }
    else { s.mark(value, P.x, P.base, q, { size: P.size }); s.text(words, P.x, P.base + P.cap * 1.75, { size: s.fit(words, H.room, { size: P.cap }), color: C.sourd, part }); }
    s.foot(t, Math.sin(Math.PI * seg(t, HIT, HIT + 0.6)));
  },
};
