// L'onglet Promethee. Relié : le prix d'une heure de focus, une colonne par jour, une journée heure par heure, le coût de chaque session, le bilan. Sinon : ce que ça donnera. Et dans les deux cas, la liaison au même endroit.
import { h, fill, onWidth, showTip, hideTip } from './dom.js';
import { calm, climb } from './gestes.js';
import * as f from './format.js';
import * as api from './api.js';
import { set, range, filters, hasFilter, periodName } from './state.js';
import { bins, cell, cells, grid, niceStep } from './charts.js';
import { sourceClass, sourceRank } from './sources.js';
import { flame, badge, withLogo } from './flamme.js';
import { allSessions, clocks, cloudNote, crest, hourly, hours, nothing, openFocus, perHour, price, sessionList, taskName, total, UNITS } from './focus.js';
import { accountLine, connection, linked, noteBox, reads } from './liaison.js';
import { prometheeGuide } from './guides.js';
import { caption, empty, tile } from './views.js';

const button = (label, onclick, cls = '', props) => h('button', { type: 'button', class: 'pilule' + cls, onclick, ...props }, label);
const upper = (s) => s[0].toUpperCase() + s.slice(1);

/* Ce qui reste choisi tant que l'app est ouverte. */
let measure = 'focus', order = 'recent', picked = null, shown = null, kept = null;

/** Tout ce qu'une journée raconte : son focus, ses tokens heure par heure, source par source. */
export async function dayData(date) {
  const r = { from: date, to: date }, flt = filters();
  const [main, focus] = await Promise.all([api.overview({ ...r, ...flt }), api.focus({ ...r, ...flt })]);
  const heat = await Promise.all(main.bySource.map(async (s) => [s.key, (flt.source ? main : await api.overview({ ...r, ...flt, source: s.key })).heatmap]));
  return { main, base: main, hours: heat, focus, jour: date };
}

/* Une colonne par jour, comme un calendrier qui monte : du focus, des dollars, ou le prix d'une heure. */

const MEASURES = { focus: ['Focus', (b) => b.seconds, hours], cout: ['Coût', (b) => b.cost, f.axisCost], heure: ['Par heure', (b) => b.perHour ?? 0, hourly] };
let rise = null, drawn = '';
export function restartPromethee() { rise?.run.stop(); rise = null; drawn = ''; shown = kept = null; }

function calendar(host, daily, onPick) {
  const [, value, say] = MEASURES[measure];
  onWidth(host, (W) => {
    const groups = bins(daily, Math.floor(W / 9)), data = groups.map((b) => ({ from: b.from, to: b.to, ...total(daily.filter((d) => d.date >= b.from && d.date <= b.to)) }));
    const rows = 8, slot = Math.min(64, W / data.length), gap = Math.max(1.6, Math.min(7, slot * 0.2)), bw = slot - gap, ch = 13, pitch = 17, r = Math.min(3, bw / 3), top = 24, floor = top + rows * pitch, H = floor + 24;
    const most = Math.max(...data.map(value), 0), unit = measure === 'focus' ? UNITS.find((u) => most / u <= rows) ?? Math.ceil(most / rows / 3600) * 3600 : niceStep(((most || 1) * f.fromUsd(1)) / rows) / f.fromUsd(1);
    const goal = data.map((b) => (value(b) > 0 ? Math.max(1, Math.round(value(b) / unit)) : 0)), paths = data.map(() => h('path', { class: 'temps' })), left = (i) => slot * i + gap / 2;
    const paint = (i, level) => { let d = ''; for (let n = 0; n < Math.min(rows, level); n++) d += cell(left(i), floor - (n + 1) * pitch + (pitch - ch) / 2, bw, ch, r); paths[i].setAttribute('d', d); };
    const prior = rise?.run.levels(), same = drawn === daily[0].date + daily.at(-1).date + measure;
    rise?.run.stop(); drawn = daily[0].date + daily.at(-1).date + measure;
    rise = { run: climb({ from: same ? goal : prior?.length === goal.length ? prior : goal.map(() => 0), to: goal, stagger: prior ? 160 : 420, paint }) };
    const columns = data.map((b, i) => h('g', { class: 'colonne' + (b.from === b.to && b.from === picked ? ' prise' : '') }, paths[i])), wide = slot * data.length;
    const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(wide / 84))));
    const svg = h('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' },
      h('text', { class: 'etage', x: 0, y: 11 }, `Une case = ${say(unit)}`, groups.size > 1 && (groups.size === 7 ? ', une colonne par semaine' : `, une colonne pour ${groups.size / 7} semaines`)),
      grid(data.map((_, i) => left(i)), rows, floor, pitch, pitch - ch, bw, r), columns,
      data.map((b, i) => (data.length - 1 - i) % every ? null : h('text', { class: 'gradue', x: Math.max(18, Math.min(W - 20, left(i) + bw / 2)), y: H - 5, 'text-anchor': 'middle' }, daily.length > 200 ? f.monthYear(b.from) : f.dayShort(b.from))));
    fill(host, svg);

    let current = -1;
    const near = (on) => { if (current >= 0) for (let k = -3; k <= 3; k++) columns[current + k]?.classList.toggle(['visee', 'pres', 'proche', 'loin'][Math.abs(k)], on); };
    const point = (i, px, py) => {
      if (i !== current) { near(false); current = i; host.dataset.lecture = ''; near(true); }
      const at = svg.getBoundingClientRect(), b = data[i], row = (k, v) => h('span', { class: 'bulle-ligne' }, k, h('b', null, v));
      showTip(px ?? at.left + left(i) + bw / 2, py ?? at.top + 60, [
        h('strong', null, b.perHour != null ? perHour(b.perHour) : b.seconds ? hours(b.seconds) : 'Pas de focus'),
        h('span', { class: 'bulle-date' }, b.from === b.to ? f.dayFull(b.from) : `${f.dayShort(b.from)} au ${f.dayYear(b.to)}`),
        b.seconds > 0 && row('Focus', hours(b.seconds)), b.seconds > 0 && row('Tokens pendant ce temps', f.cost(b.cost)),
        h('span', { class: 'bulle-ligne' + (b.seconds ? ' bulle-cumul' : '') }, b.from === b.to ? 'Toute la journée' : 'Toute la période', h('b', null, f.cost(b.dayCost)))].filter(Boolean));
    };
    const leave = () => { near(false); current = -1; delete host.dataset.lecture; hideTip(); };
    const at = (e) => Math.floor((e.clientX - svg.getBoundingClientRect().left) / slot), open = (b) => { if (b) { hideTip(); onPick(b.from, b.to); } };
    host.onpointermove = (e) => { const i = at(e); if (data[i]) point(i, e.clientX, e.clientY); else leave(); };
    host.onpointerleave = host.onblur = leave;
    host.onclick = (e) => open(data[at(e)]);
    host.onkeydown = (e) => {
      const go = { ArrowLeft: Math.max(0, (current < 0 ? data.length : current) - 1), ArrowRight: Math.min(data.length - 1, current + 1), Home: 0, End: data.length - 1 }[e.key];
      if (go !== undefined) { e.preventDefault(); point(go); } else if (e.key === 'Escape') leave(); else if (e.key === 'Enter') open(data[current]);
    };
    host.mark = (date) => columns.forEach((c, i) => c.classList.toggle('prise', data[i].from === data[i].to && data[i].from === date));
  });
}

/* Une journée : les sessions de focus en haut, les tokens de chaque heure en dessous, sur la même ligne de temps. */

/** Les heures utiles d'une journée, avec un peu d'air : { a, z }, au moins huit heures. */
export function window24(sessions, byHour, midnight) {
  const from = [...sessions.map((s) => Math.max(0, (s.start - midnight) / 36e5)), ...byHour.flatMap((b, i) => (b.cost > 0 ? [i] : []))], to = [...sessions.map((s) => Math.min(24, (s.end - midnight) / 36e5)), ...byHour.flatMap((b, i) => (b.cost > 0 ? [i + 1] : []))];
  if (!from.length) return { a: 8, z: 20 };
  let a = Math.floor(Math.min(...from)), z = Math.ceil(Math.max(...to));
  while (z - a < 8) { if (z < 24) z++; if (z - a < 8 && a > 0) a--; }
  return { a, z };
}
export const byHours = (heat) => Array.from({ length: 24 }, (_, hr) => {
  const by = {}; let cost = 0;
  for (const [key, list] of heat) for (const [, at, c] of list) if (at === hr && c > 0) { by[key] = { cost: (by[key]?.cost ?? 0) + c }; cost += c; }
  return { by, cost };
});

function timeline(host, { main, hours: heat, focus, jour }, fresh) {
  const midnight = +f.parseDay(jour), sessions = focus.sessions.toSorted((a, b) => a.start - b.start), slots = byHours(heat), { a, z } = window24(sessions, slots, midnight), label = Object.fromEntries(main.bySource.map((s) => [s.key, s.label]));
  const during = (hr) => sessions.filter((s) => s.start < midnight + (hr + 1) * 36e5 && s.end > midnight + hr * 36e5);
  onWidth(host, (W) => {
    const slot = W / (z - a), x = (t) => Math.max(0, Math.min(W, (t - a) * slot)), rows = 8, pitch = 12, ch = 9, gap = Math.min(7, slot * 0.18), bw = slot - gap, r = Math.min(2.5, bw / 3);
    const band = 22, tall = 32, top = band + tall + 38, floor = top + rows * pitch, H = floor + 24, most = Math.max(...slots.map((s) => s.cost)), unit = most > 0 ? niceStep((most * f.fromUsd(1)) / rows) / f.fromUsd(1) : 1;
    const blocks = sessions.map((s, i) => { const l = x((s.start - midnight) / 36e5), w = Math.max(3, x((s.end - midnight) / 36e5) - l - 1.5), text = hours(s.seconds); return h('g', { class: 'bloc', vars: { '--d': `${i * 70}ms` } }, h('rect', { x: l, y: band, width: w, height: tall, rx: Math.min(6, w / 2) }), w > text.length * 7 + 12 && h('text', { x: l + w / 2, y: band + tall / 2 + 4, 'text-anchor': 'middle' }, text)); });
    const columns = slots.slice(a, z).map(({ by }, i) => h('g', { class: 'colonne montee', vars: { '--d': `${240 + i * 28}ms` } }, cells(by, 'cost', unit).map(([key, from, to]) => { let d = ''; for (let n = from; n < Math.min(to, rows); n++) d += cell(slot * i + gap / 2, floor - (n + 1) * pitch + (pitch - ch) / 2, bw, ch, r); return h('path', { class: sourceClass(key), d }); })));
    const every = [1, 2, 3, 4, 6].find((n) => slot * n >= 46) ?? 6;
    const svg = h('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' },
      h('text', { class: 'etage', x: 0, y: 11 }, 'Sessions de focus'), h('rect', { class: 'eteinte', x: 0, y: band, width: W, height: tall, rx: 6 }), blocks,
      h('text', { class: 'etage', x: 0, y: top - 11 }, most > 0 ? `Tokens, une case = ${f.axisCost(unit)}` : 'Aucun token mesuré ce jour-là'), grid(columns.map((_, i) => slot * i + gap / 2), rows, floor, pitch, pitch - ch, bw, r), columns,
      Array.from({ length: z - a + 1 }, (_, i) => (i % every || (i === z - a && i % every) ? null : h('text', { class: 'gradue', x: i === 0 ? 0 : i === z - a ? W : slot * i, y: H - 5, 'text-anchor': i === 0 ? 'start' : i === z - a ? 'end' : 'middle' }, `${a + i} h`))));
    fill(host, svg);
    host.toggleAttribute('data-entree', fresh && !calm()); fresh = false;

    let current = -1;
    const near = (on) => columns[current]?.classList.toggle('visee', on);
    const point = (i, px, py) => {
      if (i !== current) { near(false); current = i; host.dataset.lecture = ''; near(true); }
      const at = svg.getBoundingClientRect(), hr = a + i, { by, cost } = slots[hr], here = during(hr), row = (k, v) => h('span', { class: 'bulle-ligne' }, k, h('b', null, v));
      showTip(px ?? at.left + slot * (i + 0.5), py ?? at.top + top, [h('strong', null, f.cost(cost)), h('span', { class: 'bulle-date' }, `de ${hr} h à ${hr + 1} h`),
        Object.entries(by).sort(([p], [q]) => sourceRank(p) - sourceRank(q)).map(([key, v]) => row([h('i', { class: 'pastille ' + sourceClass(key) }), ' ', label[key] ?? key], f.cost(v.cost))),
        here.map((s, n) => h('span', { class: 'bulle-ligne' + (n ? '' : ' bulle-cumul') }, taskName(s), h('b', null, hours(s.seconds))))].flat());
    };
    const leave = () => { near(false); current = -1; delete host.dataset.lecture; hideTip(); };
    const under = (e) => (e.clientX - svg.getBoundingClientRect().left) / slot, clampAt = (i) => Math.max(0, Math.min(z - a - 1, i));
    const open = (hr) => { const at = midnight + hr * 36e5, s = sessions.findLast((q) => q.start <= at && q.end >= at) ?? during(Math.floor(hr))[0]; if (s) { hideTip(); openFocus(s); } };
    host.onpointermove = (e) => point(clampAt(Math.floor(under(e))), e.clientX, e.clientY);
    host.onpointerleave = host.onblur = leave;
    host.onclick = (e) => open(a + under(e));
    host.onkeydown = (e) => {
      const go = { ArrowLeft: clampAt((current < 0 ? z - a : current) - 1), ArrowRight: clampAt(current + 1), Home: 0, End: z - a - 1 }[e.key];
      if (go !== undefined) { e.preventDefault(); point(go); } else if (e.key === 'Escape') leave(); else if (e.key === 'Enter' && current >= 0) open(a + current + 0.5);
    };
  });
}

/** La tuile d'une journée. days : les jours où passer d'un clic ; vide quand la période n'en a qu'un. */
function dayTile(ctx, days, onPick) {
  const title = h('div', { class: 'jour-titre' }), body = h('div', { class: 'jour-corps' }), meta = h('p');
  let run = 0;
  /* Le jour de focus voisin, même quand le jour affiché n'en a pas. */
  const beside = (way) => (way < 0 ? days.findLast((d) => d < picked) : days.find((d) => d > picked));
  const step = (way, label, name) => button(label, () => onPick(beside(way)), ' discrete', { 'aria-label': name, 'data-fk': 'jour' + way });
  const back = step(-1, 'Avant', 'Jour de focus d’avant'), next = step(1, 'Après', 'Jour de focus d’après');
  const share = button('Partager', () => ctx.share({ design: 'focus', jour: picked }), ' discrete', { 'data-fk': 'partage-jour' });
  const show = async (fresh) => {
    const me = ++run;
    back.disabled = !beside(-1); next.disabled = !beside(1);
    let day;
    try { day = await dayData(picked); } catch (e) { if (me === run) { fill(body, empty(e.message, button('Réessayer', () => show(fresh)))); } return; }
    if (me !== run) return;
    const t = day.focus.totals, bits = t.seconds > 0 ? [`${hours(t.seconds)} de focus`, t.tokens > 0 ? `${f.cost(t.cost)} pendant ce temps` : 'aucun token pendant ce temps', t.perHour != null && t.cost > 0 && perHour(t.perHour)].filter(Boolean) : ['Pas de focus ce jour-là'];
    fill(title, h('h3', null, upper(f.dayFull(picked))), h('p', null, bits.map((b, n) => [n > 0 && ' · ', b])));
    share.hidden = !(t.seconds >= 60 && day.main.totals.tokens > 0);
    meta.textContent = `${f.cost(day.main.totals.cost)} en tout ce jour-là`;
    const strip = h('div', { class: 'onde ligne-jour', tabindex: 0, role: 'group', 'data-fk': 'ligne-jour', 'aria-label': `${bits.join(', ')}. Flèches pour parcourir les heures, Entrée pour ouvrir une session.` });
    fill(body, strip); timeline(strip, day, fresh);
  };
  const el = h('section', { class: 'tuile large' }, h('div', { class: 'plaque' }, h('div', { class: 'jour-tete' }, title, h('div', { class: 'outils' }, share, days.length > 1 && h('div', { class: 'jour-pas' }, back, next))), body), h('div', { class: 'legende' }, h('h2', null, 'Ta journée', h('span', null, ' · Focus et tokens, heure par heure')), meta));
  return { el, show };
}

/* Le coût de chaque session */

function sessionsTile(ctx, focus) {
  const list = h('div', { class: 'sessions-hote' }), cut = focus.totals.sessions > focus.sessions.length;
  const draw = async () => {
    let items = focus.sessions;
    // La liste s'arrête aux 200 plus récentes : au-delà, les plus chères se demandent à part.
    if (order === 'cost' && cut) { try { items = (await api.focus({ ...range(ctx.firstEvent), ...filters(), sort: 'cost' })).sessions; } catch { /* les plus chères des récentes */ } }
    if (hasFilter()) items = items.filter((s) => s.tokens > 0);
    items = items.toSorted(order === 'cost' ? (a, b) => b.cost - a.cost || b.start - a.start : (a, b) => b.start - a.start).slice(0, 5);
    fill(list, items.length ? sessionList(items, focus.daily.length === 1 ? clocks : undefined) : empty('Ce filtre n’a rien coûté pendant tes sessions de focus.'));
  };
  const sort = h('div', { class: 'segment', role: 'radiogroup', 'aria-label': 'Trier' }, [['recent', 'Récentes'], ['cost', 'Chères']].map(([v, l]) => h('label', null, h('input', { type: 'radio', name: 'tri-focus', value: v, checked: order === v, onchange: () => { order = v; draw(); } }), h('span', null, l))));
  draw();
  return tile('', 'Le coût de chaque session', null, f.plural(focus.totals.sessions, 'session'), h('div', { class: 'promethee-tri' }, sort), list, focus.totals.sessions > 5 && button('Voir toutes les sessions', () => allSessions(ctx), ' discrete'));
}

/* L'exemple : la même journée inventée partout, 3 h 10 de focus pour 142 $. */

const DAY = [['Refaire la page d’accueil', 80, 76], ['Corriger le paiement', 65, 41], ['Écrire les tests', 45, 25]];
const COST = DAY.reduce((n, d) => n + d[2], 0), MINUTES = DAY.reduce((n, d) => n + d[1], 0), RATE = COST / (MINUTES / 60);
const example = () => `Maxxed : ${hours(MINUTES * 60)} de focus, ${f.cost(COST)} de tokens pendant ce temps (${perHour(RATE)}), ${f.cost(180)} sur la journée.`;

function hourScene() {
  const rows = 8, levels = [2, 4, 3, 6, 5, 8, 6], w = 22, gap = 5, pitch = 9, H = rows * pitch;
  return [h('p', { class: 'visite-prix' }, f.axisCost(RATE), h('small', null, '/h')),
    h('svg', { class: 'visite-cases', viewBox: `0 0 ${levels.length * (w + gap) - gap} ${H}` }, levels.map((n, i) => Array.from({ length: rows }, (_, r) => h('path', { class: r < n ? 'temps' : 'eteinte', d: cell(i * (w + gap), H - (r + 1) * pitch + 1.2, w, pitch - 2.4, 2), vars: { '--d': `${i * 60 + r * 45}ms` } }))))];
}
const sessionScene = () => h('ul', { class: 'visite-sessions' }, DAY.map(([task, m, usd], i) => h('li', { vars: { '--d': `${500 + i * 160}ms` } }, h('b', null, task), h('b', null, f.axisCost(usd)), h('small', null, `${hours(m * 60)} de focus`), h('small', null, perHour(usd / (m / 60))))));
const noteScene = () => { const words = example().split(' '); return h('div', { class: 'visite-note' }, h('small', null, 'Ta note du jour'), h('p', { 'aria-label': example() }, words.map((x, i) => h('span', { 'aria-hidden': 'true', vars: { '--d': `${1100 + i * 55}ms` } }, x + ' ')))); };

/** Pas encore relié : ce que ça donnera, puis comment faire. */
function visit(ctx) {
  const scene = (visual, title, text) => h('li', null, h('div', { class: 'visite-scene', 'aria-hidden': 'true' }, visual), h('b', null, title), h('p', null, text));
  const intro = tile('large visite' + (calm() ? '' : ' joue'), 'Promethee dans Maxxed', 'Facultatif', 'Chiffres d’exemple',
    h('div', { class: 'visite-tete' }, badge(), h('div', null, h('h3', null, 'Le prix d’une heure de focus'), h('p', { class: 'note' }, 'Voici ce que tu verras ici en reliant ton compte Promethee.'))),
    h('ul', { class: 'visite-scenes' },
      scene(hourScene(), 'Ton focus, jour par jour', 'Les tokens partis pendant que tu te concentres, ramenés à l’heure.'),
      scene(sessionScene(), 'Le coût de chaque session', 'Session par session : la durée, le montant, les outils et les projets.'),
      scene(noteScene(), 'Un bilan dans ta note du jour', 'Une ligne écrite toute seule dans Promethee, seulement si tu l’actives.')));
  const link = connection(ctx, (connect) => h('div', { class: 'actions' }, button(withLogo('Relier mon compte'), connect, ' pleine', { 'data-fk': 'relier', 'data-vise': true })));
  return [intro, tile('large relier', 'Relier ton compte', 'Trois étapes, une minute', null, link, prometheeGuide(), h('ul', { class: 'ensuite' }, ['Maxxed lit tes sessions de focus : titre, horaires, durée. Elles restent sur ce Mac.', 'Il n’écrit rien dans Promethee, sauf le bilan si tu l’actives.', 'Tu peux délier quand tu veux : tout ce qui a été lu est effacé.', 'La liaison passe par le serveur MCP de Promethee.'].map((t) => h('li', null, t))))];
}
/** La liaison une fois faite : une ligne. Relire, délier et le guide sont derrière « Gérer ». Gardée d'un redessin à l'autre : un message en cours de lecture n'est pas effacé. */
const linkTile = (ctx) => h('details', { class: 'relie large', open: ctx.promethee.status !== 'on' }, accountLine(ctx),
  h('div', { class: 'relie-corps' }, connection(ctx, () => null), h('p', { class: 'note' }, reads), h('details', { class: 'guide revoir' }, h('summary', null, 'Revoir comment relier un compte'), prometheeGuide())));

/** changed : on arrive dans l'onglet, tout se redessine et s'anime. */
export function renderPromethee(host, { focus, main }, ctx, changed) {
  const p = ctx.promethee, on = linked(p);
  if (!on) { if (changed || shown !== 'visite') { shown = 'visite'; kept = null; fill(host, h('div', { class: 'tuiles' }, visit(ctx))); } return; }
  shown = 'relié'; kept ??= { link: linkTile(ctx), note: tile('', 'Un bilan dans ta note du jour', null, null, noteBox(ctx, example())) };
  if (!focus) return fill(host, h('div', { class: 'tuiles' }, tile('large focus', 'Promethee', 'Ton temps de focus', null, crest(), h('p', { class: 'phrase' }, 'Tes sessions de focus n’ont pas pu être lues.')), kept.link));
  const t = focus.totals, days = focus.daily.filter((d) => d.seconds > 0).map((d) => d.date), one = focus.daily.length === 1;
  if (one) picked = focus.daily[0].date; else if (!days.includes(picked)) picked = focus.daily.findLast((d) => d.seconds > 0 && d.cost > 0)?.date ?? days.at(-1) ?? null;
  const share = t.seconds >= 60 && button('Partager mon focus', () => ctx.share({ design: 'focus' }), '', { 'data-fk': 'partage-focus' });
  const chart = h('div', { class: 'onde calendrier', tabindex: 0, role: 'group', 'data-fk': 'calendrier', 'aria-label': `Focus jour par jour. Flèches pour parcourir, Entrée pour voir une journée. ${hours(t.seconds)} de focus en tout.` });
  const day = picked && dayTile(ctx, one ? [] : days, pick);
  function pick(date, to = date) {
    // Une colonne qui regroupe plusieurs jours s'ouvre en période ; un jour s'ouvre dans la tuile du dessous.
    if (date !== to) return set({ periode: 'dates', du: date, au: to });
    picked = date; chart.mark?.(date); day.show(true);
  }
  const tabs = h('div', { class: 'segment', role: 'radiogroup', 'aria-label': 'Mesure' }, Object.entries(MEASURES).map(([k, [label]]) => h('label', null, h('input', { type: 'radio', name: 'mesure-focus', value: k, checked: k === measure, 'data-fk': 'mesure' + k, onchange: () => { measure = k; calendar(chart, focus.daily, pick); chart.redraw(chart.clientWidth); } }), h('span', null, label))));
  const hero = tile('large focus', 'Le prix d’une heure de focus', upper(periodName()), t.dayCost > 0 && t.cost > 0 && `${f.pct(Math.min(1, t.cost / t.dayCost))} du coût part pendant le focus`,
    crest(share), t.seconds > 0 ? h('div', { class: 'focus-tarif' }, price(t, 'promethee'), !one && tabs) : nothing(t, p), t.seconds > 0 && !one && chart, t.seconds > 0 && cloudNote(main));
  fill(host, h('div', { class: 'tuiles' }, hero, day?.el, t.sessions > 0 && sessionsTile(ctx, focus), kept.note, kept.link));
  kept.note.classList.toggle('large', !t.sessions);
  if (t.seconds > 0 && !one) calendar(chart, focus.daily, pick);
  day?.show(changed);
}
