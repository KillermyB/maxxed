// Ce que l'app dit des projets Claude du cloud : quelques mots, le détail au survol, et un clic pour voir ou corriger.
import { hint } from './dom.js';
import * as f from './format.js';
import { set } from './state.js';

const some = (v) => v > 0.005;
/** Où le montant de chaque fil est placé. */
const placed = (c) => { const how = [some(c.timed) && 'entre le début et la fin de chaque fil', some(c.weekly) && 'sur sa semaine de création', some(c.loose) && 'sur la durée du projet'].filter(Boolean); return how.length ? `réparti ${how.join(', ou ')}` : 'donné par tes rapports d’usage'; };
export const cloudPart = (cost, c, more = '') => hint(`${f.cost(cost)} estimés dans le cloud`, `Montant ${placed(c)}. ${more}Clique pour voir chaque fil.`, () => set({ source: 'claude-cloud', vue: 'sessions', liste: '', tri: 'cost' }));
/** Un projet dont rien n'est daté : le jour où il a commencé suffit à le placer. */
export const cloudUndated = (c, ctx, more = '') => some(c.undated) && hint(c.included ? `dont ${f.cost(c.undated)} à dater` : `${f.cost(c.undated)} du cloud à dater`, `${more}Dis quand ces projets ont commencé, et leur montant se place tout seul.`, () => ctx.goto('reglages', 'cloud'));
export const cloudShort = (c) => c.skipped && hint('cloud compté dès 7 jours', 'Leurs dates ne sont pas assez précises pour une période si courte. Clique pour voir les 7 derniers jours.', () => set({ periode: '7j' }));
/** Les morceaux d'une ligne, séparés par un point. */
export const dotted = (list) => list.filter(Boolean).flatMap((x, i) => (i ? [' · ', x] : [x]));
