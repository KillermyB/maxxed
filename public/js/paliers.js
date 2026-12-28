// Les records et leurs paliers, sur tout l'historique. Tout se recalcule à partir des jours : rien n'est gardé, sauf ce qui a déjà été vu.
import * as f from './format.js';
import { rhythm } from './rythme.js';

/** Sept paliers, les mêmes noms partout : plus on monte, plus l'aura est large. */
export const AURAS = ['Étincelle', 'Lueur', 'Flamme', 'Halo', 'Aura', 'Légende', 'Mythe'];
/** serie : des jours, ou des semaines, qui se suivent. jour : la dépense d'un seul, dans la devise affichée. total : des tokens. */
export const STEPS = { serie: { jour: [3, 7, 14, 30, 60, 100, 365], semaine: [2, 4, 8, 12, 26, 39, 52] }, jour: [10, 50, 100, 250, 500, 1000, 2500], total: [1e8, 5e8, 1e9, 5e9, 1e10, 5e10, 1e11] };
export const FAMILIES = ['serie', 'jour', 'total'];

/** La part de chaque source dans ces jours, de 0 à 1, la plus grosse d'abord. */
function mixOf(days, field = 'cost') {
  const by = {}; let all = 0;
  for (const d of days) for (const [k, v] of Object.entries(d.by)) if (v[field] > 0) { by[k] = (by[k] ?? 0) + v[field]; all += v[field]; }
  return Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v / all]);
}

/** daily : les jours de GET /api/overview, du premier usage à aujourd'hui.
 *  record et live sont des suites { from, to, n }, en rangs dans days. live vit encore : un jour en cours et encore vide ne la coupe pas. */
export function records(daily) {
  const beat = rhythm(daily.map((d) => ({ date: d.date, by: d.bySource ?? {}, cost: d.cost }))), { days, list, unit, best } = beat;
  const runs = []; let run = null;
  list.forEach((d, i) => { if (!(d.cost > 0)) run = null; else if (run) { run.to = d.to; run.n++; run.end = i; } else runs.push(run = { from: d.from, to: d.to, n: 1, start: i, end: i }); });
  const record = runs.reduce((a, b) => (b.n > (a?.n ?? 0) ? b : a), null), last = runs.at(-1), live = last && last.end >= list.length - 2 ? last : null;
  const span = (a, z) => days.slice(a, z + 1);

  const serie = (goal) => { const r = runs.find((x) => x.n >= goal); if (!r) return null; const a = list[r.start], z = list[r.start + goal - 1]; return { from: a.from, to: z.to }; };
  const jour = (goal) => { const d = list.find((x) => f.fromUsd(x.cost) >= goal); return d && { from: d.from, to: d.to, cost: d.cost }; };
  const upTo = []; let tokens = 0;
  for (const d of days) upTo.push(tokens += Object.values(d.by).reduce((n, v) => n + (v.tokens ?? 0), 0));
  const total = (goal) => { const i = upTo.findIndex((n) => n >= goal); return i < 0 ? null : { from: 0, to: i }; };

  const family = (id, steps, reach, value, field) => {
    let next = true;
    const tiers = steps.map((goal, i) => {
      const hit = reach(goal), tier = { family: id, level: i + 1, goal, on: !!hit };
      if (hit) return { ...tier, start: days[hit.from].date, date: days[hit.to].date, cost: hit.cost, parts: mixOf(span(hit.from, hit.to), field) };
      const first = next; next = false;
      return { ...tier, next: first, progress: first ? Math.min(0.999, value / goal) : 0, left: goal - value };
    });
    return { id, tiers, won: tiers.filter((x) => x.on).length, next: tiers.find((x) => x.next) ?? null };
  };
  const families = [
    family('serie', STEPS.serie[unit], serie, live?.n ?? 0),
    family('jour', STEPS.jour, jour, best ? f.fromUsd(best.cost) : 0),
    family('total', STEPS.total, total, tokens, 'tokens'),
  ];
  // Le dernier palier atteint, le seul marqué de citron. Le même jour, le plus haut l'emporte.
  const latest = families.flatMap((x) => x.tiers).filter((x) => x.on).reduce((a, b) => (!a || b.date > a.date || (b.date === a.date && b.level > a.level) ? b : a), null);
  return { unit, days, apart: beat.apart, best, record, live, tokens, families, latest, won: families.reduce((n, x) => n + x.won, 0), of: families.reduce((n, x) => n + x.tiers.length, 0) };
}

/** Le chiffre d'un palier et son unité, à écrire au cœur de l'aura : ['30', 'jours'], ['250', '$'], ['5', 'Md']. */
export function figure({ family, goal }, unit) {
  if (family === 'serie') return [f.int(goal), unit === 'semaine' ? 'semaines' : 'jours'];
  if (family === 'jour') return [f.int(goal), f.symbol()];
  const text = f.tokens(goal), cut = text.search(/[^\d.,]/);
  return [text.slice(0, cut), text.slice(cut).trim()];
}
/** Le même, en une phrase courte : « 30 jours d'affilée », « 250 $ en un jour », « 5 Md de tokens ». */
export function deed(tier, unit) {
  const week = unit === 'semaine';
  if (tier.family === 'serie') return week ? `${f.int(tier.goal)} semaines d’affilée` : `${f.int(tier.goal)} jours d’affilée`;
  if (tier.family === 'jour') return week ? `${f.axisCost(f.toUsd(tier.goal))} en une semaine` : `${f.axisCost(f.toUsd(tier.goal))} en un jour`;
  return `${f.tokens(tier.goal)} de tokens`;
}

/** Ce que la personne n'a pas encore vu : les paliers atteints au-dessus de seen, { serie, jour, total }. */
export const unseen = (R, seen) => R.families.flatMap(({ id, tiers }) => tiers.filter((x) => x.on && x.level > (seen?.[id] ?? 0)));
/** Ce qu'il faut retenir ensuite. Une devise changée peut faire redescendre un palier : il ne se fête pas deux fois. */
export const nowSeen = (R, seen) => Object.fromEntries(R.families.map(({ id, won }) => [id, Math.max(won, seen?.[id] ?? 0)]));
