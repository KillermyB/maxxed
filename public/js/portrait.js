// L'avatar de l'en-tête : une photo, un jeton, ou un portrait animé rangé dans le dossier de données.
// Laissé tranquille, il s'endort ; au premier geste il se réveille.
import { h, fill } from './dom.js';
import { calm } from './gestes.js';
import { jeton } from './jeton.js';

const IDLE = 22000, FALLING = 3600, WAKING = 1380;

export const kindOf = (p) => (p?.avatar === 'photo' ? 'photo' : p?.portrait && (p.avatar == null || p.avatar === 'portrait') ? 'portrait' : 'jeton');
export const photoUrl = (p) => `/api/avatar?v=${p.stamp ?? 0}`;
export const portraitUrl = (theme) => `/api/portrait/avatar-${theme}.png`;
const image = (src, cls) => h('img', { src, class: cls, alt: '', width: 64, height: 64 });
const still = { greet() {}, sleep() {}, wake: () => 0, stand() {}, react() {} };

/** Deux images superposées, un clin d'œil dessiné par-dessus, et trois animations chargées au premier sommeil. */
function portrait(host) {
  const layer = image(null, 'sommeil'), files = new Map();
  let run = 0, url, open, next;
  const load = async (part) => {
    const path = `/api/portrait/${part}-${window.theme.dark ? 'sombre' : 'clair'}.webp`;
    if (!files.has(path)) { const r = await fetch(path); if (!r.ok) throw new Error(path); files.set(path, await r.blob()); }
    return files.get(path);
  };
  // Une adresse neuve à chaque lecture relance l'animation depuis sa première image.
  const play = async (part, me) => {
    const blob = await load(part);
    if (me !== run) return false;
    const old = url; url = layer.src = URL.createObjectURL(blob);
    await layer.decode().catch(() => {});
    if (old) URL.revokeObjectURL(old);
    if (me === run) host.dataset.sommeil = '';
    return me === run;
  };
  const stand = () => { run++; clearTimeout(next); delete host.dataset.sommeil; };
  const wink = () => {
    if (calm()) return;
    host.classList.remove('cligne'); void host.offsetWidth; host.classList.add('cligne');
    clearTimeout(open); open = setTimeout(() => host.classList.remove('cligne'), 760);
  };
  return { nodes: [image(portraitUrl('clair'), 'de-jour'), image(portraitUrl('sombre'), 'de-nuit'), layer,
    h('svg', { class: 'clin', viewBox: '0 0 1280 1280', 'aria-hidden': 'true' }, h('ellipse', { cx: 801, cy: 688, rx: 94, ry: 54 }), h('path', { d: 'M724 683Q801 745 879 683' })), h('span', { class: 'etoile', 'aria-hidden': 'true' }, '✦')],
  greet: wink, react: wink, stand,
  async sleep() {
    const me = ++run;
    try {
      await Promise.all(['endort', 'dort', 'reveille'].map(load));
      if (await play('endort', me)) next = setTimeout(() => play('dort', me).catch(stand), FALLING);
    } catch { stand(); }
  },
  async wake() {
    clearTimeout(next);
    if (!('sommeil' in host.dataset)) return void run++;
    const me = ++run;
    if (await play('reveille', me).catch(() => false)) next = setTimeout(() => { if (me === run) stand(); }, WAKING); else if (me === run) stand();
  } };
}
const bodies = {
  photo: (host, p) => ({ ...still, nodes: [image(photoUrl(p), 'photo')] }),
  portrait,
  jeton(host, p) { const j = jeton(p.avatar); return { nodes: [j.el], greet: j.blink, react: j.danse, sleep: j.dors, wake: j.debout, stand: j.debout }; },
};

/** Donne vie à un bouton d'avatar. draw(profil) le change, sans rien faire si c'est le même. */
export function attachAvatar(host) {
  let body = still, shown = null, timer, asleep = false;
  const wait = () => { clearTimeout(timer); timer = setTimeout(() => { if (calm() || document.hidden || !host.isConnected) return; asleep = true; body.sleep(); }, IDLE); };
  const wake = () => { if (asleep) { asleep = false; body.wake(); } wait(); };
  for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(e, wake, { passive: true });
  addEventListener('theme', () => { asleep = false; body.stand(); wait(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(timer); asleep = false; body.stand(); } else wake(); });
  host.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && host.dataset.avatar === 'jeton') body.react(); });
  host.addEventListener('click', () => body.react());
  return (profile) => {
    const kind = kindOf(profile), key = [kind, profile?.avatar, profile?.stamp].join();
    if (key === shown) return;
    const first = shown === null;
    body.stand(); asleep = false; shown = key; host.dataset.avatar = kind; delete host.dataset.sommeil;
    body = bodies[kind](host, profile ?? {}); fill(host, body.nodes);
    // Changé sous les yeux : le jeton se retourne comme une pièce.
    if (!first && !calm()) host.firstElementChild.animate([{ transform: 'rotateY(-180deg) scale(.86)' }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.23, 1, .32, 1)' });
    new IntersectionObserver(([entry], seen) => { if (entry.isIntersecting) { seen.disconnect(); setTimeout(() => body.greet(), first ? 500 : 300); } }).observe(host);
    wait();
  };
}
