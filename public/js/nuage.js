// Les projets Claude du cloud, ajoutés à la main : où trouver leur rapport d'usage, où le coller, ce qui s'affiche ensuite.
// Le chemin dans Claude vient de https://code.claude.com/docs/en/claude-projects (réglages du projet, section Usage) ; ses dessins sont dans guides.js.
import { h, fill, $ } from './dom.js';
import * as f from './format.js';
import * as api from './api.js';
import { sender } from './forms.js';
import { cloudGuide } from './guides.js';

const START = /Project usage report \(/g;
const after = () => h('ul', { class: 'ensuite' }, [
  'Chaque projet s’ajoute à tes totaux au tarif API, marqué comme estimé. Ses fils lancés sur ce Mac ne sont pas comptés deux fois.',
  'Le rapport ne donne pas de dates : dis quand le projet a commencé, et son montant se répartit sur ses jours.',
  'Il ne se met pas à jour tout seul. Pour des chiffres frais, copie-le et colle-le à nouveau : il remplace l’ancien.'].map((t) => h('li', null, t)));

/** Le guide, le cadre où coller et les projets déjà importés. onSee : aller voir le résultat, quand l'app est ouverte derrière. */
export function cloudBox({ onImported, onSee, seeLabel = 'Les voir dans Tout', id = 'rapport', open = false }) {
  const msg = h('p', { class: 'message', role: 'status' }), list = h('ul', { class: 'couverture rapports' });
  const area = h('textarea', { class: 'champ zone', id, rows: 5, spellcheck: 'false', placeholder: 'Project usage report (…)', 'data-vise': true });
  const see = onSee && h('button', { type: 'button', class: 'pilule', hidden: true, onclick: onSee }, seeLabel);
  const guide = h('details', { class: 'guide', open }, h('summary', null, 'Où trouver ce rapport, étape par étape'), cloudGuide());
  let touched = false;
  guide.firstElementChild.addEventListener('click', () => { touched = true; });
  const draw = ({ reports }) => {
    // Le guide s'ouvre tout seul tant que rien n'a été importé.
    if (!touched && !open) guide.open = !reports.length;
    const fail = (e) => { msg.dataset.erreur = ''; msg.textContent = e.message; };
    // Le jour où le projet a commencé : demandé seulement si rien d'autre ne le date. La liste n'est pas redessinée, la date peut être en cours de frappe.
    const begun = (r) => {
      if (!(r.undated > 0.005 || r.start)) return null;
      let wait;
      const save = async (input) => {
        if (!input.validity.valid || (r.start ?? '') === input.value) return;
        try { await api.startCloud(r.project, input.value || null); r.start = input.value || null; delete msg.dataset.erreur; msg.textContent = r.start ? `« ${r.project} » est réparti depuis le ${f.dayYear(r.start)}.` : `« ${r.project} » n’a plus de date.`; onImported(); } catch (e) { fail(e); }
      };
      return h('label', { class: 'rapport-debut' }, 'Commencé le', h('input', { class: 'champ', type: 'date', min: '2020-01-01', max: f.iso(new Date(r.ts)), value: r.start ?? '', onchange: (e) => { clearTimeout(wait); wait = setTimeout(save, 700, e.target); } }));
    };
    fill(list, reports.toSorted((a, b) => (b.undated > 0.005) - (a.undated > 0.005) || b.cost - a.cost).map((r) => h('li', null, h('i', { class: 'temoin estimated' }),
      h('div', null, h('b', null, r.project), h('p', null, [f.plural(r.threads, 'fil'), f.tokens(r.tokens) + ' tokens', `relevé du ${f.stamp(r.ts)}`, r.onMac > 0 && `${r.onMac} déjà mesuré${r.onMac > 1 ? 's' : ''} sur ce Mac`, r.partial && 'rapport coupé, complété par ses totaux'].filter(Boolean).join(' · ')), begun(r)),
      h('div', { class: 'rapport-fin' }, h('b', null, f.cost(r.cost)), h('button', { type: 'button', class: 'pilule discrete', 'aria-label': `Retirer ${r.project}`, onclick: async () => {
        if (!confirm(`Retirer « ${r.project} » ? Pour le retrouver, il faudra recoller son rapport.`)) return;
        try { draw(await api.deleteCloud(r.project)); onImported(); } catch (e) { fail(e); }
      } }, 'Retirer')))));
  };
  // Reconnu dès le collage : on sait tout de suite si c'est le bon texte.
  area.addEventListener('input', () => {
    const n = area.value.match(START)?.length ?? 0, wrong = !n && area.value.trim();
    if (wrong) msg.dataset.erreur = ''; else delete msg.dataset.erreur;
    msg.textContent = n ? `${f.plural(n, 'rapport reconnu', 'rapports reconnus')}, prêt${n > 1 ? 's' : ''} à importer` : wrong ? 'Ce n’est pas un rapport d’usage : il commence par « Project usage report ».' : '';
  });
  const form = h('form', { class: 'formulaire nuage' }, guide,
    h('div', { class: 'coller' }, h('div', { class: 'collage' }, h('label', { for: id }, 'Colle ton rapport ici'), area, h('div', { class: 'actions' }, h('button', { class: 'pilule pleine', type: 'submit' }, 'Importer'), see), msg), after()), list);
  sender(form, msg, async () => {
    if (!area.value.trim()) { area.focus(); throw new Error('Colle d’abord un rapport.'); }
    const { imported } = await api.importCloud(area.value);
    area.value = '';
    msg.textContent = `${f.plural(imported.length, 'projet importé', 'projets importés')}, ${f.cost(imported.reduce((s, r) => s + r.cost, 0))} au tarif API`;
    if (see) see.hidden = false;
    draw(await api.cloud()); onImported();
  });
  api.cloud().then(draw, (e) => { msg.dataset.erreur = ''; msg.textContent = e.message; });
  return h('div', { class: 'nuage-cadre' }, form);
}

/** Le même guide en fenêtre, depuis l'aperçu, la couverture ou l'accueil. */
export function openCloud({ onImported, onSee, seeLabel }) {
  const d = $('fiche'), box = cloudBox({ onImported, onSee: onSee && (() => { d.close(); onSee(); }), seeLabel, id: 'rapport-fiche', open: true });
  const body = h('div', { class: 'fiche-corps fiche-nuage' },
    h('button', { type: 'button', class: 'rond', 'aria-label': 'Fermer', onclick: () => d.close() }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))),
    h('h2', { id: 'fiche-titre' }, 'Ajouter tes projets Claude du cloud'),
    h('p', { class: 'note' }, 'Un projet Claude tourne sur les serveurs d’Anthropic : rien n’en reste sur ton Mac, Maxxed ne peut donc pas le lire seul. Mais Claude affiche un rapport de ses tokens, à copier puis à coller ici.'), box);
  // ⌘V marche partout dans la fenêtre, même sans avoir cliqué dans le cadre. Safari ne l'annonce que si « beforepaste » est retenu.
  body.addEventListener('beforepaste', (e) => { if (e.target !== $('rapport-fiche')) e.preventDefault(); });
  body.addEventListener('paste', (e) => {
    const area = $('rapport-fiche'), text = e.clipboardData?.getData('text/plain');
    if (e.target === area || !text) return;
    e.preventDefault(); area.value = text; area.dispatchEvent(new Event('input')); area.focus();
  });
  fill(d, body);
  d.showModal();
}
