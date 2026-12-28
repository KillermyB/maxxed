// Le temps des graphiques : une colonne par jour, par semaine ou par mois, et la page qu'on feuillette quand tout ne tient pas.
import { h, hideTip } from './dom.js';
import * as f from './format.js';
import { state, set } from './state.js';

export const STEPS = [['jour', 'Jour'], ['semaine', 'Semaine'], ['mois', 'Mois']];
const monday = (d) => f.addDays(d, -((f.parseDay(d).getDay() + 6) % 7));
const KEYS = { jour: (d) => d, semaine: monday, mois: (d) => d.slice(0, 7) };
const count = (daily, step) => new Set(daily.map((d) => KEYS[step](d.date))).size;
/** Les pas qui ont un sens ici : un mois ne sert à rien sur sept jours. */
export const steps = (daily) => STEPS.filter(([k]) => k === 'jour' || (daily.length > { semaine: 7, mois: 31 }[k] && count(daily, k) > 1));
/** Le pas choisi, s'il a un sens sur cette période. Sinon '' : le plus fin qui tient. */
export const chosen = (daily) => (steps(daily).some(([k]) => k === state.pas) ? state.pas : '');

/** Regroupe les jours en colonnes, semaines du lundi et mois du calendrier. Au moins aussi large que `step`, puis de plus en plus jusqu'à tenir dans `max`. */
export function bins(daily, max, step = '') {
  let list = STEPS.map(([k]) => k).slice(Math.max(0, STEPS.findIndex(([k]) => k === step)));
  const kind = list.find((k) => count(daily, k) <= max) ?? 'mois', months = kind === 'mois' ? Math.max(1, Math.ceil(count(daily, 'mois') / max)) : 1;
  const key = months > 1 ? (d) => Math.floor((Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1) / months) : KEYS[kind];
  const out = [];
  let last;
  for (const d of daily) {
    const k = key(d.date);
    if (k !== last) { out.push({ from: d.date, to: d.date, by: {} }); last = k; }
    const b = out.at(-1); b.to = d.date;
    for (const [s, v] of Object.entries(d.bySource ?? {})) { b.by[s] ??= { cost: 0, tokens: 0 }; b.by[s].cost += v.cost ?? v; b.by[s].tokens += v.tokens ?? 0; }
  }
  return Object.assign(out, { step: kind, months });
}
/** Les colonnes d'un graphique : le pas choisi est tenu, même s'il faut feuilleter. */
export function columnsFor(daily, max) { const step = chosen(daily); return bins(daily, step ? Infinity : max, step); }

const whole = (b) => b.from.slice(8) === '01' && f.addDays(b.to, 1).slice(8) === '01';
/** « lundi 28 décembre 2026 », « décembre 2026 », « 22 déc. au 28 déc. 2026 ». */
export const spanLabel = (b) => (b.from === b.to ? f.dayFull(b.from) : whole(b) && b.from.slice(0, 7) === b.to.slice(0, 7) ? f.monthFull(b.from) : `${f.dayShort(b.from)} au ${f.dayYear(b.to)}`);
export const tickLabel = (b, list, days) => (list.step === 'mois' || (list.step !== 'jour' && days > 200) ? f.monthYear(b.from) : f.dayShort(b.from));
/** « par jour », « par semaine », « par mois ». */
export const stepName = (list) => (list.months > 1 ? `par tranche de ${list.months} mois` : { jour: 'par jour', semaine: 'par semaine', mois: 'par mois' }[list.step]);

/** Le choix du pas. Il vaut pour tous les graphiques : leurs colonnes restent alignées. */
export function stepper(daily, id) {
  const list = steps(daily);
  if (daily.length < 2 || list.length < 2) return null;
  const buttons = list.map(([k, label]) => h('button', { type: 'button', 'data-fk': `pas-${id}-${k}`, 'aria-pressed': 'false', onclick: () => set({ pas: k }, { replace: true }) }, label));
  return Object.assign(h('div', { class: 'segment', role: 'group', 'aria-label': 'Une colonne par' }, buttons), { mark: (step) => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(list[i][0] === step))) });
}

const pages = {};
/** Trop de colonnes : la page la plus récente d'abord. « Avant » et « Après », un glissé horizontal ou le clavier mènent aux autres. */
export function page(host, data, width, slot, comfort = 12) {
  const id = host.dataset.fk, size = data.length > Math.floor(width / slot) ? Math.floor(width / comfort) : data.length, most = data.length - size, key = data[0].from + data.step;
  const at = pages[id]?.key === key ? pages[id] : (pages[id] = { key, back: 0 });
  at.back = Math.min(at.back, most);
  if (!most) { host.pager?.remove(); host.pager = host.move = host.onwheel = null; return data; }
  host.move = (n) => {
    const to = Math.max(0, Math.min(most, at.back + n)), moved = to !== at.back;
    if (moved) { at.back = to; hideTip(); host.again(); }
    return moved;
  };
  if (!host.pager) {
    const go = (label, n, name) => h('button', { type: 'button', class: 'pilule discrete', 'data-fk': `page-${id}-${label}`, 'aria-label': name, onclick: () => host.move(n()) }, label), jump = () => Math.max(1, Math.round(host.pager.size * 0.8));
    host.pager = h('div', { class: 'page-temps' }, h('p', { class: 'mono', role: 'status' }), h('div', { class: 'jour-pas' }, go('Avant', jump, 'Colonnes d’avant'), go('Après', () => -jump(), 'Colonnes d’après')));
    let rest = 0;
    host.onwheel = (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault(); rest += e.deltaX;
      const n = Math.trunc(rest / comfort);
      if (n) { rest -= n * comfort; host.move(-n); }
    };
  }
  const first = most - at.back, seen = Object.assign(data.slice(first, first + size), { step: data.step, months: data.months }), [before, after] = host.pager.querySelectorAll('button');
  host.pager.size = size; host.pager.firstChild.textContent = `${f.dayShort(seen[0].from)} au ${f.dayYear(seen.at(-1).to)}`;
  before.disabled = !first; after.disabled = !at.back;
  if (host.nextSibling !== host.pager) host.after(host.pager);
  return seen;
}

/** Le clavier d'un graphique : une colonne à la fois, et la page d'à côté une fois au bord. */
export function steer(host, { count: n, current, pick, leave, open }) {
  host.point = pick;
  host.onkeydown = (e) => {
    const at = current(), go = { ArrowLeft: at < 0 ? n - 1 : Math.max(0, at - 1), ArrowRight: Math.min(n - 1, at + 1), Home: 0, End: n - 1 }[e.key];
    if (go !== undefined) {
      e.preventDefault();
      if (go === at && host.move?.(e.key === 'ArrowLeft' || e.key === 'Home' ? 1 : -1)) return host.point(go);
      pick(go);
    } else if (e.key === 'Escape') leave(); else if (e.key === 'Enter' && at >= 0) open(at);
  };
}
