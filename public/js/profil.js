// Prénom et avatar, enregistrés dès qu'ils changent. Les mêmes champs servent à l'accueil, aux réglages et à la fiche de l'en-tête.
import { h, fill, $ } from './dom.js';
import * as api from './api.js';
import { photoStudio, tileStudio } from './atelier.js';
import { jeton, JETONS } from './jeton.js';
import { kindOf, photoUrl, portraitUrl } from './portrait.js';

// La photo entière reste en mémoire tant que l'app est ouverte : la recadrer repart d'elle, pas du carré enregistré.
let whole = null;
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

export function avatarPicker({ ctx, id }) {
  const host = h('div', { class: 'avatars-hote' }), msg = h('p', { class: 'message', role: 'status' });
  let photo = false;
  const set = async (action) => { try { say(msg, ''); saved(ctx, await action()); draw(); } catch (e) { say(msg, e.message, true); draw(); } };
  const show = (el) => { fill(host, el); host.querySelector('canvas, .toile-jeton').focus({ preventScroll: true }); };
  const back = (text) => { draw(); if (text) say(msg, text); host.querySelector('input:checked')?.focus({ preventScroll: true }); };
  const studio = (photo) => show(photoStudio(photo, { onCancel: () => back(), onKeep: async (blob, source) => { saved(ctx, await api.putAvatar(blob)); whole = source; back('Photo enregistrée sur ce Mac'); } }));
  const take = async (file) => { if (!file) return; try { say(msg, ''); studio(await open(file)); } catch (e) { say(msg, e.message, true); } };
  const edit = async () => { try { say(msg, ''); studio(whole ?? await open(await (await fetch(photoUrl(ctx.settings.profile))).blob())); } catch (e) { say(msg, e.message, true); } };
  const compose = () => { say(msg, ''); const p = ctx.settings.profile ?? {}; show(tileStudio(kindOf(p) === 'jeton' && p.avatar ? p.avatar : p.own ?? 'jeton:2', { onCancel: () => back(), onKeep: async (avatar) => { saved(ctx, await api.saveSettings({ profile: { avatar } })); back('Avatar enregistré'); } })); };
  const draw = () => {
    const p = ctx.settings.profile ?? {}, kind = kindOf(p), now = kind === 'jeton' ? (p.avatar ?? 'jeton:0') : kind;
    photo ||= kind === 'photo' || p.stamp != null;
    const choice = (avatar, label) => h('label', { title: label }, h('input', { type: 'radio', name: `${id}-avatar`, checked: avatar === now, 'aria-label': label, 'data-fk': id + avatar, onchange: () => set(() => api.saveSettings({ profile: { avatar } })) }), h('span', null, still(p, avatar)));
    const input = h('input', { type: 'file', id: `${id}-photo`, accept: 'image/*', class: 'cache-visuel', onchange: () => { take(input.files[0]); input.value = ''; } });
    fill(host, h('div', { class: 'avatars', role: 'radiogroup', 'aria-label': 'Avatar' }, p.portrait && choice('portrait', 'Portrait animé'), photo && choice('photo', 'Ta photo'), p.own && choice(p.own, 'Le tien'), JETONS.map((j, i) => choice(`jeton:${i}`, j.name))),
      h('div', { class: 'actions photo-actions' }, input, h('label', { for: input.id, class: 'pilule' }, photo ? 'Changer de photo' : 'Choisir une photo'),
        kind === 'photo' && h('button', { type: 'button', class: 'pilule', onclick: edit }, 'Retoucher la photo'),
        h('button', { type: 'button', class: 'pilule', onclick: compose }, p.own ? 'Modifier mon avatar en carreaux' : 'Composer un avatar en carreaux'),
        photo && h('button', { type: 'button', class: 'lien', onclick: () => { photo = false; whole = null; set(() => api.deleteAvatar()); } }, 'Supprimer la photo')));
  };
  const box = h('div', { class: 'avatars-boite' }, host, msg);
  // Une photo glissée depuis le Finder ou l'app Photos.
  box.addEventListener('dragover', (e) => e.preventDefault());
  box.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); take(e.dataTransfer.files[0]); });
  draw();
  follow(box, () => { if (!host.querySelector('.atelier')) draw(); });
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
