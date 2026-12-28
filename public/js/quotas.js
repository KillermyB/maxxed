// Les relevés de quota demandés aux commandes officielles : un interrupteur par compte, avec ce qui est envoyé. Textes et état viennent de l'inventaire des sources.
import * as api from './api.js';
import { fill, h } from './dom.js';
import { inApp, mac } from './mac.js';

export const isQuota = (i) => i.id.endsWith('-quota');
const SWITCH = { openai: 'quotaChatgpt', anthropic: 'quotaClaude' };
/** Un quota vieux d'une heure, que sa commande pourrait rafraîchir et que la personne n'a pas encore réglé. */
export const late = ({ limits, settings, coverage }) => limits.some((l) => Date.now() - l.at > 3_600_000 && settings?.[SWITCH[l.provider]] === false && coverage?.items.some((i) => isQuota(i) && i.provider === l.provider));

/** Seulement dans l'app : c'est elle qui affiche les notifications. alertes : 'oui', 'non' si le système les bloque, 'demande' s'il n'a pas encore posé la question. */
function alertLine({ ctx, say }) {
  const more = h('div', { class: 'actions' });
  const fail = (e) => say(e.message ?? String(e), true);
  const draw = (m) => fill(more, box.checked && (m?.alertes === 'non' ? [h('p', { class: 'note' }, 'Les notifications de Maxxed sont coupées.'), h('button', { type: 'button', class: 'pilule', onclick: () => mac('reglages', { page: 'alertes' }) }, 'Ouvrir les réglages du Mac')]
    : m?.alertes === 'demande' && h('button', { type: 'button', class: 'pilule', onclick: () => mac('alertes').then(draw, fail) }, 'Autoriser les notifications')));
  const flip = async () => {
    const on = box.checked;
    try { ctx.settings = await api.saveSettings({ quotaAlerts: on }); say(''); draw(await mac(on ? 'alertes' : 'etat')); }
    catch (e) { box.checked = ctx.settings?.quotaAlerts !== false; fail(e); }
  };
  const box = h('input', { type: 'checkbox', role: 'switch', checked: ctx.settings?.quotaAlerts !== false, 'aria-describedby': 'alertes-note', 'data-fk': 'quotaAlerts', onchange: flip });
  mac().then(draw, () => {});
  return h('div', { class: 'releve' }, h('label', { class: 'bascule' }, box, h('span', null, 'Me prévenir à 80 % et 95 % de la semaine')),
    h('p', { class: 'note', id: 'alertes-note' }, 'Et plus tôt si, à ton rythme, tu tombes à court avant la remise à zéro.'), more);
}

export function quotaForm({ ctx }) {
  const host = h('div', { class: 'formulaire' }), msg = h('p', { class: 'message', role: 'status' });
  const say = (text, bad) => { if (bad) msg.dataset.erreur = ''; else delete msg.dataset.erreur; msg.textContent = text; };
  const alerts = inApp && alertLine({ ctx, say });
  const line = (i) => {
    const [key] = Object.keys(i.action.patch), id = `releve-${key}`;
    const flip = async ({ target }) => {
      const on = target.checked;
      try { ctx.settings = await api.saveSettings({ [key]: on }); say(on ? 'Activé : le premier relevé arrive dans la minute.' : 'Arrêté.'); ctx.rescan(); }
      catch (e) { target.checked = !on; say(e.message, true); }
    };
    return h('div', { class: 'releve' }, h('label', { class: 'bascule' }, h('input', { type: 'checkbox', role: 'switch', checked: ctx.settings?.[key] === true, 'aria-describedby': id, 'data-fk': key, onchange: flip }), h('span', null, `Relever le ${i.label.replace(/^Q/, 'q')}`)),
      h('p', { class: 'note', id }, i.detail));
  };
  const draw = (items) => {
    const list = items.filter((i) => i.action?.kind === 'reglage' && isQuota(i));
    fill(host, alerts, list.length ? list.map(line) : h('p', { class: 'note' }, 'Rien à régler : aucune commande capable de donner un quota n’est installée sur ce Mac.'), msg);
  };
  if (ctx.coverage) draw(ctx.coverage.items); else api.coverage().then((c) => draw(c.items), (e) => { say(e.message, true); fill(host, alerts, msg); });
  return host;
}
