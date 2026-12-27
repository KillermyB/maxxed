// Prométhée, facultatif : ce que coûte une heure de focus, le coût de chaque session, et la liaison dans les réglages.
import { h, fill, link, safeUrl, onWidth, showTip, hideTip, watched, $ } from './dom.js';
import { climb, letters } from './gestes.js';
import * as f from './format.js';
import * as api from './api.js';
import { state, set, range, filters, hasFilter, periodName } from './state.js';
import { bins, cell, niceStep } from './charts.js';
import { sourceClass } from './sources.js';
import { caption, tile, empty } from './views.js';

const FEW = 300; // sous cinq minutes de focus, un coût par heure ne veut rien dire
const hours = (s) => (s < 172800 ? f.duration(s * 1000).replace(/\u00a000$/, '') : `${f.int(s / 3600)}\u00a0h`);
const hourly = (usd) => (usd > 0 && f.fromUsd(usd) < 0.01 ? f.cost(usd) : f.axisCost(usd));
const perHour = (usd) => hourly(usd) + '/h';
const button = (label, onclick, cls = '', props) => h('button', { type: 'button', class: 'pilule' + cls, onclick, ...props }, label);

/** Reliée, ou expirée avec des sessions déjà lues : elles restent affichées. */
export const linked = (p) => !!p && (p.status === 'on' || p.sessions > 0);
const reading = (p) => p.status === 'on' && !p.lastSync && !p.error;

/* Aperçu */

const UNITS = [5, 10, 15, 30, 60, 120, 300, 600, 1200, 3000, 6000].map((m) => m * 60);
const total = (days) => {
  const t = { seconds: 0, cost: 0, dayCost: 0 };
  for (const d of days) for (const k in t) t[k] += d[k];
  return { ...t, perHour: t.seconds >= FEW ? t.cost / (t.seconds / 3600) : null };
};

let drawn = '', rise = null;
/** La section est quittée : les colonnes remonteront de zéro au retour. */
export function restartFocus() { rise?.run.stop(); rise = null; drawn = ''; }

/** Deux étages sur les mêmes jours : le coût d'une heure en haut, les heures de focus en bas, une case par tranche de temps. */
function plot(host, daily, mean, onPick) {
  const signature = daily[0].date + daily.at(-1).date;
  if (signature !== drawn) { host.dataset.entree = ''; drawn = signature; }
  onWidth(host, (W) => {
    const x0 = Math.max(56, mean == null ? 0 : hourly(mean).length * 6.7 + 8), groups = bins(daily, Math.floor((W - x0) / 8.5)), data = groups.map((b) => ({ from: b.from, to: b.to, ...total(daily.filter((d) => d.date >= b.from && d.date <= b.to)) }));
    const slot = (W - x0) / data.length, bw = Math.min(30, slot - Math.max(1.6, Math.min(7, slot * 0.26))), mid = (i) => x0 + slot * (i + 0.5);
    const rates = data.map((b) => b.perHour ?? 0), priced = rates.some((v) => v > 0), told = slot >= 58, rows = 12, pitch = 8, ch = pitch - 2.2, r = Math.min(2, ch / 2, bw / 3);
    const top = told ? 50 : 34, base = top + 110, ceil = (priced ? base + 40 : 26) + (told ? 14 : 0), floor = ceil + rows * pitch, H = floor + 28;

    // Sans un seul token en face du focus, l’étage du coût disparaît.
    const rate = f.fromUsd(1), step = niceStep((Math.max(...rates, mean ?? 0) * rate || 1) / 2.5) / rate, max = Math.max(step * 2, Math.max(...rates) * 1.04);
    const y = (v) => base - (v / max) * (base - top), dot = Math.max(2, Math.min(4.5, slot * 0.28));
    const marks = [];
    if (priced) for (let v = 0; v <= max; v += step) if (mean == null || Math.abs(y(v) - y(mean)) > 14) marks.push(h('text', { class: 'gradue', x: 0, y: y(v) + 4 }, f.axisCost(v)));

    const most = Math.max(...data.map((b) => b.seconds)), unit = UNITS.find((u) => most / u <= rows) ?? Math.ceil(most / rows / 3600) * 3600;
    const goal = data.map((b) => (b.seconds ? Math.max(1, Math.round(b.seconds / unit)) : 0)), paths = data.map(() => h('path', { class: 'temps' }));
    const paint = (i, level) => { let d = ''; for (let n = 0; n < Math.min(rows, level); n++) d += cell(mid(i) - bw / 2, floor - (n + 1) * pitch + 1.1, bw, ch, r); paths[i].setAttribute('d', d); };
    const prior = rise?.run.levels(), same = rise?.host === host;
    rise?.run.stop();
    rise = { host, run: climb({ from: same ? goal : prior ? goal.map((_, i) => prior[Math.floor(((i + 0.5) / goal.length) * prior.length)] ?? 0) : goal.map(() => 0), to: goal, stagger: prior ? 140 : 300, paint }) };

    const columns = data.map((b, i) => h('g', { class: 'colonne' },
      priced && b.perHour != null && h('g', { class: 'taux-heure' }, h('line', { x1: mid(i), x2: mid(i), y1: base, y2: y(b.perHour) }), h('circle', { cx: mid(i), cy: y(b.perHour), r: dot }), told && h('text', { x: mid(i), y: y(b.perHour) - 11, 'text-anchor': 'middle' }, hourly(b.perHour))),
      paths[i], told && b.seconds > 0 && h('text', { class: 'gradue duree', x: mid(i), y: floor - goal[i] * pitch - 6, 'text-anchor': 'middle' }, hours(b.seconds))));
    const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor((W - x0) / 84))));
    const svg = h('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' },
      h('defs', null, h('pattern', { id: 'cases', x: x0, y: floor, width: slot, height: pitch, patternUnits: 'userSpaceOnUse' }, h('rect', { class: 'eteinte', x: (slot - bw) / 2, y: 1.1, width: bw, height: ch, rx: r }))),
      priced && h('text', { class: 'etage', x: x0, y: 11 }, `Coût d’une heure${groups.size === 1 ? '' : groups.size === 7 ? ', par semaine' : `, par tranche de ${groups.size / 7} semaines`}`), h('text', { class: 'etage', x: x0, y: ceil - (told ? 24 : 10) }, `Heures de focus, une case = ${hours(unit)}`),
      priced && h('line', { class: 'sol', x1: x0, x2: W, y1: base, y2: base }), h('rect', { x: x0, y: ceil, width: W - x0, height: floor - ceil, fill: 'url(#cases)' }), columns,
      priced && mean != null && data.length > 2 && h('g', { class: 'moyenne' }, h('line', { x1: x0, x2: W, y1: y(mean), y2: y(mean) }), h('text', { x: 0, y: y(mean) + 4 }, hourly(mean))), marks,
      data.map((b, i) => (data.length - 1 - i) % every ? null : h('text', { class: 'gradue', x: Math.min(W - 22, mid(i)), y: H - 6, 'text-anchor': 'middle' }, daily.length > 200 ? f.monthYear(b.from) : f.dayShort(b.from))));
    fill(host, svg);

    let current = -1;
    const near = (on) => { if (current >= 0) for (let k = -3; k <= 3; k++) columns[current + k]?.classList.toggle(['visee', 'pres', 'proche', 'loin'][Math.abs(k)], on); };
    const pick = (i, px, py) => {
      if (i !== current) { near(false); current = i; host.dataset.lecture = ''; near(true); }
      const box = svg.getBoundingClientRect(), b = data[i], line = (k, v) => h('span', { class: 'bulle-ligne' }, k, h('b', null, v));
      showTip(px ?? box.left + mid(i), py ?? box.top + 70, [
        h('strong', null, b.perHour != null ? perHour(b.perHour) : b.seconds ? hours(b.seconds) : 'Pas de focus'),
        h('span', { class: 'bulle-date' }, b.from === b.to ? f.dayFull(b.from) : `${f.dayShort(b.from)} au ${f.dayYear(b.to)}`),
        b.seconds > 0 && line('Focus', hours(b.seconds)), b.seconds > 0 && line('Tokens pendant ce temps', f.cost(b.cost)),
        h('span', { class: 'bulle-ligne' + (b.seconds ? ' bulle-cumul' : '') }, b.from === b.to ? 'Toute la journée' : 'Toute la période', h('b', null, f.cost(b.dayCost))),
      ].filter(Boolean));
    };
    const leave = () => { near(false); current = -1; delete host.dataset.lecture; hideTip(); };
    const at = (e) => Math.max(0, Math.min(data.length - 1, Math.floor((e.clientX - svg.getBoundingClientRect().left - x0) / slot))), open = (b) => { if (b && data.length > 1) { hideTip(); onPick(b.from, b.to); } };
    host.onpointermove = (e) => pick(at(e), e.clientX, e.clientY);
    host.onpointerleave = host.onblur = leave;
    host.onclick = (e) => open(data[at(e)]);
    host.onkeydown = (e) => {
      const go = { ArrowLeft: Math.max(0, (current < 0 ? data.length : current) - 1), ArrowRight: Math.min(data.length - 1, current + 1), Home: 0, End: data.length - 1 }[e.key];
      if (go !== undefined) { e.preventDefault(); pick(go); } else if (e.key === 'Escape') leave(); else if (e.key === 'Enter') open(data[current]);
    };
  });
}

const table = (daily) => h('div', { class: 'tableau-defile', tabindex: 0, role: 'region', 'aria-label': 'Focus par jour' }, h('table', { class: 'tableau' },
  h('thead', null, h('tr', null, ['Jour', 'Focus', 'Tokens pendant ce temps', 'Par heure', 'Toute la journée'].map((x) => h('th', null, x)))),
  h('tbody', null, daily.toReversed().map((d) => h('tr', null, h('th', { scope: 'row' }, f.dayYear(d.date)), [d.seconds ? hours(d.seconds) : '–', d.seconds ? f.cost(d.cost) : '–', d.perHour != null ? hourly(d.perHour) : '–', f.cost(d.dayCost)].map((x) => h('td', null, x)))))));

/** Une ligne de plus dans la bulle du grand graphique. */
export const focusLine = (focus) => focus && ((b) => {
  if (!b.from) return null;
  const t = total(focus.daily.filter((d) => d.date >= b.from && d.date <= b.to));
  return t.seconds > 0 && h('span', { class: 'bulle-ligne bulle-focus' }, 'Focus', h('b', null, hours(t.seconds) + (t.perHour != null ? `, ${perHour(t.perHour)}` : '')));
});

let arriving = false;
export function focusTile({ focus, main }, ctx) {
  const p = ctx.promethee;
  if (!linked(p)) return null;
  const big = (value, unit, ...text) => h('div', { class: `mot focus-prix${value.includes(',') ? ' decimale' : ''}` }, h('span', { class: 'mot-valeur' }, h('span', null, letters('focus', value), unit && h('small', null, '\u00a0' + unit))), h('span', { class: 'mot-texte' }, text));
  const late = p.status !== 'on' && h('p', { class: 'note' }, `Connexion à Prométhée expirée${p.lastSync ? ` : rien de neuf depuis le ${f.stamp(p.lastSync)}` : ''}. `, h('button', { type: 'button', class: 'lien', onclick: () => ctx.goto('reglages', 'promethee') }, 'Relier de nouveau'));
  if (!focus) return tile('large focus', 'Focus', 'Avec Prométhée', null, h('p', { class: 'phrase' }, 'Tes sessions de focus n’ont pas pu être lues.'));
  const t = focus.totals, one = focus.daily.length === 1;
  if (!t.seconds) {
    return tile('large focus', 'Focus', 'Avec Prométhée', null, h('p', { class: 'focus-rien' }, reading(p) ? 'Première lecture de tes sessions de focus.' : p.lastSync ? `Aucun focus pour ${periodName()}.` : 'Tes sessions de focus n’ont pas encore pu être lues.'),
      h('p', { class: 'phrase' }, reading(p) ? 'Le coût par heure s’affiche ici dès qu’elle est finie.' : !p.lastSync ? p.error : t.dayCost > 0 ? `${f.cost(t.dayCost)} de tokens sont partis sans session de focus.` : 'Aucun token mesuré non plus.'), late);
  }
  const spent = t.tokens > 0 ? `${f.cost(t.cost)} de tokens` : 'aucun token pendant ce temps';
  const head = t.perHour != null
    ? big(hourly(t.perHour).replace(/\u00a0[^\u00a0]+$/, ''), f.symbol(), h('b', null, 'par heure de focus'), h('span', null, `${hours(t.seconds)} de focus, ${spent}`))
    : big(hours(t.seconds), null, h('b', null, `de focus, ${spent}`), h('span', null, 'trop court pour un coût par heure'));
  const body = h('div', { class: 'focus-corps' }), chart = h('div', { class: 'onde', tabindex: 0, role: 'group', 'data-fk': 'focus', 'aria-label': `Coût par heure et heures de focus, jour par jour. Flèches pour parcourir, Entrée pour ouvrir un jour. ${hours(t.seconds)} de focus en tout.` });
  let asTable = false;
  const draw = () => {
    if (one) fill(body, sessionList(focus.sessions.slice(0, 6), clocks));
    else if (asTable) fill(body, table(focus.daily));
    else { fill(body, chart); plot(chart, focus.daily, t.perHour, (du, au) => set({ periode: 'dates', du, au })); }
  };
  const swap = button('Tableau', () => { asTable = !asTable; swap.setAttribute('aria-pressed', String(asTable)); swap.textContent = asTable ? 'Graphique' : 'Tableau'; draw(); }, ' discrete', { 'aria-pressed': 'false' });
  draw();
  return tile('large focus', 'Focus', hasFilter() ? 'Avec ce filtre' : 'Ce que coûte une heure', t.dayCost > 0 && t.cost > 0 && `${f.pct(Math.min(1, t.cost / t.dayCost))} du coût part pendant le focus`,
    h('div', { class: 'onde-tete' }, head, !one && h('div', { class: 'outils' }, swap)), body, late, (!one || focus.sessions.length > 6) && button(hasFilter() ? 'Voir les sessions de focus' : t.sessions > 1 ? `Voir les ${f.int(t.sessions)} sessions de focus` : 'Voir la session de focus', () => { arriving = true; state.liste = 'focus'; ctx.goto('sessions'); }, ' discrete', { 'data-fk': 'focus+' }));
}

/* Sessions */

const taskName = (s) => s.task?.trim() || 'Focus sans titre';
const clocks = (s) => `${f.clock(s.start)} à ${f.clock(s.end)}`, span = (s) => `${f.dayShort(f.iso(new Date(s.start)))}, ${clocks(s)}`;
const rateText = (s) => (!(s.tokens > 0) ? 'aucun token' : s.perHour != null ? perHour(s.perHour) : 'trop court');
function sessionList(items, when = span) {
  return h('ul', { class: 'sessions' }, items.map((s) => h('li', null, h('button', { type: 'button', class: 'session', 'data-fk': 'foc' + s.id, onclick: () => openFocus(s) },
    h('span', { class: 'session-titre' }, h('span', { class: 'surligne' }, taskName(s))), h('b', null, f.cost(s.cost)),
    h('small', { class: 'focus-detail' }, h('span', null, `${when(s)} · ${hours(s.seconds)}`), s.sources.length > 0 && h('span', { class: 'focus-avec' }, h('span', { class: 'sources' }, s.sources.map((x) => h('i', { class: 'pastille ' + sourceClass(x.key) }))), h('span', { class: 'cache-visuel' }, s.sources.map((x) => x.label).join(', ')), h('span', null, s.projects.map((x) => x.label || 'Sans projet').join(', ')))),
    h('small', null, rateText(s))))));
}

function openFocus(s) {
  const d = $('fiche'), row = (k, v) => h('div', null, h('dt', null, k), h('dd', null, v));
  fill(d, h('div', { class: 'fiche-corps' },
    h('button', { type: 'button', class: 'rond', 'aria-label': 'Fermer', onclick: () => d.close() }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))),
    h('p', { class: 'fiche-prix' }, f.cost(s.cost)), h('h2', { id: 'fiche-titre' }, taskName(s)),
    h('dl', null, row('Session de focus', span(s)), row('Focus compté', hours(s.seconds)), row('Coût par heure', s.perHour != null ? hourly(s.perHour) : 'moins de cinq minutes'), row('Tokens', f.tokens(s.tokens))),
    s.sources.length > 0 && h('dl', null, s.sources.map((x) => row([h('i', { class: 'pastille ' + sourceClass(x.key) }), ' ', x.label], f.cost(x.cost)))),
    s.projects.length > 0 && h('dl', null, s.projects.map((x) => row(x.label || 'Sans projet', f.cost(x.cost)))),
    h('p', { class: 'note' }, 'Sans les pauses. Seuls les tokens mesurés sur ce Mac pendant la session comptent.')));
  d.showModal();
}

/** Deux listes sous le même onglet : les fils des agents et les sessions de focus. Le choix n'existe que si Prométhée est relié. */
export const listSwitch = (ctx) => linked(ctx.promethee) && h('div', { class: 'segment', role: 'group', 'aria-label': 'Quelles sessions' }, [['', 'Agents'], ['focus', 'Focus']].map(([k, label]) => h('button', { type: 'button', 'data-fk': 'liste' + k, 'aria-pressed': String(state.liste === k), onclick: () => set({ liste: k }) }, label)));

let run = 0;
export function renderFocusSessions(host, ctx) {
  let shown = 50, last = null;
  const list = h('div', { class: 'sessions-hote', 'aria-live': 'polite' }), count = h('p'), name = h('span');
  const draw = () => {
    // Un projet ou un outil choisi : seules les sessions où il a servi.
    const all = (hasFilter() ? last.sessions.filter((s) => s.tokens > 0) : last.sessions).toSorted(state.tri === 'recent' ? (a, b) => b.start - a.start : (a, b) => b.cost - a.cost || b.start - a.start);
    const cut = last.totals.sessions > last.sessions.length;
    count.textContent = cut ? `les ${f.int(last.sessions.length)} plus ${state.tri === 'cost' ? 'chères' : 'récentes'} sur ${f.int(last.totals.sessions)}` : f.plural(all.length, 'session');
    fill(list, all.length ? sessionList(all.slice(0, shown)) : empty(reading(ctx.promethee) ? 'Première lecture de tes sessions de focus.' : !ctx.promethee.lastSync ? 'Tes sessions de focus n’ont pas encore pu être lues.' : hasFilter() && last.sessions.length ? 'Ce filtre n’a rien coûté pendant tes sessions de focus.' : `Aucune session de focus pour ${periodName()}.`),
      all.length > shown && button(`Afficher plus (${f.int(all.length - shown)} restantes)`, () => { shown += 50; draw(); }, ' discrete', { 'data-fk': 'plus' }));
  };
  const load = async () => {
    const me = ++run;
    list.dataset.charge = ''; name.textContent = ` · ${periodName()}`;
    try { const r = await api.focus({ ...range(ctx.firstEvent), ...filters(), sort: state.tri === 'cost' ? 'cost' : '' }); if (me !== run) return; last = r; draw(); }
    catch (e) { if (me === run) fill(list, empty(e.message, button('Réessayer', load))); }
    finally { if (me === run) delete list.dataset.charge; }
  };
  const sort = h('div', { class: 'segment', role: 'radiogroup', 'aria-label': 'Trier' }, [['cost', 'Coût'], ['recent', 'Récentes']].map(([v, l]) => h('label', null, h('input', { type: 'radio', name: 'tri', value: v, checked: state.tri === v, onchange: () => { set({ tri: v }, { replace: true }); if (last && last.totals.sessions <= last.sessions.length) draw(); else load(); } }), h('span', null, l))));
  fill(host, h('div', { class: 'tuiles' }, h('section', { class: 'tuile large' }, h('div', { class: 'plaque' }, h('div', { class: 'recherche focus-tri' }, listSwitch(ctx), sort), list), h('div', { class: 'legende' }, h('h2', null, 'Sessions de focus', name), count))));
  if (arriving) host.querySelector('[data-fk=listefocus]')?.focus({ preventScroll: true });
  arriving = false;
  load();
  return { refresh: load, sync: () => { sort.querySelector(`[value=${state.tri}]`).checked = true; load(); } };
}

/* Liaison */

let page = null, timer, box = null, known = null, follower = null;
const signature = (p) => p && (reading(p) ? 'lecture' : [linked(p), p.status === 'expire', p.sessions].join());
const waiting = (p) => p && (p.status === 'attente' || reading(p));

/** Suit la liaison tant qu'elle existe ; rien n'est demandé si Prométhée n'est pas relié. onChange : des sessions sont arrivées ou parties. */
export function followPromethee(ctx, onChange) {
  const first = !follower, wake = () => { if (!document.hidden && waiting(ctx.promethee)) look(); };
  follower = { ctx, onChange }; known = signature(ctx.promethee);
  if (first) { document.addEventListener('visibilitychange', wake); addEventListener('focus', wake); }
  plan();
}
function plan() {
  clearTimeout(timer);
  const p = follower?.ctx.promethee;
  if (p && p.status !== 'off') timer = setTimeout(() => (watched() || waiting(p) ? look() : plan()), waiting(p) ? 2000 : 30000);
}
async function look() {
  clearTimeout(timer);
  const { ctx, onChange } = follower;
  try { ctx.promethee = await api.promethee(); } catch { return plan(); }
  if (ctx.promethee.status !== 'attente') page = null;
  if (box?.isConnected) drawLink(ctx);
  // Une bulle ouverte est en train d'être lue : le redessin attend le tour suivant.
  if (signature(ctx.promethee) !== known && !document.querySelector('.bulle:not([hidden])')) { known = signature(ctx.promethee); onChange(); }
  plan();
}

export function prometheeTile(ctx) {
  box = h('section', { class: 'tuile large', id: 'promethee' });
  drawLink(ctx);
  return box;
}

const reads = 'Maxxed lit tes sessions de focus (tâche, horaires, durée) et les garde sur ce Mac. Il n’écrit rien dans Prométhée, sauf un bilan dans ta note du jour si tu l’actives.';
const when = (ms) => (f.iso(new Date(ms)) === f.iso(new Date()) ? `à ${f.clock(ms)}` : `le ${f.stamp(ms)}`);
function drawLink(ctx, trouble = null) {
  const p = ctx.promethee ?? { status: 'off', sessions: 0 }, msg = h('p', { class: 'message', role: 'status' });
  const wrong = trouble ?? (p.status === 'expire' ? null : p.error);
  if (wrong) { msg.dataset.erreur = ''; msg.textContent = wrong; }
  // Chaque action se termine par une relecture de l'état : l'écran ne montre que ce que le service confirme.
  // Le bouton n'est pas désactivé pendant l'attente : il perdrait le focus du clavier.
  let busy = false;
  const act = (fn) => async () => {
    if (busy) return;
    busy = true; box.setAttribute('aria-busy', 'true');
    try { await fn(); await look(); } catch (err) { drawLink(ctx, err.message); }
    busy = false; box.removeAttribute('aria-busy');
    if (box.isConnected && document.activeElement === document.body) box.querySelector('button')?.focus({ preventScroll: true });
  };
  const connect = act(async () => { page = safeUrl((await api.connectPromethee()).url); if (page) window.open(page, '_blank', 'noopener'); });
  const sync = act(() => api.syncPromethee());
  const cut = act(async () => { if (confirm(`Délier Prométhée ? ${p.sessions > 0 ? `Les ${f.int(p.sessions)} sessions gardées sur ce Mac sont effacées. ` : ''}Rien ne change dans Prométhée.`)) await api.unlinkPromethee(); });
  const line = (mark, title, text, ...actions) => h('div', { class: 'liaison' }, h('i', { class: 'temoin ' + mark }), h('div', null, h('b', null, title), h('p', null, text)), h('div', { class: 'actions' }, actions));
  const bye = () => button('Délier', cut, ' discrete', { 'data-fk': 'delier' });

  const body = p.status === 'attente' ? [
    line('attend', 'En attente de ta connexion', 'Connecte-toi à Prométhée dans ton navigateur, puis reviens ici : la suite se fait toute seule. La demande tient 10 minutes.',
      page && link(page, 'Ouvrir la page', 'pilule discrete'), button('Recommencer', connect, ' discrete', { 'data-fk': 'relier' })), msg,
  ] : p.status === 'on' ? [
    line('measured', reading(p) ? 'Relié, première lecture en cours' : `Relié${p.since ? ` depuis le ${f.dayYear(f.iso(new Date(p.since)))}` : ''}`, reading(p) ? 'Tes anciennes sessions arrivent, ça peut prendre une minute.' : `${f.plural(p.sessions, 'session gardée', 'sessions gardées')} sur ce Mac${p.lastSync ? `, dernière lecture ${when(p.lastSync)}` : ''}.`,
      !reading(p) && button('Relire', sync, ' discrete', { 'data-fk': 'relire' }), bye()), msg,
    h('div', { class: 'bilan-choix' }, h('label', { class: 'bascule' }, h('input', { type: 'checkbox', role: 'switch', checked: !!p.note, 'data-fk': 'bilan', 'aria-describedby': 'bilan-aide', onchange: act(() => api.saveNote(!p.note)) }), h('span', null, 'Ajouter un bilan à ma note du jour')),
      h('p', { class: 'note', id: 'bilan-aide' }, 'Une ligne par jour, pour la veille, dans Prométhée. Rien les jours sans focus.')),
    h('figure', { class: 'bilan' }, h('figcaption', null, p.apercu ? 'Texte exact, si la journée s’arrêtait maintenant :' : 'Pas encore de focus aujourd’hui. Par exemple :'),
      h('blockquote', null, p.apercu ?? `Maxxed : 3 h 10 de focus, ${f.cost(142)} de tokens pendant ce temps (${perHour(142 / (190 / 60))}), ${f.cost(180)} sur la journée.`)),
    p.lastNote && h('p', { class: 'note' }, `Dernier bilan ajouté à la note du ${f.dayYear(p.lastNote.slice(0, 10))}.`), h('p', { class: 'note' }, reads),
  ] : p.status === 'expire' ? [
    line('estimated', 'Connexion expirée', p.sessions > 0 ? `Tes ${f.int(p.sessions)} sessions déjà lues restent affichées, mais plus rien n’arrive.` : 'Relie Prométhée de nouveau pour lire tes sessions.', button('Relier de nouveau', connect, ' pleine', { 'data-fk': 'relier' }), bye()), msg,
  ] : [
    h('div', { class: 'analyse' }, h('p', null, 'Relie Prométhée pour voir ce que te coûte une heure de focus. ', reads), button('Relier', connect, '', { 'data-fk': 'relier' })), msg,
  ];
  fill(box, h('div', { class: 'plaque promethee' }, body), caption('Prométhée', p.status === 'off' ? 'Facultatif' : 'Ton temps de focus'));
}
