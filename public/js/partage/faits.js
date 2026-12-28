// Ce que les dessins ont le droit de montrer. Tout ce qui sort passe par ici : aucun vrai nom de projet, aucun montant quand ils sont masqués.
import * as f from '../format.js';
import { alias, isOn } from '../anon.js';
import { bins, chosen } from '../temps.js';
import { balance, providerClass, providerName, sides, sourceClass } from '../sources.js';
import { state, periodName, hasFilter } from '../state.js';
import { week } from './semaine.js';

const CLOUD = 'claude-cloud';
const sum = (by) => Object.values(by).reduce((n, v) => n + v.cost, 0);
/** L'usage heure par heure, tous jours confondus, avec les sources quand on les connaît. Le cloud n'a pas d'heure : il n'y est pas. */
function byHour({ main, hours }) {
  const rows = hours ?? [[main.bySource.length === 1 ? main.bySource[0].key : '', main.heatmap ?? []]];
  return Array.from({ length: 24 }, (_, hr) => {
    const by = {};
    for (const [key, cells] of rows) for (const [, at, cost] of cells) if (at === hr && cost > 0) by[key] = { cost: (by[key]?.cost ?? 0) + cost };
    return { hour: hr, by, cost: sum(by) };
  });
}
/** Le mode anonyme a déjà remplacé les noms ; s'il vient d'être activé et que la page montre encore les vrais, on les remplace ici. */
const anonymous = (p) => (isOn() && /^Proje(t|ct) \d+$/.test(p.label) ? p.label : alias(p.key));
/** La plus longue suite d'éléments actifs : { from, n }. */
export function streak(list) {
  let best = { from: 0, n: 0 }, n = 0;
  list.forEach((d, i) => { n = d.cost > 0 ? n + 1 : 0; if (n > best.n) best = { from: i - n + 1, n }; });
  return best;
}

/** La régularité, sur ce qui est vraiment daté. Le cloud ne l'est qu'à la semaine, réparti ensuite sur ses jours : il est mis à part (apart).
 *  Quand il est presque tout l'usage, on compte en semaines plutôt qu'en jours. days : ce qu'il faut dessiner ; from, to : rangs dans days. */
export function rhythm(days, oneDay) {
  const measured = days.map((d) => { const by = Object.fromEntries(Object.entries(d.by).filter(([k, v]) => k !== CLOUD && v.cost > 0)); return { ...d, by, cost: sum(by) }; });
  const apart = days.some((d) => d.by[CLOUD]?.cost > 0), weekly = apart && measured.filter((d) => d.cost > 0).length * 4 < days.length, shown = apart && !weekly ? measured : days;
  let list = shown.map((d, i) => ({ from: i, to: i, cost: d.cost }));
  if (weekly) {
    list = [];
    days.forEach((d, i) => { if (!i || f.parseDay(d.date).getDay() === 1) list.push({ from: i, to: i, cost: 0 }); const w = list.at(-1); w.to = i; w.cost += d.cost; });
    // Un bout de semaine dont on ne connaît que le cloud : rien ne dit que l'usage tombe de ce côté-là.
    list = list.filter((w) => w.to - w.from === 6 || measured.slice(w.from, w.to + 1).some((d) => d.cost > 0) || !days.slice(w.from, w.to + 1).some((d) => d.cost > 0));
  }
  const best = list.reduce((a, b) => (b.cost > (a?.cost ?? 0) ? b : a), null);
  return { unit: oneDay ? 'heure' : weekly ? 'semaine' : 'jour', days: shown, apart: apart && !weekly, active: list.filter((d) => d.cost > 0).length, of: list.length, streak: streak(list).n, best };
}

/** Le focus, réduit à des durées : ni titre de session, ni nom de projet. spans : débuts et fins en heures du jour, pour une journée seule. */
function focusFacts(focus, from, oneDay) {
  const t = focus?.totals;
  if (!(t?.seconds >= 60)) return null;
  const midnight = +f.parseDay(from), clock = (ms) => Math.min(24, Math.max(0, (ms - midnight) / 36e5));
  return { seconds: t.seconds, cost: t.cost, tokens: t.tokens, perHour: t.perHour, guessed: t.estimated > 0.5, days: (focus.daily ?? []).map((d) => d.seconds), spans: oneDay ? (focus.sessions ?? []).map((s) => [clock(s.start), clock(s.end)]).filter(([a, z]) => z > a) : [] };
}

/** jour, semaine : cette journée-là ou cette semaine-là a été demandée, quels que soient la période et les filtres de la page. */
export function facts({ main, base, hours, focus, jour, semaine }, { amounts = true } = {}) {
  const t = main.totals, filtered = !semaine && hasFilter(), oneDay = main.range.days === 1;
  const { paying, paid, covered, ratio } = filtered ? { paying: [], paid: 0, covered: 0, ratio: null } : balance(base.subscriptions);
  const days = oneDay ? byHour({ main, hours }) : main.daily.map((d) => ({ date: d.date, by: d.bySource ?? {}, cost: d.cost }));
  const clock = oneDay ? days : byHour({ main, hours });
  const dated = days.reduce((n, d) => n + d.cost, 0), loose = oneDay ? 0 : Math.max(0, t.cost - dated);
  const who = sides(main.bySource).filter((s) => s.cost > 0);
  const { from, to } = main.range, dates = oneDay ? f.dayFull(from) : `${(from.slice(0, 4) === to.slice(0, 4) ? f.dayShort : f.dayYear)(from)} au ${f.dayYear(to)}`;
  const money = (v) => (amounts ? f.cost(v) : f.pct(v / (t.cost || 1)));
  return {
    amounts, filtered, oneDay, days, clock, who, ratio, paid, covered, saved: f.gap(covered, paid), outside: paid > 0 ? Math.max(0, f.gap(t.cost, covered)) : 0, loose: loose > 0.005 ? loose : 0, total: t.cost,
    period: jour ? (from === f.iso(new Date()) ? 'aujourd’hui' : dates) : semaine || state.periode === 'dates' ? dates : periodName(), dates, from, to,
    tokens: f.tokens(t.tokens), rawTokens: t.tokens, calls: t.calls, hero: amounts ? f.cost(t.cost) : f.tokens(t.tokens), unit: amounts ? 'au tarif API' : 'tokens',
    names: f.list(who.map((s) => s.name)), money,
    subs: paying.filter((s) => s.apiCost > 0).map((s) => ({ cls: providerClass(s.provider), name: providerName(s.provider), cost: s.apiCost, ratio: s.ratio })),
    share: main.bySource.filter((s) => s.tokens > 0).map((s) => ({ cls: sourceClass(s.key), tokens: s.tokens })),
    bars: (max) => (oneDay ? days.map((d) => ({ by: d.by })) : bins(main.daily, max, chosen(main.daily))),
    rhythm: rhythm(days, oneDay), when: (d) => (oneDay ? f.hour(d.hour) : f.dayShort(d.date)),
    projects: main.byProject.map((p) => [p.key ? anonymous(p) : 'Sans projet', p.cost]), models: main.byModel.map((m) => [m.label, m.cost, providerClass(m.provider)]),
    guessed: t.estimatedCost > 0.5 ? t.estimatedCost : 0, focus: focusFacts(focus, from, oneDay), alone: !!(jour || semaine), week: semaine ? week(main) : null, cloud: main.bySource.some((s) => s.key === CLOUD && s.cost > 0),
  };
}

/** « maxxed-ticket-30-jours » : dit ce que c'est, sans montant ni nom. */
export function fileName(design, F) {
  const { periode } = state, days = { jour: 'aujourd-hui', '7j': '7-jours', '30j': '30-jours', mois: F.from.slice(0, 7), tout: 'tout' };
  return `maxxed-${design}-${(!F.alone && days[periode]) || (F.from === F.to ? F.from : `${F.from}-au-${F.to}`)}`;
}
