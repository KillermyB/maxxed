// Les gestes de l'interface : fond qui s'ouvre sous la souris, onde au clic, sections qui sortent du flou,
// chiffres lettre à lettre, thème qui s'ouvre en cercle, points qui s'écartent.
import { h } from './dom.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const calm = () => reduced.matches;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Boutons : le lime entre et sort par le point où passe la souris. */
export function attachPresses() {
  // Dans l'app Mac, le menu du moteur (Recharger, Traduire…) ne sort que sur un champ ou un texte déjà choisi.
  if (window.webkit?.messageHandlers) {
    let chosen = false;
    addEventListener('pointerdown', () => { chosen = !!String(getSelection()).trim(); }, { capture: true, passive: true });
    addEventListener('contextmenu', (e) => { if (!chosen && !e.target.closest('input, textarea, code, pre')) e.preventDefault(); });
  }
  const trial = h('div', { vars: { position: 'absolute', width: '50px', height: '50px', overflow: 'scroll', visibility: 'hidden' } });
  document.body.append(trial); document.documentElement.toggleAttribute('data-barres', trial.offsetWidth > trial.clientWidth); trial.remove();
  const place = (e) => {
    const b = e.target.closest?.('.pilule');
    if (!b || b.contains(e.relatedTarget)) return;
    const r = b.getBoundingClientRect();
    b.style.setProperty('--x', `${e.clientX - r.left}px`); b.style.setProperty('--y', `${e.clientY - r.top}px`);
  };
  addEventListener('pointerover', place, { passive: true });
  addEventListener('pointerout', place, { passive: true });
  addEventListener('pointerdown', (e) => {
    const b = e.target.closest?.('.pilule, .rond');
    if (!b || b.disabled || calm()) return;
    const r = b.getBoundingClientRect(), wave = h('i', { class: 'ondee', 'aria-hidden': 'true', vars: { left: `${e.clientX - r.left}px`, top: `${e.clientY - r.top}px` } });
    wave.addEventListener('animationend', () => wave.remove());
    b.append(wave);
  }, { passive: true });
}

/** Libellé dont les lettres roulent au survol. */
export function roll(button) {
  const text = button.textContent;
  button.setAttribute('aria-label', text);
  button.replaceChildren(h('span', { class: 'roule', 'aria-hidden': 'true' }, [...text].map((c, i) => h('span', { vars: { '--l': i } }, c))));
}

/** Texte qui sort du flou lettre à lettre, seulement quand il vient de changer. De la même longueur que l'ancien : ses chiffres roulent, unités d'abord. */
const shown = new Map();
const DIGIT = /^\d$/;
function reel(from, to, i) {
  const steps = (to - from + 10) % 10, roll = h('span', { class: null, vars: { '--n': steps, '--l': i } }, String(to), Array.from({ length: steps }, (_, k) => h('i', { vars: { '--k': k + 1 } }, String((to - k - 1 + 10) % 10))));
  roll.addEventListener('animationend', () => roll.replaceChildren(String(to)), { once: true });
  return h('span', { class: 'bobine' }, roll);
}
export function letters(key, text) {
  const old = shown.get(key), fresh = old !== text, same = old?.length === text.length, rolls = same && fresh && !calm();
  shown.set(key, text);
  return [h('span', { class: 'cache-visuel' }, text), h('span', { class: 'lettres', 'aria-hidden': 'true' }, [...text].map((c, i) => (rolls && old[i] !== c && DIGIT.test(c) && DIGIT.test(old[i]) ? reel(+old[i], +c, text.length - 1 - i) : h('span', { class: fresh && !(same && old[i] === c) ? 'neuve' : null, vars: { '--l': same ? 0 : i } }, c))))];
}

export function enter(host, items) {
  delete host.dataset.sortie;
  if (calm()) return;
  items.forEach((el, i) => { el.classList.add('entre'); el.style.setProperty('--e', Math.min(i, 8)); });
  setTimeout(() => items.forEach((el) => el.classList.remove('entre')), 1000);
}
export function leave(host) {
  if (calm()) return null;
  host.dataset.sortie = '';
  return pause(110);
}

/** Appelle fn quand l'élément arrive à l'écran, une seule fois. */
const arrivals = new Map();
const watcher = new IntersectionObserver((list) => { for (const { target, isIntersecting } of list) if (isIntersecting) { watcher.unobserve(target); const fns = arrivals.get(target) ?? []; arrivals.delete(target); for (const fn of fns) fn(); } });
export function whenSeen(el, fn) { arrivals.set(el, [...(arrivals.get(el) ?? []), fn]); watcher.observe(el); }

/** Barre horizontale : elle pousse depuis zéro à l'arrivée dans une section, puis part de son ancienne valeur. */
const lengths = new Map();
export function grow(el, key, value, i = 0) {
  const was = lengths.get(key) ?? 0;
  lengths.set(key, value);
  if (calm() || !(value > 0) || Math.abs(was - value) < 0.002) return el;
  const from = { transform: `scaleX(${Math.max(0.001, was / value)})` };
  el.style.transformOrigin = '0 50%'; el.style.transform = from.transform;
  // Écrasée à zéro, la barre n'a plus de surface à guetter : c'est sa piste qu'on attend.
  queueMicrotask(() => whenSeen(el.parentElement ?? el, () => { el.style.transform = ''; el.animate([from, { transform: 'none' }], { duration: 620, delay: Math.min(i, 14) * 28, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }); }));
  return el;
}
/** La section change : ses barres repartiront de zéro. */
export function forget() { lengths.clear(); for (const el of arrivals.keys()) watcher.unobserve(el); arrivals.clear(); }

/** Colonnes qui montent cellule par cellule, avec un léger rebond. Une image ne redessine que celles qui ont changé.
 *  from, to : niveaux en cellules ; paint(i, niveau) ; renvoie les niveaux du moment, pour enchaîner sans saut. */
export function climb({ from, to, stagger = 0, paint }) {
  const now = [...from], shown = from.map(Math.round), n = to.length;
  const settle = () => { for (let i = 0; i < n; i++) { now[i] = to[i]; if (shown[i] !== to[i]) { shown[i] = to[i]; paint(i, to[i]); } } };
  shown.forEach((v, i) => paint(i, v));
  if (calm() || document.hidden) { settle(); return { levels: () => now, stop() {} }; }
  let frame = 0, start = null;
  const draw = (t) => {
    start ??= t;
    let moving = false;
    for (let i = 0; i < n; i++) {
      const s = (t - start - (stagger * i) / n) / 1000;
      if (s <= 0) { moving = true; continue; }
      if (s > 0.9) now[i] = to[i];
      else { now[i] = to[i] - (to[i] - from[i]) * Math.exp(-7.5 * s) * (Math.cos(9 * s) + (7.5 / 9) * Math.sin(9 * s)); moving = true; }
      const v = Math.max(0, Math.round(now[i]));
      if (v !== shown[i]) { shown[i] = v; paint(i, v); }
    }
    frame = moving ? requestAnimationFrame(draw) : 0;
  };
  frame = requestAnimationFrame(draw);
  // Une fenêtre cachée ne reçoit plus d'images : tout doit être juste à son retour.
  const hide = () => { if (document.hidden && frame) { cancelAnimationFrame(frame); frame = 0; settle(); } };
  document.addEventListener('visibilitychange', hide, { once: true });
  return { levels: () => now, stop() { cancelAnimationFrame(frame); frame = 0; document.removeEventListener('visibilitychange', hide); } };
}

/** Le nouveau thème s'ouvre en cercle depuis le bouton. */
let transition = null;
export function changeTheme(value, from) {
  const root = document.documentElement, apply = () => window.theme.set(value);
  const next = value === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : value === 'sombre';
  transition?.skipTransition();
  if (next === window.theme.dark || calm() || !document.startViewTransition) return apply();
  const b = from.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
  root.style.setProperty('--tx', `${x}px`); root.style.setProperty('--ty', `${y}px`);
  root.style.setProperty('--tr', `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 8}px`);
  root.dataset.bascule = '';
  const mine = transition = document.startViewTransition(apply);
  mine.ready.catch(() => {});
  mine.finished.catch(() => {}).then(() => { if (transition === mine) { transition = null; delete root.dataset.bascule; } });
}

/** Les points s'écartent sous la souris et reviennent sur ressort. Rien ne tourne au repos.
 *  dots : [{ el, x, y, r }] ; renvoie une fonction qui lance une onde depuis un point. */
export function lens(svg, dots, { reach = 56, push = 7, grow = 0.7 } = {}) {
  const live = dots.map((d) => ({ ...d, px: d.x, py: d.y, vx: 0, vy: 0, e: 0 }));
  let mx = 0, my = 0, inside = false, ring = null, frame = 0, last = 0;
  const draw = (now) => {
    if (!svg.isConnected) { frame = 0; return; }
    const step = Math.min(2, last ? (now - last) / 16.7 : 1); last = now;
    if (ring && (ring.r += 7 * step) > ring.max) ring = null;
    let moving = false;
    for (const d of live) {
      let fx = 0, fy = 0;
      if (inside) {
        const dx = d.x - mx, dy = d.y - my, far = Math.hypot(dx, dy);
        if (far < reach && far > 0) { const k = 1 - far / reach; fx = (dx / far) * k * k * push; fy = (dy / far) * k * k * push; d.e = Math.max(d.e, k * 0.45); }
      }
      if (ring) {
        const dx = d.x - ring.x, dy = d.y - ring.y, far = Math.hypot(dx, dy) || 1, band = Math.abs(far - ring.r);
        if (band < 12) { const k = (1 - band / 12) * (1 - ring.r / ring.max); fx += (dx / far) * k * 5; fy += (dy / far) * k * 5; d.e = Math.max(d.e, k * 0.8); }
      }
      d.vx = (d.vx + (d.x + fx - d.px) * 0.16 * step) * 0.72 ** step; d.vy = (d.vy + (d.y + fy - d.py) * 0.16 * step) * 0.72 ** step;
      d.px += d.vx * step; d.py += d.vy * step; d.e *= 0.93 ** step;
      const still = Math.abs(d.vx) + Math.abs(d.vy) < 0.004 && d.e < 0.01;
      if (still && d.still) continue;
      d.still = still; moving = true;
      d.el.setAttribute('transform', `translate(${d.px.toFixed(2)} ${d.py.toFixed(2)}) scale(${(1 + d.e * grow).toFixed(3)})`);
    }
    if (moving || ring) frame = requestAnimationFrame(draw); else { frame = 0; last = 0; }
  };
  const wake = () => { if (!frame && !calm()) { last = 0; frame = requestAnimationFrame(draw); } };
  svg.addEventListener('pointermove', (e) => { const b = svg.getBoundingClientRect(); mx = e.clientX - b.left; my = e.clientY - b.top; inside = true; wake(); }, { passive: true });
  svg.addEventListener('pointerleave', () => { inside = false; wake(); });
  return (x, y) => { ring = { x, y, r: 0, max: svg.getBoundingClientRect().width || 400 }; wake(); };
}
