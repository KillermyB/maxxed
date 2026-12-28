// Lecteur d'OpenCode et de Kilo CLI, qui en vient : base SQLite, fichiers JSON des versions d'avant 2026. Voir docs/COUVERTURE-AUTRES.md.
import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { projectOf } from './claude-code.js';
import { folders, gaps, listFiles, modelOf, num, oneLine, openBase, plural, providerOf, skippedBy } from './commun.js';

const MARGIN = 60_000; // une réponse est créée vide, puis complétée : les dernières lignes touchées sont relues

// --- Base SQLite --------------------------------------------------------------

async function listBases(dir, id, closed) {
  const out = [];
  for (const f of await listFiles(dir, new RegExp(`^${id}(-[\\w.-]+)?\\.db$`), { deep: false, closed })) {
    const wal = await stat(`${f.path}-wal`).catch(() => null);
    out.push({ path: f.path, size: f.size + (wal?.size ?? 0), mtimeMs: Math.max(f.mtimeMs, wal?.mtimeMs ?? 0), wal: Boolean(wal?.size) });
  }
  return out;
}

const tablesOf = (db) => new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name));
const SESSIONS = ['session', 'session_v2'];

// message : versions 1 ; session_message : version 2, qui garde les anciennes tables et reprend leurs messages, avec leurs ids
function readMessages(db, tables, from) {
  const cursor = {}, rows = [];
  for (const table of ['message', 'session_message']) {
    if (!tables.has(table)) continue;
    const top = db.prepare(`SELECT max(rowid) n, max(time_updated) at FROM ${table}`).get();
    cursor[table] = { n: top.n ?? 0, at: top.at ?? 0 };
    const last = from?.[table]?.n <= cursor[table].n ? from[table] : { n: 0, at: 0 }; // première lecture, ou base recréée
    let where = '';
    if (table === 'session_message') {
      where = "AND type IN ('assistant', 'compaction')";
      if (tables.has('message')) where += ` AND NOT EXISTS (SELECT 1 FROM message o WHERE ${tables.has('session_v2') ? 'o.id = m.id' : 'o.session_id = m.session_id'})`;
    }
    const sql = `SELECT id, session_id sid, time_created created, data FROM ${table} m WHERE (rowid > ? OR time_updated >= ?) AND data LIKE '%"tokens"%' ${where}`;
    for (const r of db.prepare(sql).iterate(last.n, last.at - MARGIN)) {
      try { rows.push({ ...JSON.parse(r.data), id: r.id, sid: r.sid, created: r.created, v2: table !== 'message' }); } catch { /* ligne illisible */ }
    }
  }
  return { cursor, rows };
}

function readBase(f, old) {
  const db = openBase(f.path);
  try {
    const tables = tablesOf(db), sessions = new Map();
    for (const table of SESSIONS) {
      if (!tables.has(table)) continue;
      for (const s of db.prepare(`SELECT id, parent_id parent, directory, title, version, time_created created FROM ${table}`).iterate()) sessions.set(s.id, s);
    }
    return { sessions, ...readMessages(db, tables, old?.carry) };
  } finally { db.close(); }
}

// --- Fichiers JSON ------------------------------------------------------------

// Un dossier par session : storage/message/<session>/<message>.json. Une fois la base créée, plus rien n'y est écrit.
async function listLegacy(dir, files, frozen, closed) {
  const out = [];
  for (const sid of await folders(join(dir, 'storage/message'), closed)) {
    const path = join(dir, 'storage/message', sid);
    if (frozen && files.has(path)) continue;
    const list = await listFiles(path, /\.json$/, { deep: false, closed });
    if (list.length) out.push({ path, sid, list, size: list.reduce((s, f) => s + f.size, 0), mtimeMs: Math.max(...list.map((f) => f.mtimeMs)) });
  }
  return out;
}

const readJson = (path) => readFile(path, 'utf8').then(JSON.parse).catch(() => null);

async function legacySessions(dir) {
  const sessions = new Map();
  for (const f of await listFiles(join(dir, 'storage/session'), /^[^/]+\/[^/]+\.json$/)) {
    const s = await readJson(f.path);
    if (s?.id) sessions.set(s.id, { ...s, parent: s.parentID, created: s.time?.created });
  }
  return sessions;
}

// --- Message vers event -------------------------------------------------------

const older = (version, than) => {
  const v = /^(\d+)\.(\d+)\.(\d+)/.exec(version ?? '')?.slice(1).map(Number);
  if (!v) return false;
  const i = v.findIndex((x, k) => x !== than[k]);
  return i >= 0 && v[i] < than[i];
};

/** Ramène les compteurs d'un message à notre forme : leur sens a changé avec les versions d'OpenCode. */
export function usageOf(t, { version, provider = '', model = '', v2 = false }) {
  let input = num(t.input), output = num(t.output);
  const reasoning = num(t.reasoning), read = num(t.cache?.read), write = num(t.cache?.write), total = num(t.total);
  // Avant la 1.0.62, l'entrée contenait le cache lu, sauf pour les API d'Anthropic et de Bedrock.
  const bare = /^(anthropic|amazon-bedrock|google-vertex-anthropic)$/.test(provider) || (provider === 'opencode' && model.includes('claude'));
  if (!v2 && !total && !bare && older(version, [1, 0, 62]) && input >= read) input -= read;
  // La réflexion est à part depuis la 1.3.16, et l'a toujours été chez Google. Entre-temps, le total tranche.
  const apart = v2 || (total ? total !== input + output + read + write : provider.startsWith('google'));
  if (apart) output += reasoning;
  return { input, cacheRead: read, cacheWrite5m: write, cacheWrite1h: 0, output, reasoning: Math.min(reasoning, output) };
}

function eventOf(m, sessions, home, id, surface) {
  const provider = m.model?.providerID ?? m.providerID, name = m.model?.id ?? m.modelID ?? 'inconnu'; // une compaction ratée ne nomme pas son modèle
  const ts = num(m.time?.created) || num(m.created);
  // claude-agent fait tourner Claude Code, qui tient déjà ses propres journaux
  if (!m.tokens || !ts || provider === 'claude-agent') return null;
  const s = sessions.get(m.sid) ?? {};
  // Un fork recopie les messages d'origine sous de nouveaux ids, mais garde leur date : ils précèdent sa création
  if (ts < s.created) return null;
  const usage = usageOf(m.tokens, { version: s.version, provider, model: name, v2: m.v2 });
  if (!usage.input && !usage.cacheRead && !usage.cacheWrite5m && !usage.output) return null;
  let root = s, sid = m.sid;
  for (let i = 0; i < 20 && root.parent; i++) { sid = root.parent; root = sessions.get(sid) ?? {}; }
  const project = projectOf(s.directory, home);
  return {
    id: `${id}:${m.id}`, ts, source: id, provider: providerOf(provider), surface, model: modelOf(name),
    project: project.name, projectPath: project.path, sessionId: sid,
    sessionTitle: /^(New|Child) session - \d/.test(root.title ?? '') ? null : oneLine(root.title),
    kind: s.parent ? 'subagent' : 'main', ...usage, webSearches: 0, speed: 'standard', quality: 'measured',
  };
}

// id : aussi le nom de son dossier dans ~/.local/share, et celui de sa base
function reader({ id, label, url }) {
  // roots : { [id]: dossier de données, home }, ou directement ce dossier
  function resolveRoots(roots) {
    if (typeof roots === 'string') roots = { [id]: roots };
    const home = roots?.home ?? homedir();
    return { home, dir: roots?.[id] ?? join(process.env.XDG_DATA_HOME || join(home, '.local/share'), id) };
  }

  async function* scan({ files = new Map(), roots, onProgress = () => {}, onSkip = () => {} } = {}) {
    const { dir, home } = resolveRoots(roots);
    const bases = await listBases(dir, id);
    const changed = (f) => { const p = files.get(f.path); return !p || p.size !== f.size || p.mtimeMs !== f.mtimeMs; };
    const todo = bases.filter(changed);
    const legacy = (await listLegacy(dir, files, bases.length > 0)).filter(changed);
    const total = [...todo, ...legacy].reduce((s, f) => s + f.size, 0);
    let done = 0;
    onProgress({ done, total });
    const batch = (f, rows, sessions, carry) => {
      onProgress({ done: done += f.size, total });
      const { path, size, mtimeMs } = f;
      // Jamais de reset : supprimer une session dans OpenCode n'annule pas les appels qu'elle a faits
      return { file: { path, size, mtimeMs, offset: 0, carry }, reset: false, events: rows.map((m) => { try { return eventOf(m, sessions, home, id, label); } catch { return null; } }).filter(Boolean) };
    };
    for (const f of todo) {
      let read;
      try { read = readBase(f, files.get(f.path)); } catch { onSkip(); continue; } // en cours de migration, abîmée ou fermée : au prochain passage
      // Lue comme figée alors qu'OpenCode vient d'y écrire : rien n'est retenu, elle sera relue
      if (!f.wal && (await listBases(dir, id)).some((b) => b.path === f.path && (b.wal || b.mtimeMs !== f.mtimeMs))) continue;
      yield batch(f, read.rows, read.sessions, read.cursor);
    }
    if (!legacy.length) return;
    const sessions = await legacySessions(dir);
    for (const f of legacy) {
      const rows = (await Promise.all(f.list.map((x) => readJson(x.path)))).filter((m) => m?.role === 'assistant' && m.id);
      yield batch(f, rows.map((m) => ({ ...m, sid: f.sid })), sessions, {});
    }
  }

  async function detect({ roots } = {}) {
    const { dir } = resolveRoots(roots);
    let sessions = 0, lastUsed = null;
    for (const f of await listBases(dir, id)) {
      let db;
      try {
        db = openBase(f.path);
        const tables = tablesOf(db);
        const rows = SESSIONS.filter((t) => tables.has(t)).map((t) => db.prepare(`SELECT count(*) n, max(time_updated) at FROM ${t} WHERE parent_id IS NULL`).get());
        sessions += Math.max(0, ...rows.map((r) => r.n)); // la version 2 garde une copie des sessions de la version 1
        for (const r of rows) if (r.at) lastUsed = Math.max(lastUsed ?? 0, r.at);
      } catch { /* illisible pour l'instant */ } finally { db?.close(); }
    }
    if (!sessions) {
      for (const sid of await folders(join(dir, 'storage/message'))) {
        const s = await stat(join(dir, 'storage/message', sid)).catch(() => null);
        if (s) { sessions++; lastUsed = Math.max(lastUsed ?? 0, Math.round(s.mtimeMs)); }
      }
    }
    return { found: sessions > 0, sessions, lastUsed };
  }

  async function coverage({ roots, skipped = skippedBy(id) } = {}) {
    const { sessions } = await detect({ roots }), { dir } = resolveRoots(roots), closed = new Set();
    await listBases(dir, id, closed);
    await listLegacy(dir, new Map(), false, closed);
    const missing = gaps(skipped, closed);
    return sessions || missing ? [{ id, label: `${label} sur ce Mac`, provider: 'autre', status: sessions ? 'measured' : 'uncovered', action: null,
      detail: `${plural(sessions, 'session', 'sessions')}, tous fournisseurs confondus. Les titres écrits par un modèle ne sont pas comptés.${missing}` }] : [];
  }

  return { id, agent: { label, provider: 'autre', url }, detect, scan, coverage };
}

export const opencode = reader({ id: 'opencode', label: 'OpenCode', url: 'https://opencode.ai/' });
export const kilo = reader({ id: 'kilo', label: 'Kilo CLI', url: 'https://kilo.ai/' });
