import { h, fill, link, safeUrl, showTip, hideTip, hint, telling, $ } from './dom.js';
import { cloudPart, cloudShort, cloudUndated, dotted } from './cloud.js';
import { enter, grow, letters } from './gestes.js';
import { band, shares } from './bandes.js';
import * as f from './format.js';
import * as api from './api.js';
import { state, set, range, filters, hasFilter, periodName } from './state.js';
import { wave, dayTable, hourDots } from './charts.js';
import { stepName, stepper } from './temps.js';
import { balance, ofAgents, present, providerClass, providerName, sides, sourceClass, sourceRank } from './sources.js';
import { isOn } from './anon.js';
import { reasonsTile, whyBlock } from './raisons.js';
import { focusLine, focusTile, listSwitch } from './focus.js';
import { prometheeTile } from './liaison.js';
import { languageForm, themeForm, groupBox, subscriptionForm, currencyForm, importBox, priceTable } from './forms.js';
import { macForm, updateBox } from './maj.js';
import { inApp } from './mac.js';
import { cloudBox, openCloud } from './nuage.js';
import { profileForm } from './profil.js';
import { isQuota, late, quotaForm } from './quotas.js';
import { adviceTile } from './conseil.js';

export const caption = (title, sub, meta) => h('div', { class: 'legende' }, h('h2', null, title, sub && h('span', null, ' · ' + sub)), meta && h('p', null, meta));
export const tile = (cls, title, sub, meta, ...body) => h('section', { class: 'tuile ' + cls }, h('div', { class: 'plaque' }, body), caption(title, sub, meta));
const chip = (label, title) => h('span', { class: 'jeton', title }, label);
export const empty = (text, ...actions) => h('div', { class: 'vide' }, h('p', null, text), actions);
export const toggle = (key, value) => set({ [key]: state[key] === value ? '' : value });

export function delta(now, prev, days) {
  if (state.periode === 'tout' || !prev.calls) return null;
  const versus = days === 1 ? 'la veille' : `les ${days} jours d’avant`;
  if (!prev.cost) return `${f.cost(now.cost)} de plus que ${versus}`;
  const r = now.cost / prev.cost - 1;
  if (Math.abs(r) < 0.005) return `stable par rapport à ${versus}`.replace('à les', 'aux');
  return `${r > 0 ? '+' : '−'}${f.pct(Math.abs(r))} par rapport à ${versus}`.replace('à les', 'aux');
}

/** Index de la bibliothèque : nom surligné quand il est choisi, points de conduite, montant.
 *  Le trait plein posé sur les points donne la part du total. */
const opened = new Set();
export function index(kind, items, stateKey, { extra = () => null, limit = 8 } = {}) {
  const host = h('div', { class: 'index' });
  const max = Math.max(...items.map((i) => i.cost), 0) || 1;
  const draw = () => {
    const all = opened.has(kind), shown = all ? items : items.filter((it, i) => i < limit || (stateKey && state[stateKey] === it.key));
    fill(host, h('ul', null, shown.map((it, i) => {
      const on = stateKey && state[stateKey] === it.key;
      const inner = [
        h('span', { class: 'index-nom' }, h('span', { class: 'surligne', title: f.project(it.label) }, f.project(it.label) || 'Sans nom'), extra(it)),
        h('span', { class: 'index-trait', 'aria-hidden': 'true' }, it.cost > 0 && grow(h('i', { vars: { width: `max(3px, ${(it.cost / max) * 100}%)` } }), kind + it.key, it.cost / max, i)),
        h('span', { class: 'index-prix' }, it.unpriced ? 'sans tarif' : f.cost(it.cost)),
        h('span', { class: 'index-tokens' }, f.tokens(it.tokens)),
      ];
      return h('li', null, stateKey
        ? h('button', { type: 'button', class: 'index-ligne', 'aria-pressed': String(!!on), 'data-fk': kind + it.key, onclick: () => toggle(stateKey, it.key) }, inner)
        : h('div', { class: 'index-ligne' }, inner));
    })), items.length > limit && h('button', { type: 'button', class: 'pilule discrete', 'data-fk': kind + '+', 'aria-expanded': String(all), onclick: () => { all ? opened.delete(kind) : opened.add(kind); draw(); } }, all ? 'Réduire' : `Afficher les ${items.length}`));
  };
  draw();
  return host;
}

/** Quotas des abonnements : ce qui est déjà utilisé, face au temps passé. Indépendant de la période choisie. */
const WINDOW = (m) => (m === 10080 ? 'semaine' : m < 1440 ? `${m / 60} heures` : `${Math.round(m / 1440)} jours`);
/** short : la seule chose écrite sous la barre. rows : le détail, dans la bulle. */
export function quotaText(l, now = Date.now()) {
  const day = (t) => f.iso(new Date(t)), read = ['Relevé', `${day(l.at) === day(now) ? '' : `${f.dayShort(day(l.at))}, `}${f.clock(l.at)}`];
  if (!l.resetsAt) return { short: 'cloud compris', rows: [read], spent: null };
  const when = (t) => `${f.WEEKDAYS[(new Date(t).getDay() + 6) % 7]} ${f.dayShort(day(t))}, ${f.clock(t)}`, reset = ['Remise à zéro', when(l.resetsAt)];
  if (l.resetsAt <= now) return { short: 'remis à zéro', rows: [reset, read], spent: null, done: true };
  const span = l.minutes * 60000, start = l.resetsAt - span, since = l.at - start, spent = (now - start) / span, full = l.full !== undefined ? l.full ?? Infinity : l.used > 0 ? start + (since * 100) / l.used : Infinity;
  // `full` : le rythme des derniers jours, donné par le service. Sinon la moyenne de la fenêtre, dont il faut un dixième au moins.
  const paced = l.used < 100 && l.used > 0 && (l.full !== undefined || since / span >= 0.1), then = full === Infinity ? l.used : l.used + (100 - l.used) * (l.resetsAt - l.at) / (full - l.at), soon = paced && full < l.resetsAt && full > now;
  return {
    short: soon ? `plein dans ${f.duration(full - now)}, à ce rythme` : `encore ${f.duration(l.resetsAt - now)}`, soon,
    rows: [reset, paced && ['À ce rythme', full < l.resetsAt ? `plein ${when(full)}` : `${f.pct(then / 100)} d’ici là`], ['Temps passé, le trait', f.pct(spent)], read].filter(Boolean), spent,
  };
}
export function quotaTile(ctx) {
  const { limits } = ctx;
  if (!limits?.length) return null;
  const list = limits.toSorted((a, b) => b.provider.localeCompare(a.provider) || b.minutes - a.minutes || !!a.model - !!b.model);
  return tile('large', 'Quotas', 'Déjà utilisé', late(ctx) && h('button', { type: 'button', class: 'lien', 'data-fk': 'quotas', onclick: () => ctx.goto('reglages', 'quotas') }, 'Garder à jour'), h('ul', { class: 'quotas' }, list.map((l) => {
    const { short, rows, spent, done } = quotaText(l), used = done ? 0 : Math.min(100, l.used), cls = providerClass(l.provider), name = l.label ?? providerName(l.provider) + (l.model ? ' ' + l.model : ''), value = done ? '–' : f.pct(used / 100);
    const tell = (x, y) => showTip(x, y, [h('strong', null, `${name}, ${WINDOW(l.minutes)}`), ...rows.map(([k, v]) => h('span', { class: 'bulle-ligne' }, k, h('b', null, v)))]);
    const bar = h('div', { class: 'jauge ' + cls }, h('span', null, used > 0 && grow(h('i', { vars: { width: `${used}%` } }), 'quota' + l.provider + l.minutes + (l.model ?? ''), used / 100)), spent != null && h('b', { vars: { left: `${spent * 100}%` } }));
    return h('li', { tabindex: 0, 'data-fk': 'quota' + l.provider + l.minutes + (l.model ?? ''), 'aria-label': `${name}, quota ${WINDOW(l.minutes)} : ${value}. ${rows.map((r) => r.join(' : ')).join('. ')}.`,
      onpointermove: (e) => tell(e.clientX, e.clientY), onpointerleave: hideTip, onblur: hideTip, onfocus: () => { const r = bar.getBoundingClientRect(); if (r.width) tell(r.left, r.top); } },
    h('h3', null, h('i', { class: 'pastille ' + cls }), name, h('span', { class: 'quota-duree' }, WINDOW(l.minutes)), used >= 100 && h('span', { class: 'jeton signal' }, 'Maxxé')),
    h('strong', null, value), bar, h('p', null, short));
  })));
}

export const sourceDots = (sources) => h('span', { class: 'sources' }, [...new Set(sources.toSorted((a, b) => sourceRank(a) - sourceRank(b)).map(sourceClass))].map((cls) => h('i', { class: 'pastille ' + cls })));

export function renderOverview(host, data, ctx) {
  const { main, projects, models, top, hours: bySrc } = data, t = main.totals;
  if (!t.tokens) {
    fill(host, empty(hasFilter() ? 'Aucun appel ne correspond à ces filtres sur la période.' : `Aucun appel enregistré pour ${periodName()}.`,
      hasFilter() && h('button', { type: 'button', class: 'pilule pleine', onclick: () => set({ source: '', projet: '', modele: '' }) }, 'Retirer les filtres'),
      state.periode !== 'tout' && h('button', { type: 'button', class: 'pilule', onclick: () => set({ periode: 'tout' }) }, 'Voir tout l’historique')));
    return;
  }
  const labels = Object.fromEntries((main.filters.sources ?? []).map((s) => [s.key, s.label]));
  const cloudOf = main.bySource.find((s) => s.key === 'claude-cloud'), datedCloud = main.daily.reduce((n, d) => { const v = d.bySource['claude-cloud']; return { cost: n.cost + (v?.cost ?? 0), tokens: n.tokens + (v?.tokens ?? 0) }; }, { cost: 0, tokens: 0 });
  const rest = cloudOf && { cost: cloudOf.cost - datedCloud.cost, tokens: cloudOf.tokens - datedCloud.tokens, label: 'Claude cloud, sans date', note: 'Estimé d’après tes rapports d’usage' };
  const dated = main.bySource.filter((s) => s.key !== 'claude-cloud' || datedCloud.cost > 0), stack = sides(dated.toSorted((a, b) => sourceRank(a.key) - sourceRank(b.key)));
  const undated = rest?.cost > 0.005 ? rest : null;
  const one = main.range.days === 1, by = state.mesure === 'tokens' ? 'tokens' : 'cost', peakDay = main.daily.reduce((a, d) => (d[by] > a[by] ? d : a), main.daily[0]);

  // Par jour
  const plot = h('div', { class: 'onde', tabindex: 0, role: 'group', 'data-fk': 'onde', 'aria-label': `Usage dans le temps. Flèches pour parcourir, Entrée pour ouvrir. Total ${f.cost(t.cost)}.` });
  let table = false;
  // Par semaine, l'étiquette du graphique donne le pic d'une semaine : la légende dit alors qu'elle parle d'un jour.
  const peakNote = (step) => `${step === 'jour' ? 'Pic le' : 'Plus gros jour :'} ${f.dayShort(peakDay.date)}, ${by === 'cost' ? f.cost(peakDay.cost) : f.tokens(peakDay.tokens) + ' tokens'}`;
  const pace = !one && stepper(main.daily, 'onde'), told = (list) => { if (one) return; pace?.mark?.(list.step); const name = stepName(list), top = daily.querySelector('.sommet'); daily.querySelector('h2').firstChild.data = name[0].toUpperCase() + name.slice(1); if (top) top.textContent = peakNote(list.step); };
  const body = h('div', { class: 'onde-corps' });
  const drawBody = () => {
    if (table) { const list = dayTable(main.daily, dated); told(list.rows); return fill(body, list); }
    fill(body, plot);
    const hours = one && bySrc ? Array.from({ length: 24 }, (_, hr) => ({ label: f.hourSpan(hr), tick: f.hour(hr), by: Object.fromEntries(bySrc.map(([key, cells]) => [key, { cost: cells.filter((c) => c[1] === hr).reduce((s, c) => s + c[2], 0), tokens: 0 }])) })) : null;
    wave(plot, { daily: main.daily, hours, undated, measure: one ? 'cout' : state.mesure, labels, extra: focusLine(data.focus), onPick: (from, to) => set({ periode: 'dates', du: from, au: to }),
      onSize: told });
  };
  // Au-delà de huit agents, les plus petits se replient.
  const many = main.bySource.length > 8, unfold = () => { opened.has('sources') ? opened.delete('sources') : opened.add('sources'); drawKeys(); };
  const key = (s) => h('button', { type: 'button', class: 'cle', 'data-fk': 'src' + s.key, 'aria-pressed': String(state.source === s.key), onclick: () => toggle('source', s.key) },
    h('i', { class: 'pastille ' + sourceClass(s.key) }), h('span', { class: 'surligne' }, s.label), h('span', { class: 'mono' }, state.mesure === 'tokens' ? f.tokens(s.tokens) : f.cost(s.cost)), s.key === 'claude-cloud' ? chip(undated && !(datedCloud.cost > 0.005) ? 'estimé, sans date' : 'estimé', 'Le rapport donne un cumul par fil, réparti sur ses dates quand elles sont connues') : s.estimatedCost > 0 && chip('estimé'));
  const keys = h('div', { class: 'cles' }), drawKeys = () => { const all = !many || opened.has('sources'); fill(keys, (all ? main.bySource : main.bySource.slice(0, 6)).map(key), many && h('button', { type: 'button', class: 'cle lien', 'data-fk': 'src+', 'aria-expanded': String(all), onclick: unfold }, all ? 'Réduire' : `et ${main.bySource.length - 6} autres`)); };
  drawKeys();
  const seg = (value, label) => h('button', { type: 'button', 'data-fk': 'mes' + value, 'aria-pressed': String(state.mesure === value), onclick: () => set({ mesure: value }, { replace: true }) }, label);
  const tableBtn = h('button', { type: 'button', class: 'pilule discrete', 'aria-pressed': 'false', onclick: () => { table = !table; tableBtn.setAttribute('aria-pressed', String(table)); tableBtn.textContent = table ? 'Graphique' : 'Tableau'; drawBody(); } }, 'Tableau');
  const daily = tile('large', one ? 'Par heure' : 'Par jour', stack.length > 2 ? `De bas en haut : ${stack.map((s) => s.name).join(', ')}` : stack.length > 1 ? `${stack[0].name} en bas, ${stack[1].name} au-dessus` : dated.map((s) => s.label).join(', '), one ? f.dayFull(main.range.from) : main.cloud.weekly > 0.005 ? 'Claude cloud placé à la semaine près' : peakDay[by] > 0 && h('span', { class: 'sommet' }, peakNote('jour')),
    h('div', { class: 'onde-tete' }, keys, h('div', { class: 'outils' }, pace, !one && h('div', { class: 'segment' }, seg('cout', 'Coût'), seg('tokens', 'Tokens')), tableBtn)), body);

  // Postes de coût
  const p = t.costParts, parts = [
    ['Relecture du cache', p.cacheRead, t.cacheRead], ['Sortie, raisonnement compris', p.output, t.output], ['Entrée hors cache', p.input, t.input],
    ['Écriture du cache', p.cacheWrite, t.cacheWrite], ['Recherches web et autres', p.other, null],
  ].filter(([, c, n]) => c || n).sort((a, b) => b[1] - a[1]);
  const partTile = tile('', 'Ce qui coûte', null, t.cacheSavings > 0 && `Cache : ${f.cost(t.cacheSavings)} évités`,
    h('ul', { class: 'postes' }, parts.map(([label, c, n], i) => h('li', null, h('span', null, label), h('b', null, f.cost(c)), h('span', { class: 'poste-part', 'aria-hidden': 'true' }, grow(h('i', { vars: { width: `${t.cost ? (c / t.cost) * 100 : 0}%` } }), 'poste' + label, t.cost ? c / t.cost : 0, i)), h('small', null, n == null ? '' : f.tokens(n) + ' tokens'), h('small', null, t.cost ? f.pct(c / t.cost) : '')))));
  const kindTile = tile('', 'Type d’appel', 'Qui travaille', f.plural(t.calls, 'appel'),
    h('ul', { class: 'postes' }, main.byKind.map((k, i) => h('li', null, h('span', null, k.label), h('b', null, f.cost(k.cost)), h('span', { class: 'poste-part', 'aria-hidden': 'true' }, grow(h('i', { vars: { width: `${t.cost ? (k.cost / t.cost) * 100 : 0}%` } }), 'type' + k.key, t.cost ? k.cost / t.cost : 0, i)), h('small', null, k.calls ? f.plural(k.calls, 'appel') : 'nombre d’appels inconnu'), h('small', null, t.cost ? f.pct(k.cost / t.cost) : '')))));

  const heat = h('div', { class: 'heures', tabindex: 0, role: 'group', 'data-fk': 'heures' });
  const peak = hourDots(heat, main.heatmap), pd = Math.floor(peak[0] / 24), ph = peak[0] % 24;
  heat.setAttribute('aria-label', `Coût par heure de la semaine. Maximum le ${f.WEEKDAYS[pd]} à ${f.hour(ph)}. Flèches pour parcourir.`);

  if (dated.length || undated) drawBody();
  const focus = focusTile(data, ctx);
  if (focus) focus.id = 'focus';
  fill(host, h('div', { class: 'tuiles' }, daily, focus, quotaTile(ctx), adviceTile(ctx, tile),
    tile('large', 'Projets', 'Où part l’usage', f.plural(projects.length, 'projet'), index('projet', projects, 'projet', { extra: (it) => sourceDots(it.sources ?? []) })),
    tile('large', 'Modèles', 'Au tarif de chacun', f.plural(models.length, 'modèle'), index('modele', models, 'modele', { limit: 6, extra: (it) => [h('i', { class: 'pastille ' + providerClass(it.provider) }), it.approx && chip('tarif approx.', 'Pas de tarif publié : tarif d’un modèle voisin')] })),
    partTile, kindTile,
    main.heatmap.length > 0 && tile('large', 'Heures', 'Semaine type de la période', main.heatmap.length ? `Pic le ${f.WEEKDAYS[pd]} vers ${f.hour(ph)}` : null, heat),
    tile('large', 'Sessions', 'Les plus chères', f.plural(top.total, 'session'), sessionList(top.items, ctx), h('button', { type: 'button', class: 'pilule discrete', onclick: () => set({ vue: 'sessions' }) }, 'Toutes les sessions'))));
}

/* Sessions */
export const sessionTitle = (s) => s.title || 'Session sans titre';
/** Un fil cloud dit ce qu'on sait de ses dates : ses deux heures, sa semaine de création, la période de son projet, ou le jour du relevé. */
function threadDates(s) {
  const from = f.dayShort(f.iso(new Date(s.start))), to = f.dayShort(f.iso(new Date(s.end)));
  if (s.loose) return 'date inconnue';
  return s.calls || (s.exact && from === to) ? from : s.exact ? `du ${from} au ${to}` : (s.end > s.start ? 'semaine du ' : 'relevé du ') + from;
}
function sessionList(items, ctx) {
  return h('ul', { class: 'sessions' }, items.map((s) => h('li', null, h('button', { type: 'button', class: 'session', 'data-fk': 'ses' + s.id, onclick: () => openSession(s, ctx) },
    h('span', { class: 'session-titre' }, h('span', { class: 'surligne', title: sessionTitle(s) }, sessionTitle(s))),
    h('b', { title: s.estimatedCost > 0 && 'Montant estimé' }, s.estimatedCost > 0 && [h('span', { class: 'cache-visuel' }, 'environ '), h('span', { class: 'environ', 'aria-hidden': 'true' }, '≈')], f.cost(s.cost)),
    h('small', null, h('i', { class: 'pastille ' + sourceClass(s.source) }), h('span', null, f.project(s.project) ?? 'Sans projet')),
    h('small', null, `${threadDates(s)} · ${f.tokens(s.tokens)}`)))));
}

export function openSession(s, ctx) {
  const d = $('fiche'), row = (k, v) => h('div', null, h('dt', null, k), h('dd', null, v));
  const model = (id) => ctx.modelLabels[id] ?? id, src = ctx.sourceLabels[s.source] ?? s.source;
  fill(d, h('div', { class: 'fiche-corps' },
    h('button', { type: 'button', class: 'rond', 'aria-label': 'Fermer', onclick: () => d.close() }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))),
    h('p', { class: 'fiche-prix' }, f.cost(s.cost)), h('h2', { id: 'fiche-titre' }, sessionTitle(s)), whyBlock(s, ctx),
    h('dl', null, row('Projet', f.project(s.project) ?? 'Sans projet'), row('Source', src), row(s.models.length > 1 ? 'Modèles' : 'Modèle', s.models.map(model).join(', ')), ...(s.calls ? [row('Début', f.stamp(s.start)), row('Durée', f.duration(s.end - s.start)), row('Appels', f.int(s.calls))] : s.loose ? [row('Date', `Inconnue, réparti du ${f.dayShort(f.iso(new Date(s.start)))} au ${f.dayShort(f.iso(new Date(s.end)))} comme son projet`)] : s.exact ? [row('Début', f.stamp(s.start)), row('Dernière activité', f.stamp(s.end))] : [s.end > s.start ? row('Semaine de création', `${f.dayShort(f.iso(new Date(s.start)))} au ${f.dayShort(f.iso(new Date(s.end)))}`) : row('Cumul relevé', f.stamp(s.start))])),
    h('dl', null, row('Cache relu', `${f.tokens(s.cacheRead)} · ${f.cost(s.costParts.cacheRead)}`), row('Cache écrit', `${f.tokens(s.cacheWrite)} · ${f.cost(s.costParts.cacheWrite)}`), row('Entrée', `${f.tokens(s.input)} · ${f.cost(s.costParts.input)}`), row('Sortie', `${f.tokens(s.output)} · ${f.cost(s.costParts.output)}`), s.reasoning > 0 && row('dont raisonnement', f.tokens(s.reasoning)), s.costParts.other > 0 && row('Recherches web et autres', f.cost(s.costParts.other))),
    s.estimatedCost > 0 && h('p', { class: 'note' }, s.calls ? `${f.cost(s.estimatedCost)} estimés d’après la longueur des textes.` : `Montant estimé : le rapport arrondit les tokens et ne dit ni la version exacte du modèle ni la durée du cache.${s.exact && !s.loose ? ' Il ne dit pas non plus à quelle heure ils sont partis : le montant est réparti entre ces deux moments.' : ''}`),
    s.unpricedTokens > 0 && h('p', { class: 'note' }, `${f.tokens(s.unpricedTokens)} tokens sans tarif connu, absents du montant.`),
    s.project && h('button', { type: 'button', class: 'pilule', onclick: () => { d.close(); set({ projet: s.project, vue: 'apercu' }); } }, 'Voir ce projet')));
  d.showModal();
}
$('fiche').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

let sessionRun = 0;
export function renderSessions(host, ctx) {
  let items = [];
  const list = h('div', { class: 'sessions-hote', 'aria-live': 'polite' }), count = h('p'), name = h('span');
  const load = async (more) => {
    const run = ++sessionRun;
    list.dataset.charge = ''; name.textContent = ` · ${periodName()}`;
    try {
      const limit = more ? 50 : Math.max(50, items.length);
      const r = await api.sessions({ ...range(ctx.firstEvent), ...filters(), q: state.q, sort: state.tri, limit, offset: more ? items.length : 0 });
      if (run !== sessionRun) return;
      items = more ? [...items, ...r.items] : r.items;
      count.textContent = f.plural(r.total, 'session');
      fill(list, items.length ? sessionList(items, ctx) : empty(state.q ? `Rien ne correspond à « ${state.q} ».` : 'Aucune session sur cette période.'),
        items.length < r.total && h('button', { type: 'button', class: 'pilule discrete', 'data-fk': 'plus', onclick: () => load(true) }, `Afficher plus (${f.int(r.total - items.length)} restantes)`));
    } catch (e) { if (run === sessionRun) fill(list, empty(e.message, h('button', { type: 'button', class: 'pilule', onclick: () => load() }, 'Réessayer'))); }
    finally { if (run === sessionRun) delete list.dataset.charge; }
  };
  let timer;
  const search = h('input', { type: 'search', class: 'champ', hidden: isOn(), placeholder: 'Titre ou projet', 'aria-label': 'Rechercher une session', value: state.q, oninput: () => { clearTimeout(timer); timer = setTimeout(() => { if (state.vue === 'sessions') { set({ q: search.value.trim() }, { replace: true }); items = []; load(); } }, 220); } });
  const sort = h('div', { class: 'segment', role: 'radiogroup', 'aria-label': 'Trier' }, [['cost', 'Coût'], ['recent', 'Récentes']].map(([v, l]) => h('label', null, h('input', { type: 'radio', name: 'tri', value: v, checked: state.tri === v, onchange: () => { set({ tri: v }, { replace: true }); items = []; load(); } }), h('span', null, l))));
  const why = reasonsTile(ctx);
  fill(host, h('div', { class: 'tuiles' }, why.el, h('section', { class: 'tuile large' }, h('div', { class: 'plaque' }, h('div', { class: 'recherche' }, listSwitch(ctx), search, sort), list), h('div', { class: 'legende' }, h('h2', null, 'Sessions', name), count))));
  load(); why.load();
  return { refresh: () => { load(); why.load(); }, sync: () => { why.load(); if (search.value.trim() !== state.q) search.value = state.q; sort.querySelector(`[value=${state.tri}]`).checked = true; items = []; load(); } };
}

/* Couverture */
const STATUS = [
  ['measured', 'Mesuré', 'Tokens lus dans les journaux', (i) => i.status === 'measured'],
  ['estimated', 'Estimé', 'Calculé d’après des textes ou des cumuls', (i) => i.status === 'estimated'],
  ['uncovered', 'À ajouter', 'Absent des montants, mais tu peux le compter', (i) => i.status === 'uncovered' && addable(i)],
  ['uncovered', 'Non couvert', 'Aucun décompte à lire', (i) => i.status === 'uncovered' && !addable(i)],
];
/** Un lien mène ailleurs ; les autres actions font entrer l'usage dans les montants. */
const addable = (i) => !!i.action && !i.action.url;
/** Un rapport collé n'a pas de dates : c'est dans « Tout » qu'on le voit. */
const seeAll = () => set({ periode: 'tout', vue: 'apercu' });

/** L'inventaire des fournisseurs de la personne, sans les relevés de quota, qui se règlent à part ; tout l'inventaire tant qu'on n'en connaît aucun. */
export function covered(ctx) {
  const here = present({ agents: ctx.agents, sources: ctx.sources(), settings: ctx.settings });
  return ctx.coverage.items.filter((i) => !isQuota(i) && (!here.length || here.includes(i.provider) || i.status !== 'uncovered'));
}
export function coverageCounts(items) {
  const n = (s) => items.filter((i) => i.status === s).length, m = n('measured'), e = n('estimated'), u = n('uncovered');
  return [m && f.plural(m, 'mesurée'), e && f.plural(e, 'estimée'), u && f.plural(u, 'non couverte', 'non couvertes')].filter(Boolean).join(', ');
}
/** Les autres lecteurs suivent le code de chaque outil, sans avoir été comparés à de vrais journaux : la couverture le dit. */
const PROVEN = new Set(['claude-code', 'codex']);
/** Ce que valent les montants affichés : la part lue appel par appel, et celle qui est estimée. */
function trustTile(main, cov) {
  const seen = cov.firstEvent && h('p', { class: 'note' }, `Premier appel connu le ${f.stamp(cov.firstEvent)}, dernier le ${f.stamp(cov.lastEvent)}.`);
  const t = main?.totals;
  if (!(t?.cost > 0)) return tile('large', 'Fiabilité', 'Ce qui est lu, ce qui est estimé', null, h('p', { class: 'phrase' }, 'Aucun montant sur cette période.'), seen);
  const guess = Math.min(t.cost, t.estimatedCost), read = t.cost - guess, raw = read / t.cost;
  // Un arrondi ne doit pas annoncer « 100 % lu » quand une part est estimée.
  const part = guess > 0.005 ? Math.min(raw, 0.99) : 1;
  const parts = sides(main.bySource.map((s) => ({ ...s, cost: s.cost - (s.estimatedCost ?? 0) }))).map((s) => ({ value: s.cost, cls: s.cls }));
  return tile('large', 'Fiabilité', 'Ce qui est lu, ce qui est estimé', periodName(), h('div', { class: 'constat-un seule' },
    h('div', null, h('strong', { class: 'cle-constat' }, f.pct(part)), h('p', null, 'du montant est lu dans tes journaux, appel par appel')),
    h('div', { class: 'face' }, h('div', { class: 'seul' }, band(shares([...parts, { value: guess, cls: 'doute' }], t.cost, 48), 'fiable'), h('b', null, f.cost(t.cost))), h('p', null, guess > 0.005 ? `${f.cost(read)} lus, ${f.cost(guess)} estimés.` : 'Rien d’estimé.'))), seen);
}
export function renderCoverage(host, cov, ctx, main) {
  if (!cov) return fill(host, empty('Inventaire des sources en cours.'));
  const list = covered(ctx), fresh = (i) => i.status === 'measured' && !PROVEN.has(i.id) && ctx.agents.some((a) => a.id === i.id);
  const act = async (a, told) => {
    if (a.kind === 'rescan') return ctx.rescan();
    if (a.kind === 'cloud') return openCloud({ onImported: ctx.onImported, onSee: seeAll });
    if (a.kind !== 'reglage') return ctx.goto('reglages', a.kind === 'import' ? a.kind : null);
    try { ctx.settings = await api.saveSettings(a.patch); await ctx.rescan(); } catch (e) { told.textContent = `Le réglage n’a pas été enregistré. ${e.message}`; }
  };
  const row = (i, key) => {
    const a = i.action, told = h('p', { class: 'message', role: 'alert', 'data-erreur': '' });
    return h('li', null, h('i', { class: `temoin ${key} ${providerClass(i.provider)}`, 'aria-hidden': 'true' }), h('div', null, h('b', null, i.label, fresh(i) && h('span', { class: 'jeton' }, 'nouveau')), h('p', null, i.detail), told),
      a && (safeUrl(a.url) ? link(a.url, a.label, 'pilule discrete') : h('button', { type: 'button', class: 'pilule discrete', 'data-fk': 'agir' + i.id, onclick: () => act(a, told) }, a.label)));
  };
  fill(host, h('div', { class: 'tuiles' }, trustTile(main, cov), STATUS.map(([key, title, sub, test]) => {
    const items = list.filter(test);
    return items.length > 0 && tile('large', title, sub, f.plural(items.length, 'source'), h('ul', { class: 'couverture' }, items.map((i) => row(i, key))),
      items.some(fresh) && h('p', { class: 'note' }, '« nouveau » : lecture récente, à comparer avec le compteur de l’outil.'));
  }), !cov.firstEvent && h('p', { class: 'note large' }, 'Aucun appel enregistré pour l’instant.')));
}

/* Réglages */
const SHORT = { cloud: 'Projets du cloud', regrouper: 'Regrouper' };
/** Quatre rubriques, et les tuiles de chacune dans l'ordre de la page. */
const GROUPS = [
  ['general', 'Général', ['profil', 'apparence', 'langue', 'mac']],
  ['forfaits', 'Abonnements', ['abonnements', 'quotas', 'devise', 'tarifs']],
  ['donnees', 'Données', ['cloud', 'regrouper', 'import', 'promethee', 'analyse']],
  ['versions', 'Mises à jour', ['maj']],
];
let group = GROUPS[0][0], pickGroup = null;
/** Une tuile demandée depuis un autre endroit de l'app : sa rubrique s'ouvre. */
export const showSetting = (id) => { const g = GROUPS.find(([, , ids]) => ids.includes(id)); if (g) pickGroup?.(g[0]); };
export function renderSettings(host, ctx) {
  const { pricing } = ctx, claude = present({ agents: ctx.agents, sources: ctx.sources(), settings: ctx.settings }).includes('anthropic');
  const tileId = (id, el) => { el.id = id; return el; };
  const tiles = [
    tileId('profil', tile('large', 'Profil', 'Ton avatar et ton prénom', null, profileForm({ ctx, id: 'profil' }))),
    tileId('abonnements', tile('large', 'Abonnements', 'Ce que tu paies chaque mois', 'prix publiés en $', subscriptionForm({ ctx, id: 'reg', onSaved: ctx.onSettings }))),
    tileId('apparence', tile('large', 'Apparence', 'Couleur de l’app', null, themeForm())),
    tileId('langue', tile('large', 'Langue', 'Français, English', null, languageForm({ ctx }))),
    tileId('quotas', tile('large', 'Quotas', inApp ? 'Alertes et relevés' : 'Relevés demandés aux outils', 'facultatif', quotaForm({ ctx }))),
    inApp && tileId('mac', tile('large', 'Sur ce Mac', 'Barre des menus et ouverture', null, macForm({ ctx }))),
    tileId('devise', tile('large', 'Devise', 'Taux saisi à la main', null, currencyForm({ ctx, onSaved: ctx.onSettings }))),
    claude && tileId('cloud', tile('large', 'Projets Claude dans le cloud', 'Rapport d’usage à coller', 'compté comme estimé', cloudBox({ onImported: ctx.onImported, onSee: seeAll }))),
    tileId('regrouper', tile('large', 'Regrouper des projets', 'Un dossier du Mac et son projet cloud', 'rien n’est effacé', groupBox({ projects: ctx.projects, suggest: !isOn(), onChanged: ctx.onGroups }))),
    tileId('import', tile('large', 'Import', 'Export ChatGPT ou claude.ai', 'compté comme estimé', importBox({ onImported: ctx.onImported }))),
    prometheeTile(ctx),
    tileId('tarifs', tile('large', 'Tarifs', 'En $ par million de tokens', `vérifiés le ${f.dayYear(pricing.checkedAt)}`, priceTable(pricing))),
    tileId('maj', tile('large', 'Mises à jour', 'Tarifs et nouvelles versions', null, updateBox({ ctx }))),
    tileId('analyse', tile('large', 'Analyse', 'Journaux de ce Mac', ctx.status?.lastScan ? `dernière : ${f.stamp(ctx.status.lastScan)}` : null, h('div', { class: 'analyse' }, h('p', null, `Relit les journaux ${ofAgents(ctx.agents)}. Seuls les fichiers modifiés sont repris.`), h('div', { class: 'actions' }, h('button', { type: 'button', class: 'pilule pleine', onclick: ctx.rescan }, 'Relancer l’analyse'), h('button', { type: 'button', class: 'pilule', onclick: () => ctx.welcome(true) }, 'Revoir l’accueil'))))),
  ].filter(Boolean);
  // Toutes les tuiles restent dans la page : une saisie en cours survit au changement de rubrique.
  const byId = new Map(tiles.map((el) => [el.id, el])), name = (id) => SHORT[id] ?? byId.get(id).querySelector('h2').firstChild.data;
  const panel = h('div', { class: 'tuiles', id: 'rubrique', role: 'tabpanel' }, GROUPS.flatMap(([, , ids]) => ids.map((id) => byId.get(id))));
  const tabs = GROUPS.map(([key, label, ids]) => h('button', { type: 'button', role: 'tab', id: 'rubrique-' + key, 'data-k': key, 'aria-controls': 'rubrique', onclick: () => { hideTip(); if (key !== group) pickGroup(key, true); }, ...(ids.length > 1 && telling(() => [h('span', null, ids.filter((id) => byId.has(id)).map(name).join(', '))], true)) }, label));
  pickGroup = (key, moved) => {
    group = key;
    const [, , ids] = GROUPS.find(([k]) => k === key);
    for (const b of tabs) { const on = b.dataset.k === key; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
    panel.setAttribute('aria-labelledby', 'rubrique-' + key);
    for (const [id, el] of byId) el.hidden = !ids.includes(id);
    if (moved) enter(panel, tiles.filter((el) => !el.hidden));
  };
  const keys = (e) => {
    const n = tabs.length, i = tabs.findIndex((b) => b.dataset.k === group), to = { ArrowLeft: (i - 1 + n) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); pickGroup(tabs[to].dataset.k, true); tabs[to].focus();
  };
  pickGroup(group);
  fill(host, h('div', { class: 'rubriques', role: 'tablist', 'aria-label': 'Réglages', onkeydown: keys }, tabs), panel);
}

/* Synthèse, colonne de gauche */
export function renderVerdict({ main, base }, ctx) {
  const { cloud } = main, cloudIn = main.bySource.find((s) => s.key === 'claude-cloud')?.cost ?? 0, undated = (base.subscriptions ?? []).find((s) => s.undatedCost > 0);
  const t = main.totals, days = main.range.days, subs = base.subscriptions ?? [];
  // « Aucun » est une réponse : elle compte comme réglée, sans rien payer.
  const known = subs.filter((s) => s.monthlyUsd != null), { paying, paid, covered, ratio, apart } = balance(subs), won = ratio >= 1;
  const change = delta(t, main.previous, days);
  const guessed = t.estimatedCost - (hasFilter() ? 0 : cloudIn);
  const outside = !hasFilter() && paid > 0 ? f.gap(t.cost, covered) : 0;
  const notes = [outside > 0.5 && `dont ${f.cost(outside)} hors abonnement`, guessed > 0.01 && `dont ${f.cost(guessed)} estimés`, main.byModel.some((m) => m.approx && m.cost > 0) && `dont ${f.cost(main.byModel.filter((m) => m.approx).reduce((s, m) => s + m.cost, 0))} au tarif approché`, t.unpricedTokens > 0 && `${f.tokens(t.unpricedTokens)} tokens sans tarif, non comptés`].filter(Boolean);
  const line = (cls, [before, value, after], ...text) => h('div', { class: `mot ${cls}${value.includes(',') ? ' decimale' : ''}${(before + value + after).replace(/\s/g, '').length > 8 ? ' long' : ''}` }, h('span', { class: 'mot-valeur' }, h('span', null, before && h('small', null, before), letters(cls, value), after && h('small', null, after))), h('span', { class: 'mot-texte' }, text));
  fill($('verdict'),
    line('valeur', f.parts(f.cost(t.cost)), h('b', null, 'au tarif API'), h('span', null, `${f.tokens(t.tokens)} tokens`)),
    hasFilter()
      ? h('p', { class: 'phrase' }, 'Ce filtre pèse ', h('span', { class: 'jeton signal' }, base.totals.cost ? f.pct(t.cost / base.totals.cost) : '0 %'), ` de l’usage de la période, qui vaut ${f.cost(base.totals.cost)}. `, ratio != null && `Tous usages confondus, tes abonnements sont remboursés ${f.fold(ratio)}\u00a0fois.`)
      : (paying.length > 0 || apart > 0) && [
        line('paye', f.parts(f.cost(paid + apart)), h('b', null, 'd’abonnements'), h('span', null, apart > 0 ? `dont ${f.cost(apart)} pour des services non lus` : days === 1 ? 'pour la journée' : paying.some((x) => x.days !== days) ? 'au prorata des jours suivis' : `au prorata de ${days} jours`)),
        ratio != null && line(won ? 'gagne' : 'perdu', ['', f.times(ratio), ''], h('b', null, won ? 'rentabilisés' : 'pas encore rentables'), h('span', null, (won ? `${f.cost(f.gap(covered, paid))} économisés` : `il manque ${f.cost(f.gap(paid, covered))}`) + (apart > 0 ? `, sur ${f.cost(paid)} payés pour ${f.list(paying.map((s) => s.provider === 'autre' ? s.label : providerName(s.provider)))}` : ''))),
      ],
    (change || notes.length > 0) && h('p', { class: 'nota' }, [change, ...notes].filter(Boolean).join(' · ')));
  const here = present({ agents: ctx.agents, sources: main.filters.sources.map((s) => s.key), settings: ctx.settings });
  // Un gros montant sans date peut dater d'avant le premier jour compté : le multiple serait alors trop beau.
  const doubt = cloud.included && undated?.monthlyUsd > 0 && undated.undatedCost > undated.apiCost * 0.05 && `S’ils datent d’avant le ${f.dayYear(f.addDays(main.range.to, 1 - undated.days))}, le multiple réel est plus bas. `;
  if (!hasFilter() && here.includes('anthropic')) {
    const bits = cloud.projects ? dotted([cloudIn > 0.005 && cloudPart(cloudIn, cloud), cloudShort(cloud), cloudUndated(cloud, ctx, doubt || '')])
      : [hint('Ajouter tes projets Claude du cloud', 'Ils tournent chez Anthropic, sans rien laisser sur ce Mac : il suffit de coller leur rapport d’usage.', () => openCloud({ onImported: ctx.onImported, onSee: seeAll }))];
    if (bits.length) $('verdict').append(h('p', { class: 'nota' }, bits));
  }

  const host = $('abos');
  // Un fournisseur dont rien n'est lu et rien n'est payé ne prend pas de place.
  const shown = subs.filter((s) => (s.provider === 'autre' ? s.monthlyUsd > 0 : here.includes(s.provider)));
  if (!known.length && shown.length && !hasFilter()) {
    if (!host.querySelector('form')) fill(host, h('h2', null, shown.length > 1 ? 'Est-ce que tes abonnements sont rentables ?' : 'Est-ce que ton abonnement est rentable ?'), h('p', { class: 'phrase' }, 'Choisis ce que tu paies, la réponse s’affiche ici.'), subscriptionForm({ ctx, id: 'invite', onSaved: ctx.onSettings }));
    return;
  }
  fill(host, h('ul', null, shown.map((s) => h('li', null, h('i', { class: 'pastille ' + providerClass(s.provider) }),
    h('span', { class: 'abo-nom', title: (s.monthlyUsd !== 0 && s.label) || null }, s.monthlyUsd > 0 && s.label ? s.label : providerName(s.provider), s.provider === 'anthropic' && cloud.projects > 0 && !(cloudIn > 0.005) && !hasFilter() && ', hors cloud'), h('i', { class: 'conduite' }),
    s.monthlyUsd == null ? [h('span', { class: 'mono' }, f.cost(s.apiCost)), h('button', { type: 'button', class: 'lien', onclick: () => ctx.goto('reglages', 'abonnements') }, 'saisir le prix')]
      : s.readable === false ? h('span', { class: 'mono', title: 'Maxxed ne sait pas lire l’usage de ce service : il compte dans ce que tu paies, pas dans le multiple.' }, `${f.cost(s.periodUsd)}, usage non lu`)
      : [h('span', { class: 'mono' }, s.periodUsd > 0 ? `${f.cost(s.apiCost)} pour ${f.cost(s.periodUsd)}` : `${f.cost(s.apiCost)}, sans abonnement`), s.ratio != null && h('b', null, f.times(s.ratio))]))));
}
