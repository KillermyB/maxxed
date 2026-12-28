// Les relevés de quota demandés aux commandes officielles : un interrupteur par compte, avec ce qui est envoyé. Textes et état viennent de l'inventaire des sources.
import * as api from './api.js';
import { fill, h } from './dom.js';

export function quotaForm({ ctx }) {
  const host = h('div', { class: 'formulaire' }), msg = h('p', { class: 'message', role: 'status' });
  const say = (text, bad) => { if (bad) msg.dataset.erreur = ''; else delete msg.dataset.erreur; msg.textContent = text; };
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
    const list = items.filter((i) => i.action?.kind === 'reglage' && i.id.endsWith('-quota'));
    fill(host, list.length ? list.map(line) : h('p', { class: 'note' }, 'Rien à régler : aucune commande capable de donner un quota n’est installée sur ce Mac.'), msg);
  };
  if (ctx.coverage) draw(ctx.coverage.items); else api.coverage().then((c) => draw(c.items), (e) => { say(e.message, true); fill(host, msg); });
  return host;
}
