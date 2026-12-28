// Une ligne de carreaux, couchée : la même matière que l'égaliseur, pour les parts, les mois et les écarts.
import { h } from './dom.js';
import { calm, whenSeen } from './gestes.js';

const lit = new Map();
/** La section est quittée : ses lignes se rallumeront depuis le début. */
export const forgetBands = () => lit.clear();

/** list : un carreau par case, { cls, o } ou null s'il est éteint. À la première venue ils s'allument l'un après l'autre ; ensuite, seuls ceux qui changent bougent. */
export function band(list, key, cls = '') {
  const count = list.filter(Boolean).length, was = calm() ? count : lit.get(key) ?? 0, some = list.findLast(Boolean);
  lit.set(key, count);
  const cells = (items) => items.map((c) => { const el = h('i', { class: c ? c.cls ?? 'encre' : null }); if (c?.o != null) el.style.opacity = c.o; return el; });
  const host = h('span', { class: 'bande ' + cls, 'aria-hidden': 'true', vars: { '--n': list.length } });
  if (was === count) { host.append(...cells(list)); return host; }
  // Deux rangées l'une sur l'autre, et un seul fondu qui passe de l'une à l'autre : animer chaque carreau faisait recalculer des centaines d'éléments à chaque image.
  let seen = 0;
  const before = list.map((c, k) => (was > count ? c ?? (k < was ? some : null) : c && seen++ < was ? c : null)), after = h('span', { class: 'rangee' }, cells(list));
  host.append(h('span', { class: 'rangee avant' }, cells(before)), after);
  after.addEventListener('animationend', () => host.replaceChildren(...after.children));
  queueMicrotask(() => whenSeen(host, () => { host.dataset.passe = ''; }));
  return host;
}

/** Des parts bout à bout : [{ value, cls, o }], sur n carreaux qui valent `total`. Une part qui existe garde au moins un carreau. */
export function shares(parts, total, n) {
  const out = Array(n).fill(null);
  let sum = 0, at = 0;
  for (const p of parts) {
    if (!(p.value > 0) || !(total > 0)) continue;
    sum += p.value;
    const to = Math.min(n, Math.max(at + 1, Math.round((sum / total) * n)));
    for (; at < to; at++) out[at] = p;
  }
  return out;
}
/** Une valeur par carreau, plus ou moins foncé ; celui qu'on montre est plein. */
export const levels = (values, hot) => { const max = Math.max(...values, 0) || 1; return values.map((v, i) => (i === hot ? {} : v > 0 ? { o: (0.1 + 0.35 * Math.sqrt(v / max)).toFixed(2) } : null)); };
/** Un écart autour du milieu : une hausse part à droite, une baisse à gauche, plus claire. */
export function swing(value, max, half) {
  const n = value ? Math.max(1, Math.round((Math.abs(value) / max) * half)) : 0;
  return Array.from({ length: half * 2 }, (_, k) => (value > 0 ? k >= half && k < half + n && {} : k < half && k >= half - n && { o: 0.45 }) || null);
}
