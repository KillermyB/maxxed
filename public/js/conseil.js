// La formule payée est-elle la bonne ? Le service juge d'après les quotas relevés (src/conseil.js) ; ici, une phrase, puis un mois de semaines par abonnement.
import { h, hideTip, showTip } from './dom.js';
import { grow } from './gestes.js';
import * as f from './format.js';
import { providerClass, providerName } from './sources.js';

const DAY = 864e5, MONTH = 30 * DAY;
const day = (t) => f.dayShort(f.iso(new Date(t)));
const mark = (text) => h('span', { class: 'cle-constat' }, text);
const top = (p) => f.pct(Math.min(100, p.top) / 100);

/** La phrase du haut : [ce qui se lit en grand, ce qui l'appuie]. */
function leadOf({ lead, plans }) {
  const p = plans.find((x) => x.provider === lead.provider), names = plans.map((x) => x.plan.label);
  // Une limite par 5 heures inconnue : seule la semaine est affirmée.
  if (lead.kind === 'grand') return p.other.session
    ? [['Tes semaines tiennent dans ', mark(p.other.label), '.'], `${f.usd(p.other.saves)} de moins par mois. Sa limite de 5\u00a0heures reste à vérifier.`]
    : [[mark(p.other.label), ' t’aurait suffi ces dernières semaines.'], `${f.usd(p.other.saves)} de moins par mois.`];
  if (lead.kind === 'petit') return [[mark(p.plan.label), ' est trop juste pour toi.'], `Quota plein ${f.int(p.full)} fois en 30 jours.`];
  if (lead.kind === 'cher') return [[mark(p.plan.label), ' te sert peu en ce moment.'], `${f.cost(p.value.apiCost)} d’usage lu, au tarif API, pour ${f.cost(p.value.periodUsd)} payés.`];
  if (lead.kind === 'garder') return names.length > 1
    ? [['Tu gagnes à ', mark(names.length === 2 ? 'garder les deux' : 'tout garder'), '.'], 'Au tarif API, chacun vaut plus que son prix.']
    : [['Tu gagnes à garder ', mark(names[0]), '.'], 'Au tarif API, ton usage vaut plus que son prix.'];
  return [['Trop tôt pour te conseiller.'], 'La réponse vient avec tes prochains relevés de quota.'];
}

/** Chaque abonnement : [le mot, la ligne dessous, ce que la bulle ajoute]. */
function planText(p) {
  const { other, provider } = p, high = `Au plus haut, ${top(p)} de ta semaine.`;
  const secret = ['openai', 'google'].includes(provider) && `${providerName(provider)} ne publie pas l’écart entre ses formules : impossible de dire si une plus petite suffirait.`;
  switch (p.verdict) {
    case 'plein': return ['Bien rempli', `Plein ${f.int(p.full)} fois en 30 jours.`, 'C’est la plus grande formule, et tu t’en sers jusqu’au bout.'];
    case 'petit': return ['Trop petit', other.times ? `${other.label} donne ${f.fold(other.times)} fois plus par semaine.` : `${other.label} donne plus de place.`, `${other.label} coûte ${f.usd(other.monthlyUsd)} par mois.${other.times ? '' : ' Son quota exact n’est pas publié.'}`];
    case 'grand': return ['Trop grand', high, other.session && `${other.label} a aussi une limite par 5 heures. Tes relevés ne la montrent pas en entier : de grosses séances pourraient la toucher.`];
    case 'bon': return ['Le bon', p.why === 'deborde' ? `${other.label} aurait débordé.` : p.why === 'fable' ? `${other.label} n’inclut pas Fable.` : p.why === 'session' ? `${other.label} bloquerait tes grosses séances.` : p.why ? `${other.label} serait trop juste.` : high, p.why === 'deborde' ? `Ta plus grosse semaine vaut ${f.fold(other.times)} fois son quota.` : !p.why && secret];
    case 'marge': return ['De la marge', high, secret];
    case 'cher': return ['Peu rempli', high, 'Les conversations hors des agents de code ne sont pas dans le montant.'];
    case 'attente': return ['À suivre', p.known < p.needed ? `${f.plural(p.known, 'semaine relevée', 'semaines relevées')} sur ${f.int(p.needed)}.` : 'Il manque des relevés.', 'Une semaine compte si son quota est relevé jusqu’à la fin.'];
    case 'vide': return ['Sans relevé', null, 'Sans quota relevé, le coût au tarif API ne dit pas si une autre formule suffirait.'];
    default: return ['Formule inconnue', null, 'Choisis ta formule plutôt qu’un autre prix pour avoir un conseil.'];
  }
}

/** Un mois, une colonne par semaine de quota, à sa place dans le temps. Le citron marque le plafond ; le trait, ce que la formule d'en dessous aurait donné. */
function chart(p, now) {
  const start = now - MONTH, end = Math.max(now, ...p.weeks.map((w) => w.to)), at = (t) => (100 * (Math.max(t, start) - start)) / (end - start);
  return h('div', { class: 'mois-quota ' + providerClass(p.provider), 'aria-hidden': 'true' },
    p.weeks.map((w, i) => h('span', { class: 'semaine-quota', 'data-pleine': w.full, 'data-partielle': w.partial, vars: { left: `${at(w.from)}%`, width: `calc(${at(w.to) - at(w.from)}% - 3px)` } },
      h('span', null, w.used > 0 && grow(h('i', { vars: { height: `${Math.min(100, w.used)}%` } }), `conseil${p.provider}${w.from}`, w.used / 100, i)))),
    p.line && p.verdict !== 'attente' && h('b', { vars: { bottom: `${p.line.share}%` } }, h('small', null, p.line.label)));
}

export function adviceTile(ctx, tile, now = Date.now()) {
  const a = ctx.conseil;
  if (!a?.plans.length) return null;
  const [said, why] = leadOf(a);
  return tile('large', 'Conseil', 'Tes formules', 'sur 30 jours', h('div', { class: 'conseil-un' }, h('p', null, said), h('p', null, why)),
    h('ul', { class: 'conseils' }, a.plans.map((p) => {
      const [word, line, more] = planText(p), price = `${f.usd(p.plan.monthlyUsd)} par mois`;
      const rows = p.weeks.slice(-5).map((w) => [`${day(w.from)} au ${day(w.to)}`, `${w.partial ? '≥ ' : ''}${f.pct(Math.min(100, w.used) / 100)}`]);
      const tell = (x, y) => showTip(x, y, [h('strong', null, p.plan.label), h('span', { class: 'bulle-date' }, price), ...rows.map(([k, v]) => h('span', { class: 'bulle-ligne' }, k, h('b', null, v))), more && h('span', { class: 'bulle-cumul' }, more)].filter(Boolean));
      const go = p.verdict === 'vide' ? ['Relever le quota', 'quotas'] : p.verdict === 'libre' ? ['Choisir ma formule', 'abonnements'] : null;
      const picture = p.weeks.length > 0 && chart(p, now);
      return h('li', { tabindex: 0, 'data-fk': 'conseil' + p.provider, 'aria-label': [`${p.plan.label}, ${price} : ${word}.`, line, more, rows.length && `${rows.map((r) => r.join(' : ')).join(', ')}.`].filter(Boolean).join(' '),
        onpointermove: (e) => tell(e.clientX, e.clientY), onpointerleave: hideTip, onblur: hideTip, onfocus: (e) => { if (!e.target.matches('li:focus-visible')) return; const r = e.target.getBoundingClientRect(); tell(r.left, r.top); } },
      h('h3', null, h('i', { class: 'pastille ' + providerClass(p.provider) }), p.plan.label), h('strong', null, word), line && h('p', null, line),
      go && h('button', { type: 'button', class: 'lien', onclick: () => { hideTip(); ctx.goto('reglages', go[1]); } }, go[0]), picture);
    })));
}
