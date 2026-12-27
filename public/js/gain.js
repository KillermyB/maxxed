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
  // Un fournisseur absent du relevé d'avant n'a rien gagné : son historique vient seulement d'être lu.
  const by = Object.entries(now).filter(([k]) => k !== 'at' && Number.isFinite(old[k])).map(([k, v]) => [k, Math.max(0, v - old[k])]).filter(([, v]) => v > 0);
  return { by, cost: by.reduce((n, [, v]) => n + v, 0), since: old.at };
}
/** En direct, page ouverte : ce qui vient de tomber. Moins d'un centime attend le relevé suivant. */
export async function liveGain(total) {
  const now = await total();
  if (!base) { base = now; return null; }
  const g = diff(now, base);
  if (!seen(g)) return null;
  keep(now);
  return { ...g, live: true };
}
export const seen = (g) => f.fromUsd(g.cost) >= 0.01;
const when = (ms) => (f.iso(new Date(ms)) === f.iso(new Date()) ? f.clock(ms) : f.stamp(ms));
export const gainText = (g) => (g.live ? `+${f.cost(g.cost)} à l’instant` : seen(g) ? `+${f.cost(g.cost)} depuis ${when(g.since)}` : `Rien de nouveau depuis ${when(g.since)}`);

/** Le montant monte au-dessus du total, avec des $ aux couleurs des fournisseurs, selon leur part. */
export function playGain(anchor, g) {
  if (!anchor || !seen(g) || calm()) return;
  document.querySelector('.gain')?.remove();
  document.querySelector('.envol')?.animate([{ transform: 'none' }, { transform: 'scaleY(1.16)', offset: 0.35 }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.3, .7, .2, 1)' });
  // En direct, la pluie de pièces est gardée pour un dollar et plus.
  const n = g.live && f.fromUsd(g.cost) < 1 ? 0 : Math.min(14, 6 + Math.round(Math.log10(1 + g.cost) * 4));
  const whose = (at) => { let sum = 0; return (g.by.find(([, v]) => (sum += v / g.cost) >= at) ?? g.by.at(-1))[0]; };
  const coins = Array.from({ length: n }, (_, i) => {
    const a = Math.PI * (1.12 + (0.76 * i) / (n - 1)), far = 46 + Math.random() * 44;
    return h('i', { class: providerClass(whose((i + 0.5) / n)), 'aria-hidden': 'true', vars: { '--px': `${Math.cos(a) * far * 1.5}px`, '--py': `${Math.sin(a) * far}px`, '--pr': `${(Math.random() - 0.5) * 70}deg`, '--d': `${120 + Math.random() * 260}ms` } }, f.symbol());
  });
  const pop = h('div', { class: 'gain', 'aria-hidden': 'true' }, coins, h('span', { class: 'gain-somme' }, `+${f.cost(g.cost)}`));
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.left = `${Math.min(innerWidth - pop.offsetWidth - 10, Math.max(10, r.left + r.width * 0.55))}px`;
  pop.style.top = `${Math.max(8, r.top - pop.offsetHeight + 4)}px`;
  setTimeout(() => pop.remove(), 2500);
}
