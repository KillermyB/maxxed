// Un problème ou une idée, envoyé par mail à l'auteur de Maxxed en passant par la fonction du site (site/api/retour.mjs).
// Rien ne part sans un clic sur « Envoyer ». Ce qui part : docs/CONTRAT.md.
import { readFileSync } from 'node:fs';
import { release, version as named } from 'node:os';
import { version } from './updates.js';

// Tests et démos : TMT_UPDATE_BASE remplace aussi cette adresse, aucun mail ne peut partir.
const SITE = `${process.env.TMT_UPDATE_BASE ?? 'https://maxxed-app.vercel.app'}/api/retour`;
const KINDS = ['probleme', 'idee', 'autre'], MIN = 10, MAX = 3000;
const SAID = {
  court: 'Écris au moins quelques mots.', email: 'Cette adresse e-mail n’est pas valable.', long: `Message trop long : ${MAX} caractères au maximum.`,
  trop: 'Trop de messages à la suite. Réessaie dans dix minutes.', reseau: 'Pas de connexion. Ton message est toujours là : réessaie plus tard.',
  envoi: 'L’envoi n’est pas passé. Ton message est toujours là : réessaie plus tard.',
};
const refuse = (code, status) => Object.assign(new Error(SAID[code]), { status });

function system() {
  if (process.platform === 'win32') return `${named()} (${release()})`;
  // Le nom et le numéro du système, comme dans « À propos de ce Mac ».
  try {
    const plist = readFileSync('/System/Library/CoreServices/SystemVersion.plist', 'utf8'), read = (key) => new RegExp(`<key>${key}</key>\\s*<string>([^<]+)<`).exec(plist)[1];
    return `${read('ProductName')} ${read('ProductVersion')}`;
  } catch { return process.platform; }
}
/** Ce qui accompagne le message. La fenêtre le montre avant l'envoi, et rien d'autre n'est joint. */
export const joined = () => ({ version, system: system() });

export async function sendReport(input) {
  const text = typeof input?.message === 'string' ? input.message.trim() : '', email = typeof input?.email === 'string' ? input.email.trim() : '';
  if (text.length < MIN) throw refuse('court', 400);
  if (text.length > MAX) throw refuse('long', 400);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw refuse('email', 400);
  let res, out;
  try {
    res = await fetch(SITE, { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', 'User-Agent': 'Maxxed' }, signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ kind: KINDS.includes(input.kind) ? input.kind : 'autre', message: text, email, lang: input.lang === 'en' ? 'en' : 'fr', app: joined() }) });
    out = await res.json().catch(() => null);
  } catch (e) { throw refuse(e.name === 'TimeoutError' ? 'envoi' : 'reseau', 502); }
  if (!res.ok || out?.ok !== true) throw refuse(['court', 'email', 'long', 'trop'].includes(out?.code) ? out.code : 'envoi', 502);
  return { ok: true };
}
