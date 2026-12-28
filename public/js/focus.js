// Le focus lu dans Promethee, dans l'aperçu et dans les sessions : ce que coûte une heure, et le coût de chaque session. L'onglet est dans promethee.js, la liaison dans liaison.js.
import { h, fill, onWidth, showTip, hideTip, $ } from './dom.js';
import { climb, letters } from './gestes.js';
import * as f from './format.js';
import * as api from './api.js';
import { state, set, range, filters, hasFilter, periodName } from './state.js';
import { bins, cell, grid, niceStep } from './charts.js';
import { badge, flame } from './flamme.js';
import { inviteTile, linked, reading } from './liaison.js';
import { sourceClass } from './sources.js';
import { tile, empty } from './views.js';

const FEW = 300; // sous cinq minutes de focus, un coût par heure ne veut rien dire
export const hours = (s) => (s < 172800 ? f.duration(s * 1000).replace(/\u00a000$/, '') : `${f.int(s / 3600)}\u00a0h`);
export const hourly = (usd) => (usd > 0 && f.fromUsd(usd) < 0.01 ? f.cost(usd) : f.axisCost(usd));
export const perHour = (usd) => hourly(usd) + '/h';
const button = (label, onclick, cls = '', props) => h('button', { type: 'button', class: 'pilule' + cls, onclick, ...props }, label);

/* Aperçu */

export const UNITS = [5, 10, 15, 30, 60, 90, 120, 180, 300, 600, 1200, 3000, 6000].map((m) => m * 60);
export const total = (days) => {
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
      priced && h('text', { class: 'etage', x: x0, y: 11 }, `Coût d’une heure${groups.size === 1 ? '' : groups.size === 7 ? ', par semaine' : `, par tranche de ${groups.size / 7} semaines`}`), h('text', { class: 'etage', x: x0, y: ceil - (told ? 24 : 10) }, `Heures de focus, une case = ${hours(unit)}`),
      priced && h('line', { class: 'sol', x1: x0, x2: W, y1: base, y2: base }), grid(data.map((_, i) => mid(i) - bw / 2), rows, floor, pitch, 2.2, bw, r), columns,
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

/** Le grand nombre : ce que coûte une heure de focus, ou le temps quand il est trop court pour un prix. */
export function price(t, key) {
  const big = (value, unit, ...text) => h('div', { class: `mot focus-prix${value.includes(',') ? ' decimale' : ''}` }, h('span', { class: 'mot-valeur' }, h('span', null, letters(key, value), unit && h('small', null, '\u00a0' + unit))), h('span', { class: 'mot-texte' }, text));
  const spent = t.tokens > 0 ? `${f.cost(t.cost)} de tokens` : 'aucun token pendant ce temps';
  return t.perHour != null
    ? big(hourly(t.perHour).replace(/\u00a0[^\u00a0]+$/, ''), f.symbol(), h('b', null, 'par heure de focus'), h('span', null, `${hours(t.seconds)} de focus, ${spent}`))
    : big(hours(t.seconds), null, h('b', null, `de focus, ${spent}`), h('span', null, 'trop court pour un coût par heure'));
}
/** Pourquoi il n'y a rien à montrer : pas encore lu, ou pas de focus. */
export const nothing = (t, p) => [h('p', { class: 'focus-rien' }, reading(p) ? 'Première lecture de tes sessions de focus.' : p.lastSync ? `Aucun focus pour ${periodName()}.` : 'Tes sessions de focus n’ont pas encore pu être lues.'),
  h('p', { class: 'phrase' }, reading(p) ? 'Le coût par heure s’affiche ici dès qu’elle est finie.' : !p.lastSync ? p.error : t.dayCost > 0 ? `${f.cost(t.dayCost)} de tokens sont partis sans session de focus.` : 'Aucun token mesuré non plus.')];
/** L'en-tête à la flamme, le même dans l'aperçu et dans l'onglet. */
export const crest = (...tools) => h('div', { class: 'focus-tete' }, badge(), h('p', { class: 'focus-nom' }, 'Promethee'), h('div', { class: 'outils' }, tools));

let arriving = false;
/** Va à la liste complète des sessions de focus. */
export const allSessions = (ctx) => { arriving = true; state.liste = 'focus'; ctx.goto('sessions'); };
export function focusTile({ focus }, ctx) {
  const p = ctx.promethee;
  if (!linked(p)) return inviteTile(ctx);
  const late = p.status !== 'on' && h('p', { class: 'note' }, `Connexion à Promethee expirée${p.lastSync ? ` : rien de neuf depuis le ${f.stamp(p.lastSync)}` : ''}. `, h('button', { type: 'button', class: 'lien', onclick: () => ctx.goto('promethee') }, 'Relier de nouveau'));
  const open = button('Ouvrir l’onglet', () => ctx.goto('promethee'), ' discrete', { 'data-fk': 'onglet' });
  if (!focus) return tile('large focus', 'Focus', 'Avec Promethee', null, crest(open), h('p', { class: 'phrase' }, 'Tes sessions de focus n’ont pas pu être lues.'));
  const t = focus.totals, one = focus.daily.length === 1;
  if (!t.seconds) return tile('large focus', 'Focus', 'Avec Promethee', null, crest(open), nothing(t, p), late);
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
    crest(!one && swap, open), price(t, 'focus'), body, late, (!one || focus.sessions.length > 6) && button(hasFilter() ? 'Voir les sessions de focus' : t.sessions > 1 ? `Voir les ${f.int(t.sessions)} sessions de focus` : 'Voir la session de focus', () => allSessions(ctx), ' discrete', { 'data-fk': 'focus+' }));
}

/* Sessions */

export const taskName = (s) => s.task?.trim() || 'Focus sans titre';
export const clocks = (s) => `${f.clock(s.start)} à ${f.clock(s.end)}`;
const span = (s) => `${f.dayShort(f.iso(new Date(s.start)))}, ${clocks(s)}`;
const rateText = (s) => (!(s.tokens > 0) ? 'aucun token' : s.perHour != null ? perHour(s.perHour) : 'trop court');
export function sessionList(items, when = span) {
  return h('ul', { class: 'sessions' }, items.map((s) => h('li', null, h('button', { type: 'button', class: 'session', 'data-fk': 'foc' + s.id, onclick: () => openFocus(s) },
    h('span', { class: 'session-titre' }, h('span', { class: 'surligne' }, taskName(s))), h('b', null, f.cost(s.cost)),
    h('small', { class: 'focus-detail' }, h('span', null, `${when(s)} · ${hours(s.seconds)}`), s.sources.length > 0 && h('span', { class: 'focus-avec' }, h('span', { class: 'sources' }, s.sources.map((x) => h('i', { class: 'pastille ' + sourceClass(x.key) }))), h('span', { class: 'cache-visuel' }, s.sources.map((x) => x.label).join(', ')), h('span', null, s.projects.map((x) => x.label || 'Sans projet').join(', ')))),
    h('small', null, rateText(s))))));
}

export function openFocus(s) {
  const told = h('p', { class: 'message', role: 'status' }), d = $('fiche'), row = (k, v) => h('div', null, h('dt', null, k), h('dd', null, v));
  fill(d, h('div', { class: 'fiche-corps' },
    h('button', { type: 'button', class: 'rond', 'aria-label': 'Fermer', onclick: () => d.close() }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))),
    h('p', { class: 'fiche-prix' }, f.cost(s.cost)), h('h2', { id: 'fiche-titre' }, taskName(s)),
    h('dl', null, row('Session de focus', span(s)), row('Focus compté', hours(s.seconds)), row('Coût par heure', s.perHour != null ? hourly(s.perHour) : 'moins de cinq minutes'), row('Tokens', f.tokens(s.tokens))),
    s.sources.length > 0 && h('dl', null, s.sources.map((x) => row([h('i', { class: 'pastille ' + sourceClass(x.key) }), ' ', x.label], f.cost(x.cost)))),
    s.projects.length > 0 && h('dl', null, s.projects.map((x) => row(x.label || 'Sans projet', f.cost(x.cost)))),
    h('p', { class: 'note' }, 'Sans les pauses. Seuls les tokens mesurés sur ce Mac pendant la session comptent.'),
    h('div', { class: 'actions' }, button('Copier une phrase à partager', async () => { const { copyText, focusPhrase } = await import('./partage/phrases.js'); told.textContent = await copyText(focusPhrase(s)); }), told)));
  d.showModal();
}

/** Deux listes sous le même onglet : les fils des agents et les sessions de focus. Le choix n'existe que si Promethee est relié. */
export const listSwitch = (ctx) => linked(ctx.promethee) && h('div', { class: 'segment', role: 'group', 'aria-label': 'Quelles sessions' }, [['', 'Agents'], ['focus', 'Focus']].map(([k, label]) => h('button', { type: 'button', 'data-fk': 'liste' + k, 'aria-pressed': String(state.liste === k), onclick: () => set({ liste: k }) }, k ? h('span', { class: 'avec-logo' }, flame(), label) : label)));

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
