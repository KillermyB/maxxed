// Ce que les bilans de la semaine ont en commun : leurs chiffres, le rang, les lettres en carreaux, et leur tour.
import * as f from '../format.js';
import { chance } from './toile.js';

export const CLOUD = 'claude-cloud';
const GUESSED = ['chatgpt', 'claude-ai', CLOUD], sum = (by) => Object.values(by).reduce((n, v) => n + v.cost, 0);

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
export const GLYPHS = {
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
/** Le rang dit combien de fois les abonnements sont remboursés, rien d'autre. reach : l'aura, en carreaux. Sans abonnement, pas de rang : le nombre de jours actifs, « 1+ » si le cloud ne dit pas lesquels. */
const RANKS = [[10, 'S', 'Semaine mythique', 5.6], [5, 'S', 'Semaine légendaire', 4.6], [3, 'A', 'Grosse semaine', 3.6], [1.5, 'B', 'Semaine solide', 2.7], [1, 'C', 'Semaine remboursée', 2], [0, 'D', 'Semaine calme', 1.2]];
export function rank({ ratio: exact, week: W }) {
  const ratio = exact >= 1 ? Math.round(exact * 10) / 10 : Math.round(exact * 100) / 100 || exact; // tel qu'il s'affiche : « ×10 » a son S+
  if (ratio > 0) { const i = RANKS.findIndex(([from]) => ratio >= from), [from, glyph, title, reach] = RANKS[i]; return { glyph, plus: i === 0, title, reach, from, to: RANKS[i - 1]?.[0] ?? null, sparks: Math.max(0, 7 - 2 * i) }; }
  const n = W.days.filter((d) => d.cost > 0).length;
  return { glyph: String(n || 1), plus: !n, days: true, title: n === 7 ? 'Semaine sans pause' : n >= 5 ? 'Semaine pleine' : 'Semaine tranquille', reach: 1 + n * 0.45, sparks: n === 7 ? 3 : 0 };
}

/** Les bilans, dans l'ordre où ils tournent. Chacun montre la dépense, le meilleur jour et le multiple. */
export const BILANS = ['rang', 'ville', 'carte'];
/** Celui de cette semaine : jamais deux fois le même de suite, et tout le monde n'a pas le même. who : la date du premier usage, propre à chaque Mac et qui ne sort pas d'ici. */
export function ofWeek(monday, who) {
  const n = Math.round(Date.UTC(...monday.split('-').map((x, i) => x - (i === 1))) / 6048e5), shift = Math.floor(chance((who || 0) % 99991) * BILANS.length);
  return BILANS[(n + shift) % BILANS.length];
}

/** Les légendes que tous partagent. */
export const priced = (F) => (F.amounts ? { tout: 'estimés au tarif API', part: `au tarif API, dont ${f.cost(F.week.guessed)} estimés` }[F.week.guess] ?? 'au tarif API' : { tout: 'tokens estimés', part: 'tokens, en partie estimés' }[F.week.guess] ?? 'tokens');
export const bestDay = (F) => (F.amounts ? `meilleur jour : ${dayCost(F.week.best)}` : 'meilleur jour');
