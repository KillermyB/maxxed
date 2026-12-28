// Le logo Maxxed en une encre : le jeton rond et sa courbe d'usage. Même grille que brand/, voir macos/icone.swift.
import { h } from './dom.js';

/** La colonne du sommet, la seule en lime. */
export const PEAK = 4;
/** Cellules dans un carré de 612, à découper par un cercle de rayon 306. dx, dy : demi-espace entre deux cellules. */
const grid = (lit, rows, dx, dy) => lit.flatMap((top, c) => Array.from({ length: rows }, (_, r) => ({ c, r, on: r < top, x: (c * 612) / 7 + dx, y: 612 - ((r + 1) * 612) / rows + dy, w: 612 / 7 - 2 * dx, h: 612 / rows - 2 * dy })));
export const CELLS = grid([6, 5, 8, 7, 11, 9, 8], 13, 7, 5.5).filter((k) => !((k.c === 1 || k.c === 5) && (k.r === 0 || k.r === 12))); // le cercle n'en laisserait qu'une miette
/** Le même jeton pour les petites tailles : moins de carreaux, plus gros, qui se comptent encore à vingt-cinq pixels. */
export const CARREAUX = grid([4, 3, 5, 4, 8, 6, 5], 9, 8, 9);
export const logo = (cls) => h('svg', { class: 'logo ' + (cls ?? ''), viewBox: '0 0 612 612', 'aria-hidden': 'true' },
  h('clipPath', { id: 'jeton' }, h('circle', { cx: 306, cy: 306, r: 306 })),
  h('g', { 'clip-path': 'url(#jeton)' }, CELLS.map((k) => h('rect', { class: k.on ? (k.c === PEAK ? 'allumee pic' : 'allumee') : 'eteinte', x: k.x, y: k.y, width: k.w, height: k.h, rx: 9, vars: { '--c': k.c, '--r': k.r } }))));
