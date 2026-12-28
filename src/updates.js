// Les tarifs et le numéro de la dernière version, lus dans le dépôt public de l'app. Rien sur la personne ne part avec ces requêtes.
// Quand elles ont lieu et comment les couper : docs/CONTRAT.md.
import { readFileSync } from 'node:fs';
import { checkPricing, loadPricing, PRICING_FILE, receivedFile } from './pricing.js';
import { WINDOWS } from './poste.js';
import { replaceFile } from './store.js';

const app = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
export const { version } = app;

/** « compte/nom » d'après le champ repository de package.json : « github:compte/nom », adresse, ou objet { type, url }. null sinon. */
export function repoOf(repository) {
  const url = typeof repository === 'string' ? repository : repository?.url;
  return /^(?:github:|(?:git\+)?(?:https|ssh|git):\/\/(?:git@)?github\.com\/|git@github\.com:)?([a-z\d-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(url ?? '')?.[1] ?? null;
}
const repo = repoOf(app.repository);
const own = loadPricing(PRICING_FILE).checkedAt;

const RAW = 'https://raw.githubusercontent.com', { TMT_UPDATE_BASE: test } = process.env;
const TARIFFS = `${test ?? RAW}/${repo}/main/data/pricing.json`;
const RELEASE = `${test ?? 'https://api.github.com'}/repos/${repo}/releases/latest`;
const TIMEOUT = Number(process.env.TMT_UPDATE_TIMEOUT) || 10_000, MAX = 1024 * 1024;

const refusal = (message, status) => Object.assign(new Error(message), { said: true, status });
async function download(url) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'Maxxed', Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) { await res.body?.cancel(); throw refusal(`GitHub a répondu par une erreur ${res.status}.`, res.status); }
    const parts = [];
    let size = 0;
    for await (const c of res.body) { if ((size += c.length) > MAX) throw refusal('Fichier trop gros, ignoré.'); parts.push(c); }
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch (e) {
    if (e.said) throw e;
    throw refusal(e.name === 'TimeoutError' ? 'GitHub ne répond pas.' : e instanceof SyntaxError ? 'Fichier illisible.' : 'Pas de connexion à GitHub.');
  }
}

/** Compare des numéros, pas des textes : 1.10 vient après 1.9. */
export function compareVersions(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}
/** « 1.10.0 » pour une version publiée ; null pour un brouillon, une préversion ou une étiquette d'un autre genre. */
export const releaseVersion = (r) => (r && !r.draft && !r.prerelease && /^v?(\d{1,6}(?:\.\d{1,6}){1,3})$/.exec(r.tag_name)?.[1]) || null;

export function updatesState(store, enabled, pricing) {
  const { latest = null, lastCheck = null, error = null, versionError = null } = repo ? store.get('updates', {}) : {};
  return {
    enabled, repo, version, latest, newer: Boolean(latest) && compareVersions(latest, version) > 0,
    url: repo && `https://github.com/${repo}/releases/latest`,
    command: repo && (WINDOWS ? `irm ${RAW}/${repo}/main/install.ps1 | iex` : `curl -fsSL ${RAW}/${repo}/main/install.sh | bash`),
    error: versionError,
    pricing: { checkedAt: pricing.checkedAt, bundled: pricing.checkedAt === own, lastCheck, error },
  };
}

async function check(store, current) {
  const [tariffs, release] = await Promise.allSettled([download(TARIFFS), download(RELEASE)]);
  let error = null, fresh = false;
  // 404 : dépôt pas encore public, ou aucune version publiée. Rien à signaler.
  if (tariffs.reason?.status !== 404) try {
    if (tariffs.reason) throw tariffs.reason;
    const next = checkPricing(tariffs.value, current);
    // À date égale, une correction remplace des tarifs déjà reçus, jamais ceux livrés avec l'app.
    if (next.checkedAt > own && next.checkedAt >= current.checkedAt && JSON.stringify(next) !== JSON.stringify(current)) {
      await replaceFile(receivedFile(), JSON.stringify(next));
      fresh = true;
    }
  } catch (e) { error = e.message; }
  // Échec autre que 404 : on garde la version qu'on connaissait.
  const missed = release.reason && release.reason.status !== 404 ? release.reason.message : null;
  const latest = missed ? store.get('updates', {}).latest ?? null : releaseVersion(release.value);
  store.set('updates', { lastCheck: Date.now(), latest, error, versionError: missed });
  return fresh;
}

let running = null, tried = 0, failed = false;
/** Rend true si de nouveaux tarifs sont en place. Sans dépôt, aucune requête. */
export async function checkUpdates(store, current) {
  if (!repo) return false;
  tried = Date.now();
  const fresh = await (running ??= check(store, current).finally(() => { running = null; }));
  failed = store.get('updates').error !== null;
  return fresh;
}
/** Une fois par jour ; une heure après un échec, car un Mac qui s'allume n'a pas toujours le réseau. */
export const checkDue = () => Date.now() - tried > (failed ? 36e5 : 864e5);
