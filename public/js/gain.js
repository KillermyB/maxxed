// « +23 $ » : ce qui s'est vraiment ajouté dans les journaux depuis la dernière actualisation.
import { h } from './dom.js';
import * as f from './format.js';
import { calm } from './gestes.js';
import { providerClass } from './sources.js';

const KEY = 'tmt:compteur';
let base = null;
/** Compare au dernier relevé, puis le remplace. null au tout premier relevé : rien à comparer. */
export async function takeGain(total) {
  let old = null;
  try { old = JSON.parse(localStorage.getItem(KEY)); } catch { /* relevé illisible : on repart d'ici */ }
  const now = await total();
  keep(now);
  return Number.isFinite(old?.at) ? diff(now, old) : null;
}
function keep(now) {
  base = now;
  try { localStorage.setItem(KEY, JSON.stringify({ ...now, at: Date.now() })); } catch { /* stockage indisponible */ }
}
function diff(now, old) {
  // De nouveaux tarifs ont recompté tout l'historique : l'écart ne dit rien de ce qui vient d'être dépensé.
  if (now.tarifs !== old.tarifs) return { by: [], cost: 0, since: old.at };
  // Un fournisseur absent du relevé d'avant n'a rien gagné : son historique vient seulement d'être lu.
  const by = Object.entries(now).filter(([k]) => k !== 'at' && Number.isFinite(old[k])).map(([k, v]) => [k, Math.max(0, v - old[k])]).filter(([, v]) => v > 0);
  return { by, cost: by.reduce((n, [, v]) => n + v, 0), since: old.at };
}
/** En direct, page ouverte : ce qui vient de tomber. Moins d'un centime attend le relevé suivant. */
export async function liveGain(total) {
  const now = await total();
  if (!base) { base = now; return null; }
  if (base.tarifs !== now.tarifs) { keep(now); return null; }
  const g = diff(now, base);
  if (!seen(g)) return null;
  keep(now);
  return { ...g, live: true };
}
export const seen = (g) => f.fromUsd(g.cost) >= 0.01;
const when = (ms) => (f.iso(new Date(ms)) === f.iso(new Date()) ? f.clock(ms) : f.stamp(ms));
export const gainText = (g) => (g.live ? `+${f.cost(g.cost)} à l’instant` : seen(g) ? `+${f.cost(g.cost)} depuis ${when(g.since)}` : `Rien de nouveau depuis ${when(g.since)}`);

const PER_FRAME = 12, FIRST = 460;
/** Une chute : l'élan d'abord, la pesanteur ensuite. Douze images calculées, le navigateur fait le reste. */
function fall([x0, y0], [x1, y1], high, turn) {
  return Array.from({ length: PER_FRAME + 1 }, (_, i) => {
    const t = i / PER_FRAME, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t * t - high * 4 * t * (1 - t);
    return { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(turn * (1 - t)).toFixed(0)}deg) scale(${t < 0.2 ? 0.3 + t * 3.5 : 1 - Math.max(0, t - 0.75) * 1.6})`, opacity: t < 0.12 ? t / 0.12 : t > 0.96 ? 0 : 1, offset: t };
  });
}
/** Des carreaux marqués $, à la couleur de leur outil, tombent dans le total. Chaque chiffre touché s'enfonce, la pastille compte ce qui arrive, puis plonge à son tour. */
export function playGain(anchor, g) {
  if (!anchor || !seen(g) || calm()) return;
  document.querySelector('.gain')?.remove();
  document.querySelector('.envol')?.animate([{ transform: 'none' }, { transform: 'scaleY(1.16)', offset: 0.35 }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.3, .7, .2, 1)' });
  const box = anchor.getBoundingClientRect(), digits = [...anchor.querySelectorAll('.lettres > span')], tall = box.height;
  // Sous une unité, un seul carreau et une pastille plus petite : quelques centimes ne méritent pas une averse. Au-delà, l'averse grossit avec le montant.
  const v = f.fromUsd(g.cost), small = v < 1, n = small ? 1 : Math.min(26, Math.round(5 + Math.log10(v) * 7)), last = small ? 0 : 260 + n * 46;
  const whose = (at) => { if (small) return g.by.toSorted((a, b) => b[1] - a[1])[0][0]; let sum = 0; return (g.by.find(([, c]) => (sum += c / g.cost) >= at) ?? g.by.at(-1))[0]; };
  const sum = h('span', null, `+${f.cost(0.01 / f.fromUsd(1))}`), pop = h('span', { class: 'gain-somme' + (small ? ' menue' : '') }, sum), layer = h('div', { class: 'gain', 'aria-hidden': 'true' });
  document.body.append(layer);
  // Le compteur attend le premier carreau pour rouler.
  for (const a of anchor.getAnimations({ subtree: true })) if (a.animationName === 'compteur' && a.currentTime < 300) a.currentTime -= FIRST;
  let landed = 0;
  for (let i = 0; i < n; i++) {
    const side = 13 + Math.random() * 8, coin = h('i', { class: providerClass(whose((i + 0.5) / n)), vars: { width: `${side}px`, height: `${side}px`, 'font-size': `${side * 0.68}px` } }, h('b', null, f.symbol().slice(0, 1)));
    const to = Math.random(), x = box.left + box.width * (0.04 + to * 0.88), from = Math.max(8, Math.min(innerWidth - 24, x + (Math.random() - 0.3) * 190)), y0 = Math.max(4, box.top - 40 - Math.random() * 70);
    layer.append(coin);
    const run = coin.animate(fall([from, y0], [x - side / 2, box.top + tall * (0.34 + Math.random() * 0.2)], 16 + Math.random() * 26, (Math.random() - 0.5) * 260), { duration: 560 + Math.random() * 160, delay: (last * i) / n * 0.8, fill: 'both' });
    run.finished.then(() => {
      coin.remove(); landed++;
      sum.textContent = `+${f.cost(Math.max(0.01 / f.fromUsd(1), (g.cost * landed) / n))}`;
      const hit = digits.reduce((a, d) => { const r = d.getBoundingClientRect(), far = Math.abs(r.left + r.width / 2 - x); return far < a.far ? { d, far } : a; }, { far: Infinity }).d;
      hit?.animate([{ transform: 'none' }, { transform: `translateY(${tall * 0.055}px)`, offset: 0.3 }, { transform: `translateY(${tall * -0.012}px)`, offset: 0.7 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
    }, () => {});
  }
  layer.append(pop); sum.textContent = `+${f.cost(g.cost)}`;
  // La pastille prend tout de suite sa largeur finale : le compte ne la fait pas danser.
  const wide = pop.offsetWidth, high = pop.offsetHeight, px = Math.min(innerWidth - wide - 10, Math.max(10, box.left + box.width * 0.62)), py = Math.max(6, box.top - high + 2), at = (dy, k) => `translate(${px}px, ${py + dy}px) scale(${k})`;
  pop.style.width = `${wide}px`; sum.textContent = '+';
  const stay = small ? 1300 : last + 1200;
  pop.animate([{ transform: at(18, 0.5), opacity: 0 }, { transform: at(-3, 1.05), opacity: 1, offset: 0.12 }, { transform: at(0, 1), opacity: 1, offset: 0.18 }, { transform: at(0, 1), opacity: 1, offset: 0.86, easing: 'cubic-bezier(.6, 0, .9, .4)' }, { transform: at(high + tall * 0.3, 0.35), opacity: 0 }], { duration: stay, delay: FIRST + 130, fill: 'both', easing: 'ease-out' })
    .finished.then(() => { layer.remove(); anchor.animate([{ transform: 'none' }, { transform: 'scale(1.028, .965)', offset: 0.3 }, { transform: 'scale(.994, 1.014)', offset: 0.65 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' }); }, () => {});
}
