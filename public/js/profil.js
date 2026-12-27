// Prénom et avatar, enregistrés dès qu'ils changent. Les mêmes champs servent à l'accueil, aux réglages et à la fiche de l'en-tête.
import { h, fill, $ } from './dom.js';
import * as api from './api.js';
import { jeton, JETONS } from './jeton.js';
import { kindOf, photoUrl, portraitUrl } from './portrait.js';

const SIDE = 512;
const saved = (ctx, settings) => { ctx.settings = settings; dispatchEvent(new Event('profil')); };
const say = (msg, text, wrong) => { if (wrong) msg.dataset.erreur = ''; else delete msg.dataset.erreur; msg.textContent = text; };
/** Plusieurs fiches de profil peuvent être ouvertes à la fois : chacune suit ce que l'autre enregistre. */
const follow = (el, fn) => { const on = () => (el.isConnected ? fn() : removeEventListener('profil', on)); addEventListener('profil', on); };
/** Un avatar immobile, pour choisir. */
const still = (p, avatar) => (avatar === 'photo' ? h('img', { src: photoUrl(p), alt: '' }) : avatar === 'portrait' ? h('img', { src: portraitUrl(window.theme.dark ? 'sombre' : 'clair'), alt: '' }) : jeton(avatar).el);

export function nameField({ ctx, id }) {
  const msg = h('span', { class: 'message', role: 'status' });
  const input = h('input', { class: 'champ', id, type: 'text', maxlength: 40, autocomplete: 'given-name', spellcheck: 'false', placeholder: 'Ton prénom', value: ctx.settings.profile?.name ?? '', onchange: async () => {
    try { saved(ctx, await api.saveSettings({ profile: { name: input.value.trim() } })); say(msg, 'Enregistré'); } catch (e) { say(msg, e.message, true); }
  } });
  follow(input, () => { if (document.activeElement !== input) input.value = ctx.settings.profile?.name ?? ''; });
  return h('div', { class: 'prenom' }, h('label', { for: id }, 'Prénom'), input, msg);
}

async function open(file) {
  if (file.type && !file.type.startsWith('image/')) throw new Error('Ce fichier n’est pas une image.');
  const url = URL.createObjectURL(file), img = new Image();
  img.src = url;
  try {
    await img.decode();
    const { naturalWidth: w, naturalHeight: hh } = img;
    if (!w || !hh) throw new Error();
    // Une photo de téléphone est réduite d'abord : elle suit alors la souris sans retard.
    const k = Math.min(1, 2048 / Math.max(w, hh)), small = h('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(hh * k)) });
    const g = small.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, small.width, small.height);
    return small;
  } catch { throw new Error('Cette image ne s’ouvre pas ici. Essaie en JPEG, PNG ou WebP.'); }
  finally { URL.revokeObjectURL(url); }
}

/** Recadrage au carré : ce qui est à l'écran est exactement ce qui est gardé. */
function crop(photo, { onDone, onCancel }) {
  const canvas = h('canvas', { width: SIDE, height: SIDE, tabindex: 0, role: 'img', 'aria-label': 'Aperçu de ta photo. Glisse-la ou utilise les flèches pour la placer.' }), g = canvas.getContext('2d'), msg = h('p', { class: 'message', role: 'status' });
  g.imageSmoothingQuality = 'high';
  let zoom = 1, x = photo.width / 2, y = photo.height / 2;
  const cover = SIDE / Math.min(photo.width, photo.height);
  const draw = () => {
    const seen = SIDE / (cover * zoom), hold = (v, max) => Math.max(seen / 2, Math.min(max - seen / 2, v));
    x = hold(x, photo.width); y = hold(y, photo.height);
    g.clearRect(0, 0, SIDE, SIDE); g.drawImage(photo, x - seen / 2, y - seen / 2, seen, seen, 0, 0, SIDE, SIDE);
  };
  const by = (dx, dy) => { const k = SIDE / canvas.clientWidth / (cover * zoom); x -= dx * k; y -= dy * k; draw(); };
  const range = h('input', { type: 'range', class: 'curseur', min: 1, max: 4, step: 0.01, value: 1, 'aria-label': 'Zoom', oninput: () => { zoom = +range.value; draw(); } });
  let from = null;
  canvas.addEventListener('pointerdown', (e) => { if (e.button) return; from = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (!from) return; by(e.clientX - from[0], e.clientY - from[1]); from = [e.clientX, e.clientY]; });
  for (const e of ['pointerup', 'pointercancel']) canvas.addEventListener(e, () => { from = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.max(1, Math.min(4, zoom * Math.exp(-e.deltaY / 400))); range.value = zoom; draw(); }, { passive: false });
  canvas.addEventListener('keydown', (e) => { const d = { ArrowLeft: [12, 0], ArrowRight: [-12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[e.key]; if (d) { e.preventDefault(); by(...d); } });
  const keep = h('button', { type: 'button', class: 'pilule pleine', onclick: async () => {
    keep.disabled = true;
    try { onDone(await api.putAvatar(await new Promise((ok) => canvas.toBlob(ok, 'image/png')))); } catch (e) { say(msg, e.message, true); } finally { keep.disabled = false; }
  } }, 'Garder cette photo');
  draw();
  return h('div', { class: 'recadrage' }, canvas, h('div', null, h('p', { class: 'note' }, 'Glisse la photo pour la placer.'), h('label', { class: 'zoom' }, h('span', null, 'Zoom'), range), h('div', { class: 'actions' }, keep, h('button', { type: 'button', class: 'pilule', onclick: onCancel }, 'Annuler')), msg));
}

export function avatarPicker({ ctx, id }) {
  const host = h('div', { class: 'avatars-hote' }), msg = h('p', { class: 'message', role: 'status' });
  let photo = false;
  const set = async (action) => { try { say(msg, ''); saved(ctx, await action()); draw(); } catch (e) { say(msg, e.message, true); draw(); } };
  const take = async (file) => {
    if (!file) return;
    try {
      say(msg, '');
      fill(host, crop(await open(file), { onDone: (s) => { saved(ctx, s); draw(); say(msg, 'Photo enregistrée sur ce Mac'); }, onCancel: draw }));
      host.querySelector('canvas').focus({ preventScroll: true });
    } catch (e) { say(msg, e.message, true); }
  };
  const draw = () => {
    const p = ctx.settings.profile ?? {}, kind = kindOf(p), now = kind === 'jeton' ? (p.avatar ?? 'jeton:0') : kind;
    photo ||= kind === 'photo';
    const choice = (avatar, label) => h('label', { title: label }, h('input', { type: 'radio', name: `${id}-avatar`, checked: avatar === now, 'aria-label': label, 'data-fk': id + avatar, onchange: () => set(() => api.saveSettings({ profile: { avatar } })) }), h('span', null, still(p, avatar)));
    const input = h('input', { type: 'file', id: `${id}-photo`, accept: 'image/*', class: 'cache-visuel', onchange: () => { take(input.files[0]); input.value = ''; } });
    fill(host, h('div', { class: 'avatars', role: 'radiogroup', 'aria-label': 'Avatar' }, p.portrait && choice('portrait', 'Portrait animé'), photo && choice('photo', 'Ta photo'), JETONS.map((j, i) => choice(`jeton:${i}`, j.name))),
      h('div', { class: 'actions photo-actions' }, input, h('label', { for: input.id, class: 'pilule' }, photo ? 'Changer de photo' : 'Choisir une photo'),
        photo && h('button', { type: 'button', class: 'lien', onclick: () => { photo = false; set(() => api.deleteAvatar()); } }, 'Supprimer la photo')));
  };
  const box = h('div', { class: 'avatars-boite' }, host, msg);
  // Une photo glissée depuis le Finder ou l'app Photos.
  box.addEventListener('dragover', (e) => e.preventDefault());
  box.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); take(e.dataTransfer.files[0]); });
  draw();
  follow(box, () => { if (!host.querySelector('.recadrage')) draw(); });
  return box;
}

export const profileForm = ({ ctx, id }) => h('div', { class: 'formulaire' }, avatarPicker({ ctx, id }), nameField({ ctx, id: `${id}-prenom` }), h('p', { class: 'note' }, 'Ils restent sur ce Mac. Tu choisis de les mettre ou non dans ce que tu partages.'));

export function openProfile(ctx) {
  const d = $('fiche');
  fill(d, h('div', { class: 'fiche-corps' },
    h('button', { type: 'button', class: 'rond', 'aria-label': 'Fermer', onclick: () => d.close() }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))),
    h('h2', { id: 'fiche-titre' }, 'Ton avatar'), profileForm({ ctx, id: 'fiche' })));
  d.showModal();
}
