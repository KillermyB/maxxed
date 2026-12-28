// Les guides animés : les étapes en texte, et à côté un schéma où un point fait le geste de la souris. Des dessins, jamais de fausse capture : seuls les mots sur lesquels cliquer sont écrits.
// Un dessin est posé dans son état final ; les animations le font arriver jusque-là. Mouvements réduits, ou guide terminé : c'est cette image finale qui reste.
import { h } from './dom.js';
import { calm } from './gestes.js';

const OUT = 'cubic-bezier(.23, 1, .32, 1)', GLIDE = 'cubic-bezier(.5, 0, .15, 1)', TRAVEL = 640;
const icon = (d, solid) => h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d, ...(solid && { fill: 'currentColor', stroke: 'none' }) }));
// Deux traits qui se suivent en rond, comme sur le bouton d'actualisation (index.html, widget.html).
const AGAIN = 'M3.34 11.7A9.27 9.27 0 0 1 18.62 4.64A1.9 1.9 0 0 1 16.08 7.47A6.7 6.7 0 0 0 4.67 11.74zM20.66 12.3A9.27 9.27 0 0 1 5.38 19.36A1.9 1.9 0 0 1 7.92 16.53A6.7 6.7 0 0 0 19.33 12.26z';

/* De quoi dessiner, dans un cadre de 400 × 264. */
export const WIDTH = 400, HEIGHT = 264;
export const g = (...kids) => h('g', null, kids);
export const box = (x, y, width, height, cls, rx = 6) => h('rect', { x, y, width, height, rx, class: cls });
/** Une ligne de texte qu'on n'a pas besoin de lire. */
export const line = (x, y, width, cls = 'g-ligne') => box(x, y, width, 6, cls, 3);
export const word = (x, y, text, cls = '', anchor) => h('text', { x, y, class: 'g-mot ' + cls, 'text-anchor': anchor }, text);
/** Une fenêtre : son cadre et ses trois points. */
export const pane = (x, y, width, height, ...kids) => g(box(x, y, width, height, 'g-fenetre', 10), [0, 1, 2].map((i) => h('circle', { cx: x + 14 + i * 10, cy: y + 13, r: 3, class: 'g-ligne' })), kids);
export const button = (x, y, width, text, height = 26) => g(box(x, y, width, height, 'g-bouton', height / 2), word(x + width / 2, y + height / 2 + 4, text, 'g-inverse', 'middle'));
/** Le contour de ce qui vient d'être choisi. */
export const ring = (x, y, width, height, rx = 6) => box(x, y, width, height, 'g-choisi', rx);

/** La bande d'un dessin : chaque geste a son heure, en millisecondes. */
function reel() {
  const moves = []; let end = 0;
  const add = (el, frames, at, duration, easing = OUT) => { moves.push([el, frames, { delay: at, duration, easing, fill: 'both' }]); end = Math.max(end, at + duration); return el; };
  return {
    moves, add, end: () => end,
    /** Apparaît à sa place, en venant d'un peu plus bas, ou d'où l'on veut. */
    show: (el, at, { x = 0, y = 7, scale = 1, ms = 420 } = {}) => add(el, [{ opacity: 0, transform: `translate(${x}px, ${y}px) scale(${scale})` }, { opacity: 1, transform: 'none' }], at, ms),
    /** Se découvre de gauche à droite, ou de haut en bas. */
    wipe: (el, at, ms = 500, axis = 'X') => { el.classList.add(axis === 'X' ? 'g-gauche' : 'g-haut'); return add(el, [{ transform: `scale${axis}(0)` }, { transform: 'none' }], at, ms, GLIDE); },
    /** S'enfonce sous le clic. */
    press: (el, at) => { el.classList.add('g-centre'); return add(el, [{ transform: 'none' }, { transform: 'scale(.94)', offset: 0.4 }, { transform: 'none' }], at, 260, 'ease-out'); },
    /** La souris passe par chaque point : [x, y, heure d'arrivée, clic ?]. */
    mouse(...stops) {
      const waves = stops.filter((s) => s[3]).map(([x, y, at]) => { const c = h('circle', { cx: x, cy: y, r: 15, class: 'g-clic g-centre', opacity: 0 }); add(c, [{ opacity: 0, transform: 'scale(.2)' }, { opacity: 0.95, offset: 0.25 }, { opacity: 0, transform: 'scale(1.25)' }], at + 90, 520); return c; });
      const last = stops.at(-1), total = last[2] + 200, place = ([x, y]) => `translate(${x}px, ${y}px)`, frames = [{ transform: place(stops[0]), offset: 0 }];
      stops.slice(1).forEach((s, i) => { frames.push({ transform: place(stops[i]), offset: Math.max(frames.at(-1).offset, (s[2] - TRAVEL) / total), easing: GLIDE }, { transform: place(s), offset: s[2] / total }); });
      const dot = h('circle', { class: 'g-souris g-centre', r: 7.5 }), hand = h('g', { transform: `translate(${last[0]} ${last[1]})` }, dot);
      add(hand, frames, 0, total, 'linear');
      for (const s of stops) if (s[3]) add(dot, [{ transform: 'none' }, { transform: 'scale(.82)', offset: 0.35 }, { transform: 'none' }], s[2] + 30, 260, 'ease-out');
      return [waves, hand];
    },
  };
}

/* Une animation en pause retient son dessin, même retiré de la page : le guide d'un écran quitté est arrêté quand un autre s'ouvre. */
const open = new Set();
const sweep = () => { for (const g of open) if (!g.el.isConnected) { open.delete(g); g.stop(); } };

/** steps : [{ title, text, scene(reel) → éléments, hold }]. Le guide se joue une fois quand il arrive à l'écran, étape après étape ; un clic sur une étape ne rejoue qu'elle. */
export function guide(steps, { label = 'Schéma animé', note = 'Schéma simplifié : ton écran peut être un peu différent.' } = {}) {
  const still = calm(), film = h('div', { class: 'guide-film' }), bars = steps.map(() => h('i'));
  const items = steps.map((s, i) => h('li', null, h('button', { type: 'button', class: 'guide-titre', onclick: () => play(i, true) }, s.title), h('p', null, s.text), s.more, h('span', { class: 'guide-temps', 'aria-hidden': 'true' }, bars[i])));
  const control = h('button', { type: 'button', class: 'rond guide-lire', onclick: () => (state === 'joue' ? hold() : state === 'pause' ? resume() : play(0)) });
  const stage = h('figure', { class: 'guide-scene', role: 'img', 'aria-label': label }, film);
  let live = [], state = 'attend', turn = 0, eye = null;

  const tell = (now) => {
    state = now; if (still) return;
    control.setAttribute('aria-label', now === 'joue' ? 'Mettre le guide en pause' : now === 'pause' ? 'Reprendre le guide' : 'Revoir le guide');
    control.replaceChildren(now === 'joue' ? icon('M9 6v12M15 6v12') : now === 'pause' ? icon('M8 5.5l10 6.5-10 6.5z') : icon(AGAIN, true));
  };
  const hold = () => { for (const a of live) if (a.playState === 'running') a.pause(); tell('pause'); };
  const resume = () => { for (const a of live) if (a.playState === 'paused') a.play(); tell('joue'); };
  /** Pose le dessin d'une étape, et le joue si les mouvements sont permis. */
  function play(i, alone = false) {
    const me = ++turn, r = reel();
    for (const a of live) a.cancel();
    film.replaceChildren(h('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, 'aria-hidden': 'true' }, steps[i].scene(r)));
    items.forEach((li, n) => { li.toggleAttribute('data-ici', n === i); if (n === i) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); });
    live = [];
    if (still) return;
    live = r.moves.map(([el, frames, o]) => el.animate(frames, o));
    const clock = bars[i].animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: r.end() + (steps[i].hold ?? 1100), fill: 'both' });
    live.push(clock); tell('joue');
    clock.finished.then(() => { if (me !== turn) return; if (!alone && i + 1 < steps.length) play(i + 1); else tell('fini'); }, () => {});
  }
  tell('attend'); play(0);
  if (!still) {
    // Il attend d'être vraiment à l'écran : le début d'un guide joué hors champ ne sert à personne.
    hold();
    eye = new IntersectionObserver((list) => { if (!list.some((e) => e.isIntersecting)) return; eye.disconnect(); if (state === 'pause' && turn === 1) resume(); }, { threshold: 0.6 });
    eye.observe(stage);
  }
  const el = h('div', { class: 'guide-anime' }, h('div', { class: 'guide-corps' }, h('ol', { class: 'pas' }, items), h('div', { class: 'guide-cote' }, stage, h('div', { class: 'guide-pied' }, h('p', { class: 'note' }, note), !still && control))));
  if (!still) { open.add({ el, stop() { turn++; eye.disconnect(); for (const a of live) a.cancel(); live = []; tell('fini'); } }); setTimeout(sweep, 1000); }
  return el;
}
