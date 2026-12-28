// Où partent les tokens : ce qui a coûté pour rien sur la période, les sessions les plus chères, et la raison de chacune.
// Le calcul est dans src/raisons.js ; ici, seulement des mots et des carreaux.
import { h, fill, telling } from './dom.js';
import { band, shares } from './bandes.js';
import * as f from './format.js';
import * as api from './api.js';
import { state, range, filters, periodName } from './state.js';
import { sourceClass } from './sources.js';
import { caption, openSession, sessionTitle } from './views.js';

const NAMES = { contexte: 'Contexte trop long', cache: 'Cache perdu', rapide: 'Mode rapide', modele: 'Modèle cher' };
const gain = (usd) => `${f.cost(usd)} à gagner`;

/** La raison d'une session, en deux phrases : ce qui a été mesuré, puis quoi faire. `how` dit d'où vient l'économie. */
function tell(w, ctx) {
  const from = w.alt && (ctx.modelLabels[w.alt.model] ?? w.alt.model), to = w.alt?.label;
  if (w.main === 'contexte') return { fact: `${f.tokens(w.context)} tokens de contexte par appel en moyenne, ${f.tokens(w.peak)} au plus haut.`, tip: 'Ouvre un fil neuf à chaque sujet, ou lance /compact entre deux étapes.', how: 'Les mêmes appels, avec 150 k tokens de contexte au plus' };
  if (w.main === 'cache') return w.pause
    ? { fact: `${f.plural(w.back, 'reprise')} après une longue pause : à chaque fois, le fil entier est payé de nouveau.`, tip: 'Après une pause, repars d’un fil neuf avec un court résumé.', how: 'Les mêmes appels, si le cache avait tenu' }
    : { fact: `${f.plural(w.swap, 'changement de modèle', 'changements de modèle')} en route : à chaque fois, le fil entier est payé de nouveau.`, tip: 'Choisis le modèle au début du fil, puis garde-le.', how: 'Les mêmes appels, si le cache avait tenu' };
  if (w.main === 'rapide') return { fact: `${f.plural(w.fast, 'appel')} au tarif du mode rapide.`, tip: 'Garde-le pour ce qui ne peut pas attendre.', how: 'Les mêmes appels, au tarif normal' };
  if (w.main === 'modele') return { fact: `${f.cost(w.alt.cost)} avec ${from}. Les mêmes tokens en coûteraient ${f.cost(w.alt.cost - w.alt.usd)} avec ${to}.`, tip: w.alt.kind === 'recent' ? `Passe à ${to} : plus récent, et moins cher.` : `Garde ${from} pour le difficile, confie le reste à ${to}.`, how: `Les mêmes tokens, au tarif de ${to}` };
  return { fact: 'Rien à redire : beaucoup de travail, sans gaspillage notable.', tip: null, how: null };
}

/** En tête de la fiche d'une session. Vide tant que le service n'a pas répondu, et pour ce qui n'a pas d'appels à lire. */
export function whyBlock(s, ctx) {
  const host = h('div', { class: 'raison', hidden: true });
  const draw = (w) => {
    if (!w?.calls) return;
    const { fact, tip, how } = tell(w, ctx), row = (k, v) => h('div', null, h('dt', null, k), h('dd', null, v));
    const others = Object.entries(w.causes).filter(([id, usd]) => id !== w.main && usd >= Math.max(0.01, s.cost * 0.01)).map(([id, usd]) => row(NAMES[id], gain(usd)));
    if (w.alt && w.main !== 'modele' && w.alt.usd >= 0.01) others.push(row(`Avec ${w.alt.label}`, `${f.cost(w.alt.cost - w.alt.usd)} au lieu de ${f.cost(w.alt.cost)}`));
    host.hidden = false;
    fill(host, w.main && h('p', { class: 'raison-tete' }, h('b', null, NAMES[w.main]), h('b', { title: how }, gain(w.saved))), h('p', null, fact), tip && h('p', { class: 'astuce' }, tip), others.length > 0 && h('dl', null, others));
  };
  if (s.why) draw(s.why);
  else if (s.calls && s.ref) api.reasonOf(s, { ...range(ctx.firstEvent), ...filters() }).then(draw, () => {});
  return host;
}

const TIPS = {
  contexte: () => ['Contexte trop long. ', 'Un fil neuf par sujet, ou /compact entre deux étapes.'],
  cache: (c) => ['Cache perdu. ', c.pause ? 'Après une longue pause, repars d’un fil neuf avec un résumé.' : 'Choisis le modèle au début du fil, puis garde-le.'],
  rapide: () => ['Mode rapide. ', 'À garder pour ce qui ne peut pas attendre.'],
  modele: () => ['Modèle cher. ', 'Un modèle moins cher suffit souvent. Compté à part.'],
};
const HOW = { contexte: 'Les mêmes appels, avec 150 k tokens de contexte au plus', cache: 'Les mêmes appels, si le cache avait tenu', rapide: 'Les mêmes appels, au tarif normal', modele: 'Les mêmes tokens, avec le modèle plus récent de la famille s’il coûte moins, sinon un cran en dessous' };

/** La tuile de la vue Sessions. Elle se remplit après la liste, et garde sa dernière réponse pendant qu'elle en attend une autre. */
let last = null, run = 0;
export function reasonsTile(ctx) {
  const body = h('div', { class: 'plaque raisons' }), el = h('section', { class: 'tuile large', hidden: true }), wait = () => { el.hidden = false; body.dataset.charge = ''; };
  const draw = (r) => {
    delete body.dataset.charge;
    el.hidden = !(r.cost >= 1) || !!state.q;
    if (el.hidden) return;
    const share = r.spared / r.cost, top = Math.max(...r.items.map((s) => s.cost)), causes = r.causes.filter((c) => c.usd >= Math.max(0.01, r.cost * 0.002));
    fill(body,
      h('div', { class: 'constat-un' }, h('div', null, h('strong', { class: 'cle-constat' }, f.pct(share)), h('p', null, 'du coût était évitable')),
        h('div', { class: 'face' }, h('div', { class: 'seul' }, band(shares([{ value: r.spared }], r.cost, 48), 'evitable'), h('b', null, `${f.cost(r.spared)} sur ${f.cost(r.cost)}`)))),
      causes.length > 0 && h('ul', { class: 'constats', 'data-n': causes.length }, causes.map((c) => { const [name, tip] = TIPS[c.id](c); return h('li', { title: `${HOW[c.id]}. ${f.plural(c.sessions, 'session')}.` }, h('strong', null, f.cost(c.usd)), band(shares([{ value: c.usd, o: c.id === 'modele' ? 0.36 : 1 }], r.cost, 30), 'cause' + c.id), h('p', null, h('b', null, name), tip)); })),
      h('ul', { class: 'sessions' }, r.items.map((s) => { const { fact } = tell(s.why, ctx); return h('li', null, h('button', { type: 'button', class: 'session', 'data-fk': 'why' + s.id, onclick: () => openSession(s, ctx),
        ...telling(() => [h('strong', null, s.why.main ? NAMES[s.why.main] : 'Rien à redire'), h('span', { class: 'bulle-date' }, fact)]) },
      h('span', { class: 'session-titre' }, h('span', { class: 'surligne', title: sessionTitle(s) }, sessionTitle(s))), h('b', null, f.cost(s.cost)),
      band(shares([{ value: s.why.saved }, { value: s.cost - s.why.saved, o: 0.22 }], top, 60), 'cher' + s.id),
      h('small', null, h('i', { class: 'pastille ' + sourceClass(s.source) }), h('span', null, f.project(s.project) ?? 'Sans projet')),
      h('small', null, s.why.main ? `${NAMES[s.why.main]} · ${gain(s.why.saved)}` : 'Rien à redire'))); })));
    fill(el, body, caption('Où partent tes tokens', periodName(), r.aside > 0.005 && h('span', { title: 'Cloud, imports et outils qui ne notent qu’un total : leurs appels ne se lisent pas un par un.' }, `${f.cost(r.aside)} sans détail`)));
  };
  const load = async () => {
    const mine = ++run, params = { ...range(ctx.firstEvent), ...filters(), limit: 5 }, key = JSON.stringify(params);
    if (last?.key === key) draw(last.r); else if (!state.q) wait();
    try { const r = await api.reasons(params); if (mine === run) { last = { key, r }; draw(r); } } catch { if (mine === run && last?.key !== key) el.hidden = true; }
  };
  fill(el, body, caption('Où partent tes tokens', periodName()));
  return { el, load };
}
