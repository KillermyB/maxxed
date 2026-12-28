// Lecteur d'Antigravity, l'app et la CLI de Google : une base SQLite par conversation, chaque réponse encodée en protobuf.
// Aucun jeton de connexion n'est lu. Numéros de champs : tokscale et CodexBar (MIT). Voir docs/COUVERTURE-AUTRES.md.
import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findAgy, usage } from './antigravity-quota.js';
import { projectOf } from './claude-code.js';
import { gaps, lastUse, listFiles, modelOf, num, openBase, plural, skippedBy } from './commun.js';

export const id = 'antigravity';
export const agent = { label: 'Antigravity', provider: 'google', url: 'https://antigravity.google/' };

const HOMES = { 'antigravity-cli/conversations': 'CLI', 'antigravity/conversations': 'Antigravity', antigravity: 'Antigravity', 'antigravity-acp/conversations': 'Extension' };

// roots : { gemini: '~/.gemini', home }, ou directement le dossier .gemini
function resolveRoots(roots) {
  if (typeof roots === 'string') roots = { gemini: roots };
  const home = roots?.home ?? homedir();
  return { home, gemini: roots?.gemini ?? join(process.env.GEMINI_CLI_HOME || home, '.gemini') };
}

async function listBases({ gemini }, closed) {
  const out = [];
  for (const [folder, surface] of Object.entries(HOMES)) {
    for (const f of await listFiles(join(gemini, folder), folder.endsWith('conversations') ? /\.db$/ : /^[\da-f-]{36}\.db$/, { deep: false, closed })) {
      const wal = await stat(`${f.path}-wal`).catch(() => null);
      out.push({ ...f, surface, sid: basename(f.path, '.db'), size: f.size + (wal?.size ?? 0), mtimeMs: Math.max(f.mtimeMs, wal?.mtimeMs ?? 0), wal: Boolean(wal?.size) });
    }
  }
  return out;
}

// --- Protobuf -------------------------------------------------------------------

/** Les champs d'un message : numéro → dernière valeur, un nombre ou des octets. null si ces octets n'en sont pas un. */
export function fields(bytes) {
  const out = new Map();
  let i = 0;
  const varint = () => {
    let v = 0n;
    for (let shift = 0n; shift < 70n && i < bytes.length; shift += 7n) {
      const b = bytes[i++];
      v |= BigInt(b & 127) << shift;
      if (b < 128) return v;
    }
    return null;
  };
  while (i < bytes.length) {
    const tag = varint();
    if (tag === null || tag < 8n) return null;
    const wire = Number(tag & 7n), n = wire === 0 || wire === 2 ? varint() : null;
    const size = { 0: 0, 1: 8, 2: Number(n), 5: 4 }[wire];
    if (size === undefined || (n === null && (wire === 0 || wire === 2)) || i + size > bytes.length) return null;
    out.set(Number(tag >> 3n), wire === 0 ? Number(n) : bytes.subarray(i, i + size));
    i += size;
  }
  return out;
}
const child = (m, n) => { const b = m?.get(n); return b instanceof Uint8Array ? fields(b) : null; };
const text = (m, n) => { const b = m?.get(n); return (b instanceof Uint8Array && Buffer.from(b).toString('utf8').trim()) || null; };
const count = (m, n) => { const v = m?.get(n); return typeof v === 'number' ? num(v) : 0; };
const time = (m) => count(m, 1) * 1000 + Math.floor(count(m, 2) / 1e6);

/** Une réponse du modèle, d'après sa ligne de gen_metadata. null si elle ne porte aucun décompte. */
export function turnOf(data) {
  const root = fields(data), chat = child(root, 1), u = child(chat, 4);
  if (!u) return null;
  const reasoning = count(u, 9), output = Math.max(count(u, 3), reasoning + count(u, 10));
  const usage = { input: count(u, 2), cacheRead: count(u, 5), cacheWrite5m: count(u, 4), cacheWrite1h: 0, output, reasoning };
  if (!usage.input && !usage.cacheRead && !usage.cacheWrite5m && !output) return null;
  return { usage, response: text(u, 11), bot: text(u, 7), step: text(root, 4), at: time(child(child(chat, 9), 4)), model: text(chat, 19), label: text(chat, 21) };
}

// --- Base vers events ------------------------------------------------------------

// « Gemini 3.6 Flash (High) » : le nom affiché, quand aucune ligne de la conversation ne donne l'identifiant du modèle
const VERSION = 2; // à changer quand une correction doit s'appliquer aux conversations déjà lues
const named = (model) => (/^gemini-default$/i.test(model ?? '') ? null : model); // une étiquette d'aiguillage, qui ne dit pas quel modèle a répondu
const slug = (label) => label && modelOf(label.slice(0, 200).replace(/\(.*?\)/g, '').trim().toLowerCase().replace(/\s+/g, '-'));
const tablesOf = (db) => new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name));

function readBase(f, old, home) {
  const db = openBase(f.path);
  try {
    const tables = tablesOf(db);
    if (!tables.has('gen_metadata')) return null;
    const c = { next: 0, labels: {}, ...(old?.carry?.v === VERSION ? structuredClone(old.carry) : {}), v: VERSION };
    if ((db.prepare('SELECT max(idx) n FROM gen_metadata').get().n ?? -1) < c.next - 1) c.next = 0; // base recréée
    const turns = [];
    for (const r of db.prepare('SELECT idx, data FROM gen_metadata WHERE idx >= ? ORDER BY idx').iterate(c.next)) {
      const t = r.data instanceof Uint8Array ? turnOf(r.data) : null;
      if (!t) continue;
      t.model = named(t.model);
      if (t.model && t.label) c.labels[t.label] = t.model;
      turns.push({ ...t, idx: r.idx });
    }
    if (!turns.length) return { carry: c, events: [] };
    if (!('path' in c)) {
      const about = tables.has('trajectory_metadata_blob') ? db.prepare('SELECT data FROM trajectory_metadata_blob LIMIT 1').get()?.data : null;
      const m = about instanceof Uint8Array ? fields(about) : null, uri = text(child(m, 1), 1);
      c.at = time(child(m, 2));
      c.path = null;
      try { if (uri) c.path = uri.startsWith('file:') ? fileURLToPath(uri) : uri; } catch { /* dossier distant */ }
    }
    // Les versions récentes ne datent plus la réponse : la date est celle de l'étape qu'elle a produite.
    if (turns.some((t) => !t.at) && tables.has('steps')) {
      const steps = new Map();
      for (const { metadata } of db.prepare('SELECT metadata FROM steps').iterate()) {
        const m = metadata instanceof Uint8Array ? fields(metadata) : null, at = time(child(m, 1));
        const about = child(m, 9), rank = child(m, 20)?.get(3);
        if (at) for (const key of [text(m, 12), text(about, 7), text(about, 11), typeof rank === 'number' ? rank : null]) if (key !== null) steps.set(key, at);
      }
      for (const t of turns) t.at ||= steps.get(t.step) ?? steps.get(t.response) ?? steps.get(t.bot) ?? steps.get(t.idx) ?? 0;
    }
    const project = projectOf(c.path, home);
    const events = turns.map((t) => {
      const known = t.model ?? c.labels[t.label], model = known ? modelOf(known) : slug(t.label) ?? 'inconnu';
      c.last = t.at || c.last || c.at || Math.round(f.mtimeMs);
      return {
        id: `antigravity:${t.response ?? `${f.sid}:${t.idx}`}`, ts: c.last, source: id, surface: f.surface, model,
        provider: model.startsWith('claude-') ? 'anthropic' : model.startsWith('gpt-') ? 'openai' : 'google',
        project: project.name, projectPath: project.path, sessionId: f.sid, sessionTitle: null, kind: 'main',
        ...t.usage, webSearches: 0, speed: 'standard', quality: 'measured',
      };
    });
    c.next = Math.max(0, turns.at(-1).idx - 1); // les deux dernières réponses sont relues : elles ont pu être complétées
    return { carry: c, events };
  } finally { db.close(); }
}

export async function* scan({ files = new Map(), roots, onProgress = () => {}, onSkip = () => {} } = {}) {
  const r = resolveRoots(roots);
  const todo = (await listBases(r)).filter((f) => { const p = files.get(f.path); return !p || p.size !== f.size || p.mtimeMs !== f.mtimeMs || p.carry?.v !== VERSION; });
  const total = todo.reduce((n, f) => n + f.size, 0);
  let done = 0;
  onProgress({ done, total });
  for (const f of todo) {
    let read;
    try { read = readBase(f, files.get(f.path), r.home); } catch { onSkip(); continue; } // abîmée, ou en cours d'écriture : au prochain passage
    onProgress({ done: done += f.size, total });
    const { path, size, mtimeMs } = f, now = f.wal ? null : await stat(path).catch(() => null);
    if (!read || (now && now.mtimeMs !== mtimeMs)) continue; // autre base, ou modifiée pendant une lecture figée
    yield { file: { path, size, mtimeMs, offset: 0, carry: read.carry }, reset: false, events: read.events };
  }
}

export async function detect({ roots } = {}) {
  const bases = await listBases(resolveRoots(roots));
  return { found: bases.length > 0, sessions: bases.length, lastUsed: lastUse(bases) };
}

/** Quota de l'abonnement Google, si la personne a accepté que Maxxed lance « agy usage ». */
export async function limits({ roots, settings } = {}) {
  const agy = settings?.quotaAntigravity && process.platform !== 'win32' ? findAgy(resolveRoots(roots).home) : null;
  if (!agy) return [];
  const { at, windows } = await usage(agy);
  return windows.map((w) => ({ provider: 'google', ...w, at }));
}

async function quotaItem({ home }, settings) {
  const item = (status, detail, action = null) => ({ id: 'antigravity-quota', label: 'Quota Antigravity', provider: 'google', status, detail, action });
  const agy = findAgy(home), change = (label, on) => ({ label, kind: 'reglage', patch: { quotaAntigravity: on } });
  if (!agy) return item('uncovered', 'Il se lit avec « agy », la commande de Google, absente de ce Mac.', { label: 'Voir comment l’installer', url: 'https://antigravity.google/docs/install/?tab=cli' });
  if (!settings?.quotaAntigravity) return item('uncovered', 'Maxxed peut lancer « agy usage », la commande de Google, toutes les dix minutes. C’est elle qui interroge Google avec ta connexion : Maxxed ne voit aucun jeton.', change('Lire mon quota', true));
  const read = await Promise.race([usage(agy), new Promise((r) => setTimeout(r, 8000).unref())]);
  if (!read) return item('uncovered', 'Première lecture en cours.', change('Arrêter', false));
  const { error } = read;
  return item(error ? 'uncovered' : 'measured', error ?? 'Donné par « agy usage », la commande de Google, toutes les dix minutes au plus.', change('Arrêter', false));
}

export async function coverage({ roots, settings, skipped = skippedBy(id) } = {}) {
  const r = resolveRoots(roots), closed = new Set(), { length } = await listBases(r, closed), missing = gaps(skipped, closed);
  const quota = process.platform !== 'win32' && (length || settings?.quotaAntigravity || findAgy(r.home)) ? [await quotaItem(r, settings)] : [];
  return [...(length || missing ? [{ id, label: 'Antigravity sur ce Mac', provider: 'google', status: length ? 'measured' : 'uncovered', action: null,
    detail: `${plural(length, 'conversation', 'conversations')}, app et ligne de commande, tous modèles confondus.${missing}` }] : []), ...quota];
}
