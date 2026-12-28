// L'avatar courant dessiné dans un canvas, pour les images et les vidéos à partager.
import { jetonOf, tint } from './jeton.js';
import { CELLS } from './logo.js';
import { kindOf, photoUrl, portraitUrl } from './portrait.js';

let profile = null;
const images = new Map();
/** Tenu à jour par main.js : { name, avatar, stamp, portrait }. */
export const setProfile = (p) => { profile = p ?? null; };
export const currentProfile = () => profile;

const load = async (src) => { if (!images.has(src)) { const i = new Image(); i.src = src; await i.decode(); images.set(src, i); } return images.get(src); };
const sources = () => ({ photo: () => [photoUrl(profile)], portrait: () => ['clair', 'sombre'].map(portraitUrl), jeton: () => [] })[kindOf(profile)]();
/** À attendre une fois avant de dessiner. false : photo ou portrait illisible, dessineAvatar rend alors un jeton. */
export const prepareAvatar = () => Promise.all(sources().map(load)).then(() => true, () => false);

const INKS = { clair: { fond: '#f2f2f0', encre: '#171714' }, sombre: { fond: '#1c1c1c', encre: '#f2f0e9' } };
const TONES = { 's-claude': '#d97757', 's-codex': '#10a37f', pic: '#d0ff41' };
/** Dessine l'avatar dans un carré arrondi de côté taille, tout de suite. theme : 'clair' ou 'sombre'.
 *  Pour animer un jeton : part (0 à 1) fait monter ses colonnes, yeux (0 fermés à 1 ouverts) le fait cligner. */
export function dessineAvatar(g, x, y, taille, { theme = 'clair', part = 1, yeux = 1 } = {}) {
  const ink = INKS[theme] ?? INKS.clair, kind = kindOf(profile);
  const photo = kind === 'photo' ? images.get(photoUrl(profile)) : kind === 'portrait' ? images.get(portraitUrl(theme)) : null;
  g.save();
  g.translate(x, y); g.scale(taille / 72, taille / 72);
  g.beginPath(); g.roundRect(0, 0, 72, 72, 18); g.fillStyle = ink.fond; g.fill(); g.clip();
  if (photo) g.drawImage(photo, 0, 0, 72, 72);
  else {
    const j = jetonOf(profile?.avatar), box = (r, color) => { g.fillStyle = color; g.beginPath(); g.roundRect(r.x, r.y, r.width, r.height, r.rx); g.fill(); };
    g.translate(6, 6); g.scale(60 / 612, 60 / 612);
    g.save(); g.beginPath(); g.arc(306, 306, 306, 0, 7); g.clip();
    for (const k of CELLS) { const t = tint(j, k, Math.round(j.cols[k.c] * part)); g.globalAlpha = t === 'eteinte' ? 0.13 : 1; box({ x: k.x, y: k.y, width: k.w, height: k.h, rx: 9 }, TONES[t] ?? ink.encre); }
    g.restore();
    for (const e of j.eyes) { const high = Math.max(20, e.height * yeux); box({ ...e, y: e.y + (e.height - high) / 2, height: high, rx: Math.min(12, high / 2) }, ink.fond); }
  }
  g.restore();
}
