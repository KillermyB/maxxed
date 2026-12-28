// Ce que les dessins ont le droit de montrer. Tout ce qui sort passe par ici : aucun vrai nom de projet, aucun montant quand ils sont masqués.
import * as f from '../format.js';
import { alias, isOn } from '../anon.js';
import { bins, chosen } from '../temps.js';
import { balance, providerClass, providerName, sides, sourceClass } from '../sources.js';
import { state, periodName, hasFilter } from '../state.js';
import { CLOUD, rhythm, sum } from '../rythme.js';
import { records } from '../paliers.js';
import { week } from './semaine.js';

export { rhythm, streak } from '../rythme.js';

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
/** Le focus, réduit à des durées : ni titre de session, ni nom de projet. spans : débuts et fins en heures du jour, pour une journée seule. */
function focusFacts(focus, from, oneDay) {
  const t = focus?.totals;
  if (!(t?.seconds >= 60)) return null;
  // L'heure lue au mur : un jour de changement d'heure compte 23 ou 25 heures, l'image en montre toujours 24.
  const clock = (ms) => { const d = new Date(ms), day = f.iso(d); return day < from ? 0 : day > from ? 24 : d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
  return { seconds: t.seconds, cost: t.cost, tokens: t.tokens, perHour: t.perHour, guessed: t.estimated > 0.5, days: (focus.daily ?? []).map((d) => d.seconds), spans: oneDay ? (focus.sessions ?? []).map((s) => [clock(s.start), clock(s.end)]).filter(([a, z]) => z > a) : [] };
}

/** Le palier que chaque dessin montre : celui qu'on a choisi, sinon le plus haut atteint. Il n'emporte que des chiffres, des dates et la part de chaque outil. */
function badges(main, chosen) {
  const R = records(main.daily);
  return { unit: R.unit, apart: R.apart, ...Object.fromEntries(R.families.map(({ id, tiers }) => { const won = tiers.filter((x) => x.on), pick = (chosen.famille === id && won.find((x) => x.level === chosen.niveau)) || won.at(-1); return [id, pick && { ...pick, of: tiers.length }]; })) };
}

/** jour, semaine, palier : cette journée-là, cette semaine-là ou un record a été demandé, quels que soient la période et les filtres de la page. */
export function facts({ main, base, hours, focus, jour, semaine, palier }, { amounts = true } = {}) {
  const t = main.totals, filtered = !semaine && !palier && hasFilter(), oneDay = main.range.days === 1;
  const { paying, paid, covered, ratio } = filtered ? { paying: [], paid: 0, covered: 0, ratio: null } : balance(base.subscriptions);
  const days = oneDay ? byHour({ main, hours }) : main.daily.map((d) => ({ date: d.date, by: d.bySource ?? {}, cost: d.cost }));
  const clock = oneDay ? days : byHour({ main, hours });
  const dated = days.reduce((n, d) => n + d.cost, 0), loose = oneDay ? 0 : Math.max(0, t.cost - dated);
  const who = sides(main.bySource).filter((s) => s.cost > 0);
  const { from, to } = main.range, dates = oneDay ? f.dayFull(from) : `${(from.slice(0, 4) === to.slice(0, 4) ? f.dayShort : f.dayYear)(from)} au ${f.dayYear(to)}`;
  const money = (v) => (amounts ? f.cost(v) : f.pct(v / (t.cost || 1)));
  return {
    amounts, filtered, oneDay, days, clock, who, ratio, paid, covered, saved: f.gap(covered, paid), outside: paid > 0 ? Math.max(0, f.gap(t.cost, covered)) : 0, loose: loose > 0.005 ? loose : 0, total: t.cost,
    period: palier ? `depuis le ${f.dayYear(from)}` : jour ? (from === f.iso(new Date()) ? 'aujourd’hui' : dates) : semaine || state.periode === 'dates' ? dates : periodName(), dates, from, to,
    tokens: f.tokens(t.tokens), rawTokens: t.tokens, calls: t.calls, hero: amounts ? f.cost(t.cost) : f.tokens(t.tokens), unit: amounts ? 'au tarif API' : 'tokens',
    names: f.list(who.map((s) => s.name)), money,
    subs: paying.filter((s) => s.apiCost > 0).map((s) => ({ cls: providerClass(s.provider), name: providerName(s.provider), cost: s.apiCost, ratio: s.ratio })),
    share: main.bySource.filter((s) => s.tokens > 0).map((s) => ({ cls: sourceClass(s.key), tokens: s.tokens })),
    bars: (max) => (oneDay ? days.map((d) => ({ by: d.by })) : bins(main.daily, max, chosen(main.daily))),
    rhythm: rhythm(days, oneDay), when: (d) => (oneDay ? f.hour(d.hour) : f.dayShort(d.date)),
    projects: main.byProject.map((p) => [p.key ? anonymous(p) : 'Sans projet', p.cost]), models: main.byModel.map((m) => [m.label, m.cost, providerClass(m.provider)]),
    guessed: t.estimatedCost > 0.5 ? t.estimatedCost : 0, focus: focusFacts(focus, from, oneDay), alone: !!(jour || semaine || palier), records: palier ? badges(main, palier) : null, week: semaine ? week(main) : null, cloud: main.bySource.some((s) => s.key === CLOUD && s.cost > 0),
  };
}

/** « maxxed-ticket-30-jours » : dit ce que c'est, sans montant ni nom. place : la version pour Promethee ne prend pas le nom de l'autre. */
export function fileName(design, F, place = false) {
  const { periode } = state, days = { jour: 'aujourd-hui', '7j': '7-jours', '30j': '30-jours', mois: F.from.slice(0, 7), tout: 'tout' };
  return `maxxed-${design}-${(!F.alone && days[periode]) || (F.from === F.to ? F.from : `${F.from}-au-${F.to}`)}${place ? '-promethee' : ''}`;
}
