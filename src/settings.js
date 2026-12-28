// Réglages, photo et portrait. Tout reste sur ce Mac : la base pour les réglages, le dossier de données pour les images.
import { existsSync, statSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { dataDir, replaceFile } from './store.js';

const SUBSCRIPTIONS = [
  { provider: 'anthropic', label: 'Claude', monthlyUsd: null },
  { provider: 'openai', label: 'ChatGPT', monthlyUsd: null },
  { provider: 'google', label: 'Gemini', monthlyUsd: null },
];
const PORTRAIT = ['avatar-clair.png', 'avatar-sombre.png', ...['endort', 'dort', 'reveille'].flatMap((m) => [`${m}-clair.webp`, `${m}-sombre.webp`])];
export const MAX_PHOTO = 2 * 1024 * 1024;

const fail = (status, message) => Object.assign(new Error(message), { status });
const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const photo = () => join(dataDir(), 'avatar');
const portrait = (name) => join(dataDir(), 'portrait', name);

export function readSettings(store) {
  const s = store.get('settings', {}), chosen = s.profile?.avatar;
  const subscriptions = SUBSCRIPTIONS.map((d) => ({ ...d, ...s.subscriptions?.find((x) => x.provider === d.provider) }));
  const image = statSync(photo(), { throwIfNoEntry: false }), animated = PORTRAIT.every((f) => existsSync(portrait(f)));
  // Sans choix, le portrait présent sur ce Mac s'affiche. Une image disparue ne laisse pas un cadre vide.
  const avatar = chosen === undefined ? (animated ? 'portrait' : null) : chosen;
  return {
    subscriptions, displayCurrency: s.displayCurrency ?? 'USD', fxRate: s.fxRate ?? 1,
    // Réglages d'avant l'écran d'accueil : un abonnement rempli suffit à dire que la personne connaît l'app.
    welcomed: s.welcomed ?? subscriptions.some((x) => x.monthlyUsd !== null),
    others: s.others ?? [], updates: s.updates ?? true, focusInvite: s.focusInvite ?? true, menuBar: s.menuBar ?? 'cout', language: s.language ?? 'fr',
    quotaAntigravity: s.quotaAntigravity ?? false, quotaChatgpt: s.quotaChatgpt ?? false, quotaClaude: s.quotaClaude ?? false, quotaAlerts: s.quotaAlerts ?? true, semaineVue: s.semaineVue ?? null, aurasVues: s.aurasVues ?? null,
    profile: { name: s.profile?.name ?? '', avatar: (avatar === 'photo' && !image) || (avatar === 'portrait' && !animated) ? null : avatar,
      stamp: image ? Math.round(image.mtimeMs) : null, portrait: animated, own: s.profile?.own ?? null },
  };
}

/** Un nom sur une ligne, quarante signes au plus. */
const line = (s) => [...s.replace(/\p{Cc}+/gu, ' ').trim()].slice(0, 40).join('').trim();
const number = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN);

/** N'écrit que ce que contient patch : une clé absente garde sa valeur. */
export function changeSettings(store, patch) {
  if (!isObject(patch)) throw fail(400, 'Réglages illisibles.');
  const { profile: known, ...now } = readSettings(store), next = { ...now, profile: { ...store.get('settings', {}).profile } };
  if (patch.subscriptions !== undefined) {
    if (!Array.isArray(patch.subscriptions)) throw fail(400, 'Liste des abonnements illisible.');
    next.subscriptions = now.subscriptions.map((d) => {
      const { label = d.label, monthlyUsd = d.monthlyUsd } = patch.subscriptions.find((x) => x?.provider === d.provider) ?? {};
      const usd = monthlyUsd === null || monthlyUsd === '' ? null : number(monthlyUsd);
      if (usd !== null && !(usd >= 0 && usd < 100000)) throw fail(400, `Prix invalide pour ${d.label}.`);
      return { provider: d.provider, label: ((typeof label === 'string' && label) || d.label).slice(0, 80), monthlyUsd: usd };
    });
  }
  // Les autres abonnements : la liste envoyée remplace l'ancienne.
  if (patch.others !== undefined) {
    if (!Array.isArray(patch.others) || patch.others.length > 30) throw fail(400, 'Liste des autres abonnements illisible.');
    next.others = patch.others.map((o) => {
      const label = typeof o?.label === 'string' ? line(o.label) : '', usd = number(o?.monthlyUsd);
      if (!label) throw fail(400, 'Donne un nom à chaque abonnement.');
      if (!(usd >= 0 && usd < 100000)) throw fail(400, `Indique le prix de ${label}.`);
      return { id: typeof o.id === 'string' && /^[a-z0-9-]{1,40}$/.test(o.id) ? o.id : null, label, monthlyUsd: usd };
    });
  }
  if (patch.displayCurrency !== undefined) {
    if (!['USD', 'CHF', 'EUR'].includes(patch.displayCurrency)) throw fail(400, 'Devise inconnue.');
    next.displayCurrency = patch.displayCurrency;
  }
  next.fxRate = next.displayCurrency === 'USD' ? 1 : number(patch.fxRate ?? now.fxRate);
  if (!(next.fxRate > 0 && next.fxRate < 1000)) throw fail(400, 'Le taux de change doit être un nombre positif.');
  if (patch.menuBar !== undefined) {
    if (!['cout', 'tokens', 'quota', 'icone'].includes(patch.menuBar)) throw fail(400, 'Choix inconnu pour la barre des menus.');
    next.menuBar = patch.menuBar;
  }
  if (patch.language !== undefined) {
    if (!['fr', 'en'].includes(patch.language)) throw fail(400, 'Langue inconnue.');
    next.language = patch.language;
  }
  if (patch.semaineVue !== undefined) {
    if (typeof patch.semaineVue !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(patch.semaineVue)) throw fail(400, 'Semaine illisible.');
    next.semaineVue = patch.semaineVue;
  }
  // Le plus haut palier déjà vu dans chaque famille : il ne redescend pas.
  if (patch.aurasVues !== undefined) {
    const seen = patch.aurasVues, families = ['serie', 'jour', 'total'];
    if (!isObject(seen) || !families.every((k) => Number.isInteger(seen[k]) && seen[k] >= 0 && seen[k] <= 7)) throw fail(400, 'Paliers illisibles.');
    next.aurasVues = Object.fromEntries(families.map((k) => [k, Math.max(seen[k], now.aurasVues?.[k] ?? 0)]));
  }
  for (const k of ['welcomed', 'updates', 'focusInvite', 'quotaAntigravity', 'quotaChatgpt', 'quotaClaude', 'quotaAlerts']) {
    if (patch[k] === undefined) continue;
    if (typeof patch[k] !== 'boolean') throw fail(400, `Réglage « ${k} » illisible.`);
    next[k] = patch[k];
  }
  if (patch.profile !== undefined) {
    if (!isObject(patch.profile)) throw fail(400, 'Profil illisible.');
    const { name, avatar } = patch.profile;
    if (name !== undefined) {
      if (typeof name !== 'string') throw fail(400, 'Nom illisible.');
      next.profile.name = line(name);
    }
    if (avatar !== undefined) {
      if (avatar !== null && !(typeof avatar === 'string' && /^(photo|portrait|jeton:[0-7]|carreaux:[0-4]{91}:[0-5])$/.test(avatar))) throw fail(400, 'Avatar inconnu.');
      if (avatar === 'photo' && !known.stamp) throw fail(400, 'Choisis d’abord une photo.');
      if (avatar === 'portrait' && !known.portrait) throw fail(400, 'Aucun portrait sur ce Mac.');
      next.profile.avatar = avatar;
      // Celui qu'on a composé reste au choix quand on en prend un autre.
      if (avatar?.startsWith('carreaux:')) next.profile.own = avatar;
    }
  }
  store.set('settings', next);
  return readSettings(store);
}

/** Le type d'une image d'après ses octets, jamais d'après ce qu'annonce la requête. Pas de SVG : il peut contenir du code. */
export function imageType(b) {
  if (b.length < 24) return null;
  if (b.toString('hex', 0, 8) === '89504e470d0a1a0a') return 'image/png';
  if (b.toString('hex', 0, 3) === 'ffd8ff') return 'image/jpeg';
  return b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : null;
}

export async function savePhoto(store, bytes) {
  if (!imageType(bytes)) throw fail(415, 'Il faut une image PNG, JPEG ou WebP.');
  await replaceFile(photo(), bytes);
  return changeSettings(store, { profile: { avatar: 'photo' } });
}
export async function deletePhoto(store) {
  const { profile } = readSettings(store);
  await rm(photo(), { force: true });
  return profile.avatar === 'photo' ? changeSettings(store, { profile: { avatar: null } }) : readSettings(store);
}
const image = (path) => readFile(path).catch(() => { throw fail(404, 'Image introuvable.'); });
export const readPhoto = () => image(photo());
export const readPortrait = async (name) => { if (!PORTRAIT.includes(name)) throw fail(404, 'Image introuvable.'); return image(portrait(name)); };
