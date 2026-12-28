import { h, fill, link, $, brief, hideTip, telling, watched } from './dom.js';
import * as f from './format.js';
import * as api from './api.js';
import { FIRST_DAY, HOME, isDay, state, set, onChange, readUrl, range, filters, hasFilter, periodName, VIEWS, PERIODS } from './state.js';
import { dotCalendar, restart } from './charts.js';
import * as anon from './anon.js';
import { renderAnalysis } from './analyse.js';
import { forgetBands } from './bandes.js';
import { openShare } from './partage.js';
import { liveGain, takeGain, gainText, playGain } from './gain.js';
import { attachPresses, enter, forget, leave, changeTheme } from './gestes.js';
import { attachAvatar } from './portrait.js';
import { setProfile } from './avatar.js';
import { openProfile } from './profil.js';
import { openCloud } from './nuage.js';
import { learn, ofAgents } from './sources.js';
import { markSeen, openWeek, signalWeek, weekKnown, weekName } from './semaine.js';
import { logo } from './logo.js';
import { renderFocusSessions, restartFocus } from './focus.js';
import { ask, justUpdated, later, newsLink, seenUpdate } from './maj.js';
import { inApp, mac, needsConsent, openConsent } from './mac.js';
import { followPromethee, footLine, linked, wanted } from './liaison.js';
import { withLogo } from './flamme.js';
import { dayData, renderPromethee, restartPromethee } from './promethee.js';
import { topo } from './topo.js';
import { renderOverview, renderSessions, renderCoverage, renderSettings, renderVerdict, settingsGroup, settingsGroups, openGroup, showSetting, covered, coverageCounts, quotaTile, tile } from './views.js';
import { adviceTile } from './conseil.js';
import { history, renderRecords, restartRecords, unread } from './records.js';

if (navigator.userAgent.includes('MaxxedApp')) document.documentElement.dataset.app = '';

const ctx = { settings: null, pricing: null, coverage: null, status: null, updates: null, agents: [], firstEvent: null, firstDay: null, limits: [], conseil: null, modelLabels: {}, sourceLabels: {}, rescan, goto, welcome, share, onSettings, onImported, onInvite: () => renderTabs(), onGroup: () => renderRubrics(), sources: () => Object.keys(ctx.sourceLabels), onUpdates: (u) => { ctx.updates = u; renderFoot(); }, projects: () => data?.main.filters.projects.map((p) => p.key) ?? [], onGroups: () => load({ fresh: true }) };
const HISTORY_DAYS = 7 * 52;
const known = ({ firstEvent, firstDay }) => { ctx.firstEvent = firstEvent; ctx.firstDay = firstDay; };
let loading = null, run = 0, sessionsView = null, shownView = null, booted = false, welcoming = false, data = null, anchored = null, counting = true, said = null;

/* Écran entier : chargement, premier scan, vide, erreur */
let fullKind = null, climb = null;
function full(kind, ...content) {
  $('cadre').hidden = true; $('plein').hidden = false;
  if (fullKind !== kind) { fullKind = kind; $('plein').dataset.type = kind; fill($('plein'), content.map((c) => (typeof c === 'function' ? c() : c))); return true; }
  return false;
}
function showApp() {
  const first = $('cadre').hidden;
  fullKind = null; climb = null; $('plein').hidden = true; $('plein').replaceChildren(); $('cadre').hidden = false;
  if (first) enter($('cadre'), [...document.querySelector('.reponse').children, document.querySelector('.barre')]);
}

function firstScan(s) {
  const pct = f.pct(s.progress ?? 0).replace(/<\s?1/, '0');
  full('ascension', () => {
    climb = { ...topo(), value: h('p', { class: 'ascension-valeur' }), bar: h('div', { class: 'cache-visuel', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Première analyse' }) };
    return h('div', { class: 'ascension' }, h('div', { class: 'plaque' }, climb.svg, climb.bar), h('div', { class: 'ascension-texte' }, climb.value, h('div', null, h('h1', null, 'Première lecture des journaux'), h('p', null, `Tout l’historique ${ofAgents(ctx.agents)} est lu sur ce Mac, sans rien envoyer. Compte quelques minutes, les suivantes seront rapides.`))));
  });
  climb.value.textContent = pct; climb.bar.setAttribute('aria-valuenow', Math.round((s.progress ?? 0) * 100)); climb.update(s.progress ?? 0);
}
const message = (kind, title, text, ...actions) => full(kind + title + text, h('div', { class: 'halte' }, h('h1', null, title), h('p', null, text), h('div', { class: 'actions' }, actions)));
const button = (label, onclick, solid) => h('button', { type: 'button', class: 'pilule' + (solid ? ' pleine' : ''), onclick }, label);

/* Cadre permanent */
function renderStatus() {
  const s = ctx.status, host = $('etat');
  if (!s) return;
  host.dataset.etat = offline || s.error ? 'erreur' : s.scanning ? 'analyse' : 'ajour';
  if (said && Date.now() > said.until) said = null;
  const text = offline ? 'Service injoignable' : said && !s.scanning ? said.text : s.scanning ? `Analyse en cours, ${f.pct(s.progress ?? 0)}` : s.error ? 'Dernière analyse incomplète' : s.lastScan ? `À jour, ${f.iso(new Date(s.lastScan)) === f.iso(new Date()) ? f.clock(s.lastScan) : f.stamp(s.lastScan)}` : 'Pas encore analysé';
  if (host.textContent !== text) host.textContent = text;
  $('relancer').disabled = !!s.scanning;
}

function renderPeriod() {
  const host = $('periode'), r = range(ctx.firstDay), today = f.iso(new Date());
  const idx = PERIODS.findIndex(([k]) => k === state.periode);
  let track = host.querySelector('.segment');
  if (!track) {
    track = h('div', { class: 'segment glisse', role: 'group', 'aria-label': 'Période', vars: { '--n': PERIODS.length } }, PERIODS.map(([k, label, name]) => h('button', { type: 'button', 'data-k': k, 'aria-label': name, onclick: () => { const c = range(ctx.firstDay); set(k === 'dates' ? { periode: k, du: c.from, au: c.to } : { periode: k }); } }, label)));
    host.append(track, h('div', { class: 'dates' }));
  }
  track.style.setProperty('--i', idx);
  for (const b of track.children) b.setAttribute('aria-pressed', String(b.dataset.k === state.periode));
  const dates = host.querySelector('.dates');
  if (state.periode === 'dates') {
    if (!dates.querySelector('input')) {
      const field = (key, label) => h('input', { type: 'date', class: 'champ', name: key, 'aria-label': label, min: FIRST_DAY, onchange: (e) => { if (isDay(e.target.value)) set({ [key]: e.target.value }); }, onblur: (e) => { if (state[key]) e.target.value = state[key]; } });
      fill(dates, h('span', null, 'du'), field('du', 'Date de début'), h('span', null, 'au'), field('au', 'Date de fin'));
    }
    for (const i of dates.querySelectorAll('input')) { i.max = today; if (document.activeElement !== i) i.value = state[i.name]; } // la page peut rester ouverte après minuit
  } else fill(dates, h('span', null, r.from === r.to ? f.dayFull(r.from) : `${f.dayYear(r.from)} au ${f.dayYear(r.to)}`));
}

/** L'onglet Promethee n'a pas de place chez qui a répondu « Ne plus proposer ». */
const tabs = () => VIEWS.filter(([k]) => !HOME[k] && (k !== 'promethee' || state.vue === k || wanted(ctx))), home = () => HOME[state.vue] ?? state.vue;
function renderTabs() {
  const host = $('onglets'), list = tabs();
  if (host.children.length !== list.length) {
    const held = document.activeElement?.dataset.k;
    fill(host, list.map(([k, label]) => h('button', { type: 'button', role: 'tab', 'data-k': k, id: 'onglet-' + k, 'aria-controls': 'vue', onclick: () => goto(k) }, k === 'promethee' ? h('span', { class: 'avec-logo' }, withLogo(label)) : label)));
    if (held) $('onglet-' + held)?.focus({ preventScroll: true });
  }
  for (const b of host.children) { const on = b.dataset.k === home(); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
  renderRubrics();
  tellRecords();
  slide();
}
/** Les rubriques d'un onglet : [clé, nom, ce que dit la bulle, ce que fait un clic]. */
function rubrics() {
  if (home() === 'analyse') return [['analyse', 'Tendances', null, () => goto('analyse')], ['records', 'Records', null, () => goto('records')]];
  if (home() === 'reglages') return settingsGroups().map(([k, label, tell]) => [k, label, tell, () => { openGroup(k); goto('reglages'); }]).toSpliced(3, 0, ['couverture', 'Sources', null, () => goto('couverture')]);
  return [];
}
const rubric = () => (state.vue === 'reglages' ? settingsGroup() : state.vue);
function renderRubrics() {
  const host = $('rubriques'), list = rubrics(), of = list.length ? home() : '', on = rubric();
  if (host.dataset.de !== of) {
    host.dataset.de = of; host.setAttribute('aria-label', of === 'reglages' ? 'Réglages' : 'Analyse');
    fill(host, list.map(([k, label, tell, open]) => h('button', { type: 'button', role: 'tab', id: 'rubrique-' + k, 'data-k': k, 'aria-controls': 'vue', onclick: () => { hideTip(); if (k !== rubric()) open(); }, ...(tell && telling(() => [h('span', null, tell())], true)) }, label)));
  }
  for (const b of host.children) { const is = b.dataset.k === on; b.setAttribute('aria-selected', String(is)); b.tabIndex = is ? 0 : -1; }
  showRubric();
  $('vue').setAttribute('aria-labelledby', of ? 'rubrique-' + on : 'onglet-' + state.vue);
}
/** Sur un petit écran, la rangée défile : la rubrique choisie reste visible. */
function showRubric() { const host = $('rubriques'), on = host.querySelector('[aria-selected="true"]'); if (on && host.scrollWidth > host.clientWidth) host.scrollTo({ left: on.offsetLeft - (host.clientWidth - on.offsetWidth) / 2 }); }
new ResizeObserver(showRubric).observe($('rubriques'));
$('rubriques').addEventListener('keydown', (e) => {
  const list = [...$('rubriques').children], n = list.length, i = list.findIndex((b) => b.dataset.k === rubric()), to = { ArrowLeft: (i - 1 + n) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault(); list[to].click(); list[to].focus();
});
/** Un palier atteint depuis la dernière visite : un point citron sur l'onglet Analyse et sa rubrique Records, jusqu'à ce qu'il soit vu. */
function tellRecords() {
  const n = state.vue === 'records' ? 0 : unread(), more = n > 0 && f.plural(n, 'nouveau palier', 'nouveaux paliers');
  for (const [el, label] of [[$('onglet-analyse'), `Analyse, ${more}`], [$('rubrique-records'), `Records, ${more}`]]) {
    el?.toggleAttribute('data-neuf', n > 0);
    if (n) el?.setAttribute('aria-label', label); else el?.removeAttribute('aria-label');
  }
}
/** Les onglets ont chacun leur largeur : le curseur prend celle de l'onglet choisi. */
function slide() {
  const host = $('onglets'), on = host.querySelector('[aria-selected="true"]');
  if (!on?.offsetWidth) return;
  host.style.setProperty('--gauche', `${on.offsetLeft}px`); host.style.setProperty('--large', `${on.offsetWidth}px`);
  if (!('pret' in host.dataset)) requestAnimationFrame(() => { host.dataset.pret = ''; }); // posé d'un coup à l'ouverture, il glisse ensuite
  if (host.scrollWidth > host.clientWidth) host.scrollTo({ left: on.offsetLeft - (host.clientWidth - on.offsetWidth) / 2 });
}
$('onglets').addEventListener('keydown', (e) => {
  const list = tabs(), i = list.findIndex(([k]) => k === home()), n = { ArrowLeft: (i - 1 + list.length) % list.length, ArrowRight: (i + 1) % list.length, Home: 0, End: list.length - 1 }[e.key];
  if (n === undefined) return;
  e.preventDefault();
  goto(list[n][0]); $('onglet-' + list[n][0]).focus();
});
new ResizeObserver(slide).observe($('onglets'));

function renderFilters() {
  const chips = [['source', ctx.sourceLabels[state.source]], ['projet', f.project(state.projet)], ['modele', ctx.modelLabels[state.modele]]].filter(([k]) => state[k]);
  fill($('filtres'), chips.map(([k, label]) => h('button', { type: 'button', class: 'jeton signal filtre', 'data-fk': 'f' + k, 'aria-label': `Retirer le filtre ${label || state[k]}`, title: label || state[k], onclick: () => set({ [k]: '' }) }, h('span', null, label || state[k]), h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M7 7l10 10M17 7L7 17' })))));
}

const alertError = (e, label = 'Réessayer', action = () => load({ fresh: true })) => fill($('alerte'), e && h('div', { class: 'alerte' }, h('p', null, e), button(label, action)));

/* Données */
const before = ({ from, to }) => { const n = Math.round((f.parseDay(to) - f.parseDay(from)) / 864e5) + 1; return { from: f.addDays(from, -n), to: f.addDays(from, -1) }; };
async function load({ fresh = false } = {}) {
  const me = ++run, r = range(ctx.firstDay), flt = filters();
  if (fresh) api.clearCache();
  renderPeriod(); renderTabs(); renderFilters();
  // La section quittée s'efface pendant que la suivante se charge.
  const away = shownView && shownView !== state.vue ? leave($('vue')) : null;
  if (!away) delete $('vue').dataset.sortie;
  const busy = setTimeout(() => { if (me === run) $('cadre').dataset.charge = ''; }, 140);
  try {
    const today = f.iso(new Date());
    const without = (k) => (flt[k] ? api.overview({ ...r, ...flt, [k]: '' }) : null);
    const [main, base, noProject, noModel, past, top, prior, focus, whole] = await Promise.all([
      api.overview({ ...r, ...flt }), hasFilter() ? api.overview(r) : null, without('project'), without('model'),
      api.overview({ from: f.addDays(today, 1 - HISTORY_DAYS), to: today, ...flt }),
      state.vue === 'apercu' ? api.sessions({ ...r, ...flt, sort: 'cost', limit: 5, offset: 0 }) : null,
      state.vue === 'analyse' && state.periode !== 'tout' ? api.overview({ ...flt, ...before(r) }) : null,
      ['apercu', 'promethee'].includes(state.vue) && linked(ctx.promethee) ? api.focus({ ...r, ...flt }).catch(() => null) : null,
      state.vue === 'records' ? history(ctx) : null,
    ]);
    // Une seule journée : la répartition par heure est demandée pour chaque source.
    const hours = main.range.days === 1 ? await Promise.all(main.bySource.map(async (s) => [s.key, (flt.source ? main : await api.overview({ ...r, ...flt, source: s.key })).heatmap])) : null;
    if (away) await away;
    if (me !== run) return;
    data = { hours, main, base: base ?? main, projects: (noProject ?? main).byProject, models: (noModel ?? main).byModel, past, top, prior, focus, whole };
    for (const m of main.filters.models ?? []) ctx.modelLabels[m.key] = m.label;
    for (const s of main.filters.sources ?? []) ctx.sourceLabels[s.key] = s.label;
    delete $('cadre').dataset.perime;
    alertError(ctx.status?.error ? (/^[\w-]+ ?: /.test(ctx.status.error) ? 'Dernière analyse incomplète. ' : '') + ctx.status.error : null, 'Relancer l’analyse', rescan);
    showApp(); renderFilters(); renderVerdict(data, ctx);
    dotCalendar($('points'), { daily: past.daily.map((d) => { const { 'claude-cloud': c, ...bySource } = d.bySource; return c ? { ...d, bySource, cost: d.cost - c.cost, tokens: d.tokens - c.tokens } : d; }), range: main.range, onPick: (du, au) => set({ periode: 'dates', du, au }) });
    renderView(fresh); tellSelection();
    booted = true;
  } catch (e) {
    if (me !== run) return;
    delete $('vue').dataset.sortie;
    // Les chiffres encore visibles sont ceux de la sélection précédente : ils sont estompés.
    if (booted) { if (e.offline && !offline) { offline = true; renderStatus(); clearTimeout(timer); timer = setTimeout(poll, 5000); } $('cadre').dataset.perime = ''; alertError(`${e.message} Les chiffres affichés ne correspondent pas à la sélection.`.replace(/([^.!?]) (?=Les chiffres|The figures)/, '$1. ')); }
    else message('erreur', 'Impossible de lire les données', e.message, button('Réessayer', boot, true));
  } finally { clearTimeout(busy); if (me === run) delete $('cadre').dataset.charge; }
}

/** Pour un lecteur d'écran : le résultat d'un choix de période ou de filtre, une fois. Les montants qui montent en direct ne sont pas relus. */
let toldFor = null;
function tellSelection() {
  const key = [state.periode, state.du, state.au, state.source, state.projet, state.modele].join('|'), first = toldFor === null;
  if (key === toldFor) return;
  toldFor = key;
  if (!first) $('dit').textContent = `${f.cost(data.main.totals.cost)} au tarif API, ${periodName()}${hasFilter() ? ', avec ce filtre' : ''}.`;
}

function renderView(fresh) {
  const host = $('vue'), changed = shownView !== state.vue;
  hideTip();
  if (changed) { forget(); forgetBands(); restart(); restartFocus(); restartPromethee(); restartRecords(); }
  shownView = state.vue;
  if (changed) renderFoot();
  if (state.vue !== 'sessions') sessionsView = null;
  if (state.vue === 'apercu') renderOverview(host, data, ctx);
  else if (state.vue === 'analyse') renderAnalysis(host, data, ctx);
  else if (state.vue === 'sessions') { if (sessionsView) fresh ? sessionsView.refresh() : sessionsView.sync(); else sessionsView = (state.liste && linked(ctx.promethee) ? renderFocusSessions : renderSessions)(host, ctx); }
  else if (state.vue === 'promethee') renderPromethee(host, data, ctx, changed);
  else if (state.vue === 'records') { renderRecords(host, data.whole, ctx, changed); tellRecords(); }
  else if (state.vue === 'couverture') renderCoverage(host, ctx.coverage, ctx, data.main);
  else if (changed) renderSettings(host, ctx);
  if (changed) { const tiles = [...host.querySelectorAll('.tuile:not([hidden])')]; enter(host, tiles.length ? tiles : [...host.children]); }
  if (anchored) { reach(anchored); anchored = null; }
}

// L'inventaire des sources n'est utile qu'au pied de page et à la Couverture : rien ne l'attend.
async function loadCoverage() {
  const [cov, limits, updates, agents, advice] = await Promise.all([api.coverage().catch(() => null), api.limits().catch(() => null), api.updates().catch(() => null), api.agents().catch(() => null), api.conseil().catch(() => null)]);
  if (agents) learn(ctx.agents = agents);
  if (updates) { ctx.updates = updates; fresh ||= justUpdated(updates.version); }
  const first = cov && !ctx.coverage;
  if (cov) ctx.coverage = cov;
  week = await weekKnown(ctx.status?.version);
  signalLast();
  if (state.vue !== 'records') await history(ctx).catch(() => null);
  tellRecords();
  if (limits && (first || JSON.stringify(limits) !== JSON.stringify(ctx.limits))) { ctx.limits = limits; drawQuotas(); }
  if (advice) takeAdvice(advice);
  renderFoot();
  if (!cov) return;
  if (booted && state.vue === 'couverture' && shownView === 'couverture') renderCoverage($('vue'), cov, ctx, data?.main);
}
function drawQuotas() {
  if (!booted || shownView !== 'apercu') return;
  const old = $('vue').querySelector('.tuile:has(.quotas)'), next = quotaTile(ctx);
  if (old) next ? old.replaceWith(next) : old.remove(); else if (next) $('vue').querySelector('.tuile')?.after(next);
}
const takeAdvice = (a) => { if (JSON.stringify(a) !== JSON.stringify(ctx.conseil)) { ctx.conseil = a; drawAdvice(); } };
const askAdvice = () => api.conseil().then(takeAdvice, () => {});
/** Le conseil suit la tuile des quotas ; sans elle, celle des jours. */
function drawAdvice() {
  if (!booted || shownView !== 'apercu') return;
  const host = $('vue'), old = host.querySelector('.tuile:has(.conseils)'), next = adviceTile(ctx, tile);
  if (old) next ? old.replaceWith(next) : old.remove(); else if (next) (host.querySelector('.tuile:has(.quotas)') ?? host.querySelector('#focus') ?? host.querySelector('.tuile'))?.after(next);
}
// La version installée, toujours là en bas de la colonne : un clic vérifie sur place.
let fresh = false, looking = null, week = null;
async function lookNow() {
  if (looking === 'vérification') return;
  const say = (text) => { looking = text; renderFoot(); };
  say('vérification');
  try { ctx.updates = await api.checkUpdates(); say(ctx.updates.newer ? null : ctx.updates.error ? 'GitHub ne répond pas' : 'à jour'); } catch { say('impossible de vérifier'); }
  setTimeout(() => { if (looking !== 'vérification') say(null); }, 6000);
}
window.verifieMaj = () => { if (booted && !welcoming) { goto('reglages', 'maj'); ask('verifier'); } }; // menu Maxxed de l'app Mac
const showLast = () => { hideTip(); openWeek(ctx).then(() => signalLast() || renderFoot()).catch((e) => alertError(e.message)); };
let waits = false;
/** Le bilan qui attend a sa carte ; l'entrée du pied revient quand il est vu. */
function signalLast() { const was = waits; waits = signalWeek(ctx, week, $('signal'), showLast, signalLast); if (was !== waits) renderFoot(); return waits; }
const seven = () => h('svg', { class: 'sept', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M4 19v-5M9.3 19V9M14.6 19V5M20 19v-8' }));
const bug = () => h('svg', { class: 'insecte', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M8 11.5a4 4 0 0 1 8 0v4a4 4 0 0 1-8 0zM9.4 8a2.7 2.7 0 0 1 5.2 0M12 11v8M8 13.5H4M16 13.5h4M8.4 10L5.5 7.8M15.6 10l2.9-2.2M8.6 17.3l-2.8 2.4M15.4 17.3l2.8 2.4' }));
function renderFoot() {
  const u = ctx.updates, line = (label, value, onclick, cls = '') => h('button', { type: 'button', class: 'lien-pied' + cls, onclick }, h('span', null, label), h('span', null, value));
  if ($('pied').contains(document.activeElement) || $('pied').matches(':hover')) hideTip();
  const cov = ctx.coverage && covered(ctx), read = cov && cov.filter((c) => c.status !== 'uncovered').length;
  fill($('pied'), u?.newer && line(`Maxxed ${u.latest} est sorti`, inApp ? 'Installer' : 'Mettre à jour', toInstall, ' neuf'), h('div', { class: 'brefs' },
    !u?.newer && u?.repo && brief(looking ?? u.version, `Maxxed ${u.version}`, looking ?? 'Vérifier les mises à jour', lookNow),
    cov && brief(f.plural(read, 'source'), 'Sources', coverageCounts(cov), () => goto('couverture')), week && !waits && brief([seven(), 'semaine'], 'Le bilan de ta semaine', weekName(week), showLast), footLine(ctx),
    brief(bug(), 'Un problème, une idée ?', 'L’écrire à l’auteur de Maxxed', () => import('./signaler.js').then((m) => { hideTip(); m.openReport(); }, () => {}))));
  // Une nouvelle version, ou celle qui vient d'arriver, se dit une fois en haut de la page.
  const news = (text, ...actions) => h('div', { class: 'bandeau' }, h('p', null, text), actions), quiet = (label, onclick) => h('button', { type: 'button', class: 'pilule nue', onclick: () => { onclick(); renderFoot(); } }, label);
  const dismiss = () => { ctx.missed = ''; mac('vu').catch(() => {}); };
  fill($('annonce'), ctx.missed && state.vue !== 'reglages' ? news(`La mise à jour n’est pas passée. ${ctx.missed}`, needsConsent(ctx.missed) && h('button', { type: 'button', class: 'pilule', onclick: openConsent }, 'Ouvrir les réglages du Mac'), u?.newer && h('button', { type: 'button', class: 'pilule pleine', onclick: () => { ctx.missed = ''; toInstall(); } }, 'Réessayer'), quiet('Fermer', dismiss)) : u?.newer && state.vue !== 'reglages' && !later(u.latest) ? news(`Maxxed ${u.latest} est sorti.`, h('button', { type: 'button', class: 'pilule pleine', onclick: toInstall }, inApp ? 'Installer' : 'Mettre à jour'), quiet('Plus tard', () => later(u.latest, true)))
    : fresh && news(`Maxxed ${u.version} est installé.`, newsLink(), quiet('Fermer', () => { seenUpdate(u.version); fresh = false; })));
}
const toInstall = () => { goto('reglages', 'maj'); ask('installer'); };

function reach(anchor) {
  const target = $(anchor);
  if (!target) return;
  if (state.vue === 'reglages') showSetting(anchor);
  const top = () => $(anchor)?.scrollIntoView({ block: 'start' });
  top(); (target.querySelector('[data-vise]') ?? target.querySelector('textarea, input, button'))?.focus({ preventScroll: true });
  // Ce qui se remplit encore au-dessus ne doit pas pousser la tuile hors de l'écran ; dès que la personne bouge, on la laisse faire.
  const watch = new ResizeObserver(top), hands = ['wheel', 'pointerdown', 'touchstart', 'keydown'], stop = () => { watch.disconnect(); for (const t of hands) removeEventListener(t, stop, true); };
  watch.observe($('vue')); for (const t of hands) addEventListener(t, stop, true);
  setTimeout(stop, 2500);
}
function goto(vue, anchor) {
  $('fiche').close(); // ⌘, ou le menu Maxxed, une fenêtre ouverte par-dessus la page
  const barTop = $('contenu').offsetTop;
  if (state.vue !== vue) { anchored = anchor ?? null; set({ vue }); } else if (anchor) return reach(anchor);
  if (scrollY > barTop) scrollTo({ top: barTop });
}

function onSettings(saved, what) {
  ctx.settings = saved; f.setCurrency(saved);
  $('abos').replaceChildren();
  if (what === 'devise') shownView = null;
  load({ fresh: true });
  askAdvice();
}
async function onImported() { ctx.status = await api.status().catch(() => ctx.status); refreshAfterScan(); }

/* Analyse : suivi discret, puis rechargement sur place */
let timer, seenScan = null, offline = false;
async function poll() {
  clearTimeout(timer);
  if (welcoming) return;
  let next = watched() ? 4000 : 15000;
  try {
    const s = await api.status(), was = ctx.status;
    if (welcoming) return;
    ctx.status = s;
    if (s.scanning) next = 900;
    if (!booted) { if (await gate()) next = 900; }
    else {
      const back = offline; offline = false;
      renderStatus();
      if (back) await load({ fresh: true });
      else if ((was?.scanning && !s.scanning) || (s.lastScan && s.lastScan !== seenScan && !s.scanning)) { await refreshAfterScan(); if (counting) { const asked = counting === 'demande'; counting = false; await count(asked); } else await live(); }
    }
    if (!s.scanning) seenScan = s.lastScan;
    if (booted) signalLast();
  } catch (e) { if (booted) { offline = true; renderStatus(); alertError(e.message); next = 5000; } else { message('erreur', 'Le service ne répond pas', e.message, button('Réessayer', boot, true)); next = 5000; } }
  timer = setTimeout(poll, next);
}
// Après une actualisation demandée, ou à l'ouverture : ce qui s'est ajouté depuis la fois d'avant.
async function count(asked) {
  const g = await takeGain(api.total).catch(() => null);
  if (!g || (!asked && g.cost < 0.01)) return;
  announce(g);
}
function announce(g) {
  said = { text: gainText(g), until: Date.now() + 6000 };
  renderStatus(); setTimeout(renderStatus, 6100);
  playGain(document.querySelector('.valeur .mot-valeur'), g);
}
// Page à l'écran : chaque dollar qui tombe s'ajoute sous les yeux.
async function live() {
  if (!watched()) return;
  const g = await liveGain(api.total).catch(() => null);
  if (g) announce(g);
}
let drawn = null;
async function refreshAfterScan() {
  // Une bulle ouverte est en train d'être lue : le redessin attend la lecture suivante.
  if (booted && document.querySelector('.bulle:not([hidden])')) return;
  loadCoverage();
  const today = f.iso(new Date());
  // Rien de neuf dans la base et toujours le même jour : la page reste telle quelle.
  if (ctx.status.version && drawn === ctx.status.version + today) return;
  known(ctx.status);
  await load({ fresh: true });
  drawn = ctx.status.version + today;
}
function drawProfile() { setProfile(ctx.settings.profile); drawAvatar(ctx.settings.profile); }
async function rescan() {
  try { await api.rescan(); counting = 'demande'; said = null; ctx.status = { ...ctx.status, scanning: true, progress: 0, error: null }; if (booted) renderStatus(); poll(); }
  catch (e) { if (booted) alertError(e.message); else message('erreur', 'L’analyse n’a pas démarré', e.message, button('Réessayer', rescan, true)); }
}

// Avant le premier affichage : renvoie true tant qu'il faut attendre l'analyse.
async function gate() {
  const s = ctx.status;
  if (s.scanning && !s.lastScan) { firstScan(s); return true; }
  if (s.error && !s.lastScan) { message('erreur', 'L’analyse s’est arrêtée', s.error, button('Relancer l’analyse', rescan, true)); return false; }
  if (!s.lastScan) { message('vide', 'Rien n’a encore été lu', 'Maxxed lit les journaux que tes agents de code gardent sur ce Mac pour chiffrer ton usage.', button('Lancer l’analyse', rescan, true)); return false; }
  known(s);
  if (!ctx.firstEvent && !s.cloud) {
    message('sans-journal', 'Aucun usage trouvé sur ce Mac', 'Aucun journal d’agent de code n’a été trouvé. Sers-toi de l’un d’eux, puis relance l’analyse.', button('Relancer l’analyse', rescan, true),
      button('Voir les agents suivis', () => welcome(true)), button('Ajouter des projets Claude du cloud', () => openCloud({ onImported() {}, onSee: boot, seeLabel: 'Ouvrir Maxxed' })));
    return false;
  }
  // Seulement des projets du cloud, sans dates : « Tout » est la seule période qui les montre.
  if (!ctx.firstEvent && !new URLSearchParams(location.search).has('periode')) state.periode = 'tout';
  loadCoverage(); renderStatus();
  await load();
  if (!s.scanning && booted) { counting = false; count(false); }
  return false;
}

// Premier lancement, ou visite rouverte depuis les réglages. Pendant ce temps, la page derrière ne se redessine pas.
async function welcome(again) {
  if (welcoming) return;
  welcoming = true; clearTimeout(timer); hideTip();
  try {
    const { openWelcome } = await import('./accueil.js');
    fullKind = null; full('accueil');
    openWelcome({ ctx, host: $('plein'), again, onDone() {
      if (!again) markSeen(ctx); // l'accueil vient de montrer le multiple : le premier bilan attend lundi
      welcoming = false; fullKind = null; shownView = null;
      f.setCurrency(ctx.settings); api.clearCache();
      set({ vue: 'apercu', source: '', projet: '', modele: '', q: '' }, { replace: true });
      if (!booted) boot(); else { known(ctx.status); loadCoverage(); timer = setTimeout(poll, 900); }
    } });
  } catch (e) { welcoming = false; message('erreur', 'L’accueil ne s’ouvre pas', e.message, button('Réessayer', () => location.reload(), true)); }
}

async function boot() {
  clearTimeout(timer);
  const wait = setTimeout(() => full('attente', h('div', { class: 'attente' }, logo('anime'), h('p', null, 'Ouverture de la base'))), 200);
  try {
    [ctx.settings, ctx.pricing, ctx.status, ctx.limits, ctx.promethee, ctx.agents, ctx.updates, ctx.missed] = await Promise.all([api.settings(), api.pricing(), api.status(), api.limits().catch(() => []), api.promethee().catch(() => null), api.agents().catch(() => []), api.updates().catch(() => null), mac().then((m) => m?.echec ?? '', () => '')]);
    if (ctx.updates) fresh ||= justUpdated(ctx.updates.version);
    learn(ctx.agents); drawProfile();
    followPromethee(ctx, () => booted && !welcoming && load({ fresh: true }), () => { if (booted) { renderFoot(); renderTabs(); } });
    f.setCurrency(ctx.settings);
    if (!ctx.status.scanning) seenScan = ctx.status.lastScan;
    clearTimeout(wait);
    if (!ctx.settings.welcomed || new URLSearchParams(location.search).has('accueil')) return void welcome(ctx.settings.welcomed);
    const waiting = await gate();
    timer = setTimeout(poll, waiting || ctx.status.scanning ? 900 : 15000);
    if (location.hash === '#partager') { history.replaceState(null, '', location.pathname + location.search); shareDay(); }
  } catch (e) {
    clearTimeout(wait);
    message('erreur', 'Impossible d’ouvrir Maxxed', e.message, button('Réessayer', () => { fullKind = null; boot(); }, true));
  }
}

$('relancer').addEventListener('click', rescan);
const drawAnon = () => { const on = anon.isOn(); $('anonyme').setAttribute('aria-pressed', String(on)); $('anonyme').title = on ? 'Afficher les vrais noms' : 'Masquer les noms de projets'; };
$('anonyme').addEventListener('click', () => {
  const on = !anon.isOn(), projet = on ? anon.alias(state.projet) : anon.real(state.projet);
  anon.setOn(on); drawAnon(); api.clearCache(); shownView = sessionsView = null; hideTip();
  $('vue').replaceChildren();
  set({ projet, q: '' }, { replace: true });
});
/** Ouvre le partage. design : celui à montrer d'abord ; jour : une seule journée, palier : un record, quelle que soit la période affichée. */
async function share({ design = null, jour = null, palier = null } = {}) {
  if (!data) return;
  if (palier) { const { main } = await history(ctx); return void openShare({ main, base: main, palier, design: `palier-${palier.famille}` }); }
  if (jour) return void openShare({ ...await dayData(jour), design });
  // Le focus n'est chargé que dans l'aperçu et l'onglet Promethee : ailleurs, il est demandé ici.
  const focus = data.focus ?? (linked(ctx.promethee) ? await api.focus({ ...range(ctx.firstDay), ...filters() }).catch(() => null) : null);
  openShare({ ...data, focus, design });
}
$('partager').addEventListener('click', () => { const last = state.vue === 'records' && data?.whole?.R.latest; share(last ? { palier: { famille: last.family, niveau: last.level } } : { design: state.vue === 'promethee' ? 'focus' : null }); });
const drawTheme = () => { const label = window.theme.dark ? 'Passer en mode clair' : 'Passer en mode sombre'; $('theme').setAttribute('aria-label', label); $('theme').title = label; };
$('theme').addEventListener('click', () => changeTheme(window.theme.dark ? 'clair' : 'sombre'));
addEventListener('theme', drawTheme);
drawTheme();
drawAnon();
const drawAvatar = attachAvatar($('portrait'));
$('portrait').addEventListener('click', () => openProfile(ctx));
addEventListener('profil', drawProfile);
attachPresses();
document.addEventListener('visibilitychange', () => { if (!document.hidden && booted) { $('signal').rejoue?.(); poll(); } });
/** « Partager ma journée », depuis le widget. */
async function shareDay() {
  if (!booted || welcoming) return;
  set({ vue: 'apercu', periode: 'jour', source: '', projet: '', modele: '' });
  await loading; $('partager').click();
}
window.partageJour = shareDay;
window.revient = () => { if (booted) { $('signal').rejoue?.(); poll(); } }; // appelé par l'app Mac quand la fenêtre redevient visible
// Un fichier lâché hors de la zone d'import ne doit pas remplacer la page.
for (const type of ['dragover', 'drop']) addEventListener(type, (e) => e.preventDefault());
// En une seule colonne, le détail commence plus bas que l'écran : l'annonce passe tout en haut.
const single = matchMedia('(max-width: 1080px)'), placeNews = () => (single.matches ? $('cadre').prepend($('annonce')) : $('alerte').before($('annonce')));
single.addEventListener('change', placeNews); placeNews();
// La barre du haut passe sur deux lignes dans une petite fenêtre : un saut vers une tuile s'arrête toujours juste dessous.
new ResizeObserver(([e]) => document.documentElement.style.setProperty('--barre', `${Math.round(e.target.offsetHeight)}px`)).observe(document.querySelector('.barre'));
// La colonne de gauche : le calendrier prend la place libre, et le bas s'estompe tant qu'il reste à lire.
const side = document.querySelector('.reponse'), more = () => side.toggleAttribute('data-suite', getComputedStyle(side).position === 'sticky' && side.scrollHeight - side.clientHeight - side.scrollTop > 12);
const fit = new ResizeObserver(() => { document.querySelector('.points-plan')?.refit?.(); more(); });
for (const el of [side, $('periode'), $('verdict'), $('abos'), $('points'), $('signal'), $('pied')]) fit.observe(el);
side.addEventListener('scroll', more, { passive: true });
// Échap ferme une bulle sans bouger la souris.
addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });
readUrl();
onChange((before) => {
  if (!booted || welcoming) return;
  if (before.liste !== state.liste) sessionsView = null;
  const silent = ['q', 'tri'].some((k) => before[k] !== state[k]) && Object.keys(state).every((k) => k === 'q' || k === 'tri' || before[k] === state[k]);
  if (silent) { if (state.vue === 'sessions' && document.activeElement?.type !== 'search' && document.activeElement?.name !== 'tri') sessionsView?.sync(); return; }
  loading = load();
});
boot();
