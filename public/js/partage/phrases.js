// La phrase qui accompagne l'image : écrite avec les mêmes chiffres, jamais un nom de projet ni de session, aucun montant quand ils sont masqués.
import * as f from '../format.js';
import { state } from '../state.js';
import { LIEN } from './toile.js';
import { peak } from './cadran.js';
import { duel } from './duel.js';
import { ROMAN } from './romans.js';
import { BILANS, rank as weekRank } from './semaine.js';
import { AURAS, deed } from '../paliers.js';

const SIGNE = `Compté sur mon Mac avec Maxxed : https://${LIEN}`;
const upper = (s) => s[0].toUpperCase() + s.slice(1);
/** « 220 M de tokens », « 4 500 tokens ». */
const tokens = (n) => { const t = f.tokens(n); return `${t}${/(M|Md)$/.test(t) ? ' de' : ''} tokens`; };
const spell = (s) => f.duration(s * 1000).replace(/\u00a000$/, ''), hours = (s) => (s < 172800 ? spell(s) : `${f.int(s / 3600)}\u00a0h`);

/** « en 30 jours », « aujourd’hui », « depuis le 3 août 2026 » : se place après un nom ou en tête de phrase. */
function span(F, days) {
  const today = f.iso(new Date());
  if (F.records) return `depuis le ${f.dayYear(F.from)}`;
  if (F.week) return F.to >= f.addDays(today, -7) ? 'la semaine dernière' : `du ${F.dates}`;
  if (F.oneDay) return F.from === today ? 'aujourd’hui' : `le ${(F.from.slice(0, 4) === today.slice(0, 4) ? f.dayShort : f.dayYear)(F.from)}`;
  if (state.periode === 'mois') return 'ce mois-ci';
  if (state.periode === 'tout') return `depuis le ${f.dayYear(F.from)}`;
  return state.periode === 'dates' ? `du ${F.dates}` : `en ${days} jours`;
}

/** Chaque phrase dit pour quel dessin elle est faite. Courte, une seule idée, sans accord qui suppose un genre. Une phrase sans matière rend null : elle n'est pas proposée. */
const PHRASES = [
  ['semaine', ({ F }) => F.week && F.ratio >= 3 && `${weekRank(F).title}, rang ${weekRank(F).glyph}${weekRank(F).plus ? '+' : ''}. Mes agents ont farmé de l’aura à ma place.`],
  ['semaine', ({ F, about }) => F.week && F.amounts && F.ratio >= 1.05 && `Ma semaine d’IA : ${about}${f.cost(F.total)} de tokens. Mes abonnements, remboursés ${f.fold(F.ratio)} fois.`],
  ['semaine', ({ F }) => F.week?.best && F.amounts && `Mon meilleur jour de la semaine : ${weekday(F)}, ${F.week.about ? 'environ ' : ''}${f.cost(F.week.best.cost)} de tokens. Les autres jours, je faisais semblant.`],
  ['semaine', ({ F }) => F.week?.best && `Le ${weekday(F)}, mes agents ont tout donné. Le reste de la semaine, ils ont fait des réunions.`],
  ['semaine', ({ F, when }) => F.week && `${upper(tokens(F.rawTokens))} ${when}. On remet les compteurs à zéro, et on recommence.`],

  ['palier-serie', ({ F }) => F.records?.serie && `${did(F, 'serie')} avec mes agents. Je n’ai rien fait de spécial, l’aura monte toute seule.`],
  ['palier-serie', ({ F }) => F.records?.serie && `Palier ${aura(F, 'serie')} débloqué : ${did(F, 'serie')}. Personne n’a demandé, je précise quand même.`],
  ['palier-serie', ({ F }) => F.records?.serie && `${did(F, 'serie')} sans lâcher mes agents. À ce stade, c’est de l’aura farming.`],
  ['palier-jour', ({ F }) => F.records?.jour && F.amounts && `${did(F, 'jour')}. Mes agents farmaient, moi je buvais un café.`],
  ['palier-jour', ({ F }) => F.records?.jour && F.amounts && `Palier ${aura(F, 'jour')} débloqué : ${did(F, 'jour')}. Très calme, très cher.`],
  ['palier-jour', ({ F }) => F.records?.jour && `Palier ${aura(F, 'jour')} débloqué. Mes agents ont farmé, j’ai gardé l’aura.`],
  ['palier-total', ({ F }) => F.records?.total && `${did(F, 'total')}. Palier ${aura(F, 'total')} débloqué, sans forcer.`],
  ['palier-total', ({ F }) => F.records?.total && `${did(F, 'total')} au compteur. Je ne regarde même plus, c’est ça l’aura.`],

  ['focus', ({ F, focus, about }) => focus?.cost > 0 && F.amounts && `${hours(focus.seconds)} de focus, ${about}${f.cost(F.total)} de tokens. Ma concentration a un prix.`],
  ['focus', ({ F, focus, near }) => focus?.cost > 0 && F.amounts && `Je me concentre, mes agents dépensent : ${near}${f.cost(focus.cost)} en ${hours(focus.seconds)}.`],
  ['focus', ({ F, focus, near }) => focus?.cost > 0 && F.amounts && focus.perHour >= 1 && `À ${near}${f.axisCost(focus.perHour)} l’heure de focus, j’évite de regarder mon téléphone.`],
  ['focus', ({ F, focus, near }) => focus?.cost > 0 && F.amounts && `${upper(hours(focus.seconds))} sans regarder mon téléphone. Mes agents en ont profité pour brûler ${near}${f.cost(focus.cost)}.`],
  ['focus', ({ F, focus }) => focus?.tokens > 0 && `${upper(hours(focus.seconds))} de focus, ${tokens(F.rawTokens)}. On ne sait plus qui aide qui.`],
  ['focus', ({ focus }) => focus?.tokens > 0 && `Moi : ${hours(focus.seconds)} de focus. Mes agents : ${tokens(focus.tokens)}. Travail d’équipe.`],

  ['multiple', ({ F, when, about }) => F.ratio >= 1 && F.amounts && `Mes abonnements IA : ${f.cost(F.paid)}. Ce que j’en ai sorti ${when} : ${about}${f.cost(F.covered)}. On est quittes.`],
  ['multiple', ({ F, about }) => F.ratio >= 1 && F.amounts && `J’ai payé ${f.cost(F.paid)}, j’ai consommé ${about}${f.cost(F.covered)}. Ne le dites à personne.`],
  ['multiple', ({ F }) => F.ratio >= 2 && `Abonnement IA, formule buffet à volonté. J’en suis à ${whole(F.ratio)} assiettes.`],
  ['multiple', ({ F, when }) => F.ratio >= 1.05 && `Mes abonnements IA, remboursés ${f.fold(F.ratio)} fois ${when}. Mon banquier ne comprend pas, moi non plus.`],
  ['multiple', ({ F, when }) => F.ratio > 0 && F.ratio < 1 && `Mes abonnements IA sont remboursés à ${f.pct(F.ratio)} ${when}. Il me reste du boulot.`],
  ['multiple', ({ F }) => F.ratio > 0 && F.ratio < 1 && `${upper(f.pct(F.ratio))} de mes abonnements IA amortis. C’est déjà mieux que la salle de sport.`],

  ['romans', ({ F, when }) => F.rawTokens >= 10 * ROMAN && `${f.int(F.rawTokens / ROMAN)} romans lus, relus et écrits par mes agents ${when}. Moi, j’en suis au premier chapitre.`],
  ['romans', ({ F, when }) => F.rawTokens >= 10 * ROMAN && `Mes agents ont avalé l’équivalent de ${f.int(F.rawTokens / ROMAN)} romans ${when}. Aucun n’a su me dire la fin.`],

  ['duel', ({ F, when }) => { const d = pair(F); return d && d.part > 50 && `${d.a.name} ${f.pct(d.part / 100)}, ${d.b.name} ${f.pct(1 - d.part / 100)} ${when}. Je ne prends pas parti, je paie les deux.`; }],
  ['duel', ({ F, when }) => { const d = pair(F); return d && `${d.a.name} contre ${d.b.name} ${when} : ${d.part} à ${100 - d.part}. L’arbitre, c’est ma carte bancaire.`; }],

  ['cadran', ({ F }) => F.clock.some((c) => c.cost > 0) && `Mon heure de pointe avec mes agents : ${f.hour(peak(F.clock).best.hour).replace(' ', '\u00a0')}. Prière de ne pas déranger.`],
  ['cadran', ({ F }) => { const n = F.clock.some((c) => c.cost > 0) && peak(F.clock).night; return n >= 0.05 && `${f.pct(n)} de mes tokens partent entre 22 h et 6 h. Mes agents ne disent rien, mon réveil si.`; }],

  ['modeles', ({ F, when }) => { const [name, cost] = F.models[0] ?? []; return cost > 0 && F.models.length > 1 && `${name} fait ${f.pct(cost / F.total)} du travail ${when}. Les autres regardent.`; }],
  ['modeles', ({ F, when }) => { const n = F.models.filter(([, c]) => c > 0).length; return n > 1 && `${f.int(n)} modèles d’IA ${when}, et c’est toujours moi qui relis.`; }],

  ['ticket', ({ F, when, about }) => F.amounts && F.total > 0 && `L’addition ${when} : ${about}${F.hero} de tokens. Et je n’ai même pas pris de dessert.`],
  ['ticket', ({ F, when, about }) => F.amounts && F.total > 0 && F.paid > 0 && F.saved > 0 && `L’addition ${when} : ${about}${F.hero}. Heureusement, je suis au menu : ${f.cost(F.paid)}.`],
  ['ticket', ({ F, when, about }) => F.amounts && F.total >= 20 && `${upper(about + F.hero)} de tokens ${when}. À ce prix-là, je dis s’il te plaît et merci.`],
  ['ticket', ({ F, when }) => F.calls > 99 && `${f.int(F.calls)} appels à des IA ${when}. Et toujours pas rappelé ma mère.`],
  ['ticket', ({ F, when }) => F.calls > 99 && `${f.int(F.calls)} appels à des IA ${when}. Un collègue aurait changé de numéro.`],

  ['egaliseur', ({ F, days, when }) => { const s = F.rawTokens / (days * 86400); return !F.oneDay && s >= 1 && `${upper(tokens(F.rawTokens))} ${when}, soit ${f.int(s)} par seconde. Même quand je dors.`; }],
  ['egaliseur', ({ F, when }) => F.rawTokens >= 1e6 && `${upper(tokens(F.rawTokens))} ${when}. Tout ça pour centrer un bouton.`],
  ['egaliseur', ({ F, when }) => F.rawTokens >= 1e6 && `${upper(tokens(F.rawTokens))} ${when}. J’ai relu les trois premiers.`],
  ['egaliseur', ({ F, when, about }) => { const b = F.rhythm.best, d = b && F.rhythm.unit === 'jour' && F.rhythm.of > 2 && F.rhythm.days[b.from]; return d && F.amounts && b.cost > 0 && `Mon record ${when} : ${about}${f.cost(b.cost)} de tokens en une journée, le ${f.dayShort(d.date)}. Je ne m’excuse pas.`; }],

  ['jours', ({ F }) => { const r = F.rhythm; return r.unit === 'jour' && r.streak > 2 && `${f.int(r.streak)} jours d’affilée avec mes agents. Eux ne fatiguent pas.`; }],
  ['jours', ({ F }) => { const r = F.rhythm; return r.unit === 'jour' && r.of > 2 && r.active < r.of && r.active > 1 && `${f.int(r.active)} jours sur ${f.int(r.of)} avec mes agents. ${r.of - r.active > 1 ? 'Les autres, ils ont eu' : 'L’autre, ils ont eu'} congé.`; }],
  ['jours', ({ F }) => { const r = F.rhythm; return r.unit === 'jour' && r.streak > 6 && `${f.int(r.streak)} jours d’affilée à parler à des IA. Mes plantes attendent leur tour.`; }],

  ['arcades', ({ F, when }) => F.rawTokens >= 1e6 && `${upper(tokens(F.rawTokens))} ${when}. La nuit, on voit mes agents depuis l’espace.`],
  ['aqueduc', ({ F, when }) => F.rawTokens >= 1e6 && !F.oneDay && `${upper(tokens(F.rawTokens))} ${when}. J’ai laissé un feu allumé pour chaque journée.`],
  ['balance', ({ F, when }) => F.ratio > 1 && `J’ai pesé mes abonnements contre mes tokens ${when}. La balance n’a pas hésité.`],
  ['constellation', ({ F }) => { const r = F.rhythm; return r.unit === 'jour' && r.active > 2 && `${f.int(r.active)} jours avec mes agents, reliés comme des étoiles. J’ai appelé ça la Grande Facture.`; }],

  ['resume', ({ F, when }) => F.names && `Mon équipe ${when} : ${F.names}. ${upper(tokens(F.rawTokens))}, zéro réunion.`],
  ['resume', ({ F, when }) => F.names && `${F.names} ${F.who.length > 1 ? 'bossent' : 'bosse'}, moi je dis «\u00a0continue\u00a0». ${upper(tokens(F.rawTokens))} ${when}.`],
  ['resume', ({ F, when, about }) => F.amounts && F.total >= 20 && `On m’avait dit «\u00a0l’IA, c’est gratuit\u00a0». ${upper(about + F.hero)} ${when}.`],
  ['resume', ({ F, when }) => F.names && `${upper(tokens(F.rawTokens))} ${when}. J’ai surtout appuyé sur Entrée.`],
];
const did = (F, id) => deed(F.records[id], F.records.unit), aura = (F, id) => AURAS[F.records[id].level - 1];
const weekday = (F) => f.WEEKDAYS[(f.parseDay(F.week.best.date).getDay() + 6) % 7];
const pair = (F) => (F.who.length > 1 ? duel(F, 1) : null);
const whole = (n) => f.int(Math.floor(n));

/** Une carte Promethee raconte la même chose qu'un dessin de Maxxed : elle prend aussi ses phrases. */
const LIKE = { arcades: 'egaliseur', balance: 'multiple', constellation: 'jours', sablier: 'focus', aqueduc: 'egaliseur' };
/** Toutes les phrases possibles, celles du dessin choisi d'abord, puis le focus quand Promethee est relié. mine : combien sont faites pour ce dessin. */
export function phrases(F, { design, focus = null, days }) {
  const t = focus?.totals, seen = { F, days, when: span(F, days), about: F.guessed ? 'environ ' : '', focus: !F.filtered && t?.seconds >= 300 ? t : null, near: t?.estimated > 0.5 ? 'environ ' : '' };
  const rank = (k) => (k === design || k === LIKE[design] || (k === 'semaine' && BILANS.includes(design)) ? 0 : k === 'focus' ? 1 : 2);
  const list = PHRASES.map(([k, write]) => [rank(k), write(seen)]).filter(([, text]) => text).sort((a, b) => a[0] - b[0]);
  return Object.assign(list.map(([, text]) => `${text.replace('..', '.')}\n\n${SIGNE}`), { mine: list.filter(([r]) => !r).length }); // « le 2 déc. » finit déjà par un point
}

/** La phrase d'une seule session de focus. */
export const focusPhrase = (s) => `${upper(hours(s.seconds))} de focus, ${s.cost > 0 ? `${f.cost(s.cost)} de tokens pendant ce temps${s.perHour != null ? ` (${f.axisCost(s.perHour)}/h)` : ''}` : 'sans un seul token'}.\n\n${SIGNE}`;

/** Copie le texte ; si le navigateur refuse, le laisse sélectionné. Rend la phrase à afficher. */
export async function copyText(text, area) {
  try { await navigator.clipboard.writeText(text); return 'Phrase copiée.'; }
  catch { area?.select(); return 'La phrase est sélectionnée : copie-la avec ⌘C.'; }
}
