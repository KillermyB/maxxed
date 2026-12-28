// Relier Prométhée : le bouton avec son logo, la petite visite « voici ce que tu pourras faire », le guide, puis l'attente et la première lecture.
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

/** Le logo de Prométhée, tel que promethee.io l'affiche. */
const FORME = 'M7 1.83077C4.70326 1.83077 2.66657 2.94032 1.4 4.65089C1.79903 4.96731 2.16365 5.3253 2.48691 5.71823C2.67518 5.94693 2.84938 6.18749 3.0082 6.43862C3.28531 6.87607 3.51609 7.34553 3.6936 7.84019C3.82016 8.19206 3.91959 8.55681 3.98973 8.93177C4.22482 9.06683 4.45163 9.21454 4.66884 9.37434C4.89714 9.54187 5.1152 9.72275 5.32165 9.91584C5.98814 10.5382 6.53545 11.286 6.92553 12.1216C6.93908 12.1506 6.96805 12.1692 7 12.1692C7.03195 12.1692 7.06092 12.1506 7.07447 12.1216C7.46455 11.286 8.01187 10.5382 8.67835 9.91584C8.88481 9.72275 9.10286 9.54187 9.33115 9.37434C9.54838 9.21454 9.77519 9.06683 10.0103 8.93177C10.0804 8.55681 10.1798 8.19206 10.3064 7.84019C10.4839 7.34553 10.7147 6.87607 10.9918 6.43862C11.1506 6.18749 11.3248 5.94693 11.5131 5.71823C11.8364 5.3253 12.201 4.96731 12.6 4.65089C11.3334 2.94032 9.29676 1.83077 7 1.83077ZM7 10.5741C6.65141 10.0749 6.24709 9.61738 5.79612 9.21045C5.7981 9.20615 5.80008 9.20202 5.80193 9.19773C5.8843 9.01455 5.94585 8.81996 5.98374 8.61716C6.01268 8.46215 6.02791 8.30238 6.02791 8.13898C6.02791 7.84927 5.98024 7.5706 5.89226 7.31058C5.8762 7.27279 5.86229 7.23455 5.8504 7.19531C5.81614 7.0835 5.79777 6.96561 5.79777 6.84343C5.79777 6.18157 6.3361 5.645 7.00017 5.645C7.66424 5.645 8.20256 6.18157 8.20256 6.84343C8.20256 6.96561 8.18419 7.0835 8.1501 7.19448C8.13804 7.23455 8.12413 7.27279 8.10824 7.31009C8.02009 7.5706 7.97242 7.84927 7.97242 8.13898C7.97242 8.30238 7.98765 8.46215 8.01659 8.61716C8.05449 8.81996 8.11604 9.01455 8.1984 9.19773C8.20025 9.20202 8.20223 9.20615 8.20422 9.21045C7.75324 9.61738 7.34892 10.0749 7.00033 10.5741H7Z';
export const flame = () => h('svg', { class: 'flamme', viewBox: '1 1 12 12', 'aria-hidden': 'true' }, h('path', { d: FORME }));
const withLogo = (text) => [flame(), h('span', null, text)];

/* L'état, suivi tant que la liaison existe ; rien n'est demandé si Prométhée n'est pas relié. */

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

const reads = 'Maxxed lit tes sessions de focus (tâche, horaires, durée) et les garde sur ce Mac. Il n’écrit rien dans Prométhée, sauf un bilan dans ta note du jour si tu l’actives.';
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
    const cut = act(async () => { if (confirm(`Délier Prométhée ? ${p.sessions > 0 ? `Les ${f.int(p.sessions)} sessions gardées sur ce Mac sont effacées. ` : ''}Rien ne change dans Prométhée.`)) await api.unlinkPromethee(); });
    const line = (mark, title, text, ...actions) => h('div', { class: 'liaison' }, h('i', { class: 'temoin ' + mark }), h('div', null, h('b', null, title), h('p', null, text)), h('div', { class: 'actions' }, actions));
    const bye = () => button('Délier', cut, ' discrete', { 'data-fk': 'delier' });
    fill(host, p.status === 'attente' ? [
      line('attend', 'En attente de ta connexion', 'Connecte-toi à Prométhée dans ton navigateur, puis reviens ici : la suite se fait toute seule. La demande tient 10 minutes.',
        page && link(page, 'Ouvrir la page', 'pilule discrete'), button('Recommencer', connect, ' discrete', { 'data-fk': 'relier' })), msg,
    ] : p.status === 'on' ? [
      line('measured', reading(p) ? 'Relié, première lecture en cours' : `Relié${p.since ? ` depuis le ${f.dayYear(f.iso(new Date(p.since)))}` : ''}`, reading(p) ? 'Tes anciennes sessions arrivent, ça peut prendre une minute.' : `${f.plural(p.sessions, 'session gardée', 'sessions gardées')} sur ce Mac${p.lastSync ? `, dernière lecture ${when(p.lastSync)}` : ''}.`,
        more(p), !reading(p) && button('Relire', sync, ' discrete', { 'data-fk': 'relire' }), bye()), msg,
      h('div', { class: 'bilan-choix' }, h('label', { class: 'bascule' }, h('input', { type: 'checkbox', role: 'switch', checked: !!p.note, 'data-fk': 'bilan', 'aria-describedby': host.id + '-aide', onchange: act(() => api.saveNote(!p.note)) }), h('span', null, 'Ajouter un bilan à ma note du jour')),
        h('p', { class: 'note', id: host.id + '-aide' }, 'Une ligne par jour, pour la veille, dans Prométhée. Rien les jours sans focus.')),
      h('figure', { class: 'bilan' }, h('figcaption', null, p.apercu ? 'Texte exact, si la journée s’arrêtait maintenant :' : 'Pas encore de focus aujourd’hui. Par exemple :'),
        h('blockquote', null, p.apercu ?? example())),
      p.lastNote && h('p', { class: 'note' }, `Dernier bilan ajouté à la note du ${f.dayYear(p.lastNote.slice(0, 10))}.`), h('p', { class: 'note' }, reads),
    ] : p.status === 'expire' ? [
      line('estimated', 'Connexion expirée', p.sessions > 0 ? `Tes ${f.int(p.sessions)} sessions déjà lues restent affichées, mais plus rien n’arrive.` : 'Relie Prométhée de nouveau pour lire tes sessions.', button(withLogo('Relier de nouveau'), connect, ' pleine', { 'data-fk': 'relier' }), bye()), msg,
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
    h('div', { class: 'visite-tete' }, h('span', { class: 'visite-logo' }, flame()), h('div', null, h('h2', { id: 'fiche-titre' }, 'Prométhée dans Maxxed'), h('p', { class: 'note' }, 'Voici ce que tu pourras faire en reliant ton compte.'))),
    h('ul', { class: 'visite-scenes' },
      scene(hourScene(), 'Le prix d’une heure de focus', 'Les tokens partis pendant que tu te concentres, ramenés à l’heure, jour après jour.'),
      scene(sessionScene(), 'Le coût de chaque session', 'Tâche par tâche : la durée, le montant, les outils et les projets.'),
      scene(noteScene(), 'Un bilan dans ta note du jour', 'Une ligne écrite toute seule dans Prométhée, seulement si tu l’actives.')),
    h('p', { class: 'visite-exemple' }, 'Chiffres d’exemple'), host));
  place(host, ctx, {
    more: (p) => !reading(p) && button('Voir mon focus', () => { d.close(); ctx.goto('apercu', 'focus'); }, ' pleine', { 'data-fk': 'voir' }),
    off: (connect, msg) => [
      h('div', { class: 'visite-guide' },
        h('ol', { class: 'pas' }, step('Clique sur « Relier mon compte »', 'La page de connexion de Prométhée s’ouvre dans ton navigateur.'), step('Connecte-toi et accepte', 'Avec ton compte Prométhée habituel. Maxxed ne voit jamais ton mot de passe.'), step('Reviens ici', 'Tes sessions arrivent toutes seules, les anciennes aussi.')),
        h('ul', { class: 'ensuite' }, ['Maxxed lit tes sessions de focus : tâche, horaires, durée. Elles restent sur ce Mac.', 'Il n’écrit rien dans Prométhée, sauf le bilan si tu l’actives.', 'Tu peux délier quand tu veux : tout ce qui a été lu est effacé.', 'La liaison passe par le serveur MCP de Prométhée.'].map((t) => h('li', null, t)))),
      h('div', { class: 'actions' }, button(withLogo('Relier mon compte'), connect, ' pleine', { 'data-fk': 'relier', autofocus: true }), button('Plus tard', () => d.close(), ' nue')), msg],
  });
  d.classList.add('large-fiche');
  d.addEventListener('close', () => { Promise.allSettled(d.getAnimations().map((a) => a.finished)).then(() => { if (!d.open || !d.querySelector('.visite')) d.classList.remove('large-fiche'); }); }, { once: true });
  d.showModal();
}

/** Le bouton avec le logo : il ouvre la visite, jamais la connexion directement. */
const visitButton = (ctx) => button(withLogo('Relier Prométhée'), () => openVisit(ctx), ' pleine', { 'data-fk': 'promethee' });

/** Dans l'aperçu, à la place où viendra le focus. Se masque pour de bon d'un clic. */
export function inviteTile(ctx) {
  if (!ctx.promethee || linked(ctx.promethee) || ctx.settings.focusInvite === false) return null;
  const pending = ctx.promethee.status === 'attente';
  const el = tile('large invite', 'Focus', 'Avec Prométhée', 'Facultatif', h('div', { class: 'invite-corps' }, h('span', { class: 'visite-logo' }, flame()),
    h('div', null, h('b', null, pending ? 'Prométhée attend ta connexion' : 'Tu utilises Prométhée ?'), h('p', null, pending ? 'Termine-la dans ton navigateur : la suite se fait toute seule.' : 'Vois ce que te coûte une heure de focus, et le montant de chaque session.')),
    h('div', { class: 'actions' }, visitButton(ctx), button('Ne plus proposer', async () => { try { ctx.settings = await api.saveSettings({ focusInvite: false }); el.remove(); } catch { /* la proposition reste */ } }, ' nue'))));
  return el;
}

/** Une ligne en bas de la colonne : toujours là, reliée ou non. */
export const footLine = (ctx) => ctx.promethee && h('button', { type: 'button', class: 'lien-pied', onclick: () => (linked(ctx.promethee) ? ctx.goto('reglages', 'promethee') : openVisit(ctx)) }, h('span', { class: 'avec-logo' }, flame(), 'Prométhée'),
  h('span', null, ctx.promethee.status === 'expire' ? 'relier de nouveau' : reading(ctx.promethee) ? 'première lecture' : linked(ctx.promethee) ? f.plural(ctx.promethee.sessions, 'session') : ctx.promethee.status === 'attente' ? 'en attente' : 'relier'));

export function prometheeTile(ctx) {
  const box = h('section', { class: 'tuile large', id: 'promethee' }), body = h('div', { class: 'plaque promethee', id: 'liaison' });
  box.append(body, caption('Prométhée', 'Ton temps de focus', linked(ctx.promethee) ? null : 'facultatif'));
  return place(body, ctx, { off: (_, msg) => [h('div', { class: 'invite-corps' }, h('span', { class: 'visite-logo' }, flame()), h('div', null, h('b', null, 'Relie ton compte Prométhée'), h('p', null, 'Pour voir ce que te coûte une heure de focus. ', reads)), h('div', { class: 'actions' }, visitButton(ctx))), msg] }), box;
}
