import { iso, addDays, parseDay } from './format.js';
import { isOn, safeProject } from './anon.js';

export const VIEWS = [['apercu', 'Aperçu'], ['analyse', 'Analyse'], ['records', 'Records'], ['sessions', 'Sessions'], ['promethee', 'Promethee'], ['couverture', 'Couverture'], ['reglages', 'Réglages']];
/** Deux vues rangées sous l'onglet d'une autre : une rubrique les ouvre. */
export const HOME = { records: 'analyse', couverture: 'reglages' };
export const PERIODS = [['jour', 'Auj.', 'aujourd’hui'], ['7j', '7 j', 'les 7 derniers jours'], ['30j', '30 j', 'les 30 derniers jours'], ['mois', 'Mois', 'ce mois'], ['tout', 'Tout', 'tout l’historique'], ['dates', 'Dates', 'les dates choisies']];
const DEFAULTS = { vue: 'apercu', periode: '30j', du: '', au: '', source: '', projet: '', modele: '', mesure: 'cout', pas: '', q: '', tri: 'cost', liste: '' };
/** Aucun agent de code avant : le service ne compte rien de plus ancien. */
export const FIRST_DAY = '2020-01-01';
/** Un vrai jour, entre ce premier jour et aujourd'hui. Une année en cours de frappe, « 0002 », n'en est pas un. */
export const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= FIRST_DAY && v <= iso(new Date()) && iso(parseDay(v)) === v;

export const state = { ...DEFAULTS };
let listener = () => {};

export function readUrl() {
  const p = new URLSearchParams(location.search);
  for (const k in DEFAULTS) state[k] = p.get(k) ?? DEFAULTS[k];
  if (!VIEWS.some(([k]) => k === state.vue)) state.vue = DEFAULTS.vue;
  if (!PERIODS.some(([k]) => k === state.periode)) state.periode = DEFAULTS.periode;
  state.projet = safeProject(state.projet);
  if (isOn()) state.q = '';
  if (state.mesure !== 'tokens') state.mesure = 'cout';
  if (!['jour', 'semaine', 'mois'].includes(state.pas)) state.pas = '';
  if (state.tri !== 'recent') state.tri = 'cost';
  if (state.liste !== 'focus') state.liste = '';
  if (state.periode === 'dates' && !(isDay(state.du) && isDay(state.au))) Object.assign(state, { periode: '30j', du: '', au: '' });
}

export function set(patch, { replace = false } = {}) {
  const before = { ...state };
  Object.assign(state, patch);
  if (state.periode !== 'dates') { state.du = ''; state.au = ''; }
  const p = new URLSearchParams();
  for (const k in DEFAULTS) if (state[k] !== DEFAULTS[k]) p.set(k, state[k]);
  const url = p.size ? '?' + p : location.pathname;
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  listener(before);
}

export function onChange(fn) {
  listener = fn;
  addEventListener('popstate', () => { const before = { ...state }; readUrl(); fn(before); });
}

/** firstDay : le premier jour compté, donné par le service. */
export function range(firstDay) {
  const today = iso(new Date());
  switch (state.periode) {
    case 'jour': return { from: today, to: today };
    case '7j': return { from: addDays(today, -6), to: today };
    case 'mois': return { from: today.slice(0, 8) + '01', to: today };
    case 'tout': return { from: firstDay ?? addDays(today, -29), to: today, cloud: 1 };
    case 'dates': return state.du <= state.au ? { from: state.du, to: state.au } : { from: state.au, to: state.du };
    default: return { from: addDays(today, -29), to: today };
  }
}
export const filters = () => ({ source: state.source, project: state.projet, model: state.modele });
export const hasFilter = () => !!(state.source || state.projet || state.modele);
export const periodName = () => PERIODS.find(([k]) => k === state.periode)[2];
