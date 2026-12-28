// Ce que Promethee pose sur une image postée : son bandeau en haut à gauche, le pseudo en haut à droite, le rapport de la session en bas au centre.
// Mesuré sur des posts : tout grandit avec la hauteur de l'image, qui garde ses proportions. Le pseudo et le rapport ont ici la place des plus longs.
import { h } from '../dom.js';
import { FORME } from '../flamme.js';

/** Les trois zones d'une image de w sur h : { x, y, w, h }. logo : le centre de la flamme, dans le bandeau. */
export function zones(w, h) {
  const banner = h * 0.0625, report = Math.min(w * 0.86, h * 0.5);
  return {
    bandeau: { x: w * 0.0852 - banner / 2, y: 0, w: banner, h: h * 0.124, logo: [w * 0.0852, h * 0.053] },
    pseudo: { x: w - h * 0.2275, y: h * 0.018, w: h * 0.2, h: h * 0.036 },
    rapport: { x: (w - report) / 2, y: h * 0.936, w: report, h: h * 0.04 },
  };
}

/** Les mêmes, par-dessus l'aperçu : on voit où Promethee écrira. Rien de tout ça ne va dans le fichier. */
export const habillage = () => h('div', { class: 'habillage', 'aria-hidden': 'true' },
  h('i', { class: 'habillage-bandeau' }, h('svg', { viewBox: '0 0 16 16' }, h('path', { d: FORME }))),
  h('span', { class: 'habillage-pseudo' }, '@pseudo'),
  h('span', { class: 'habillage-rapport' }, ['temps', 'série', 'rang'].map((x) => h('span', null, x))));
