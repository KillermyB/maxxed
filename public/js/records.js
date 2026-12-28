// La rubrique Records de l'onglet Analyse : la plus longue série, le meilleur jour, et les paliers. Toujours sur tout l'historique, sans la période ni les filtres de la page.
import { h, fill, hideTip, onWidth, showTip, telling } from './dom.js';
import * as f from './format.js';
import * as api from './api.js';
import { set, hasFilter } from './state.js';
import { cell, cells, grid } from './charts.js';
import { calm } from './gestes.js';
import { aura, partAt, zoom } from './aura.js';
import { AURAS, deed, figure, nowSeen, records, unseen } from './paliers.js';
import { sourceClass } from './sources.js';
import { empty, tile } from './views.js';

let known = null, seen = null, shown = null;
/** Tout l'historique et ses records : { main, R, hours }. La même demande que la période « Tout », donc souvent déjà faite. */
export async function history(ctx) {
  const today = f.iso(new Date()), main = await api.overview({ from: ctx.firstEvent ? f.iso(new Date(ctx.firstEvent)) : f.addDays(today, -29), to: today, cloud: 1 });
  const key = JSON.stringify([ctx.settings.displayCurrency, ctx.settings.fxRate]);
  if (known?.main !== main || known.key !== key) known = { main, key, R: records(main.daily) };
  seen = ctx.settings.aurasVues;
  const { best, unit, days } = known.R;
  if (!known.hours && best && unit === 'jour') {
    const date = days[best.from].date, own = Object.keys(days[best.from].by);
    known.hours = await Promise.all(own.map(async (source) => [source, (await api.overview({ from: date, to: date, source })).heatmap])).catch(() => null);
  }
  return known;
}
/** Combien de paliers atteints depuis la dernière visite. */
export const unread = () => (known ? unseen(known.R, seen).length : 0);
export const restartRecords = () => { shown = null; };

/** De petites colonnes de carreaux, à la même matière que l'égaliseur. list : [{ by, name }]. */
const HIGH = 88, STEP = 8;
function columns(list, label) {
  const host = h('div', { class: 'record-plan', role: 'img', 'aria-label': label });
  onWidth(host, (W) => {
    // Une très longue série tient quand même : plusieurs jours par colonne.
    const pack = Math.ceil(list.length / Math.floor(W / 7)), cols = [];
    list.forEach((d, i) => { const at = Math.floor(i / pack), c = cols[at] ??= { by: {}, names: [], cost: 0 }; c.names.push(d.name); for (const [k, v] of Object.entries(d.by)) { (c.by[k] ??= { cost: 0 }).cost += v.cost; c.cost += v.cost; } });
    const pitch = Math.min(30, W / cols.length), gap = pitch > 12 ? 3 : 2, w = pitch - gap, r = Math.min(2, w / 3), rows = HIGH / STEP, unit = Math.max(...cols.map((c) => c.cost)) / rows || 1;
    const lit = cols.map((c, i) => h('g', { class: 'record-colonne', vars: { '--k': (i / cols.length).toFixed(3) } }, cells(c.by, 'cost', unit).map(([key, a, z]) => { let d = ''; for (let n = a; n < z; n++) d += cell(i * pitch, HIGH - (n + 1) * STEP + 1, w, STEP - 2, r); return d && h('path', { class: sourceClass(key), d }); })));
    host.replaceChildren(h('svg', { width: W, height: HIGH, 'aria-hidden': 'true' }, grid(cols.map((_, i) => i * pitch), rows, HIGH, STEP, 2, w, r), lit));
    host.onpointermove = (e) => { const c = cols[Math.floor((e.clientX - host.getBoundingClientRect().left) / pitch)]; if (!c) return hideTip(); showTip(e.clientX, e.clientY, [h('strong', null, f.cost(c.cost)), h('span', { class: 'bulle-date' }, c.names.length > 1 ? `${c.names[0]} au ${c.names.at(-1)}` : c.names[0])]); };
    host.onpointerleave = hideTip;
  });
  return host;
}

/** L'aura d'un palier. Atteint : aux couleurs de ses outils. Le suivant s'allume au fil du tour. Les autres attendent, éteints. */
function halo(tier) {
  const rings = Array.from({ length: tier.level }, () => ({})), size = 50 * zoom(tier.level);
  for (const c of aura(tier.level)) {
    const cls = tier.on ? sourceClass(partAt(tier.parts, c.at)) : tier.next && c.at < tier.progress ? 'allumee' : 'eteinte', s = size * 0.058 * c.z, x = c.x * size, y = c.y * size, u = [Math.cos(c.a) * s, Math.sin(c.a) * s];
    rings[c.ring][cls] = (rings[c.ring][cls] ?? '') + `M${[[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => `${(x + a * u[0] / 2 - b * u[1] / 2).toFixed(2)} ${(y + a * u[1] / 2 + b * u[0] / 2).toFixed(2)}`).join('L')}z`;
  }
  return h('svg', { viewBox: '-51 -51 102 102', 'aria-hidden': 'true' }, rings.map((by, i) => h('g', { class: 'couronne', vars: { '--r': i } }, Object.entries(by).map(([cls, d]) => h('path', { class: cls, d })))));
}

function coin(tier, i, { R, fresh, ctx }) {
  const name = AURAS[tier.level - 1], [value, unit] = figure(tier, R.unit), what = deed(tier, R.unit), last = R.latest === tier;
  const now = tier.family === 'total' ? f.tokens(R.tokens) : tier.family === 'jour' ? f.cost(R.best?.cost ?? 0) : f.int(R.live?.n ?? 0), goal = tier.family === 'total' ? f.tokens(tier.goal) : tier.family === 'jour' ? f.axisCost(f.toUsd(tier.goal)) : f.int(tier.goal);
  const state = tier.on ? `Atteint le ${f.dayYear(tier.date)}` : tier.next ? (tier.family === 'serie' ? `En cours : ${now} sur ${goal}` : `${now} sur ${goal}`) : 'Pas encore atteint';
  const tip = telling(() => [h('strong', null, name), h('span', null, what), h('span', { class: 'bulle-date' }, state)]);
  const inner = [halo(tier), h('span', { class: 'palier-coeur' }, h('b', { 'data-long': value.length > 3 }, value), h('small', null, unit === 'semaines' ? 'sem.' : unit))];
  const props = { class: 'palier', 'data-fk': `palier-${tier.family}-${tier.level}`, 'data-dernier': last, 'data-neuf': fresh.includes(tier), vars: { '--k': i }, ...tip };
  return h('li', null, tier.on
    ? h('button', { ...props, type: 'button', 'aria-label': `${name}, ${what}. ${state}. Partager`, onclick: () => { hideTip(); ctx.share({ palier: { famille: tier.family, niveau: tier.level } }); } }, inner)
    : h('div', { ...props, tabindex: 0, role: 'img', 'data-loin': !tier.next, 'aria-label': `${name}, ${what}. ${state}.` }, inner));
}

export function renderRecords(host, whole, ctx, changed) {
  if (!changed && shown === whole) return;
  const { main, R, hours } = whole, { days, record, live, best } = R, week = R.unit === 'semaine';
  shown = whole;
  if (!best || !record) return fill(host, empty('Ton premier record arrive avec ton premier jour d’usage.'));
  const fresh = unseen(R, ctx.settings.aurasVues), on = live === record;
  const units = (n) => (week ? f.plural(n, 'semaine') : f.plural(n, 'jour')), dates = (a, z) => (a === z ? f.dayYear(a) : `${f.dayShort(a)} au ${f.dayYear(z)}`);
  const [before, figures, after] = f.parts(f.cost(best.cost)), start = days[best.from].date, end = days[best.to].date;
  const open = () => set({ vue: 'apercu', periode: 'dates', du: start, au: end, source: '', projet: '', modele: '' });
  const ofBest = !week && hours ? Array.from({ length: 24 }, (_, hr) => ({ name: f.hourSpan(hr), by: Object.fromEntries(hours.map(([key, heat]) => [key, { cost: heat.filter((c) => c[1] === hr).reduce((n, c) => n + c[2], 0) }])) })) : days.slice(best.from, best.to + 1).map((d) => ({ name: f.dayYear(d.date), by: d.by }));

  const serie = tile('record', week ? 'Semaines d’affilée' : 'Jours d’affilée', null, on ? 'en cours' : live ? `en cours : ${units(live.n)}` : 'pas de série en cours',
    h('strong', { class: on ? 'cle-constat' : null }, f.int(record.n), h('small', null, ' ' + (week ? 'semaines' : 'jours'))), h('p', null, dates(days[record.from].date, days[record.to].date)),
    columns(days.slice(record.from, record.to + 1).map((d) => ({ name: f.dayYear(d.date), by: d.by })), `Usage de chaque jour de la série, ${units(record.n)}`));
  const peak = tile('record', week ? 'Meilleure semaine' : 'Meilleur jour', null, R.apart && 'hors Claude cloud',
    h('strong', { class: end === f.iso(new Date()) ? 'cle-constat' : null }, before && h('small', null, before), figures, after && h('small', null, after)), h('p', null, h('button', { type: 'button', class: 'lien', 'data-fk': 'record-jour', onclick: open }, week ? dates(start, end) : f.dayFull(start))),
    columns(ofBest, week ? 'Usage de chaque jour de cette semaine' : 'Usage de cette journée, heure par heure'));

  const names = { serie: ['D’affilée', live ? `en cours : ${units(live.n)}` : null], jour: [week ? 'En une semaine' : 'En un jour', `record : ${f.cost(best.cost)}`], total: ['Tokens', f.tokens(R.tokens)] };
  const rows = R.families.map(({ id, tiers }, j) => h('div', { class: 'paliers-rang' }, h('h3', null, names[id][0], names[id][1] && h('span', null, names[id][1])), h('ul', null, tiers.map((x, i) => coin(x, i + j, { R, fresh, ctx })))));
  const wall = tile('large', 'Paliers', `${R.won} sur ${R.of}`, `depuis le ${f.dayYear(main.range.from)}${hasFilter() ? ', sans les filtres' : ''}`,
    h('div', { class: 'paliers' }, h('ol', { class: 'paliers-noms', 'aria-hidden': 'true' }, AURAS.map((n) => h('li', null, n))), rows));

  fill(host, h('div', { class: 'tuiles records', 'data-entree': changed && !calm() }, serie, peak, wall));
  if (fresh.length) {
    const next = nowSeen(R, ctx.settings.aurasVues);
    ctx.settings = { ...ctx.settings, aurasVues: next }; seen = next;
    api.saveSettings({ aurasVues: next }).catch(() => {}); // disque plein : ils se fêteront encore une fois
  }
}
