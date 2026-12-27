// Ce que les dessins ont le droit de montrer. Tout ce qui sort passe par ici : aucun vrai nom de projet, aucun montant quand ils sont masqués.
import * as f from '../format.js';
import { alias, isOn } from '../anon.js';
import { bins } from '../charts.js';
import { balance, providerClass, providerName, sides, sourceClass } from '../sources.js';
import { state, periodName, hasFilter } from '../state.js';

const sum = (by) => Object.values(by).reduce((n, v) => n + v.cost, 0);
/** Une journée seule se raconte par heures, avec les sources quand la page les connaît. */
function byHour({ main, hours }) {
  const rows = hours ?? [[main.bySource.length === 1 ? main.bySource[0].key : '', main.heatmap ?? []]];
  return Array.from({ length: 24 }, (_, hr) => {
    const by = {};
    for (const [key, cells] of rows) for (const [, at, cost] of cells) if (at === hr && cost > 0) by[key] = { cost: (by[key]?.cost ?? 0) + cost };
    return { hour: hr, by, cost: sum(by) };
  });
}
/** Le mode anonyme a déjà remplacé les noms ; s'il vient d'être activé et que la page montre encore les vrais, on les remplace ici. */
const anonymous = (p) => (isOn() && /^Projet \d+$/.test(p.label) ? p.label : alias(p.key));
/** La plus longue suite d'éléments actifs : { from, n }. */
export function streak(list) {
  let best = { from: 0, n: 0 }, n = 0;
  list.forEach((d, i) => { n = d.cost > 0 ? n + 1 : 0; if (n > best.n) best = { from: i - n + 1, n }; });
  return best;
}

export function facts({ main, base, hours }, { amounts = true } = {}) {
  const t = main.totals, filtered = hasFilter(), oneDay = main.range.days === 1;
  const { paying, paid, covered, ratio } = filtered ? { paying: [], paid: 0, covered: 0, ratio: null } : balance(base.subscriptions);
  const days = oneDay ? byHour({ main, hours }) : main.daily.map((d) => ({ date: d.date, by: d.bySource ?? {}, cost: d.cost }));
  const dated = days.reduce((n, d) => n + d.cost, 0), loose = oneDay ? 0 : Math.max(0, t.cost - dated);
  const who = sides(main.bySource).filter((s) => s.cost > 0), top = days.reduce((a, b) => (b.cost > a.cost ? b : a), days[0]);
  const { from, to } = main.range, dates = oneDay ? f.dayFull(from) : `${(from.slice(0, 4) === to.slice(0, 4) ? f.dayShort : f.dayYear)(from)} au ${f.dayYear(to)}`;
  const money = (v) => (amounts ? f.cost(v) : f.pct(v / (t.cost || 1)));
  return {
    amounts, filtered, oneDay, days, who, ratio, paid, covered, saved: f.gap(covered, paid), outside: paid > 0 ? Math.max(0, f.gap(t.cost, covered)) : 0, loose: loose > 0.005 ? loose : 0, total: t.cost,
    period: state.periode === 'dates' ? dates : periodName(), dates, from, to,
    tokens: f.tokens(t.tokens), rawTokens: t.tokens, calls: t.calls, hero: amounts ? f.cost(t.cost) : f.tokens(t.tokens), unit: amounts ? 'au tarif API' : 'tokens',
    names: f.list(who.map((s) => s.name)), money,
    subs: paying.filter((s) => s.apiCost > 0).map((s) => ({ cls: providerClass(s.provider), name: providerName(s.provider), cost: s.apiCost, ratio: s.ratio })),
    share: main.bySource.filter((s) => s.tokens > 0).map((s) => ({ cls: sourceClass(s.key), tokens: s.tokens })),
    bars: (max) => (oneDay ? days.map((d) => ({ by: d.by })) : bins(main.daily, max)),
    active: days.filter((d) => d.cost > 0).length, streak: streak(days), best: top?.cost > 0 ? days.indexOf(top) : -1,
    when: (d) => (oneDay ? `${d.hour} h` : f.dayShort(d.date)),
    projects: main.byProject.map((p) => [p.key ? anonymous(p) : 'Sans projet', p.cost]), models: main.byModel.map((m) => [m.label, m.cost]),
    guessed: t.estimatedCost > 0.5 ? t.estimatedCost : 0,
  };
}

/** « maxxed-ticket-30-jours » : dit ce que c'est, sans montant ni nom. */
export function fileName(design, F) {
  const { periode } = state, days = { jour: 'aujourd-hui', '7j': '7-jours', '30j': '30-jours', mois: F.from.slice(0, 7), tout: 'tout' };
  return `maxxed-${design}-${days[periode] ?? (F.from === F.to ? F.from : `${F.from}-au-${F.to}`)}`;
}
