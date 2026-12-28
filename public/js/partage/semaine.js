// La semaine : sept boîtes, une par jour, que l'usage remplit carreau par carreau. La plus pleine est le meilleur jour.
import * as f from '../format.js';
import { cells } from '../charts.js';
import { sourceClass } from '../sources.js';
import { clamp, mix, out, seg, spring } from './toile.js';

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

const PLACE = { large: { x: 56, y: 326, w: 1168, h: 268, across: 6 }, carre: { x: 72, y: 506, w: 936, h: 388, across: 5 }, haut: { x: 72, y: 860, w: 936, h: 776, across: 5 } };
/** Les boîtes d'un format : la fenêtre du bilan pose ses zones de survol aux mêmes places. */
export function boxes(format, count) {
  const R = PLACE[format], air = R.w * 0.024, w = (R.w - air * (count - 1)) / count, pitch = w / R.across, rows = Math.floor(R.h / pitch), y = R.y + R.h - rows * pitch;
  return { ...R, pitch, rows, y, h: rows * pitch, list: Array.from({ length: count }, (_, i) => ({ x: R.x + i * (w + air), y, w, h: rows * pitch })) };
}

export default {
  id: 'semaine', theme: 'semaine', name: 'Semaine', pitch: 'Ma semaine, et mon meilleur jour', length: 7, ready: 3.6, fits: (F) => !!F.week,
  draw(s, F, t) {
    const { w, h, C, wide, format } = s, W = F.week, all = [...W.days, ...(W.apart > 0 ? [{ by: { [CLOUD]: { cost: W.apart } }, cost: W.apart }] : [])], B = boxes(format, all.length);
    const gap = Math.max(2.5, B.pitch * 0.13), side = B.pitch - gap, r = side * 0.2, most = B.rows * B.across, unit = Math.max(...all.map((d) => d.cost), 1e-9) / most;
    const spot = (i, k) => [B.list[i].x + (k % B.across) * B.pitch + gap / 2, B.y + B.h - (Math.floor(k / B.across) + 1) * B.pitch + gap / 2];
    s.layer('boites', () => s.cells(C.eteint, all.flatMap((_, i) => Array.from({ length: most }, (_, k) => [...spot(i, k), side, side])), r));

    // Chaque jour se remplit à son tour, de bas en haut ; le meilleur finit par un petit saut.
    const at = W.best ? W.days.indexOf(W.best) : -1, by = {};
    all.forEach((d, i) => {
      const lit = cells(d.by, 'cost', unit), n = Math.min(most, lit.at(-1)?.[2] ?? 0), hop = i === at ? Math.sin(Math.PI * seg(t, 2.5, 2.95)) * B.pitch * 0.5 : 0;
      for (let k = 0; k < n; k++) {
        const q = seg(t, 0.05 + i * 0.13 + (k / most) * 1.05, 0.33 + i * 0.13 + (k / most) * 1.05); if (q <= 0) continue;
        const [x, y] = spot(i, k), cls = sourceClass(lit.find(([, a, z]) => k >= a && k < z)?.[0]), z = side * mix(0.5, 1, out(q));
        (by[cls] ??= []).push([x + (side - z) / 2, y + (side - z) / 2 - (1 - q * q) * B.h * 0.5 - hop * (0.4 + 0.6 * Math.floor(k / B.across) / B.rows), z, z]);
      }
    });
    for (const [cls, list] of Object.entries(by)) s.cells(s.ink[cls], list, r);

    // Sous chaque boîte, son jour.
    const names = all.map((_, i) => f.WEEKDAYS[i] ?? 'cloud'), label = { large: 20, carre: 26, haut: 28 }[format], size = Math.min(...names.map((x) => s.fit(x, B.list[0].w, { size: label, weight: 600 })));
    names.forEach((x, i) => s.text(x, B.list[i].x + B.list[i].w / 2, B.y + B.h + size * 1.6, { size, weight: i === at ? 600 : 500, color: i === at ? C.encre : C.sourd, align: 'center', alpha: out(seg(t, 0.2 + i * 0.13, 0.6 + i * 0.13)) }));
    if (at >= 0) {
      const o = { size: { large: 24, carre: 30, haut: 36 }[format] }, text = F.amounts ? `meilleur jour : ${dayCost(W.best)}` : 'meilleur jour', half = s.width(text, { size: o.size, weight: 600, tight: -0.02 }) / 2 + o.size * 0.45, q = t - 2.35;
      s.pill(text, clamp(B.list[at].x + B.list[at].w / 2, s.mx + half, w - s.mx - half), B.y - o.size * 0.95 - 26 * (1 - spring(q)) ** 2, q, o);
    }

    s.head(F.period, t);
    const L = { large: { base: 222, size: 134, cap: 26, chip: 96 }, carre: { base: 330, size: 190, cap: 34, chip: 120 }, haut: { base: 440, size: 260, cap: 44, chip: 170 } }[format];
    const chip = F.ratio > 0, value = chip ? (F.ratio >= 1 ? f.times(F.ratio) : f.pct(F.ratio)) : '', beside = format !== 'haut', bw = chip ? s.width(value, { size: L.chip, weight: 600, tight: -0.04 }) + L.chip * 0.4 : 0;
    const o = { size: L.size, weight: 600, tight: -0.055 }, size1 = s.fit(F.hero, w - 2 * s.mx - (chip && beside ? bw + 60 : 0), o), y1 = L.base + L.cap * 1.75 + s.dip(F.hero, size1);
    s.count(F.hero, s.mx - size1 * 0.05, L.base, t - 0.03, { ...o, size: size1 });
    const what = F.amounts ? { tout: 'estimés au tarif API', part: `au tarif API, dont ${f.cost(W.guessed)} estimés` }[W.guess] ?? 'au tarif API' : { tout: 'tokens estimés', part: 'tokens, en partie estimés' }[W.guess] ?? 'tokens';
    // Les deux légendes partagent la ligne : elles rapetissent ensemble plutôt que de se toucher.
    const words = F.ratio >= 1 ? 'le prix de mes abonnements' : 'de mes abonnements', room = w - 2 * s.mx, both = s.width(what, { size: L.cap }) + s.width(words, { size: L.cap }), cap = chip && beside ? L.cap * Math.min(1, (room - 36) / both) : L.cap;
    s.text(what, s.mx, y1, { size: cap, color: C.sourd, part: seg(t, 0.3, 0.85), max: room });
    if (chip) {
      const q = t - 0.6;
      if (beside) { s.mark(value, w - s.mx, L.base, q, { size: L.chip, align: 'right' }); s.text(words, w - s.mx, y1, { size: cap, color: C.sourd, align: 'right', part: seg(q, 0.2, 0.7) }); }
      else { const y = y1 + L.chip * 1.25; s.mark(value, s.mx, y, q, { size: L.chip }); s.text(words, s.mx + bw + 28, y - L.chip * 0.24, { size: s.fit(words, room - bw - 28, { size: L.cap }), color: C.sourd, part: seg(q, 0.2, 0.7) }); }
    }
    s.foot(t, Math.sin(Math.PI * seg(t, 2.5, 3.1)));
  },
};
