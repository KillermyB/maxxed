// La phrase qui accompagne l'image : écrite avec les mêmes chiffres, jamais un nom de projet ni de tâche, aucun montant quand ils sont masqués.
import * as f from '../format.js';
import { state } from '../state.js';
import { LIEN } from './toile.js';

const SIGNE = `Compté sur mon Mac avec Maxxed : https://${LIEN}`;
const upper = (s) => s[0].toUpperCase() + s.slice(1);
/** « 220 M de tokens », « 4 500 tokens ». */
const tokens = (n) => { const t = f.tokens(n); return `${t}${/(M|Md)$/.test(t) ? ' de' : ''} tokens`; };
const spell = (s) => f.duration(s * 1000).replace(/\u00a000$/, ''), hours = (s) => (s < 172800 ? spell(s) : `${f.int(s / 3600)}\u00a0h`);

/** « en 30 jours », « aujourd’hui », « depuis le 3 août 2026 » : se place après un nom ou en tête de phrase. */
function span(F, days) {
  if (F.oneDay) return F.from === f.iso(new Date()) ? 'aujourd’hui' : `le ${f.dayYear(F.from)}`;
  if (state.periode === 'mois') return 'ce mois-ci';
  if (state.periode === 'tout') return `depuis le ${f.dayYear(F.from)}`;
  return state.periode === 'dates' ? `du ${F.dates}` : `en ${days} jours`;
}

/** Chaque phrase dit pour quel dessin elle est faite. Une phrase sans matière rend null : elle n'est pas proposée. */
const PHRASES = [
  ['focus', ({ F, focus, when }) => focus && F.amounts && focus.perHour != null && focus.cost > 0
    && `${upper(when)} : ${hours(focus.seconds)} de focus, ${f.cost(focus.cost)} de tokens pendant ce temps. Mon heure de concentration vaut ${f.axisCost(focus.perHour)}.`],
  ['focus', ({ F, focus, when }) => focus && !F.amounts && focus.tokens > 0 && `${upper(when)} : ${hours(focus.seconds)} de focus, et ${tokens(focus.tokens)} brûlés par mes agents pendant ce temps.`],
  ['multiple', ({ F, when, about }) => F.ratio >= 1 && (F.amounts
    ? `Mes abonnements IA : ${f.cost(F.paid)}. Ce que j’en ai sorti ${when} : ${about}${f.cost(F.covered)} de tokens. Je crois qu’on est quittes.`
    : `Mes abonnements IA, remboursés ${f.times(F.ratio).replace(/^×\s/, '')} fois ${when}. Je crois qu’on est quittes.`)],
  ['multiple', ({ F, when }) => F.ratio > 0 && F.ratio < 1 && `Mes abonnements IA sont remboursés à ${f.pct(F.ratio)} ${when}. Il me reste du boulot.`],
  ['ticket', ({ F, when, about }) => F.amounts && F.total > 0 && (F.paid > 0 && F.saved > 0
    ? `L’addition ${when} au tarif API : ${about}${F.hero}. Heureusement, je suis au menu : ${f.cost(F.paid)}.`
    : `L’addition ${when} au tarif API : ${about}${F.hero}. Et je n’ai même pas pris de dessert.`)],
  ['ticket', ({ F, when }) => F.calls > 99 && `${f.int(F.calls)} appels à des IA ${when}. Un collègue m’aurait bloqué depuis longtemps.`],
  ['egaliseur', ({ F, days, when }) => { const s = F.rawTokens / (days * 86400); return !F.oneDay && s >= 1 && `${upper(tokens(F.rawTokens))} ${when}, soit ${f.int(s)} par seconde. Même quand je dors.`; }],
  ['egaliseur', ({ F, when, about }) => { const b = F.rhythm.best, d = b && F.rhythm.unit === 'jour' && F.rhythm.of > 2 && F.rhythm.days[b.from]; return d && F.amounts && b.cost > 0 && `Mon record ${when} : ${about}${f.cost(b.cost)} de tokens en une seule journée, le ${f.dayShort(d.date)}. Je ne m’excuse pas.`; }],
  ['jours', ({ F }) => { const r = F.rhythm; return r.unit === 'jour' && r.streak > 2 && `${f.int(r.streak)} jours d’affilée avec mes agents. Eux ne fatiguent pas.`; }],
  ['jours', ({ F }) => { const r = F.rhythm; return r.unit === 'jour' && r.of > 2 && r.active < r.of && r.active > 1 && `${f.int(r.active)} jours sur ${f.int(r.of)} avec mes agents. Les autres, je les ai laissés respirer.`; }],
  ['resume', ({ F, when }) => F.names && `Mon équipe ${when} : ${F.names}. ${upper(tokens(F.rawTokens))}, zéro réunion.`],
];

/** Toutes les phrases possibles, celles du dessin choisi d'abord, le focus avant tout quand Promethee est relié. */
export function phrases(F, { design, focus = null, days }) {
  const t = focus?.totals, seen = { F, days, when: span(F, days), about: F.guessed ? 'environ ' : '', focus: !F.filtered && t?.seconds >= 300 ? t : null };
  const rank = (k) => (k === 'focus' ? 0 : k === design ? 1 : 2);
  return PHRASES.map(([k, write]) => [rank(k), write(seen)]).filter(([, text]) => text).sort((a, b) => a[0] - b[0]).map(([, text]) => `${text.replace('..', '.')}\n\n${SIGNE}`); // « le 2 déc. » finit déjà par un point
}

/** La phrase d'une seule session de focus. */
export const focusPhrase = (s) => `${upper(hours(s.seconds))} de focus, ${s.cost > 0 ? `${f.cost(s.cost)} de tokens pendant ce temps${s.perHour != null ? ` (${f.axisCost(s.perHour)}/h)` : ''}` : 'sans un seul token'}.\n\n${SIGNE}`;

/** Copie le texte ; si le navigateur refuse, le laisse sélectionné. Rend la phrase à afficher. */
export async function copyText(text, area) {
  try { await navigator.clipboard.writeText(text); return 'Phrase copiée.'; }
  catch { area?.select(); return 'La phrase est sélectionnée : copie-la avec ⌘C.'; }
}
