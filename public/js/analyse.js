import { h, fill } from './dom.js';
import { grow } from './gestes.js';
import * as f from './format.js';
import { state, set, hasFilter } from './state.js';
import { tile, empty, toggle, delta } from './views.js';
import { providerOf, sides } from './sources.js';

const daysIn = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate();

/** Un mois par ligne : usage au tarif API face au prix actuel des abonnements, au prorata des jours suivis.
 *  Le multiple ne compte que les outils couverts par un abonnement payé. */
export function monthly(daily, subscriptions) {
  const first = {}, months = new Map(), today = daily.at(-1).date;
  for (const d of daily) {
    const ym = d.date.slice(0, 7), m = months.get(ym) ?? { ym, days: 0, cost: 0, by: {}, paid: 0 };
    months.set(ym, m); m.days++;
    for (const [source, v] of Object.entries(d.bySource)) {
      const p = providerOf(source);
      if (v.tokens > 0) first[p] ??= d.date;
      m.by[p] = (m.by[p] ?? 0) + v.cost; m.cost += v.cost;
    }
    for (const s of subscriptions) if (first[s.provider]) m.paid += s.monthlyUsd / daysIn(ym);
  }
  const covered = (m) => subscriptions.reduce((n, s) => n + (m.by[s.provider] ?? 0), 0);
  return [...months.values()].filter((m) => m.cost > 0).map((m) => ({ ...m, current: today.startsWith(m.ym), ratio: m.paid ? covered(m) / m.paid : null }));
}

export function movers(now, prior) {
  const old = new Map(prior.map((p) => [p.key, p.cost]));
  for (const p of now) if (!old.has(p.key)) old.set(p.key, 0);
  const cur = new Map(now.map((p) => [p.key, p.cost]));
  return [...old].map(([key, was]) => ({ key, was, now: cur.get(key) ?? 0, diff: (cur.get(key) ?? 0) - was })).filter((m) => Math.abs(m.diff) >= 0.01).sort((a, b) => b.diff - a.diff);
}

export function renderAnalysis(host, { main, base, past, prior }) {
  const t = main.totals, days = main.range.days;
  if (!t.tokens) return fill(host, empty('Rien à analyser sur cette sélection.', h('button', { type: 'button', class: 'pilule', onclick: () => set({ periode: 'tout', source: '', projet: '', modele: '' }) }, 'Voir tout l’historique')));
  const subs = (base.subscriptions ?? []).filter((s) => s.monthlyUsd > 0 && s.provider !== 'autre'), months = monthly(past.daily, subs);
  const constat = (value, key, ...text) => h('li', null, h('strong', { class: key && 'cle-constat' }, value), h('p', null, text));
  const strong = (s) => h('b', null, s);

  const top = main.byProject.slice(0, 3), share = top.reduce((s, p) => s + p.cost, 0) / (t.cost || 1);
  // Le cloud n'est daté qu'à la semaine : les constats par jour s'en tiennent à ce qui est mesuré.
  const cloudIn = main.bySource.find((s) => s.key === 'claude-cloud')?.cost ?? 0;
  const byDay = main.daily.map((d) => { const c = d.bySource['claude-cloud']; return { date: d.date, cost: d.cost - (c?.cost ?? 0), tokens: d.tokens - (c?.tokens ?? 0) }; });
  const dated = byDay.reduce((s, d) => s + d.cost, 0), peak = byDay.reduce((a, d) => (d.cost > a.cost ? d : a)), active = byDay.filter((d) => d.tokens > 0.5).length;
  const hour = main.heatmap.reduce((a, c) => (c[2] > a[2] ? c : a), [0, 0, 0]);
  const p = t.costParts, [partName, partCost] = [['la relecture du cache', p.cacheRead], ['la sortie', p.output], ['l’entrée hors cache', p.input], ['l’écriture du cache', p.cacheWrite], ['les recherches web', p.other]].sort((a, b) => b[1] - a[1])[0];
  const model = main.byModel[0], month = months.find((m) => m.current), change = delta(t, main.previous, days);
  const trend = main.previous.cost > 0 && state.periode !== 'tout' ? t.cost / main.previous.cost - 1 : null;
  const takeaways = [
    trend != null && constat(`${trend > 0 ? '+' : '−'}${f.pct(Math.abs(trend))}`, true, 'La période vaut ', strong(f.cost(t.cost)), `, contre ${f.cost(main.previous.cost)} juste avant.`),
    trend == null && dated > 0 && constat(f.cost(dated / Math.max(1, active)), true, 'par jour actif en moyenne, sur ', strong(f.plural(active, 'jour')), cloudIn > 0.005 && ', hors projets cloud', change ? `. ${change}.` : '.'),
    main.byProject.length > 1 && constat(f.pct(share), false, `du coût vient de ${f.plural(top.length, 'projet')} : `, strong(top.map((x) => x.label || 'Sans projet').join(', ')), '.'),
    dated > 0 && days > 1 && constat(f.cost(peak.cost), false, `le jour le plus cher, ${f.pct(peak.cost / dated)} de l’usage${cloudIn > 0.005 ? ' hors cloud' : ' daté'}. `, h('button', { type: 'button', class: 'lien', onclick: () => set({ vue: 'apercu', periode: 'dates', du: peak.date, au: peak.date }) }, f.dayFull(peak.date))),
    hour[2] > 0 && constat(`${hour[1]} h`, false, 'le ', strong(f.WEEKDAYS[hour[0]]), ` est ton créneau le plus chargé, ${f.cost(hour[2])} en tout.`),
    constat(f.pct(partCost / (t.cost || 1)), false, 'du coût vient de ', strong(partName), partCost === p.cacheRead ? '. Repartir d’un fil neuf quand le sujet change réduit ce poste.' : '.'),
    model && constat(f.pct(model.cost / (t.cost || 1)), false, 'du coût passe par ', strong(model.label), `, ton modèle principal en valeur.`),
    month && constat(f.cost((month.cost / month.days) * daysIn(month.ym)), false, 'à la fin du mois au rythme actuel. Déjà ', strong(f.cost(month.cost)), ` en ${f.plural(month.days, 'jour')}${hasFilter() ? ', avec ce filtre' : ''}.`),
  ];

  const max = Math.max(...months.map((m) => m.cost), 1), name = (ym) => f.monthYear(ym + '-01');
  const paying = subs.length > 0 && !hasFilter(), who = sides(main.filters.sources.map((s) => ({ ...s, cost: 0 })));
  const profit = tile('large', 'Mois par mois', paying ? 'Valeur API face à tes abonnements' : 'Valeur au tarif API', paying ? 'au prix actuel des abonnements' : null,
    h('ul', { class: 'mois' }, months.toReversed().map((m, i) => h('li', null, h('span', null, name(m.ym), m.current && h('span', { class: 'cache-visuel' }, ', en cours')),
      h('span', { class: 'mois-barre', 'aria-hidden': 'true' }, who.map((s) => m.by[s.id] > 0 && grow(h('i', { class: s.cls, title: `${s.name} ${f.cost(m.by[s.id])}`, vars: { width: `${(m.by[s.id] / max) * 100}%` } }), m.ym + s.id, m.by[s.id] / max, i))),
      h('b', null, f.cost(m.cost)), h('span', { class: 'mois-prix' }, paying && m.ratio != null ? f.times(m.ratio) : '')))),
    main.cloud.undated > 0.005 && h('p', { class: 'note' }, `${f.cost(main.cloud.undated)} de projets cloud ne sont dans aucun mois : leurs rapports n’ont pas de date.`));

  const moves = prior ? movers(main.byProject, prior.byProject) : [];
  const moveList = (title, items) => h('div', null, h('h3', null, title), items.length ? h('ul', null, items.map((m) => h('li', null, h('button', { type: 'button', class: 'ecart cle', 'aria-pressed': String(state.projet === m.key), onclick: () => toggle('projet', m.key) },
    h('span', { class: 'surligne' }, m.key || 'Sans projet'), h('b', null, `${m.diff > 0 ? '+' : '−'}${f.cost(Math.abs(m.diff))}`))))) : h('p', { class: 'note' }, 'Aucun'));
  const movesTile = tile('large', 'Ce qui bouge', `Face ${days === 1 ? 'à la veille' : `aux ${days} jours d’avant`}`, null,
    h('div', { class: 'duo' }, moveList('En hausse', moves.filter((m) => m.diff > 0).slice(0, 5)), moveList('En baisse', moves.filter((m) => m.diff < 0).reverse().slice(0, 5))));

  const head = ['Modèle', 'Coût', 'Par million de tokens', 'Par appel', 'Entrée relue du cache'];
  const models = tile('large', 'Rendement des modèles', 'Ce que coûte vraiment chacun', f.plural(main.byModel.length, 'modèle'),
    h('div', { class: 'tableau-defile', tabindex: 0, role: 'region', 'aria-label': 'Rendement des modèles' }, h('table', { class: 'tableau' }, h('thead', null, h('tr', null, head.map((x) => h('th', null, x)))),
      h('tbody', null, main.byModel.filter((m) => m.cost > 0).slice(0, 12).map((m) => { const input = m.input + m.cacheRead + m.cacheWrite; return h('tr', null, h('th', { scope: 'row' }, m.label), [f.cost(m.cost), f.cost((m.cost / m.tokens) * 1e6), m.calls ? f.cost(m.cost / m.calls) : '–', input ? f.pct(m.cacheRead / input) : '–'].map((x) => h('td', null, x))); })))));

  fill(host, h('div', { class: 'tuiles' }, tile('large', 'À retenir', null, null, h('ul', { class: 'constats' }, takeaways)), months.length > 0 && profit, prior && movesTile, models));
}
