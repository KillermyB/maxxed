// « Ton bilan est prêt » : une petite carte au bas de la colonne, du lundi jusqu'à ce qu'on l'ouvre. Son rang tourne et ne dit rien : la réponse est dans le bilan.
import { h, watched } from './dom.js';
import { calm } from './gestes.js';
import { GLYPHS } from './partage/semaine.js';

const COLS = 8, ROWS = 10, STEP = 5, SIDE = 4.2;
/** Le point d'interrogation, sur la même grille que les rangs. Son point est la touche de citron. */
const ASK = '.######. ######## ##....## ......## ....###. ...###.. ...##... ........ ...oo... ...oo...';
const TURN = 110, TOUR = 1500;

/** paid : la semaine a un rang ; sinon, elle ne compte que ses jours. */
export function weekSignal({ paid, open }) {
  const faces = (paid ? ['D', 'B', 'S', 'C', 'A'] : ['3', '6', '2', '7', '4']).map((k) => GLYPHS[k].replaceAll(' ', '')), rest = ASK.replaceAll(' ', '');
  const tiles = Array.from({ length: COLS * ROWS }, (_, i) => h('rect', { x: (i % COLS) * STEP + 0.4, y: Math.floor(i / COLS) * STEP + 0.4, width: SIDE, height: SIDE, rx: 0.9 }));
  const show = (face) => tiles.forEach((el, i) => { el.dataset.a = face[i]; });
  let timer = 0, turn = 0, held = false;
  const stop = () => { clearTimeout(timer); timer = 0; show(rest); };
  /** Les rangs défilent, puis la question revient. Sous la souris, ils continuent. */
  const spin = (until) => {
    clearTimeout(timer);
    if (calm() || !el.isConnected || !watched() || (!held && performance.now() > until)) return stop();
    show(faces[turn++ % faces.length]); timer = setTimeout(spin, TURN, until);
  };
  const play = () => { if (!timer) spin(performance.now() + TOUR); }, hold = (on) => () => { held = on; if (on) play(); };
  const el = h('button', { type: 'button', class: 'signal', 'data-couleurs': 'sombre', onclick: open, onpointerenter: hold(true), onpointerleave: hold(false), onfocus: hold(true), onblur: hold(false) },
    h('svg', { viewBox: `0 0 ${COLS * STEP} ${ROWS * STEP}`, 'aria-hidden': 'true' }, tiles),
    h('span', { class: 'signal-texte' }, h('b', null, 'Ton bilan de la semaine est prêt'), h('span', null, paid ? 'Quel rang as-tu décroché ?' : 'Quel a été ton meilleur jour ?')),
    h('span', { class: 'signal-voir', 'aria-hidden': 'true' }, 'Voir'));
  show(rest);
  return { el, play };
}
