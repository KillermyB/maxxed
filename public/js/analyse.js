import { h, fill, showTip, hideTip } from './dom.js';
import { band, levels, shares, swing } from './bandes.js';
import * as f from './format.js';
import { cloudUndated } from './cloud.js';
import { state, set, hasFilter } from './state.js';
import { tile, empty, toggle, delta } from './views.js';
import { providerClass, providerOf, sides } from './sources.js';

const daysIn = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate();

/** Un mois par ligne : usage au tarif API face au prix actuel des abonnements, au prorata des jours suivis.
 *  Le multiple ne compte que les outils couverts par un abonnement payé. */
/** firstDay : le premier jour de tout l'historique. Le mois où la fenêtre commence n'est montré que s'il est entier, ou si l'historique y commence. */
export function monthly(daily, subscriptions, firstDay = null) {
  const first = {}, months = new Map(), today = daily.at(-1).date, start = daily[0].date, cut = firstDay && firstDay < start && !start.endsWith('-01') ? start.slice(0, 7) : null;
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
  return [...months.values()].filter((m) => m.cost > 0 && m.ym !== cut).map((m) => ({ ...m, current: today.startsWith(m.ym), ratio: m.paid ? covered(m) / m.paid : null }));
}

export function movers(now, prior) {
  const old = new Map(prior.map((p) => [p.key, p.cost]));
  for (const p of now) if (!old.has(p.key)) old.set(p.key, 0);
  const cur = new Map(now.map((p) => [p.key, p.cost]));
  return [...old].map(([key, was]) => ({ key, was, now: cur.get(key) ?? 0, diff: (cur.get(key) ?? 0) - was })).filter((m) => Math.abs(m.diff) >= 0.01).sort((a, b) => b.diff - a.diff);
}

export function renderAnalysis(host, { main, base, past, prior }, ctx) {
  const t = main.totals, days = main.range.days;
  if (!t.tokens) return fill(host, empty('Rien à analyser sur cette sélection.', h('button', { type: 'button', class: 'pilule', onclick: () => set({ periode: 'tout', source: '', projet: '', modele: '' }) }, 'Voir tout l’historique')));
  const subs = (base.subscriptions ?? []).filter((s) => s.monthlyUsd > 0 && s.provider !== 'autre'), months = monthly(past.daily, subs, ctx.firstDay);
  const constat = (value, picture, ...text) => h('li', null, h('strong', null, value), picture, h('p', null, text));
  const strong = (s) => h('b', null, s), SHADES = [1, 0.6, 0.36, 0.22, 0.14];
  const shaded = (values, total, key) => band(shares(values.map((value, i) => ({ value, o: SHADES[i] ?? 0.14 })), total, 36), key);

  const top = main.byProject.slice(0, 3), share = top.reduce((s, p) => s + p.cost, 0) / (t.cost || 1);
  // Le cloud n'est daté qu'à la semaine : les constats par jour s'en tiennent à ce qui est mesuré.
  const cloudIn = main.bySource.find((s) => s.key === 'claude-cloud')?.cost ?? 0;
  const byDay = main.daily.map((d) => { const c = d.bySource['claude-cloud']; return { date: d.date, cost: d.cost - (c?.cost ?? 0), tokens: d.tokens - (c?.tokens ?? 0) }; });
  const dated = byDay.reduce((s, d) => s + d.cost, 0), peak = byDay.reduce((a, d) => (d.cost > a.cost ? d : a)), active = byDay.filter((d) => d.tokens > 0.5).length;
  const hour = main.heatmap.reduce((a, c) => (c[2] > a[2] ? c : a), [0, 0, 0]);
  const p = t.costParts, posts = [['la relecture du cache', p.cacheRead], ['la sortie', p.output], ['l’entrée hors cache', p.input], ['l’écriture du cache', p.cacheWrite], ['les recherches web', p.other]].sort((a, b) => b[1] - a[1]), [partName, partCost] = posts[0];
  const model = main.byModel[0], month = months.find((m) => m.current), change = delta(t, main.previous, days);
  const trend = main.previous.cost > 0 && state.periode !== 'tout' ? t.cost / main.previous.cost - 1 : null;
  // Au-delà de 45 jours, plusieurs jours tiennent dans un carreau : le plus cher y reste visible.
  const span = Math.ceil(days / 45), strip = Array.from({ length: Math.ceil(byDay.length / span) }, (_, i) => Math.max(...byDay.slice(i * span, (i + 1) * span).map((d) => d.cost)));
  const clock = Array.from({ length: 24 }, (_, hr) => main.heatmap.find((c) => c[0] === hour[0] && c[1] === hr)?.[2] ?? 0);

  // Le constat principal se voit : cette période et la précédente, à la même échelle.
  const widest = Math.max(t.cost, main.previous.cost), versus = (label, cost, key, o) => h('div', null, h('span', null, label), band(shares([{ value: cost, o }], widest, 48), key), h('b', null, f.cost(cost)));
  const lead = trend != null
    ? h('div', { class: 'constat-un' }, h('div', null, h('strong', { class: 'cle-constat' }, `${trend < 0 ? '−' : '+'}${f.pct(Math.abs(trend))}`), h('p', null, days === 1 ? 'par rapport à la veille' : `par rapport aux ${days} jours d’avant`)),
      h('div', { class: 'face' }, versus(days === 1 ? 'Ce jour' : 'Cette période', t.cost, 'face-un'), versus(days === 1 ? 'La veille' : 'Juste avant', main.previous.cost, 'face-deux', 0.36)))
    : dated > 0 && h('div', { class: 'constat-un' }, h('div', null, h('strong', { class: 'cle-constat' }, f.cost(dated / Math.max(1, active))), h('p', null, 'par jour actif en moyenne', cloudIn > 0.005 && ', hors projets cloud')),
      h('div', { class: 'face' }, h('div', { class: 'seul' }, band(shares([{ value: active }], days, 48), 'face-un'), h('b', null, `${f.plural(active, 'jour')} sur ${f.int(days)}`)), change && h('p', null, `${change}.`)));
  const takeaways = [
    main.byProject.length > 1 && constat(f.pct(share), shaded(top.map((x) => x.cost), t.cost, 'c-projets'), `du coût vient de ${f.plural(top.length, 'projet')} : `, strong(top.map((x) => f.project(x.label) || 'Sans projet').join(', ')), '.'),
    dated > 0 && days > 1 && constat(f.cost(peak.cost), band(levels(strip, Math.floor(byDay.indexOf(peak) / span)), 'c-pic'), `le jour le plus cher, ${f.pct(peak.cost / dated)} de l’usage${cloudIn > 0.005 ? ' hors cloud' : ''}. `, h('button', { type: 'button', class: 'lien', 'data-fk': 'pic', onclick: () => set({ vue: 'apercu', periode: 'dates', du: peak.date, au: peak.date }) }, f.dayFull(peak.date))),
    hour[2] > 0 && constat(f.hour(hour[1]), band(levels(clock, hour[1]), 'c-heure'), 'le ', strong(f.WEEKDAYS[hour[0]]), ` est ton créneau le plus chargé, ${f.cost(hour[2])} en tout.`),
    constat(f.pct(partCost / (t.cost || 1)), shaded(posts.map(([, c]) => c), t.cost, 'c-postes'), 'du coût vient de ', strong(partName), partCost === p.cacheRead ? '. Repartir d’un fil neuf quand le sujet change réduit ce poste.' : '.'),
    model && constat(f.pct(model.cost / (t.cost || 1)), band(shares([{ value: model.cost, cls: providerClass(model.provider) }], t.cost, 36), 'c-modele'), 'du coût passe par ', strong(model.label), ', ton modèle principal en valeur.'),
    month && constat(f.cost((month.cost / month.days) * daysIn(month.ym)), band(Array.from({ length: daysIn(month.ym) }, (_, i) => (i < month.days ? {} : null)), 'c-mois'), 'à la fin du mois au rythme actuel. Déjà ', strong(f.cost(month.cost)), ` en ${f.plural(month.days, 'jour')}${hasFilter() ? ', avec ce filtre' : ''}.`),
  ];

  const max = Math.max(...months.map((m) => m.cost), 1), name = (ym) => f.monthYear(ym + '-01'), today = past.daily.at(-1).date;
  const paying = subs.length > 0 && !hasFilter(), who = sides(main.filters.sources.map((s) => ({ ...s, cost: 0 })));
  const monthRow = (m) => {
    const parts = who.filter((s) => m.by[s.id] > 0), du = m.ym + '-01', last = `${m.ym}-${daysIn(m.ym)}`, au = last > today ? today : last, on = main.range.from === du && main.range.to === au;
    const tell = (x, y) => showTip(x, y, [h('strong', null, f.cost(m.cost)), h('span', { class: 'bulle-date' }, f.monthFull(du) + (m.current ? ', en cours' : '')), ...parts.toReversed().map((s) => h('span', { class: 'bulle-ligne' }, h('i', { class: 'trait ' + s.cls }), s.name, h('b', null, f.cost(m.by[s.id])))), paying && m.ratio != null && h('span', { class: 'bulle-ligne bulle-cumul' }, 'Face à tes abonnements', h('b', null, f.times(m.ratio)))].filter(Boolean));
    return h('li', null, h('button', { type: 'button', class: 'mois-ligne', 'data-fk': 'mois' + m.ym, 'aria-pressed': String(on), 'aria-label': `${f.monthFull(du)}${m.current ? ', en cours' : ''} : ${f.cost(m.cost)}${paying && m.ratio != null ? `, ${f.times(m.ratio)} le prix de tes abonnements` : ''}. ${parts.map((s) => `${s.name} ${f.cost(m.by[s.id])}`).join(', ')}.`,
      onclick: () => { hideTip(); set(on ? { periode: '30j' } : { periode: 'dates', du, au }); }, onpointermove: (e) => tell(e.clientX, e.clientY), onpointerleave: hideTip, onblur: hideTip },
    h('span', { class: 'surligne' }, name(m.ym)), band(shares(parts.map((s) => ({ value: m.by[s.id], cls: s.cls })), max, 40), 'mois' + m.ym, 'haute'), h('b', null, f.cost(m.cost)), h('span', { class: 'mois-prix' }, paying && m.ratio != null ? f.times(m.ratio) : '')));
  };
  const profit = tile('large', 'Mois par mois', paying ? 'Valeur API face à tes abonnements' : 'Valeur au tarif API', paying ? 'au prix actuel des abonnements' : null,
    h('ul', { class: 'mois' }, months.toReversed().map(monthRow)),
    main.cloud.undated > 0.005 && h('p', { class: 'note' }, cloudUndated(main.cloud, ctx, 'Absents de ces mois. ')));

  // Hausses et baisses sur un seul axe : les plus grands écarts d'abord choisis, puis rangés de la plus forte hausse à la plus forte baisse.
  const all = prior ? movers(main.byProject, prior.byProject) : [], moves = all.toSorted((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 8).sort((a, b) => b.diff - a.diff), reach = Math.max(...moves.map((m) => Math.abs(m.diff)), 0), left = all.filter((m) => !moves.includes(m));
  const signed = (v) => `${v < 0 ? '−' : '+'}${f.cost(Math.abs(v))}`;
  const movesTile = tile('large', 'Ce qui bouge', `Face ${days === 1 ? 'à la veille' : `aux ${days} jours d’avant`}`, all.length > 0 && `${signed(all.reduce((n, m) => n + m.diff, 0))} en tout`,
    moves.length ? h('ul', { class: 'ecarts' }, moves.map((m) => h('li', null, h('button', { type: 'button', class: 'ecart', 'data-fk': 'ecart' + m.key, 'aria-pressed': String(state.projet === m.key), onclick: () => toggle('projet', m.key) },
      h('span', { class: 'surligne' }, f.project(m.key) || 'Sans projet'), band(swing(m.diff, reach, 16), 'ecart' + m.key, 'balance'), h('b', null, signed(m.diff)), h('small', null, !(m.was > 0) ? 'nouveau' : !(m.now > 0) ? `${f.cost(m.was)}, puis rien` : `${f.cost(m.was)}, puis ${f.cost(m.now)}`))))) : h('p', { class: 'note' }, 'Aucun projet n’a changé.'),
    left.length > 0 && h('p', { class: 'note' }, `Et ${f.plural(left.length, 'autre projet', 'autres projets')}, ${signed(left.reduce((n, m) => n + m.diff, 0))}.`));

  const head = ['Modèle', 'Coût', 'Par million de tokens', 'Pour 100 appels', 'Entrée relue du cache'];
  const models = tile('large', 'Rendement des modèles', 'Ce que coûte vraiment chacun', f.plural(main.byModel.length, 'modèle'),
    h('div', { class: 'tableau-defile', tabindex: 0, role: 'region', 'aria-label': 'Rendement des modèles' }, h('table', { class: 'tableau' }, h('thead', null, h('tr', null, head.map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', null, main.byModel.filter((m) => m.cost > 0).slice(0, 12).map((m) => { const input = m.input + m.cacheRead + m.cacheWrite; return h('tr', null, h('th', { scope: 'row' }, h('i', { class: 'pastille ' + providerClass(m.provider) }), m.label), [f.cost(m.cost), m.tokens ? f.cost((m.cost / m.tokens) * 1e6) : '–', m.calls ? f.cost((m.cost / m.calls) * 100) : '–', input ? f.pct(m.cacheRead / input) : '–'].map((x) => h('td', null, x))); })))));

  fill(host, h('div', { class: 'tuiles' }, tile('large', 'À retenir', null, null, lead, h('ul', { class: 'constats' }, takeaways)), months.length > 0 && profit, prior && movesTile, models));
}
