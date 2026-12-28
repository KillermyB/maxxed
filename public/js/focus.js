// Le focus lu dans Promethee, dans l'aperçu et dans les sessions : ce que coûte une heure, et le coût de chaque session. L'onglet est dans promethee.js, la liaison dans liaison.js.
import { h, fill, onWidth, showTip, hideTip, $ } from './dom.js';
import { climb, letters } from './gestes.js';
import * as f from './format.js';
import * as api from './api.js';
import { state, set, range, filters, hasFilter, periodName } from './state.js';
import { cell, cells, grid, niceStep } from './charts.js';
import { bins, chosen, columnsFor, page, spanLabel, steer, stepper, tickLabel } from './temps.js';
import { badge, flame } from './flamme.js';
import { inviteTile, linked, reading } from './liaison.js';
import { sourceClass, sourceRank } from './sources.js';
import { tile, empty } from './views.js';

const CLOUD = 'claude-cloud', FEW = 300; // sous cinq minutes de focus, un coût par heure ne veut rien dire
export const hours = (s) => (s < 172800 ? f.duration(s * 1000).replace(/\u00a000$/, '') : `${f.int(s / 3600)}\u00a0h`);
export const hourly = (usd) => (usd > 0 && f.fromUsd(usd) < 0.01 ? f.cost(usd) : f.axisCost(usd));
export const perHour = (usd) => hourly(usd) + '/h';
const button = (label, onclick, cls = '', props) => h('button', { type: 'button', class: 'pilule' + cls, onclick, ...props }, label);

/* Aperçu */

export const UNITS = [5, 10, 15, 30, 60, 90, 120, 180, 300, 600, 1200, 3000, 6000].map((m) => m * 60);
/** La valeur ronde d'une case, dans la devise affichée. */
const coins = (max, rows) => { const rate = f.fromUsd(1); return max > 0 ? niceStep((max * rate) / rows) / rate : 1; };
export const total = (days) => {
  const t = { seconds: 0, cost: 0, estimated: 0, dayCost: 0 };
  for (const d of days) for (const k in t) t[k] += d[k];
  return { ...t, perHour: t.seconds >= FEW ? t.cost / (t.seconds / 3600) : null };
};

/** À chaque colonne, son focus, son coût et le prix de l'heure. */
export const withTotals = (groups, daily) => Object.assign(groups.map((b) => ({ ...b, ...total(daily.filter((d) => d.date >= b.from && d.date <= b.to)) })), { step: groups.step, months: groups.months });

let drawn = '', rise = null;
/** La section est quittée : les colonnes remonteront de zéro au retour. */
export function restartFocus() { rise?.run.stop(); rise = null; drawn = ''; }

/** Le miroir : les heures de focus montent, les dollars partis pendant ce temps descendent, à la couleur de leur outil. */
function plot(host, daily, names, onPick, onSize) {
  const signature = daily[0].date + daily.at(-1).date;
  if (signature !== drawn) { host.dataset.entree = ''; drawn = signature; }
  onWidth(host, (W) => {
    const all = withTotals(columnsFor(daily, Math.floor(W / 11)), daily), data = page(host, all, W, 11, 14);
    onSize?.(all);
    const slot = W / data.length, bw = slot - Math.max(2, Math.min(9, slot * 0.16)), mid = (i) => slot * (i + 0.5), rows = 11, pitch = 10.5, ch = pitch - 2.5, r = Math.min(3, ch / 2, bw / 3);
    const top = 26, floor = top + rows * pitch, spent = all.some((b) => b.cost > 0), roof = floor + 26, H = spent ? roof + rows * pitch : roof;

    const most = Math.max(...all.map((b) => b.seconds)), unit = UNITS.find((u) => most / u <= rows) ?? Math.ceil(most / rows / 3600) * 3600, coin = coins(Math.max(...all.map((b) => b.cost)), rows);
    const up = data.map((b) => (b.seconds ? Math.max(1, Math.round(b.seconds / unit)) : 0)), lit = data.map((b) => cells(b.by, 'cost', coin)), down = lit.map((l) => Math.min(rows, l.at(-1)?.[2] ?? 0));
    const paths = data.map(() => h('path', { class: 'temps' })), drops = lit.map((l) => l.map(([key]) => h('path', { class: sourceClass(key) }))), n = data.length;
    const stack = (i, from, to, y) => { let d = ''; for (let c = from; c < to; c++) d += cell(mid(i) - bw / 2, y(c), bw, ch, r); return d; };
    const rising = (i, level) => paths[i].setAttribute('d', stack(i, 0, Math.min(rows, level), (c) => floor - (c + 1) * pitch + 1.25));
    // Les dollars tombent du focus : un étage à la fois, la dernière couleur prolongée pendant le rebond.
    const falling = (i, level) => lit[i].forEach(([, from, to], k) => drops[i][k].setAttribute('d', stack(i, from, Math.min(rows, k === lit[i].length - 1 ? level : Math.min(to, level)), (c) => roof + c * pitch + 1.25)));
    const prior = rise?.run.levels(), same = rise?.host === host, goal = [...up, ...down];
    const half = (list, i) => list[Math.floor((((i % n) + 0.5) / n) * (list.length / 2)) + (i < n ? 0 : list.length / 2)] ?? 0;
    rise?.run.stop();
    rise = { host, run: climb({ from: same ? goal : goal.map((_, i) => (prior ? half(prior, i) : 0)), to: goal, stagger: prior ? 140 : 420, paint: (i, level) => (i < n ? rising(i, level) : falling(i - n, level)) }) };

    const columns = data.map((_, i) => h('g', { class: 'colonne' }, paths[i], drops[i])), lefts = data.map((_, i) => mid(i) - bw / 2), every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(W / 78))));
    const svg = h('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' },
      h('text', { class: 'etage', x: 0, y: 12 }, `Heures de focus, une case = ${hours(unit)}`), spent && h('text', { class: 'etage', x: W, y: 12, 'text-anchor': 'end' }, W < 480 ? `une case = ${f.axisCost(coin)}` : `Tokens pendant ce temps, une case = ${f.axisCost(coin)}`),
      grid(lefts, rows, floor, pitch, 2.5, bw, r), spent && grid(lefts, rows, roof + rows * pitch, pitch, 2.5, bw, r), columns,
      data.map((b, i) => (n - 1 - i) % every ? null : h('text', { class: 'gradue', x: Math.max(24, Math.min(W - 24, mid(i))), y: floor + 17, 'text-anchor': 'middle' }, tickLabel(b, data, daily.length))));
    fill(host, svg);

    let current = -1;
    const near = (on) => { if (current >= 0) for (let k = -3; k <= 3; k++) columns[current + k]?.classList.toggle(['visee', 'pres', 'proche', 'loin'][Math.abs(k)], on); };
    const pick = (i, px, py) => {
      if (i !== current) { near(false); current = i; host.dataset.lecture = ''; near(true); }
      const box = svg.getBoundingClientRect(), b = data[i], line = (k, v) => h('span', { class: 'bulle-ligne' }, k, h('b', null, v));
      showTip(px ?? box.left + mid(i), py ?? box.top + top, [
        h('strong', null, b.perHour != null ? perHour(b.perHour) : b.seconds ? hours(b.seconds) : 'Pas de focus'),
        h('span', { class: 'bulle-date' }, spanLabel(b)),
        b.seconds > 0 && line('Focus', hours(b.seconds)), b.seconds > 0 && line('Tokens pendant ce temps', f.cost(b.cost)), Object.entries(b.by).filter(([, v]) => v.cost > 0).sort(([x], [y]) => sourceRank(x) - sourceRank(y)).slice(0, 5).map(([key, v]) => line([h('i', { class: 'pastille ' + sourceClass(key) }), ' ', names[key] ?? key, key === CLOUD && ', estimé'], f.cost(v.cost))),
        h('span', { class: 'bulle-ligne' + (b.seconds ? ' bulle-cumul' : '') }, b.from === b.to ? 'Toute la journée' : 'Toute la période', h('b', null, f.cost(b.dayCost))),
      ].flat().filter(Boolean));
    };
    const leave = () => { near(false); current = -1; delete host.dataset.lecture; hideTip(); };
    const at = (e) => Math.max(0, Math.min(data.length - 1, Math.floor((e.clientX - svg.getBoundingClientRect().left) / slot))), open = (i) => { const b = data[i]; if (b && all.length > 1) { hideTip(); onPick(b.from, b.to); } };
    host.onpointermove = (e) => pick(at(e), e.clientX, e.clientY);
    host.onpointerleave = host.onblur = leave;
    host.onclick = (e) => open(at(e));
    steer(host, { count: n, current: () => current, pick, leave, open });
  });
}

const table = (rows, guess = rows.some((d) => d.estimated > 0)) => h('div', { class: 'tableau-defile', tabindex: 0, role: 'region', 'aria-label': 'Focus dans le temps' }, h('table', { class: 'tableau' },
  h('thead', null, h('tr', null, [{ jour: 'Jour', semaine: 'Semaine', mois: 'Mois' }[rows.step], 'Focus', 'Tokens pendant ce temps', guess && 'dont estimé', 'Par heure', 'En tout'].filter(Boolean).map((x) => h('th', { scope: 'col' }, x)))),
  h('tbody', null, rows.toReversed().map((d) => h('tr', null, h('th', { scope: 'row' }, d.from === d.to ? f.dayYear(d.from) : spanLabel(d)), [d.seconds ? hours(d.seconds) : '–', d.seconds ? f.cost(d.cost) : '–', guess && (d.estimated > 0 ? f.cost(d.estimated) : '–'), d.perHour != null ? hourly(d.perHour) : '–', f.cost(d.dayCost)].filter(Boolean).map((x) => h('td', null, x)))))));

/** Une ligne de plus dans la bulle du grand graphique. */
export const focusLine = (focus) => focus && ((b) => {
  if (!b.from) return null;
  const t = total(focus.daily.filter((d) => d.date >= b.from && d.date <= b.to));
  return t.seconds > 0 && h('span', { class: 'bulle-ligne bulle-focus' }, 'Focus', h('b', null, hours(t.seconds) + (t.perHour != null ? `, ${perHour(t.perHour)}` : '')));
});

/** « 526 $ de tokens, dont 85 $ estimés », ou « 3 $ de tokens, estimés » quand rien n'est mesuré. */
export const guessed = (t, what) => `${f.cost(t.cost)} ${what}${t.estimated > 0.005 ? (t.cost - t.estimated > 0.005 ? `, dont ${f.cost(t.estimated)} estimés` : ', estimés') : ''}`;
/** Le grand nombre : ce que coûte une heure de focus, ou le temps quand il est trop court pour un prix. */
export function price(t, key) {
  const big = ([before, value, after], ...text) => h('div', { class: `mot focus-prix${value.includes(',') ? ' decimale' : ''}` }, h('span', { class: 'mot-valeur' }, h('span', null, before && h('small', null, before), letters(key, value), after && h('small', null, after))), h('span', { class: 'mot-texte' }, text));
  const spent = t.tokens > 0 ? guessed(t, 'de tokens') : 'aucun token pendant ce temps';
  return t.perHour != null
    ? big(f.parts(hourly(t.perHour)), h('b', null, 'par heure de focus'), h('span', null, `${hours(t.seconds)} de focus, ${spent}`))
    : big(['', hours(t.seconds), ''], h('b', null, `de focus, ${spent}`), h('span', null, 'trop court pour un coût par heure'));
}
/** Pourquoi il n'y a rien à montrer : pas encore lu, ou pas de focus. */
export const nothing = (t, p) => [h('p', { class: 'focus-rien' }, reading(p) ? 'Première lecture de tes sessions de focus.' : p.lastSync ? `Aucun focus pour ${periodName()}.` : 'Tes sessions de focus n’ont pas encore pu être lues.'),
  h('p', { class: 'phrase' }, reading(p) ? 'Le coût par heure s’affiche ici dès qu’elle est finie.' : !p.lastSync ? p.error : t.dayCost > 0 ? `${f.cost(t.dayCost)} de tokens sont partis sans session de focus.` : 'Aucun token mesuré non plus.')];
/** L'en-tête à la flamme, le même dans l'aperçu et dans l'onglet. */
export const crest = (...tools) => h('div', { class: 'focus-tete' }, badge(), h('p', { class: 'focus-nom' }, 'Promethee'), h('div', { class: 'outils' }, tools));

let arriving = false;
/** Va à la liste complète des sessions de focus. */
export const allSessions = (ctx) => { arriving = true; state.liste = 'focus'; ctx.goto('sessions'); };
/** Ce qui est mesuré, ce qui est estimé pour le cloud, et comment. */
export function cloudNote(t, main) {
  const c = main?.cloud, note = (...text) => h('p', { class: 'note' }, text);
  if (!(t.estimated > 0.005)) return c?.skipped ? note('Mesuré sur ce Mac. Tes fils cloud datés à la semaine comptent à partir de 7 jours.') : null;
  const where = c?.timed > 0.005 ? `entre son début et sa fin${c.weekly > 0.005 ? ', ou sur sa semaine de création' : ''}` : 'sur sa semaine de création';
  return note(t.cost - t.estimated > 0.005 && `${f.cost(t.cost - t.estimated)} mesurés sur ce Mac. `, `${f.cost(t.estimated)} estimés pour le cloud : chaque fil est réparti ${where}, et seule la part tombée pendant ton focus compte.`);
}
export function focusTile({ focus, main }, ctx) {
  const p = ctx.promethee;
  if (!linked(p)) return inviteTile(ctx);
  const late = p.status !== 'on' && h('p', { class: 'note' }, `Connexion à Promethee expirée${p.lastSync ? ` : rien de neuf depuis le ${f.stamp(p.lastSync)}` : ''}. `, h('button', { type: 'button', class: 'lien', onclick: () => ctx.goto('promethee') }, 'Relier de nouveau'));
  const open = button('Ouvrir l’onglet', () => ctx.goto('promethee'), ' discrete', { 'data-fk': 'onglet' });
  if (!focus) return tile('large focus', 'Focus', 'Avec Promethee', null, crest(open), h('p', { class: 'phrase' }, 'Tes sessions de focus n’ont pas pu être lues.'));
  const t = focus.totals, one = focus.daily.length === 1;
  if (!t.seconds) return tile('large focus', 'Focus', 'Avec Promethee', null, crest(open), nothing(t, p), late);
  const body = h('div', { class: 'focus-corps' }), chart = h('div', { class: 'onde', tabindex: 0, role: 'group', 'data-fk': 'focus', 'aria-label': `Heures de focus et prix de l’heure, jour par jour. Flèches pour parcourir, Entrée pour ouvrir un jour. ${hours(t.seconds)} de focus en tout.` });
  let asTable = false;
  const pace = !one && stepper(focus.daily, 'focus'), told = (list) => pace?.mark?.(list.step);
  const draw = () => {
    if (one) fill(body, sessionList(focus.sessions.slice(0, 6), clocks));
    else if (asTable) { const rows = withTotals(bins(focus.daily, Infinity, chosen(focus.daily)), focus.daily); told(rows); fill(body, table(rows)); }
    else { fill(body, chart); plot(chart, focus.daily, Object.fromEntries((main?.filters.sources ?? []).map((s) => [s.key, s.label])), (du, au) => set({ periode: 'dates', du, au }), told); }
  };
  const swap = button('Tableau', () => { asTable = !asTable; swap.setAttribute('aria-pressed', String(asTable)); swap.textContent = asTable ? 'Graphique' : 'Tableau'; draw(); }, ' discrete', { 'aria-pressed': 'false' });
  draw();
  return tile('large focus', 'Focus', hasFilter() ? 'Avec ce filtre' : 'Ce que coûte une heure', t.dayCost > 0 && t.cost > 0 && `${f.pct(Math.min(1, t.cost / t.dayCost))} du coût part pendant le focus`,
    crest(pace, !one && swap, open), price(t, 'focus'), body, cloudNote(t, main), late, (!one || focus.sessions.length > 6) && button(hasFilter() ? 'Voir les sessions de focus' : t.sessions > 1 ? `Voir les ${f.int(t.sessions)} sessions de focus` : 'Voir la session de focus', () => allSessions(ctx), ' discrete', { 'data-fk': 'focus+' }));
}

/* Sessions */

export const taskName = (s) => s.task?.trim() || 'Focus sans titre';
export const clocks = (s) => `${f.clock(s.start)} à ${f.clock(s.end)}`;
const span = (s) => `${f.dayShort(f.iso(new Date(s.start)))}, ${clocks(s)}`;
const rateText = (s) => (!(s.tokens > 0) ? 'aucun token' : s.perHour != null ? perHour(s.perHour) : 'trop court');
export function sessionList(items, when = span) {
  return h('ul', { class: 'sessions' }, items.map((s) => h('li', null, h('button', { type: 'button', class: 'session', 'data-fk': 'foc' + s.id, onclick: () => openFocus(s) },
    h('span', { class: 'session-titre' }, h('span', { class: 'surligne' }, taskName(s))), h('b', null, f.cost(s.cost)),
    h('small', { class: 'focus-detail' }, h('span', null, `${when(s)} · ${hours(s.seconds)}`), s.sources.length > 0 && h('span', { class: 'focus-avec' }, h('span', { class: 'sources' }, s.sources.map((x) => h('i', { class: 'pastille ' + sourceClass(x.key) }))), h('span', { class: 'cache-visuel' }, s.sources.map((x) => x.label).join(', ')), h('span', null, s.projects.map((x) => f.project(x.label) || 'Sans projet').join(', ')))),
    h('small', null, rateText(s))))));
}

export function openFocus(s) {
  const told = h('p', { class: 'message', role: 'status' }), d = $('fiche'), row = (k, v) => h('div', null, h('dt', null, k), h('dd', null, v));
  fill(d, h('div', { class: 'fiche-corps' },
    h('button', { type: 'button', class: 'rond', 'aria-label': 'Fermer', onclick: () => d.close() }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))),
    h('p', { class: 'fiche-prix' }, f.cost(s.cost)), h('h2', { id: 'fiche-titre' }, taskName(s)),
    h('dl', null, row('Session de focus', span(s)), row('Focus compté', hours(s.seconds)), row('Coût par heure', s.perHour != null ? hourly(s.perHour) : 'moins de cinq minutes'), row('Tokens', f.tokens(s.tokens))),
    s.sources.length > 0 && h('dl', null, s.sources.map((x) => row([h('i', { class: 'pastille ' + sourceClass(x.key) }), ' ', x.label], f.cost(x.cost)))),
    s.projects.length > 0 && h('dl', null, s.projects.map((x) => row(f.project(x.label) || 'Sans projet', f.cost(x.cost)))),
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
