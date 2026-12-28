// Relier Promethee : le bouton avec son logo, la petite visite « voici ce que tu pourras faire », le guide, puis l'attente et la première lecture.
// Le même état se lit à trois endroits (visite, réglages, bas de la colonne) ; ce qui part et ce qui est lu : docs/PROMETHEE.md.
import { h, fill, link, safeUrl, watched, $ } from './dom.js';
import { calm } from './gestes.js';
import * as f from './format.js';
import * as api from './api.js';
import { cell } from './charts.js';
import { caption, tile } from './views.js';

const button = (label, onclick, cls = '', props) => h('button', { type: 'button', class: 'pilule' + cls, onclick, ...props }, label);
const perHour = (usd) => `${f.axisCost(usd)}/h`;

/** Reliée, ou expirée avec des sessions déjà lues : elles restent affichées. */
export const linked = (p) => !!p && (p.status === 'on' || p.sessions > 0);
export const reading = (p) => p.status === 'on' && !p.lastSync && !p.error;

/** Le logo de Promethee, celui de l'icône de l'app. Leur marque, jamais redessinée. */
const FORME = 'M8 0C4.71894 0 1.80939 1.58507 0 4.02874C0.570044 4.48078 1.09093 4.99219 1.55273 5.55351C1.82168 5.88023 2.07055 6.22389 2.29743 6.58264C2.6933 7.20757 3.02299 7.87823 3.27657 8.58489C3.45737 9.08756 3.59941 9.60863 3.69962 10.1443C4.03545 10.3372 4.35947 10.5483 4.66978 10.7765C4.99592 11.0159 5.30742 11.2743 5.60236 11.5501C6.55448 12.4392 7.33635 13.5075 7.89362 14.7012C7.91297 14.7426 7.95436 14.7692 8 14.7692C8.04564 14.7692 8.08703 14.7426 8.10638 14.7012C8.66365 13.5075 9.44552 12.4392 10.3976 11.5501C10.6926 11.2743 11.0041 11.0159 11.3302 10.7765C11.6405 10.5483 11.9646 10.3372 12.3004 10.1443C12.4006 9.60863 12.5426 9.08756 12.7234 8.58489C12.977 7.87823 13.3067 7.20757 13.7026 6.58264C13.9294 6.22389 14.1783 5.88023 14.4472 5.55351C14.9091 4.99219 15.4299 4.48078 16 4.02874C14.1906 1.58507 11.2811 0 8 0ZM8 12.4904C7.50202 11.7774 6.92441 11.1237 6.28017 10.5424C6.283 10.5363 6.28583 10.5304 6.28847 10.5242C6.40614 10.2625 6.49407 9.98457 6.5482 9.69484C6.58955 9.4734 6.6113 9.24516 6.6113 9.01173C6.6113 8.59786 6.5432 8.19975 6.41751 7.82831C6.41751 7.82831 6.41751 7.82783 6.41727 7.8276C6.39457 7.77432 6.3747 7.71968 6.35771 7.66363C6.35771 7.66339 6.35771 7.66315 6.35771 7.66292C6.35771 7.66268 6.35748 7.66292 6.35748 7.66245C6.30877 7.5039 6.28252 7.33549 6.28252 7.16095C6.28252 6.21544 7.05156 5.4489 8.00024 5.4489C8.94891 5.4489 9.71795 6.21544 9.71795 7.16095C9.71795 7.33549 9.69171 7.5039 9.643 7.66245C9.643 7.66268 9.64276 7.66268 9.64276 7.66292C9.64276 7.66315 9.64276 7.66339 9.64276 7.66363C9.62577 7.71968 9.6059 7.77432 9.5832 7.8276C9.58296 7.8276 9.58296 7.82807 9.58296 7.82831C9.45727 8.19975 9.38917 8.59786 9.38917 9.01173C9.38917 9.24516 9.41093 9.4734 9.45227 9.69484C9.50641 9.98457 9.59434 10.2625 9.712 10.5242C9.71464 10.5304 9.71748 10.5363 9.72031 10.5424C9.07606 11.1237 8.49845 11.7774 8.00047 12.4904H8ZM10.8403 9.65129C10.7958 9.68191 10.7519 9.71296 10.7082 9.74477C10.6368 9.51299 10.5985 9.26682 10.5985 9.01173C10.5985 8.74272 10.6411 8.4841 10.72 8.24147C10.72 8.24147 10.7202 8.24029 10.7205 8.23981C10.7385 8.18399 10.7585 8.12912 10.7805 8.07514C10.7807 8.07514 10.7807 8.07443 10.781 8.07419C10.876 7.78706 10.9272 7.47988 10.9272 7.16095C10.9272 6.80503 10.8632 6.46392 10.746 6.14853C10.3331 5.03621 9.25942 4.24357 8 4.24357C6.74058 4.24357 5.66688 5.03621 5.25399 6.14853C5.1368 6.46392 5.07275 6.80503 5.07275 7.16095C5.07275 7.47988 5.12401 7.78706 5.21902 8.07419C5.21926 8.07443 5.21926 8.0749 5.21949 8.07514C5.24149 8.12912 5.26155 8.18399 5.27953 8.23981C5.27976 8.24029 5.27976 8.24076 5.28 8.24123C5.35891 8.4841 5.40149 8.74272 5.40149 9.01173C5.40149 9.26682 5.36321 9.51299 5.2918 9.74477C5.24809 9.71296 5.20415 9.68191 5.15969 9.65129C4.57288 8.98724 4.21719 8.11543 4.21719 7.16095C4.21719 7.07121 4.22027 6.98217 4.22665 6.89407C4.25666 6.4651 4.35876 6.05595 4.52089 5.6786C5.09848 4.33332 6.43875 3.39085 8 3.39085C9.56125 3.39085 10.9015 4.33332 11.4791 5.6786C11.6413 6.05595 11.7433 6.4651 11.7734 6.89407C11.7797 6.98217 11.7828 7.07121 11.7828 7.16095C11.7828 8.11543 11.4271 8.98724 10.8403 9.65129Z';
export const flame = () => h('svg', { class: 'flamme', viewBox: '0 -0.6 16 16', 'aria-hidden': 'true' }, h('path', { d: FORME }));
const withLogo = (text) => [flame(), h('span', null, text)];

/* L'état, suivi tant que la liaison existe ; rien n'est demandé si Promethee n'est pas relié. */

let page = null, timer, known = null, follower = null, places = [];
const signature = (p) => p && (reading(p) ? 'lecture' : [linked(p), p.status === 'expire', p.sessions].join());
const waiting = (p) => p && (p.status === 'attente' || reading(p));

/** onChange : des sessions sont arrivées ou parties. onState : l'état a pu changer. */
export function followPromethee(ctx, onChange, onState = () => {}) {
  const first = !follower, wake = () => { if (!document.hidden && waiting(ctx.promethee)) look(); };
  follower = { ctx, onChange, onState }; known = signature(ctx.promethee);
  if (first) { document.addEventListener('visibilitychange', wake); addEventListener('focus', wake); }
  plan();
}
function plan() {
  clearTimeout(timer);
  const p = follower?.ctx.promethee;
  if (p && p.status !== 'off') timer = setTimeout(() => (watched() || waiting(p) ? look() : plan()), waiting(p) ? 2000 : 30000);
}
async function look() {
  clearTimeout(timer);
  const { ctx, onChange, onState } = follower;
  try { ctx.promethee = await api.promethee(); } catch { return plan(); }
  if (ctx.promethee.status !== 'attente') page = null;
  places = places.filter((x) => x.host.isConnected);
  for (const x of places) x.draw();
  onState();
  // Une bulle ouverte est en train d'être lue : le redessin attend le tour suivant.
  if (signature(ctx.promethee) !== known && !document.querySelector('.bulle:not([hidden])')) { known = signature(ctx.promethee); onChange(); }
  plan();
}

const reads = 'Maxxed lit tes sessions de focus (tâche, horaires, durée) et les garde sur ce Mac. Il n’écrit rien dans Promethee, sauf un bilan dans ta note du jour si tu l’actives.';
const when = (ms) => (f.iso(new Date(ms)) === f.iso(new Date()) ? `à ${f.clock(ms)}` : `le ${f.stamp(ms)}`);

/** Montre l'état dans host et le tient à jour. off(connect, msg) : ce qui s'affiche tant que rien n'est relié. more : boutons de plus une fois relié. */
function place(host, ctx, { off, more = () => null }) {
  const draw = (trouble = null) => {
    const p = ctx.promethee ?? { status: 'off', sessions: 0 }, msg = h('p', { class: 'message', role: 'status' });
    const wrong = trouble ?? (p.status === 'expire' ? null : p.error);
    if (wrong) { msg.dataset.erreur = ''; msg.textContent = wrong; }
    // Chaque action se termine par une relecture de l'état : l'écran ne montre que ce que le service confirme.
    // Le bouton n'est pas désactivé pendant l'attente : il perdrait le focus du clavier.
    let busy = false;
    const act = (fn) => async () => {
      if (busy) return;
      busy = true; host.setAttribute('aria-busy', 'true');
      try { await fn(); await look(); } catch (err) { draw(err.message); }
      busy = false; host.removeAttribute('aria-busy');
      if (host.isConnected && document.activeElement === document.body) host.querySelector('button')?.focus({ preventScroll: true });
    };
    const connect = act(async () => { page = safeUrl((await api.connectPromethee()).url); if (page) window.open(page, '_blank', 'noopener'); });
    const sync = act(() => api.syncPromethee());
    const cut = act(async () => { if (confirm(`Délier Promethee ? ${p.sessions > 0 ? `Les ${f.int(p.sessions)} sessions gardées sur ce Mac sont effacées. ` : ''}Rien ne change dans Promethee.`)) await api.unlinkPromethee(); });
    const line = (mark, title, text, ...actions) => h('div', { class: 'liaison' }, h('i', { class: 'temoin ' + mark }), h('div', null, h('b', null, title), h('p', null, text)), h('div', { class: 'actions' }, actions));
    const bye = () => button('Délier', cut, ' discrete', { 'data-fk': 'delier' });
    fill(host, p.status === 'attente' ? [
      line('attend', 'En attente de ta connexion', 'Connecte-toi à Promethee dans ton navigateur, puis reviens ici : la suite se fait toute seule. La demande tient 10 minutes.',
        page && link(page, 'Ouvrir la page', 'pilule discrete'), button('Recommencer', connect, ' discrete', { 'data-fk': 'relier' })), msg,
    ] : p.status === 'on' ? [
      line('measured', reading(p) ? 'Relié, première lecture en cours' : `Relié${p.since ? ` depuis le ${f.dayYear(f.iso(new Date(p.since)))}` : ''}`, reading(p) ? 'Tes anciennes sessions arrivent, ça peut prendre une minute.' : `${f.plural(p.sessions, 'session gardée', 'sessions gardées')} sur ce Mac${p.lastSync ? `, dernière lecture ${when(p.lastSync)}` : ''}.`,
        more(p), !reading(p) && button('Relire', sync, ' discrete', { 'data-fk': 'relire' }), bye()), msg,
      h('div', { class: 'bilan-choix' }, h('label', { class: 'bascule' }, h('input', { type: 'checkbox', role: 'switch', checked: !!p.note, 'data-fk': 'bilan', 'aria-describedby': host.id + '-aide', onchange: act(() => api.saveNote(!p.note)) }), h('span', null, 'Ajouter un bilan à ma note du jour')),
        h('p', { class: 'note', id: host.id + '-aide' }, 'Une ligne par jour, pour la veille, dans Promethee. Rien les jours sans focus.')),
      h('figure', { class: 'bilan' }, h('figcaption', null, p.apercu ? 'Texte exact, si la journée s’arrêtait maintenant :' : 'Pas encore de focus aujourd’hui. Par exemple :'),
        h('blockquote', null, p.apercu ?? example())),
      p.lastNote && h('p', { class: 'note' }, `Dernier bilan ajouté à la note du ${f.dayYear(p.lastNote.slice(0, 10))}.`), h('p', { class: 'note' }, reads),
    ] : p.status === 'expire' ? [
      line('estimated', 'Connexion expirée', p.sessions > 0 ? `Tes ${f.int(p.sessions)} sessions déjà lues restent affichées, mais plus rien n’arrive.` : 'Relie Promethee de nouveau pour lire tes sessions.', button(withLogo('Relier de nouveau'), connect, ' pleine', { 'data-fk': 'relier' }), bye()), msg,
    ] : off(connect, msg));
  };
  places.push({ host, draw: () => draw() });
  draw();
  return host;
}

/* La visite. Les trois scènes montrent la même journée inventée : 3 h 10 de focus, 142 $. */

const DAY = [['Refaire la page d’accueil', 80, 76], ['Corriger le paiement', 65, 41], ['Écrire les tests', 45, 25]];
const COST = DAY.reduce((n, d) => n + d[2], 0), MINUTES = DAY.reduce((n, d) => n + d[1], 0);
const minutes = (m) => f.duration(m * 60000).replace(/\u00a000$/, '');
const example = () => `Maxxed : ${minutes(MINUTES)} de focus, ${f.cost(COST)} de tokens pendant ce temps (${perHour(COST / (MINUTES / 60))}), ${f.cost(180)} sur la journée.`;

function hourScene() {
  const rows = 8, levels = [2, 4, 3, 6, 5, 8, 6], w = 22, gap = 5, pitch = 9, H = rows * pitch;
  return [h('p', { class: 'visite-prix' }, f.axisCost(COST / (MINUTES / 60)), h('small', null, '/h')),
    h('svg', { class: 'visite-cases', viewBox: `0 0 ${levels.length * (w + gap) - gap} ${H}` }, levels.map((n, i) => Array.from({ length: rows }, (_, r) => h('path', {
      class: r < n ? 'temps' : 'eteinte', d: cell(i * (w + gap), H - (r + 1) * pitch + 1.2, w, pitch - 2.4, 2), vars: { '--d': `${i * 60 + r * 45}ms` } }))))];
}
const sessionScene = () => h('ul', { class: 'visite-sessions' }, DAY.map(([task, m, usd], i) => h('li', { vars: { '--d': `${500 + i * 160}ms` } }, h('b', null, task), h('b', null, f.cost(usd)), h('small', null, `${minutes(m)} de focus`), h('small', null, perHour(usd / (m / 60))))));
const noteScene = () => { const words = example().split(' '); return h('div', { class: 'visite-note' }, h('small', null, 'Ta note du jour'), h('p', { 'aria-label': example() }, words.map((x, i) => h('span', { 'aria-hidden': 'true', vars: { '--d': `${1100 + i * 55}ms` } }, x + ' ')))); };

export function openVisit(ctx) {
  const d = $('fiche'), host = h('div', { class: 'promethee visite-suite', id: 'visite-suite' });
  const scene = (visual, title, text) => h('li', null, h('div', { class: 'visite-scene', 'aria-hidden': 'true' }, visual), h('b', null, title), h('p', null, text));
  const step = (title, text) => h('li', null, h('b', null, title), h('p', null, text));
  fill(d, h('div', { class: 'fiche-corps visite' + (calm() ? '' : ' joue') },
    h('button', { type: 'button', class: 'rond', 'aria-label': 'Fermer', onclick: () => d.close() }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))),
    h('div', { class: 'visite-tete' }, h('span', { class: 'visite-logo' }, flame()), h('div', null, h('h2', { id: 'fiche-titre' }, 'Promethee dans Maxxed'), h('p', { class: 'note' }, 'Voici ce que tu pourras faire en reliant ton compte.'))),
    h('ul', { class: 'visite-scenes' },
      scene(hourScene(), 'Le prix d’une heure de focus', 'Les tokens partis pendant que tu te concentres, ramenés à l’heure, jour après jour.'),
      scene(sessionScene(), 'Le coût de chaque session', 'Tâche par tâche : la durée, le montant, les outils et les projets.'),
      scene(noteScene(), 'Un bilan dans ta note du jour', 'Une ligne écrite toute seule dans Promethee, seulement si tu l’actives.')),
    h('p', { class: 'visite-exemple' }, 'Chiffres d’exemple'), host));
  place(host, ctx, {
    more: (p) => !reading(p) && button('Voir mon focus', () => { d.close(); ctx.goto('apercu', 'focus'); }, ' pleine', { 'data-fk': 'voir' }),
    off: (connect, msg) => [
      h('div', { class: 'visite-guide' },
        h('ol', { class: 'pas' }, step('Clique sur « Relier mon compte »', 'La page de connexion de Promethee s’ouvre dans ton navigateur.'), step('Connecte-toi et accepte', 'Avec ton compte Promethee habituel. Maxxed ne voit jamais ton mot de passe.'), step('Reviens ici', 'Tes sessions arrivent toutes seules, les anciennes aussi.')),
        h('ul', { class: 'ensuite' }, ['Maxxed lit tes sessions de focus : tâche, horaires, durée. Elles restent sur ce Mac.', 'Il n’écrit rien dans Promethee, sauf le bilan si tu l’actives.', 'Tu peux délier quand tu veux : tout ce qui a été lu est effacé.', 'La liaison passe par le serveur MCP de Promethee.'].map((t) => h('li', null, t)))),
      h('div', { class: 'actions' }, button(withLogo('Relier mon compte'), connect, ' pleine', { 'data-fk': 'relier', autofocus: true }), button('Plus tard', () => d.close(), ' nue')), msg],
  });
  d.classList.add('large-fiche');
  d.addEventListener('close', () => { Promise.allSettled(d.getAnimations().map((a) => a.finished)).then(() => { if (!d.open || !d.querySelector('.visite')) d.classList.remove('large-fiche'); }); }, { once: true });
  d.showModal();
}

/** Le bouton avec le logo : il ouvre la visite, jamais la connexion directement. */
const visitButton = (ctx) => button(withLogo('Relier Promethee'), () => openVisit(ctx), ' pleine', { 'data-fk': 'promethee' });

/** Dans l'aperçu, à la place où viendra le focus. Se masque pour de bon d'un clic. */
export function inviteTile(ctx) {
  if (!ctx.promethee || linked(ctx.promethee) || ctx.settings.focusInvite === false) return null;
  const pending = ctx.promethee.status === 'attente';
  const el = tile('large invite', 'Focus', 'Avec Promethee', 'Facultatif', h('div', { class: 'invite-corps' }, h('span', { class: 'visite-logo' }, flame()),
    h('div', null, h('b', null, pending ? 'Promethee attend ta connexion' : 'Tu utilises Promethee ?'), h('p', null, pending ? 'Termine-la dans ton navigateur : la suite se fait toute seule.' : 'Vois ce que te coûte une heure de focus, et le montant de chaque session.')),
    h('div', { class: 'actions' }, visitButton(ctx), button('Ne plus proposer', async () => { try { ctx.settings = await api.saveSettings({ focusInvite: false }); el.remove(); } catch { /* la proposition reste */ } }, ' nue'))));
  return el;
}

/** Une ligne en bas de la colonne : toujours là, reliée ou non. */
export const footLine = (ctx) => ctx.promethee && h('button', { type: 'button', class: 'lien-pied', onclick: () => (linked(ctx.promethee) ? ctx.goto('reglages', 'promethee') : openVisit(ctx)) }, h('span', { class: 'avec-logo' }, flame(), 'Promethee'),
  h('span', null, ctx.promethee.status === 'expire' ? 'relier de nouveau' : reading(ctx.promethee) ? 'première lecture' : linked(ctx.promethee) ? f.plural(ctx.promethee.sessions, 'session') : ctx.promethee.status === 'attente' ? 'en attente' : 'relier'));

export function prometheeTile(ctx) {
  const box = h('section', { class: 'tuile large', id: 'promethee' }), body = h('div', { class: 'plaque promethee', id: 'liaison' });
  box.append(body, caption('Promethee', 'Ton temps de focus', linked(ctx.promethee) ? null : 'facultatif'));
  return place(body, ctx, { off: (_, msg) => [h('div', { class: 'invite-corps' }, h('span', { class: 'visite-logo' }, flame()), h('div', null, h('b', null, 'Relie ton compte Promethee'), h('p', null, 'Pour voir ce que te coûte une heure de focus. ', reads)), h('div', { class: 'actions' }, visitButton(ctx))), msg] }), box;
}
