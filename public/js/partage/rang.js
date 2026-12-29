// Le rang : sept boîtes que l'usage remplit carreau par carreau ; ces carreaux s'envolent, bâtissent le rang de la semaine, il frappe, et son aura s'allume comme une flamme.
import * as f from '../format.js';
import { cells } from '../charts.js';
import { sourceClass } from '../sources.js';
import { bestDay, CLOUD, GLYPHS, priced, rank } from './semaine.js';
import { chance, clamp, inout, mix, out, PIC, seg, spring, bell, TAILLES } from './toile.js';
import { note, spaced } from './son.js';

const PLACE = { large: { x: 56, y: 382, w: 664, h: 212, across: 4 }, carre: { x: 72, y: 736, w: 936, h: 170, across: 6 }, haut: { x: 72, y: 1476, w: 936, h: 196, across: 5 } };
/** Les boîtes d'un format. */
export function boxes(format, count) {
  const R = PLACE[format], air = R.w * 0.024, w = (R.w - air * (count - 1)) / count, pitch = w / R.across, rows = Math.floor(R.h / pitch), y = R.y + R.h - rows * pitch;
  return { ...R, pitch, rows, y, h: rows * pitch, list: Array.from({ length: count }, (_, i) => ({ x: R.x + i * (w + air), y, w, h: rows * pitch })) };
}
/** Où va chaque chose. rank : la lettre, posée sur base. clear : ce que l'aura laisse libre, pour que les textes se lisent. */
const LAYOUT = {
  large: { rank: { cx: 1000, base: 456, p: 30, room: 384 }, title: { y: 514, size: 48 }, hero: { base: 276, size: 184, room: 660 }, cap: 26, chip: { x: 776, base: 606, size: 72, cap: 28, beside: true, room: 448 }, clear: [[0, 112, 750, 720], [0, 0, 800, 112], [0, 462, 1280, 720]] },
  carre: { rank: { cx: 806, base: 584, p: 30, room: 380 }, title: { y: 656, size: 60 }, hero: { base: 330, size: 190, room: 480 }, cap: 34, chip: { x: 72, base: 530, size: 124, cap: 34 }, clear: [[0, 0, 574, 1080], [0, 0, 1080, 136], [0, 592, 1080, 1080]] },
  haut: { rank: { cx: 540, base: 1220, p: 53, room: 735 }, title: { y: 1316, size: 92 }, hero: { base: 408, size: 200, room: 936 }, cap: 42, chip: { x: 1008, base: 408, size: 140, cap: 42, right: true }, clear: [[0, 0, 1080, 510], [0, 1228, 1080, 1920]] },
};
/** La place de la lettre : p, son carreau. */
const stand = (format, plus) => { const { cx, base, p: most, room } = LAYOUT[format].rank, wide = plus ? 15 : 8, p = Math.min(most, room / wide); return { wide, p, cx, x: cx - (wide * p) / 2, y: base - 10 * p }; };

const push = (map, key, cell) => { (map[key] ??= []).push(cell); };

/** L'aura tourne sur elle-même en LOOP secondes, la durée du calme : la fin du film est exactement son début. */
const HIT = 2.3, READY = 4, LOOP = 3.5;
/** Les instants que le dessin et le son partagent. COUP : la lettre vient de dépasser sa taille. LABEL : l'étiquette part, et l'atteint TENDU plus tard. LEAP : le saut du meilleur jour, du départ au retour. */
const COUP = HIT + 0.012, LABEL = HIT + 0.45, TENDU = 0.255, LEAP = [HIT + 0.5, HIT + 0.95];
/** Le carreau k du jour i apparaît ; il touche la pile POSE plus tard. */
const drop = (B, i, k) => i * 0.07 + (Math.floor(k / B.across) / B.rows) * 0.5 + chance(i * 97 + k) * 0.08, POSE = 0.2;
/** Le carreau i des n de la lettre s'encastre. */
const landing = (i, n) => 1.5 + (i / n) * 0.72;
/** Où s'entend ce qui est en x sur l'image. */
const ear = (x, format) => (x / TAILLES[format][0]) * 1.8 - 0.9;

/** Les carreaux du rang, du bas vers le haut, et ceux de son aura, une trame deux fois plus fine. */
function sigil(R, format, w, h, kept) {
  const { wide, p, cx, x, y } = stand(format, R.plus), spots = [], has = new Set();
  const put = (glyph, dx, dy) => GLYPHS[glyph].split(' ').forEach((row, r) => [...row].forEach((c, i) => { if (c === '#') { spots.push([i + dx, r + dy]); has.add((i + dx) * 99 + r + dy); } }));
  put(R.glyph, 0, 0); if (R.plus) put('+', 9, 2);
  spots.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  // La silhouette : les creux de la lettre en font partie et restent vides, ses coins non.
  const body = [], within = (c, r) => { const on = (dc, dr) => { for (let i = 0, a = c, b = r; i < 16; i++, a += dc, b += dr) if (has.has(a * 99 + b)) return true; return false; }; return (on(1, 0) && on(-1, 0)) || (on(0, 1) && on(0, -1)); };
  for (let c = 0; c < wide; c++) for (let r = 0; r < 10; r++) if (within(c, r)) body.push([c, r]);
  // S'il manque de la place au-dessus, la flamme se tasse au lieu de s'écraser contre le bord.
  const roof = Math.max(0, ...LAYOUT[format].clear.filter(([a, b, z, e]) => a <= cx && z >= cx && e < y).map((b) => b[3])), tall = Math.min(1, (y - roof) / p / (R.reach * 1.3)), field = [], clear = [...LAYOUT[format].clear, ...kept, [-99, 0, 0, h], [w, 0, w + 99, h], [0, -99, w, 0]];
  for (let c = Math.ceil(-x / p * 2) / 2 + 0.25; c * p + x < w; c += 0.5) for (let r = Math.ceil(-y / p * 2) / 2 + 0.25; r < 9.5; r += 0.5) {
    let far = 1e9, up = 0, gap = 1e9;
    for (const [a, b] of body) {
      const dx = Math.max(a - c, 0, c - a - 1), dy = r < b ? b - r : Math.max(0, r - b - 1), d = Math.hypot(dx * 1.5, r < b ? dy / tall : dy * 3);
      gap = Math.min(gap, Math.hypot(dx, dy)); if (d < far) { far = d; up = r < b ? dy / (dy + dx + 0.01) : 0; }
    }
    if (gap < 0.3 || far > R.reach * 1.7) continue;
    const X = c * p + x, Y = r * p + y, room = Math.min(...clear.map(([a, b, z, e]) => Math.hypot(Math.max(a - X, 0, X - z), Math.max(b - Y, 0, Y - e)))) / p;
    // Près d'un texte ou d'un bord, elle s'éteint avant de le toucher.
    if (room > 0.3) field.push({ x: X, y: Y, c, r, far, up, side: Math.abs(c - wide / 2), luck: chance(c * 31 + r * 17 + 7), free: clamp((room - 0.3) / 1.4) });
  }
  return { p, wide, x, y, cx, cy: y + 5 * p, spots: spots.map(([c, r]) => [x + c * p, y + r * p]), field };
}

export default {
  id: 'rang', theme: 'semaine', name: 'Rang', pitch: 'Le rang de ma semaine, et mon meilleur jour', length: READY + LOOP, ready: READY, fits: (F) => !!F.week,
  /** Où poser le survol dans la fenêtre du bilan : 'rang', un jour (son numéro) ou 'cloud'. */
  zones: (format, F) => { const { x, y, p, wide } = stand(format, rank(F).plus); return [['rang', { x, y, w: wide * p, h: 10 * p }], ...boxes(format, F.week.apart > 0 ? 8 : 7).list.map((b, i) => [i < 7 ? i : 'cloud', { ...b, h: b.h + 40 }])]; },
  /** Les jours se remplissent, leurs carreaux s'envolent, tout se retient, et la lettre frappe. Plus le rang est haut, plus l'accord est large et l'aura gronde. */
  sons(F, k, format) {
    const W = F.week, R = rank(F), most = Math.max(...W.days.map((d) => d.cost), W.apart || 0, 1e-9), u = clamp((R.reach - 1.2) / 4.4), all = [...W.days.map((d) => d.cost), ...(W.apart > 0 ? [W.apart] : [])];
    const B = boxes(format, all.length), Z = stand(format, R.plus), here = ear(Z.cx, format), middle = (i) => ear(B.list[i].x + B.list[i].w / 2, format), taps = all.flatMap((c, i) => Array.from({ length: Math.round((6 * c) / most) }, (_, j) => ({ at: drop(B, i, Math.floor((j * B.rows) / 6) * B.across) + POSE, i, j })));
    k.souffle(0.2, 0.8, { f: (x) => mix(320, 900, x), gain: 0.05, pan: [middle(0), middle(all.length - 1)] }); k.nombre(0.03, 1.9, { gain: 0.026, pan: -0.5 });
    for (const [at, m] of spaced(taps.map((x) => x.at), 0.045)) { const { i, j } = taps[m]; k.carreau(at, { f: note(i % 5 + j, 587), gain: 0.06, fall: 0.035, pan: middle(i) }); }
    // L'envol : des froissements qui montent vers la lettre, et chacun s'y pose.
    const n = (GLYPHS[R.glyph] + (R.plus ? GLYPHS['+'] : '')).split('#').length - 1;
    for (let i = 0; i < 13; i++) { const land = landing(Math.round((i * (n - 1)) / 12), n); k.souffle(land - 0.5, 0.5, { env: (x) => bell(x, 0, 1) * x, f: (x) => mix(700, 2600, x), q: 1.4, gain: 0.055, pan: [middle(Math.floor(all.length / 2)), here] }); k.carreau(land, { f: note(Math.round(mix(-2, 10, i / 13))), gain: mix(0.028, 0.055, i / 13), pan: here }); }
    k.nappe(0.6, COUP - 0.6, [-10, -5].map((x) => note(x)), { gain: 0.09, env: (x) => x ** 1.8 }); k.elan(COUP, 1.3, { gain: mix(0.08, 0.13, u), pan: here / 2 });
    k.grave(COUP, { f: 46, gain: mix(0.14, 0.26, u), fall: 0.4 }); k.bloc(COUP, { f: 84, gain: 0.26 }); k.arrivee(COUP, [-10, -5, -2, 0, 3, 5, 7].slice(0, Math.round(mix(3, 7, u))), { gain: 0.06, sol: 1, eclat: mix(0.3, 1.6, u), fall: mix(0.7, 1.6, u), creux: 0.12 });
    // L'étiquette du meilleur jour saute en place, puis il retombe.
    if (W.best) { const pan = middle(W.days.indexOf(W.best)); k.bulle(LABEL + TENDU, { f: 430, gain: 0.04, pan }); k.verre(LEAP[1] + 0.005, { f: note(10), gain: 0.03, fall: 0.5, pan }); }
    k.feu(HIT + 0.05, 5.1, (t) => mix(0.2, 0.85, u) * (1 + 0.5 * (1 - seg(t, HIT + 0.15, HIT + 1.4))), { gain: 0.1, pan: here });
    k.nappe(COUP, READY + LOOP - COUP, [-10, -5, -3, 0].map((x) => note(x)), { gain: mix(0.02, 0.036, u), env: (x) => 0.75 * (1 - x) ** 0.7 });
  },
  draw(s, F, t) {
    const { w, h, C, format, g } = s, W = F.week, all = [...W.days, ...(W.apart > 0 ? [{ by: { [CLOUD]: { cost: W.apart } }, cost: W.apart }] : [])], B = boxes(format, all.length), L = LAYOUT[format];
    const gap = Math.max(2.5, B.pitch * 0.13), side = B.pitch - gap, r = side * 0.2, most = B.rows * B.across;
    const spot = (i, k) => [B.list[i].x + (k % B.across) * B.pitch + gap / 2, B.y + B.h - (Math.floor(k / B.across) + 1) * B.pitch + gap / 2];
    const R = rank(F), Z = (s.sigil ??= sigil(R, format, w, h, s.place ? [[s.Z.pseudo.x, 0, w, s.Z.pseudo.y + s.Z.pseudo.h]] : [])), air = Z.p * 0.13, big = Z.p - air, plan = (s.plan ??= flight());

    /** Qui se pose où et quand : calculé une fois. Chaque carreau du rang est un carreau d'un jour, de la même couleur. */
    function flight() {
      const unit = Math.max(...all.map((d) => d.cost), 1e-9) / most, tiles = [], sum = {};
      all.forEach((d, i) => { const lit = cells(d.by, 'cost', unit), n = Math.min(most, lit.at(-1)?.[2] ?? 0); for (let k = 0; k < n; k++) { const at = drop(B, i, k), [x, y] = spot(i, k); tiles.push({ i, k, x, y, at, cls: sourceClass(lit.find(([, a, z]) => k >= a && k < z)?.[0]), gone: 9 }); } });
      for (const d of all) for (const [k, v] of Object.entries(d.by)) (sum[k] ??= { cost: 0 }).cost += v.cost;
      const n = Z.spots.length, share = cells(sum, 'cost', all.reduce((a, d) => a + d.cost, 0) / n || 1), heap = {}, used = {};
      [...tiles].sort((a, b) => a.at + chance(a.i * 31 + a.k) * 0.5 - b.at - chance(b.i * 31 + b.k) * 0.5).forEach((x) => push(heap, x.cls, x));
      const flown = !tiles.length ? [] : Z.spots.map(([x, y], i) => {
        const cls = sourceClass((share.find(([, a, z]) => i >= a && i < z) ?? share.at(-1))?.[0]), from = heap[cls] ?? tiles, m = (used[cls] = (used[cls] ?? -1) + 1), tile = from[m % from.length];
        const land = landing(i, n), go = Math.max(tile.at + 0.34, land - 0.72 - chance(i + 5) * 0.2); tile.gone = Math.min(tile.gone, go);
        return { x0: tile.x + side / 2, y0: tile.y + side / 2, x: x + Z.p / 2, y: y + Z.p / 2, go, land, cls, luck: chance(i + 50), turn: chance(i + 90) - 0.5 };
      });
      const lead = Object.entries(sum).sort((a, b) => b[1].cost - a[1].cost)[0]?.[0];
      return { tiles, flown, lead: sourceClass(lead) };
    }

    s.layer('boites', () => s.cells(C.eteint, all.flatMap((_, i) => Array.from({ length: most }, (_, k) => [...spot(i, k), side, side])), r));
    // Le dernier carreau posé, la lettre se ramasse et frappe, d'un bloc avec son aura, sans jamais descendre sur le titre.
    const punch = t < HIT ? 1 - 0.05 * inout(seg(t, HIT - 0.12, HIT)) : mix(0.95, mix(1.16, 1, spring(t - HIT - 0.05)), out(seg(t, HIT, HIT + 0.06))), foot = Z.y + 10 * Z.p, grow = (paint) => { g.save(); g.translate(Z.cx, foot); g.scale(punch, punch); g.translate(-Z.cx, -foot); paint(); g.restore(); };

    // La place du rang : une grille éteinte, qui ne dit rien de lui et que le choc souffle.
    if (t < HIT + 0.4) {
      const bare = []; for (let c = 0; c < Z.wide; c++) for (let q = 0; q < 10; q++) { const far = Math.hypot(c + 0.5 - Z.wide / 2, q - 4.5) / 9, z = big * out(seg(t, far * 0.4 - 0.2, far * 0.4 + 0.3)) * (1 - inout(seg(t, HIT + far * 0.12, HIT + 0.2 + far * 0.12))); if (z > 0.5) bare.push([Z.x + (c + 0.5) * Z.p - z / 2, Z.y + (q + 0.5) * Z.p - z / 2, z, z]); }
      grow(() => s.cells(C.eteint, bare, big * 0.2));
    }

    // L'aura : une seule couleur, celle du premier outil. Des langues qui montent, une bouffée au choc, puis elle respire.
    const turn = ((t - READY) / LOOP) * 2 * Math.PI, grown = (0.7 + 0.9 * R.reach) * out(seg(t, HIT, HIT + 0.45)) * (1 + 0.4 * (1 - inout(seg(t, HIT + 0.15, HIT + 1.4)))) * (1 + 0.05 * Math.sin(turn)), fine = Z.p * 0.41;
    if (grown > 0) {
      // Quelques braises citron remontent les colonnes de la flamme, réservées aux grands rangs.
      const lit = [], hot = [], embers = Array.from({ length: R.sparks }, (_, i) => { const life = (((t - READY) / LOOP + chance(i + 3)) % 1 + 1) % 1; return [Math.floor(((i + 0.2 + 0.6 * chance(i + 11)) / R.sparks) * (Z.wide + 2) * 2) / 2 - 0.75, 9 - life * (10.5 + R.reach * 1.4), Math.min(1, 2.4 * (1 - life))]; });
      for (const c of Z.field) {
        const u = c.c - Z.wide * 0.47, v = u / (Z.wide / 2 + 1.5), crown = 1 - 0.85 * v * v, tongue = 0.5 + 0.5 * Math.cos((u + 0.45 * Math.sin(c.r * 0.8 + 2 * turn)) * 1.9), lick = 0.5 + 0.5 * Math.sin(c.r * 1.2 + c.side * 2.6 + (c.c < Z.wide / 2 ? 0 : 1.9) + 2 * turn);
        const reach = grown * (0.45 + c.up * (crown * (0.26 + 0.62 * tongue) - 0.05 + 0.12 * Math.sin(c.c * 0.8 + turn)) + (1 - c.up) * 0.38 * lick), heat = (1 - c.far / reach) * 1.4 * c.free - c.luck * 0.12;
        const glow = embers.reduce((n, [a, b, k]) => (a === c.c ? Math.max(n, k * (1 - Math.abs(b - c.r) / 0.55)) : n), 0) * c.free, z = fine * Math.max(Math.sqrt(clamp(heat)), glow * 0.95);
        if (z > fine * 0.22) (glow > 0.35 || heat <= 0 ? hot : lit).push([c.x - z / 2, c.y - z / 2, z, z]);
      }
      g.save(); g.globalAlpha *= 0.62; s.cells(s.ink[plan.lead], lit, fine * 0.2); g.restore(); s.cells(PIC, hot, fine * 0.2);
    }

    // Chaque jour se remplit à son tour ; un carreau parti laisse sa place, puis revient. Le choc passe dans les boîtes, et le meilleur jour finit par un petit saut.
    const best = W.best ? W.days.indexOf(W.best) : -1, leap = Math.sin(Math.PI * seg(t, ...LEAP)) * 0.55, by = {};
    for (const c of plan.tiles) {
      const q = seg(t, c.at, c.at + 0.32); if (q <= 0) continue;
      const back = t < c.gone ? 1 : out(seg(t, c.gone + 0.3, c.gone + 0.65)), z = side * mix(0.4, 1, out(q)) * back; if (z < 0.5) continue;
      const wave = HIT + Math.hypot(c.x - Z.cx, c.y - Z.cy) / 2400, hop = Math.sin(Math.PI * seg(t, wave, wave + 0.34)) * 0.42 + (c.i === best ? leap * (0.45 + 0.55 * Math.floor(c.k / B.across) / B.rows) : 0);
      push(by, c.cls, [c.x + (side - z) / 2, c.y + (side - z) / 2 - (1 - out(q)) * B.h * 0.3 - hop * B.pitch, z, z]);
    }
    for (const [cls, list] of Object.entries(by)) s.cells(s.ink[cls], list, r);

    // Le vol : les carreaux filent en banc au-dessus des boîtes, montent et se posent par le bas.
    const fly = {}, set = {}, lift = { large: 0.16, carre: 0.07, haut: 0.08 }[format] * h;
    for (const c of plan.flown) {
      if (t <= c.go) continue;
      if (t >= c.land) { const z = big * (1 + 0.16 * Math.sin(Math.PI * seg(t, c.land, c.land + 0.16))); push(set, c.cls, [c.x - z / 2, c.y - z / 2, z, z]); }
      // Il arrive avec un reste d'élan, et sa traînée le rejoint.
      for (let i = 0; i < 4; i++) {
        const q = seg(t - i * 0.03, c.go, c.land); if (q <= 0) break; if (q >= 1) continue;
        const e = q * q * (2.5 - 1.5 * q), n = 1 - e, ax = mix(c.x0, c.x, 0.12 + 0.25 * c.luck), ay = B.y - lift * (0.4 + c.luck), bx = c.x - (c.x - c.x0) * 0.1, by = mix(c.y0, c.y, 0.55) + lift * (c.luck - 0.5);
        const x = n ** 3 * c.x0 + 3 * n * n * e * ax + 3 * n * e * e * bx + e ** 3 * c.x, y = n ** 3 * c.y0 + 3 * n * n * e * ay + 3 * n * e * e * by + e ** 3 * c.y;
        push(fly, c.cls, [x, y, mix(side, big, e) * (i ? 0.62 - i * 0.14 : 1), c.turn * 2.4 * Math.sin(Math.PI * e)]);
      }
    }
    grow(() => {
      for (const [cls, list] of Object.entries(set)) s.cells(s.ink[cls], list, big * 0.2);
      for (const [cls, list] of Object.entries(fly)) { g.fillStyle = s.ink[cls]; g.beginPath(); for (const [x, y, z, a] of list) { g.save(); g.translate(x, y); g.rotate(a); g.roundRect(-z / 2, -z / 2, z, z, z * 0.2); g.restore(); } g.fill(); }
    });

    const title = { size: L.title.size, weight: 600, tight: -0.035 }, k = spring(t - HIT - 0.1);
    if (t > HIT) { const size = s.fit(R.title, L.rank.room, title), z = mix(1.12, 1, k); g.save(); g.translate(L.rank.cx, L.title.y - (1 - k) * size * 0.3); g.scale(z, z); s.text(R.title, 0, 0, { ...title, size, align: 'center', alpha: out(seg(t, HIT + 0.1, HIT + 0.3)) }); g.restore(); }

    // Sous chaque boîte, son jour.
    const names = all.map((_, i) => f.WEEKDAYS[i] ?? 'cloud'), label = { large: 18, carre: 26, haut: 28 }[format], size = Math.min(...names.map((x) => s.fit(x, B.list[0].w, { size: label, weight: 600 })));
    names.forEach((x, i) => s.text(x, B.list[i].x + B.list[i].w / 2, B.y + B.h + size * 1.6, { size, weight: i === best ? 600 : 500, color: i === best ? C.encre : C.sourd, align: 'center', alpha: out(seg(t, 0.1 + i * 0.07, 0.5 + i * 0.07)) }));
    if (best >= 0) {
      const o = { size: { large: 22, carre: 30, haut: 34 }[format] }, text = bestDay(F), half = s.width(text, { size: o.size, weight: 600, tight: -0.02 }) / 2 + o.size * 0.45, q = t - LABEL;
      s.pill(text, clamp(B.list[best].x + B.list[best].w / 2, B.x + half, B.x + B.w - half), B.y - o.size * 1.1 - (L.chip.beside && F.hero.includes(',') ? 0 : leap * B.pitch), q, o);
    }

    s.head(F.period, t, s.wide ? { side: 'left', edge: 776 } : {});
    // La dépense, puis l'encre : le multiple, ou les jours actifs sans abonnement. Il part 1,8 s avant le coup, et son compte s'y pose.
    const H = L.hero, P = L.chip, paid = F.ratio > 0, value = paid ? (F.ratio >= 1 ? f.times(F.ratio) : f.pct(F.ratio)) : R.plus ? '≥\u00a01 jour' : R.glyph === '1' ? '1 jour' : `${R.glyph} jours`, words = !paid ? 'avec mes agents' : F.ratio >= 1 ? 'le prix de mes abonnements' : 'de mes abonnements';
    // Un montant énorme rapetisse : le multiple reste en dessous.
    let ink = P.size * (paid ? 1 : 0.8); const wideOf = (z) => s.width(value, { size: z, weight: 600, tight: -0.04 }) + z * 0.4, heroOf = (z) => s.fit(F.hero, H.room - (P.right ? wideOf(z) + 60 : 0), { size: H.size, weight: 600, tight: -0.055 }); while (!P.beside && ink > 40 && heroOf(ink) < ink * 1.45) ink -= 4; const bw = wideOf(ink), what = priced(F), q = t - (HIT - 1.8), part = seg(q, 0.2, 0.7);
    const o = { size: H.size, weight: 600, tight: -0.055 }, size1 = s.fit(F.hero, H.room - (P.right ? bw + 60 : 0), o), dip = s.dip(F.hero, size1) * (P.beside ? 0.5 : 1), y1 = H.base + L.cap * 1.75 + dip;
    // En vertical, les deux légendes partagent la ligne : elles rapetissent ensemble plutôt que de se toucher.
    const both = s.width(what, { size: L.cap }) + (P.right ? s.width(words, { size: L.cap }) + 36 : 0), cap = L.cap * Math.min(1, H.room / both);
    s.count(F.hero, s.mx - size1 * 0.05, H.base, t - 0.03, { ...o, size: size1 });
    s.text(what, s.mx, y1, { size: cap, color: C.sourd, part: seg(t, 0.3, 0.85) });
    if (P.right) { s.mark(value, w - s.mx, P.base, q, { size: ink, align: 'right' }); s.text(words, w - s.mx, y1, { size: cap, color: C.sourd, align: 'right', part }); }
    else if (P.beside) {
      // À côté de l'encre, sa légende tient sur deux lignes, coupée au plus égal.
      const parts = words.split(' '), wide = (two) => Math.max(...two.map((x) => s.width(x, { size: P.cap }))), two = parts.slice(1).map((_, i) => [parts.slice(0, i + 1).join(' '), parts.slice(i + 1).join(' ')]).reduce((a, b) => (wide(b) < wide(a) ? b : a));
      const small = P.cap * Math.min(1, (P.room - bw - 20) / wide(two)), x = L.rank.cx - (bw + 20 + (wide(two) * small) / P.cap) / 2, mid = P.base - ink * 0.36;
      s.mark(value, x, P.base, q, { size: ink }); two.forEach((line, i) => s.text(line, x + bw + 20, mid + small * (i ? 0.95 : -0.25), { size: small, color: C.sourd, part: seg(part, i * 0.2, 0.8 + i * 0.2) }));
    } else { const y = P.base + dip; s.mark(value, P.x, y, q, { size: ink }); s.text(words, P.x, y + P.cap * 2.05, { size: s.fit(words, H.room, { size: P.cap }), color: C.sourd, part }); }
    s.foot(t, Math.sin(Math.PI * seg(t, HIT, HIT + 0.6)));
  },
};
