// La régularité : quels jours ont compté, lesquels se suivent, lequel est le plus fort. La rubrique Records et le dessin « Jours » lisent les mêmes chiffres ici.
import { parseDay } from './format.js';

export const CLOUD = 'claude-cloud';
export const sum = (by) => Object.values(by).reduce((n, v) => n + v.cost, 0);
/** La plus longue suite d'éléments actifs : { from, n }. */
export function streak(list) {
  let best = { from: 0, n: 0 }, n = 0;
  list.forEach((d, i) => { n = d.cost > 0 ? n + 1 : 0; if (n > best.n) best = { from: i - n + 1, n }; });
  return best;
}

/** La régularité, sur ce qui est vraiment daté. Le cloud ne l'est qu'à la semaine, réparti ensuite sur ses jours : il est mis à part (apart).
 *  Quand il est presque tout l'usage, on compte en semaines plutôt qu'en jours. days : ce qu'il faut dessiner ; list : ce qu'on compte, from et to étant des rangs dans days. */
export function rhythm(days, oneDay) {
  const measured = days.map((d) => { const by = Object.fromEntries(Object.entries(d.by).filter(([k, v]) => k !== CLOUD && v.cost > 0)); return { ...d, by, cost: sum(by) }; });
  const apart = days.some((d) => d.by[CLOUD]?.cost > 0), weekly = apart && measured.filter((d) => d.cost > 0).length * 4 < days.length, shown = apart && !weekly ? measured : days;
  let list = shown.map((d, i) => ({ from: i, to: i, cost: d.cost }));
  if (weekly) {
    list = [];
    days.forEach((d, i) => { if (!i || parseDay(d.date).getDay() === 1) list.push({ from: i, to: i, cost: 0 }); const w = list.at(-1); w.to = i; w.cost += d.cost; });
    // Un bout de semaine dont on ne connaît que le cloud : rien ne dit que l'usage tombe de ce côté-là.
    list = list.filter((w) => w.to - w.from === 6 || measured.slice(w.from, w.to + 1).some((d) => d.cost > 0) || !days.slice(w.from, w.to + 1).some((d) => d.cost > 0));
  }
  const best = list.reduce((a, b) => (b.cost > (a?.cost ?? 0) ? b : a), null);
  return { unit: oneDay ? 'heure' : weekly ? 'semaine' : 'jour', days: shown, list, apart: apart && !weekly, active: list.filter((d) => d.cost > 0).length, of: list.length, streak: streak(list).n, best };
}
