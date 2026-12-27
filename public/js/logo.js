// Le logo Maxxed en une encre : le jeton rond et sa courbe d'usage. Même grille que brand/, voir macos/icone.swift.
import { h } from './dom.js';

const LIT = [6, 5, 8, 7, 11, 9, 8], ROWS = 13, slot = 612 / 7, pitch = 612 / ROWS;
/** Cellules dans un carré de 612, à découper par un cercle de rayon 306. */
export const CELLS = LIT.flatMap((top, c) => Array.from({ length: ROWS }, (_, r) => ({ c, r, on: r < top, x: c * slot + 7, y: 612 - (r + 1) * pitch + 5.5, w: slot - 14, h: pitch - 11 })))
  .filter((k) => !((k.c === 1 || k.c === 5) && (k.r === 0 || k.r === ROWS - 1))); // le cercle n'en laisserait qu'une miette
export const logo = (cls) => h('svg', { class: 'logo ' + (cls ?? ''), viewBox: '0 0 612 612', 'aria-hidden': 'true' },
  h('clipPath', { id: 'jeton' }, h('circle', { cx: 306, cy: 306, r: 306 })),
  h('g', { 'clip-path': 'url(#jeton)' }, CELLS.map((k) => h('rect', { class: k.on ? (k.c === 4 ? 'allumee pic' : 'allumee') : 'eteinte', x: k.x, y: k.y, width: k.w, height: k.h, rx: 9, vars: { '--c': k.c, '--r': k.r } }))));
