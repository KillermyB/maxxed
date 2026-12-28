// Lecteur des sessions Gemini CLI (~/.gemini/tmp/<projet>/chats). Voir docs/COUVERTURE-AUTRES.md.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import { projectOf } from './claude-code.js';
import { firstText, folders, gaps, lastUse, listFiles, num, oneLine, plural, scanJournals, skippedBy } from './commun.js';

export const id = 'gemini-cli';
export const agent = { label: 'Gemini CLI', provider: 'google', url: 'https://geminicli.com/' };

// roots : { gemini: '~/.gemini', home }, ou directement le dossier .gemini
function resolveRoots(roots) {
  if (typeof roots === 'string') roots = { gemini: roots };
  const home = roots?.home ?? homedir();
  return { home, gemini: roots?.gemini ?? join(process.env.GEMINI_CLI_HOME || home, '.gemini') };
}

// Sessions : chats/session-*.jsonl (.json avant 2026) ; sous-agents : chats/<session parente>/<id>.jsonl
async function listChats({ gemini }, closed) {
  const list = [];
  for (const slug of await folders(join(gemini, 'tmp'), closed)) {
    for (const f of await listFiles(join(gemini, 'tmp', slug, 'chats'), /^(session-[^/]+|[^/]+\/[^/]+)\.jsonl?$/, { closed })) {
      const parent = dirname(f.rel);
      list.push({ ...f, slug, parent: parent === '.' ? null : parent });
    }
  }
  const parents = new Map(list.filter((f) => f.parent).map((f) => [basename(f.path, extname(f.path)), f.parent]));
  for (const f of list) for (let i = 0; i < 8 && parents.has(f.parent); i++) f.parent = parents.get(f.parent);
  return list;
}

export async function detect({ roots } = {}) {
  const mains = (await listChats(resolveRoots(roots))).filter((f) => !f.parent);
  return { found: mains.length > 0, sessions: mains.length, lastUsed: lastUse(mains) };
}

// Le dossier d'un projet porte un nom court, ou l'empreinte de son chemin dans les anciennes versions
async function projects({ gemini, home }, slugs) {
  const known = new Map();
  const list = await readFile(join(gemini, 'projects.json'), 'utf8').then((s) => JSON.parse(s).projects).catch(() => null);
  for (const [path, slug] of Object.entries(list ?? {})) known.set(slug, path).set(createHash('sha256').update(path).digest('hex'), path);
  const out = new Map();
  for (const slug of new Set(slugs)) {
    const path = await readFile(join(gemini, 'tmp', slug, '.project_root'), 'utf8').then((s) => s.trim()).catch(() => null) || known.get(slug);
    out.set(slug, path || /^[0-9a-f]{64}$/.test(slug) ? projectOf(path, home) : { name: slug, path: null });
  }
  return out;
}

const IGNORED = /^(?:[/?]|<session_context>|<hook_context>)/; // commandes et contexte ajouté par l'outil

function message(m, c, push) {
  if (m?.type === 'user' && !c.sub) c.first ??= firstText(m.content, IGNORED);
  const t = m?.tokens, ts = Date.parse(m?.timestamp);
  if (m?.type !== 'gemini' || !t || !Number.isFinite(ts)) return;
  const cached = Math.min(num(t.cached), num(t.input));
  // L'API compte le cache dans l'entrée, mais ni la réflexion dans la sortie, ni le retour des outils dans l'entrée.
  const input = num(t.input) - cached + num(t.tool), output = num(t.output) + num(t.thoughts);
  if (!input && !cached && !output) return;
  push({
    id: `gemini:${m.id || `${c.sid}:${ts}`}`, ts, source: id, provider: 'google', surface: 'CLI', model: m.model || 'inconnu',
    project: c.project.name, projectPath: c.project.path, sessionId: c.sid, kind: c.sub ? 'subagent' : 'main',
    input, cacheRead: cached, cacheWrite5m: 0, cacheWrite1h: 0, output, reasoning: num(t.thoughts),
    webSearches: 0, speed: 'standard', quality: 'measured',
  });
}

// Une ligne est l'en-tête de session, un message (réécrit avec le même id quand ses outils ont répondu) ou une mise à jour $set
function consume(d, c, push) {
  const s = d.$set ?? d;
  if (s.sessionId && !c.sub) c.sid = s.sessionId;
  if (s.summary && !c.sub) c.name = oneLine(s.summary);
  for (const m of Array.isArray(s.messages) ? s.messages : [s]) message(m, c, push);
}

export async function* scan({ files = new Map(), roots, onProgress = () => {}, onSkip = () => {} } = {}) {
  const r = resolveRoots(roots);
  const list = await listChats(r);
  if (!list.length) return;
  const where = await projects(r, list.map((f) => f.slug));
  yield* scanJournals({
    files, list, onProgress, onSkip, consume, wanted: ['"tokens":', '"sessionId":', '"summary":', '"type":"user"'],
    start: (f) => ({ sid: f.parent ?? basename(f.path, extname(f.path)), sub: Boolean(f.parent), project: where.get(f.slug) }),
  });
}

export async function coverage({ roots, skipped = skippedBy(id) } = {}) {
  const closed = new Set(), sessions = (await listChats(resolveRoots(roots), closed)).filter((f) => !f.parent).length, missing = gaps(skipped, closed);
  if (!sessions && !missing) return [];
  const item = (key, label, status, detail) => ({ id: key, label, provider: 'google', status, detail, action: null });
  return [
    item('gemini-cli', 'Gemini CLI sur ce Mac', sessions ? 'measured' : 'uncovered', `${plural(sessions, 'session', 'sessions')}, sous-agents compris. Gemini CLI les efface après 30 jours : celles déjà lues restent comptées.${missing}`),
    item('gemini-cli-annexes', 'Appels annexes de Gemini CLI', 'uncovered', 'Choix du modèle, résumés et recherches web ne laissent aucun décompte sur ce Mac.'),
  ];
}
