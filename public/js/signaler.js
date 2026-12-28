// Signaler un problème ou proposer une idée. Le service local transmet le message, et seulement au clic sur « Envoyer ».
import { h, fill, $ } from './dom.js';
import * as api from './api.js';

const ASKS = { probleme: ['Problème', 'Ce que tu faisais, et ce qui s’est passé…'], idee: ['Idée', 'J’aimerais que Maxxed…'], autre: ['Autre', 'Ton message…'] };
const MIN = 10, COLUMNS = 36, TALL = 5;
// Une fenêtre fermée par erreur rend ce qui était écrit.
const draft = { kind: 'probleme', message: '', email: '' };

export function openReport() {
  const d = $('fiche'), msg = h('p', { class: 'message', role: 'status' }), sent = h('p', { class: 'note' });
  const say = (text, wrong) => { if (wrong) msg.dataset.erreur = ''; else delete msg.dataset.erreur; msg.textContent = text; };
  const area = h('textarea', { class: 'champ zone', id: 'signal-texte', rows: 5, maxlength: 3000, autofocus: true, 'aria-label': 'Ton message', value: draft.message });
  const mail = h('input', { class: 'champ', id: 'signal-mail', type: 'email', autocomplete: 'email', maxlength: 254, spellcheck: 'false', value: draft.email });
  const send = h('button', { type: 'submit', class: 'pilule pleine' }, 'Envoyer');
  // Chaque mot devient une colonne : plus il est long, plus elle monte.
  const bars = h('div', { class: 'mots', 'aria-hidden': 'true' }, Array.from({ length: COLUMNS }, () => h('span', null, Array.from({ length: TALL }, () => h('i')))));
  const draw = () => {
    const last = area.value.trim().split(/\s+/).filter(Boolean).slice(-COLUMNS);
    [...bars.children].forEach((bar, i) => { const tall = last[i] ? Math.min(TALL, Math.ceil(last[i].length / 2)) : 0; [...bar.children].forEach((c, k) => c.toggleAttribute('data-plein', k < tall)); });
  };
  const kinds = h('div', { class: 'segment', role: 'group', 'aria-label': 'Type de message' }, Object.entries(ASKS).map(([k, [label]]) => h('button', { type: 'button', 'data-k': k, onclick: () => { draft.kind = k; pick(); area.focus(); } }, label)));
  const pick = () => { for (const b of kinds.children) b.setAttribute('aria-pressed', String(b.dataset.k === draft.kind)); area.placeholder = ASKS[draft.kind][1]; };
  area.addEventListener('input', () => { draft.message = area.value; say(''); draw(); });
  mail.addEventListener('input', () => { draft.email = mail.value; say(''); });

  const form = h('form', { class: 'formulaire signal-forme', novalidate: true }, kinds, area, bars,
    h('label', { class: 'signal-mail', for: 'signal-mail' }, 'Ton e-mail, si tu veux une réponse', mail), sent, h('div', { class: 'actions' }, send, msg));
  let busy = false;
  form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); } });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || send.disabled) return; // ⌘ Entrée passe aussi par ici
    if (area.value.trim().length < MIN) { say('Écris au moins quelques mots.', true); return area.focus(); }
    if (mail.value.trim() && !mail.validity.valid) { say('Cette adresse e-mail n’est pas valable.', true); return mail.focus(); }
    busy = true; send.setAttribute('aria-disabled', 'true'); say('Envoi en cours');
    try {
      await api.sendReport({ kind: draft.kind, message: area.value, email: mail.value, lang: document.documentElement.lang });
      draft.message = '';
      const done = h('h2', { id: 'fiche-titre', tabindex: -1 }, 'C’est envoyé. Merci !');
      if (form.isConnected) { fill(body, shut(), done, h('p', { class: 'note' }, mail.value.trim() ? 'Une réponse arrivera à l’adresse que tu as laissée.' : 'Sans e-mail, pas de réponse possible, mais ton message sera lu.')); done.focus(); }
    } catch (x) { say(x.message, true); }
    busy = false; send.removeAttribute('aria-disabled');
  });

  const shut = () => h('button', { type: 'button', class: 'rond', 'aria-label': 'Fermer', onclick: () => d.close() }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M6 6l12 12M18 6L6 18' })));
  const body = h('div', { class: 'fiche-corps' }, shut(), h('h2', { id: 'fiche-titre' }, 'Un problème, une idée ?'), form);
  // Pas d'envoi tant que ce qui part avec le message n'est pas affiché.
  send.disabled = true;
  api.reportInfo().then((i) => { sent.textContent = `Avec ton message : Maxxed ${i.version} et ${i.system}. Aucun chiffre, projet ni journal ne part.`; send.disabled = false; }, (x) => say(x.message, true));
  pick(); draw(); fill(d, body); d.showModal();
}
