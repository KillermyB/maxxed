// La liaison avec Promethee : son état, suivi tant qu'elle existe, et ce qui la fait naître, relire ou finir. L'onglet qui l'affiche est dans promethee.js ; ce qui part et ce qui est lu : docs/PROMETHEE.md.
import { follow, h, fill, link, brief, safeUrl, watched } from './dom.js';
import * as f from './format.js';
import * as api from './api.js';
import { flame, badge, withLogo } from './flamme.js';
import { tile } from './views.js';

const button = (label, onclick, cls = '', props) => h('button', { type: 'button', class: 'pilule' + cls, onclick, ...props }, label);

/** Reliée, ou expirée avec des sessions déjà lues : elles restent affichées. */
export const linked = (p) => !!p && (p.status === 'on' || p.sessions > 0);
export const reading = (p) => p.status === 'on' && !p.lastSync && !p.error;

/* L'état, suivi tant que la liaison existe ; rien n'est demandé si Promethee n'est pas relié. */

let page = null, timer, known = null, follower = null;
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
  dispatchEvent(new Event('promethee'));
  onState();
  // Une bulle ouverte est en train d'être lue : le redessin attend le tour suivant.
  if (signature(ctx.promethee) !== known && !document.querySelector('.bulle:not([hidden])')) { known = signature(ctx.promethee); onChange(); }
  plan();
}

export const reads = 'Maxxed lit tes sessions de focus (titre, horaires, durée) et les garde sur ce Mac. Il n’écrit rien dans Promethee, sauf un bilan dans ta note du jour si tu l’actives.';
const when = (ms) => (f.iso(new Date(ms)) === f.iso(new Date()) ? `à ${f.clock(ms)}` : `le ${f.stamp(ms)}`);

/** Un bloc qui montre l'état et le tient à jour. draw(p, act, msg) rend son contenu ; act entoure une action, msg dit ce qui s'est mal passé. */
function live(host, ctx, content) {
  const draw = (trouble = null) => {
    const p = ctx.promethee ?? { status: 'off', sessions: 0 }, msg = h('p', { class: 'message', role: 'status' });
    if (trouble) { msg.dataset.erreur = ''; msg.textContent = trouble; }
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
    fill(host, content(p, act, msg));
  };
  follow('promethee', host, () => draw());
  draw();
  return host;
}

/** Où en est la liaison, et ses boutons. off(connect) : ce qui s'affiche tant que rien n'est relié. */
export const connection = (ctx, off) => live(h('div', { class: 'promethee', id: 'liaison' }), ctx, (p, act, msg) => {
  if (p.status !== 'expire' && p.error && !msg.textContent) { msg.dataset.erreur = ''; msg.textContent = p.error; }
  const connect = act(async () => { page = safeUrl((await api.connectPromethee()).url); if (page) window.open(page, '_blank', 'noopener'); });
  const cut = act(async () => { if (confirm(`Délier Promethee ? ${p.sessions > 0 ? `Les ${f.int(p.sessions)} sessions gardées sur ce Mac sont effacées. ` : ''}Rien ne change dans Promethee.`)) await api.unlinkPromethee(); });
  const line = (mark, title, text, ...actions) => h('div', { class: 'liaison' }, h('i', { class: 'temoin ' + mark }), h('div', null, h('b', null, title), h('p', null, text)), h('div', { class: 'actions' }, actions));
  const bye = () => button('Délier', cut, ' discrete', { 'data-fk': 'delier' });
  if (p.status === 'attente') return [line('attend', 'En attente de ta connexion', 'Connecte-toi à Promethee dans ton navigateur, puis reviens ici : la suite se fait toute seule. La demande tient 10 minutes.',
    page && link(page, 'Ouvrir la page', 'pilule discrete'), button('Recommencer', connect, ' discrete', { 'data-fk': 'relier' })), msg];
  if (p.status === 'on') return [line('measured', reading(p) ? 'Relié, première lecture en cours' : `Relié${p.since ? ` depuis le ${f.dayYear(f.iso(new Date(p.since)))}` : ''}`, reading(p) ? 'Tes anciennes sessions arrivent, ça peut prendre une minute.' : `${f.plural(p.sessions, 'session gardée', 'sessions gardées')} sur ce Mac${p.lastSync ? `, dernière lecture ${when(p.lastSync)}` : ''}.`,
    !reading(p) && button('Relire', act(() => api.syncPromethee()), ' discrete', { 'data-fk': 'relire' }), bye()), msg];
  if (p.status === 'expire') return [line('estimated', 'Connexion expirée', p.sessions > 0 ? `Tes ${f.int(p.sessions)} sessions déjà lues restent affichées, mais plus rien n’arrive.` : 'Relie Promethee de nouveau pour lire tes sessions.', button(withLogo('Relier de nouveau'), connect, ' pleine', { 'data-fk': 'relier' }), bye()), msg];
  return [off(connect), msg];
});

/** La même chose en une ligne, une fois relié. Une connexion perdue rouvre le bloc entier. */
export const accountLine = (ctx) => live(h('summary', { 'data-fk': 'gerer' }), ctx, (p, act, msg) => {
  const late = p.status !== 'on' || !!p.error;
  return [h('i', { class: 'temoin ' + (late ? 'estimated' : 'measured') }), h('b', null, p.status !== 'on' ? 'Promethee à relier' : late ? 'Promethee : dernière lecture manquée' : 'Promethee relié'),
    h('span', { class: 'relie-etat' }, reading(p) ? 'première lecture en cours' : `${f.plural(p.sessions, 'session')}${p.lastSync ? `, lues ${when(p.lastSync)}` : ''}`), h('span', { class: 'relie-gerer' }, 'Gérer')];
});

/** Le bilan du jour : l'interrupteur, et le texte exact qui partirait. */
export const noteBox = (ctx, example) => live(h('div', { class: 'promethee' }), ctx, (p, act, msg) => [
  h('div', { class: 'bilan-choix' }, h('label', { class: 'bascule' }, h('input', { type: 'checkbox', role: 'switch', checked: !!p.note, disabled: p.status !== 'on', 'data-fk': 'bilan', 'aria-describedby': 'bilan-aide', onchange: act(() => api.saveNote(!p.note)) }), h('span', null, 'Ajouter un bilan à ma note du jour')),
    h('p', { class: 'note', id: 'bilan-aide' }, p.status === 'on' ? 'Une ligne par jour, pour la veille, dans Promethee. Rien les jours sans focus.' : 'Il reprendra quand la connexion sera rétablie.')),
  p.note && h('div', { class: 'bilan-choix' }, h('label', { class: 'bascule' }, h('input', { type: 'checkbox', role: 'switch', checked: !!p.noteProjects, disabled: p.status !== 'on', 'data-fk': 'bilan-projets', 'aria-describedby': 'bilan-projets-aide', onchange: act(() => api.saveNoteProjects(!p.noteProjects)) }), h('span', null, 'Avec le nom des projets')),
    h('p', { class: 'note', id: 'bilan-projets-aide' }, 'Cinq au plus, en commençant par le plus cher. Si d’autres voient ta note, ils les verront aussi.')),
  msg, h('figure', { class: 'bilan' }, h('figcaption', null, p.apercu ? 'Texte exact, si la journée s’arrêtait maintenant :' : 'Pas encore de focus aujourd’hui. Par exemple :'), h('blockquote', null, p.apercu ?? example)),
  p.lastNote && h('p', { class: 'note' }, `Dernier bilan ajouté à la note du ${f.dayYear(p.lastNote.slice(0, 10))}.`),
]);

/* Les chemins vers l'onglet */

/** Dans l'aperçu, à la place où viendra le focus. Se masque pour de bon d'un clic. */
export function inviteTile(ctx) {
  if (!wanted(ctx) || linked(ctx.promethee)) return null;
  const pending = ctx.promethee.status === 'attente';
  const el = tile('large invite', 'Focus', 'Avec Promethee', 'Facultatif', h('div', { class: 'invite-corps' }, badge(),
    h('div', null, h('b', null, pending ? 'Promethee attend ta connexion' : 'Tu utilises Promethee ?'), h('p', null, pending ? 'Termine-la dans ton navigateur : la suite se fait toute seule.' : 'Vois ce que te coûte une heure de focus, et le montant de chaque session.')),
    h('div', { class: 'actions' }, button(withLogo('Relier Promethee'), () => ctx.goto('promethee'), ' pleine', { 'data-fk': 'promethee' }), button('Ne plus proposer', async () => { try { ctx.settings = await api.saveSettings({ focusInvite: false }); el.remove(); ctx.onInvite(); } catch { /* la proposition reste */ } }, ' nue'))));
  return el;
}
/** L'onglet a sa place : le compte est relié, ou la personne n'a pas dit « Ne plus proposer ». */
export const wanted = (ctx) => !!ctx.promethee && (ctx.promethee.status !== 'off' || linked(ctx.promethee) || ctx.settings?.focusInvite !== false);

const summary = (p) => (p.status === 'expire' ? 'relier de nouveau' : reading(p) ? 'première lecture' : linked(p) ? f.plural(p.sessions, 'session') : p.status === 'attente' ? 'en attente' : 'relier');
const check = () => h('svg', { class: 'coche', viewBox: '0 0 14 14', width: 14, height: 14, 'aria-hidden': 'true' }, h('circle', { cx: 7, cy: 7, r: 7 }), h('path', { d: 'M4 7.3l2.1 2.1L10 5.2' }));
/** Au bas de la colonne : le logo, et un point vert coché quand le compte est relié pour de bon. Le reste se lit au survol. */
export const footLine = (ctx) => {
  const p = ctx.promethee; if (!p) return null;
  const on = p.status === 'on' && !reading(p);
  return brief([flame(), on ? check() : summary(p)], on ? 'Promethee relié' : 'Promethee', on ? f.plural(p.sessions, 'session') : summary(p), () => ctx.goto('promethee'));
};

/** Dans les réglages : juste le chemin, tout se règle dans l'onglet. */
export function prometheeTile(ctx) {
  const p = ctx.promethee, on = linked(p), el = tile('large', 'Promethee', 'Ton temps de focus', on ? null : 'facultatif', h('div', { class: 'invite-corps' }, badge(),
    h('div', null, h('b', null, on ? 'Ton compte est relié' : 'Relie ton compte Promethee'), h('p', null, on ? `${f.plural(p.sessions, 'session gardée', 'sessions gardées')} sur ce Mac. La liaison, le bilan et tes journées sont dans l’onglet Promethee.` : 'Pour voir ce que te coûte une heure de focus. Tout se passe dans l’onglet Promethee.')),
    h('div', { class: 'actions' }, button(on ? 'Ouvrir l’onglet' : withLogo('Relier Promethee'), () => ctx.goto('promethee'), on ? '' : ' pleine'))));
  el.id = 'promethee';
  return el;
}
