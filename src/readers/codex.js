// Lecteur des journaux Codex (~/.codex/sessions, archived_sessions ; .jsonl et .jsonl.zst). Voir docs/COUVERTURE-CODEX.md.
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { createZstdDecompress } from 'node:zlib';
import { slashed } from '../poste.js';
import { wslHomes, wslPlace } from '../wsl.js';
import { projectOf } from './claude-code.js';
import { findCodex, quota } from './codex-quota.js';
import { consent, newest, patient } from './commande.js';
import { gaps, lastUse, listFiles, oneLine, openBase, plural, skippedBy, tailHash } from './commun.js';

export const id = 'codex';
export const agent = { label: 'Codex', provider: 'openai', url: 'https://openai.com/codex/' };

const CHUNK = 1 << 20;
const HEAD = 400; // le type d'une ligne est toujours dans ses premiers octets
const PRINT = 512; // octets relus avant la reprise
const COPY_MS = 1000; // l'historique recopié est daté de la création du fichier, à quelques centaines de ms près

// roots : { codex: '~/.codex', home }, ou directement le dossier .codex. Rend un dossier par endroit : ce PC, puis chaque WSL.
async function resolveRoots(roots, who) {
  if (typeof roots === 'string') roots = { codex: roots };
  const home = roots?.home ?? homedir(), place = (codex) => ({ home, codex, ...wslPlace(codex) });
  if (roots?.codex) return [place(roots.codex)];
  return [...new Set([process.env.CODEX_HOME ?? join(home, '.codex'), ...(await wslHomes(who)).map((h) => join(h, '.codex'))])].map(place);
}

// --- Fichiers ---------------------------------------------------------------

async function listRollouts(places, closed) {
  const found = new Map();
  for (const place of places) for (const folder of ['sessions', 'archived_sessions']) {
    const { codex } = place;
    for (const f of await listFiles(join(codex, folder), /rollout-.*\.jsonl(\.zst)?$/, { closed })) {
      // Pendant une compression, les deux formes peuvent coexister : le .jsonl suffit
      const key = f.path.replace(/\.zst$/, '');
      if (!found.has(key) || !f.path.endsWith('.zst')) found.set(key, { ...f, place, archived: folder !== 'sessions' });
    }
  }
  // Le plus récent d'abord. Le nom est cherché une fois par fichier, pas à chaque comparaison.
  return [...found.values()].map((f) => [basename(f.path), f]).sort(([a], [b]) => (a < b ? 1 : -1)).map(([, f]) => f);
}

/** Sessions lancées par la personne : la base de Codex les distingue des sous-agents et des revues ; sans elle, un journal vaut une session. */
export async function detect({ roots } = {}) {
  const places = await resolveRoots(roots);
  const list = await listRollouts(places);
  const own = (place) => query(join(place.codex, 'state_5.sqlite'), `SELECT COUNT(*) n FROM threads WHERE source NOT LIKE '%"subagent"%'`)[0]?.n;
  const sessions = places.reduce((s, p) => { const n = list.filter((f) => f.place === p).length; return s + (n && (own(p) || n)); }, 0);
  return { found: list.length > 0, sessions, lastUsed: lastUse(list) };
}

async function* chunks(path, start, onBytes) {
  const raw = createReadStream(path, { start, highWaterMark: CHUNK });
  if (!path.endsWith('.zst')) {
    for await (const c of raw) { onBytes(c.length); yield c; }
    return;
  }
  const out = createZstdDecompress({ chunkSize: CHUNK });
  raw.on('data', (c) => onBytes(c.length));
  raw.on('error', (e) => out.destroy(e));
  try { yield* raw.pipe(out); } finally { raw.destroy(); }
}

const LINE = /"type":"(\w+)"(?:,"payload":\{"type":"(\w+)")?/;
const WEB = /"item":\{"type":"(?:WebSearch|Extension","kind":"web\.search)"/; // le second depuis l'automne 2026
const EVENTS = new Set(['token_count', 'thread_settings_applied', 'raw_response_completed']);

// Trie une ligne sur ses premiers octets : presque tout le volume (messages, images) est écarté sans JSON.parse
function wanted(head) {
  const m = LINE.exec(head);
  if (!m) return false;
  if (m[1] !== 'event_msg') return m[1] === 'session_meta' || m[1] === 'turn_context' || m[1] === 'token_usage_record';
  return EVENTS.has(m[2]) || (m[2] === 'item_completed' && WEB.test(head));
}

// Appelle onLine pour chaque ligne utile ; rend le nombre d'octets jusqu'à la dernière ligne complète
async function readLines(path, start, onBytes, onLine) {
  let pos = 0;
  let complete = 0;
  let parts = []; // morceaux de la ligne en cours
  let judged = false; // l'en-tête de la ligne en cours a été examiné
  let skip = false; // ligne en cours jugée inutile : on n'en garde rien
  const parse = (buf) => {
    if (!wanted(buf.latin1Slice(0, Math.min(HEAD, buf.length)))) return;
    let d;
    try { d = JSON.parse(buf.toString('utf8')); } catch { return; }
    if (d?.payload) onLine(d);
  };
  for await (const chunk of chunks(path, start, onBytes)) {
    let from = 0;
    for (let nl; (nl = chunk.indexOf(10, from)) >= 0; from = nl + 1) {
      if (!skip) {
        const tail = chunk.subarray(from, nl);
        parse(parts.length ? Buffer.concat([...parts, tail]) : tail);
      }
      parts = []; judged = false; skip = false;
      complete = pos + nl + 1;
    }
    if (!skip && from < chunk.length) {
      parts.push(Buffer.from(chunk.subarray(from)));
      if (!judged) {
        const head = Buffer.concat(parts);
        if (head.length >= HEAD) {
          judged = true;
          skip = !wanted(head.latin1Slice(0, HEAD));
          if (skip) parts = [];
        }
      }
    }
    pos += chunk.length;
  }
  return complete;
}

// --- Titres, projets --------------------------------------------------------

function query(path, sql) {
  if (!existsSync(path)) return [];
  let db;
  try {
    db = openBase(path);
    return db.prepare(sql).all();
  } catch { return []; } finally { db?.close(); }
}

// Du moins bon au meilleur : premier message, nom de l'index, nom de la base
function loadTitles(codex) {
  const titles = new Map();
  const put = (key, title) => { if (oneLine(title)) titles.set(key, oneLine(title)); };
  const threads = query(join(codex, 'state_5.sqlite'), 'SELECT * FROM threads');
  for (const t of threads) put(t.id, t.title);
  try {
    for (const l of readFileSync(join(codex, 'session_index.jsonl'), 'utf8').split('\n')) {
      try { const d = JSON.parse(l); put(d.id, d.thread_name); } catch { /* ligne illisible */ }
    }
  } catch { /* pas d'index */ }
  for (const t of threads) put(t.id, t.name);
  return titles;
}

function projectFor(cwd, { codex, home, mount = '' }) {
  let dir = typeof cwd === 'string' ? slashed(cwd) : null;
  const trees = `${mount ? codex.replaceAll('\\', '/').slice(mount.length) : slashed(codex)}/worktrees/`;
  if (dir?.startsWith(trees)) {
    // ~/.codex/worktrees/<nom>/<dépôt> : le fichier .git du worktree pointe vers le dépôt parent
    const [name, repo] = dir.slice(trees.length).split('/');
    if (!repo) return { name, path: null };
    try {
      dir = readFileSync(join(mount + trees, name, repo, '.git'), 'utf8').match(/^gitdir: (.+)\/\.git\/worktrees\//)[1];
    } catch { return { name: repo, path: null }; } // worktree supprimé
  }
  // Codex crée un dossier daté par conversation lancée hors projet
  const loose = `${slashed(home)}/Documents/Codex`;
  if (dir === loose || dir?.startsWith(loose + '/')) return { name: 'Codex (hors projet)', path: loose };
  const { name, path } = projectOf(dir, home, mount);
  // ~/Documents/GitHub/<dossier> sans .git : le dossier, pas « GitHub »
  if (name === 'GitHub' && dir !== path) return { name: basename(dir), path: dir };
  return { name, path };
}

const SURFACES = {
  codex_work_desktop: 'ChatGPT Work', 'codex-tui': 'CLI', codex_cli_rs: 'CLI', codex_exec: 'CLI',
  codex_vscode: 'VS Code', 'codex-computer-use': 'Codex Computer Use',
};
const surfaceOf = (o) => SURFACES[o] ?? o ?? 'Codex';
const speedOf = (tier) => (!tier || tier === 'default' ? 'standard' : tier === 'priority' ? 'fast' : tier);

function kindOf(source) {
  const sub = source?.subagent;
  if (!sub) return 'main';
  return sub.other === 'guardian' || sub === 'review' ? 'review' : 'subagent';
}

// --- Journal vers events ----------------------------------------------------

const KEYS = ['input_tokens', 'cached_input_tokens', 'cache_write_input_tokens', 'output_tokens', 'reasoning_output_tokens'];
const vector = (u) => KEYS.map((k) => (Number.isFinite(u?.[k]) ? u[k] : 0));

// Azure, OpenRouter, un modèle local… : facturés ailleurs. « openai » et ses variantes restent à l'abonnement, faute de preuve.
const elsewhere = (name) => typeof name === 'string' && !name.startsWith('openai');

// Un identifiant UUIDv7 porte sa date de création : seule date fiable quand Codex a réécrit le journal
const uuidTime = (u) => (/^[0-9a-f]{8}-[0-9a-f]{4}-7/.test(u ?? '') ? parseInt(u.slice(0, 8) + u.slice(9, 13), 16) : null);

function consume(d, c, events, roots) {
  const p = d.payload;
  const type = d.type === 'event_msg' ? p.type : d.type;
  if (type === 'session_meta') {
    if (c.thread) return; // un fork recopie aussi l'en-tête de son parent
    c.thread = p.id;
    c.root = p.session_id || p.id; // sous-agents et revues : la session qui les a lancés
    c.born = Date.parse(p.timestamp ?? d.timestamp);
    c.ownFrom = p.subagent_history_start_ordinal ?? 0;
    c.kind = kindOf(p.source);
    c.apart = elsewhere(p.model_provider);
    c.surface = surfaceOf(p.originator);
    c.project = projectFor(p.cwd, roots);
    return;
  }
  if (!c.thread) return;
  if (type === 'turn_context') { c.model = p.model ?? c.model; c.turn = p.turn_id ?? null; return; }
  if (type === 'thread_settings_applied') {
    if (p.thread_id && p.thread_id !== c.thread) return;
    c.tier = p.thread_settings?.service_tier ?? null;
    if (p.thread_settings?.model_provider_id) c.apart = elsewhere(p.thread_settings.model_provider_id);
    return;
  }

  const logged = Date.parse(d.timestamp);
  if (!Number.isFinite(logged)) return;
  const turnTime = uuidTime(p.turn_id ?? c.turn);
  const early = logged - c.born < COPY_MS;
  // Recopié d'un parent : écrit à la création du fichier, dans un tour plus ancien que la session
  const copied = (early || d.ordinal < c.ownFrom) && !(turnTime >= c.born - 50);
  const ts = early && turnTime > logged ? turnTime : logged; // journal réécrit d'un bloc : l'heure du tour

  const push = (eventId, usage, model, kind = c.kind) => {
    const [input, cached, write, output, reasoning] = vector(usage);
    if (!input && !output) return;
    events.push({
      id: eventId, ts, source: id, provider: c.apart ? 'autre' : 'openai', surface: c.surface, model: model || c.model,
      project: c.project.name, projectPath: c.project.path, sessionId: c.root, sessionTitle: null, kind,
      // input_tokens comprend le cache lu et écrit. OpenAI n'a qu'un type d'écriture, rangé dans la case 5 min.
      input: Math.max(0, input - cached - write), cacheRead: cached, cacheWrite5m: write, cacheWrite1h: 0,
      output, reasoning, webSearches: kind === c.kind ? c.searches : 0, speed: speedOf(c.tier), quality: 'measured',
    });
    if (kind === c.kind) c.searches = 0;
  };

  if (type === 'item_completed') {
    if (!copied && p.item?.action?.type === 'search') c.searches++;
  } else if (type === 'token_usage_record') {
    // Une ligne par réponse du modèle, compactions comprises ; jamais recopiée dans les forks
    if (!p.response_id) return;
    c.recent = [...c.recent, vector(p.usage).join()].slice(-8);
    push(p.response_id, p.usage, p.model);
  } else if (type === 'raw_response_completed') {
    // Réponse de la revue automatique notée dans la session parente : seule trace de son préfiltre.
    // Si la revue a aussi son journal, l'identifiant est le même et le magasin n'en garde qu'une.
    if (p.response_id && p.guardian) push(p.response_id, p.token_usage, p.guardian.model, 'review');
  } else if (type === 'token_count' && p.info) {
    const total = vector(p.info.total_token_usage).join();
    if (total === c.total) return; // réémis sans nouvel appel
    c.total = total;
    // Déjà compté chez le parent, ou par token_usage_record
    if (copied || c.recent.includes(vector(p.info.last_token_usage).join())) return;
    push(`codex:${c.thread}:${d.ordinal ?? total}`, p.info.last_token_usage);
  }
}

async function readRollout(f, prev, roots, onBytes) {
  const packed = f.path.endsWith('.zst'); // jamais complété sur place : relu en entier s'il change
  let start = 0;
  let c = { thread: null, model: null, turn: null, tier: null, total: null, recent: [], searches: 0 };
  const resumed = !packed && prev?.carry?.thread && prev.offset > 0 && f.size >= prev.offset
    && prev.carry.print.startsWith(await tailHash(f.path, prev.offset, PRINT)); // les premières bases gardaient l'empreinte entière
  if (resumed) {
    start = prev.offset;
    c = { ...prev.carry };
    onBytes(start);
  }
  const events = [];
  const read = await readLines(f.path, start, onBytes, (d) => consume(d, c, events, roots));
  // Une compaction peut précéder la première mention du modèle dans une session qui en continue une autre
  for (const e of events) e.model ??= c.model ?? 'inconnu';
  const offset = packed ? f.size : start + read;
  if (!packed) c.print = await tailHash(f.path, offset, PRINT);
  const file = { path: f.path, size: f.size, mtimeMs: f.mtimeMs, offset, carry: packed ? null : c };
  return { file, reset: Boolean(prev) && !resumed, events };
}

export async function* scan({ files = new Map(), roots, onProgress = () => {}, onSkip = () => {} } = {}) {
  const todo = (await listRollouts(await resolveRoots(roots, id))).filter((f) => {
    const p = files.get(f.path);
    return !p || p.size !== f.size || p.mtimeMs !== f.mtimeMs;
  });
  if (!todo.length) return;
  const total = todo.reduce((s, f) => s + f.size, 0);
  const titles = new Map([...new Set(todo.map((f) => f.place))].map((p) => [p, loadTitles(p.codex)]));
  let done = 0;
  onProgress({ done, total });
  for (const f of todo) {
    let seen = 0;
    const onBytes = (n) => { seen += n; onProgress({ done: done + Math.min(seen, f.size), total }); };
    let batch = null;
    // Fermé, tronqué, .zst en cours d'écriture : rien n'est retenu, il sera relu au prochain passage
    try { batch = await readRollout(f, files.get(f.path), f.place, onBytes); } catch (e) { if (e.code !== 'ENOENT') onSkip(); }
    done += f.size;
    onProgress({ done, total });
    if (!batch) continue;
    for (const e of batch.events) e.sessionTitle = titles.get(f.place).get(e.sessionId) ?? null;
    yield batch;
  }
}

// --- Couverture -------------------------------------------------------------

export async function coverage({ roots, settings, skipped = skippedBy(id) } = {}) {
  const places = await resolveRoots(roots);
  const closed = new Set();
  const list = await listRollouts(places, closed), missing = gaps(skipped, closed);
  const live = list.filter((f) => !f.archived).length;
  const archived = list.length - live;
  const count = (db, sql) => places.reduce((s, p) => s + (query(join(p.codex, db), sql)[0]?.n ?? 0), 0);
  const reviews = count('state_5.sqlite', `SELECT COUNT(*) n FROM threads WHERE source LIKE '%"guardian"%'`);
  const chats = count('sqlite/codex.db', `SELECT COUNT(*) n FROM local_thread_catalog WHERE source_kind='chatgpt'`);
  const item = (key, label, status, detail, action = null) => ({ id: key, label, provider: 'openai', status, detail, action });
  const asked = settings && await quotaLine(roots, settings);
  return [
    live
      ? item('codex-sessions', 'Codex sur ce Mac', 'measured', `${plural(live, 'journal', 'journaux')} : app Codex, ChatGPT Work en local, terminal et sous-agents.${missing}`)
      : item('codex-sessions', 'Codex sur ce Mac', 'uncovered', `Aucun journal trouvé dans ~/.codex/sessions.${missing}`),
    ...(archived ? [item('codex-archived', 'Sessions Codex archivées', 'measured', `${plural(archived, 'journal archivé', 'journaux archivés')}, comptés comme les autres.`)] : []),
    ...(reviews ? [item('codex-reviews', 'Revues automatiques Codex', 'measured',
      `${plural(reviews, 'revue lancée', 'revues lancées')} par Codex pour valider ses propres actions. Codex ne nomme pas toujours le vrai modèle : il écrit « codex-auto-review ».`)] : []),
    ...(asked ? [asked] : []),
    item('codex-cloud', 'Codex cloud', 'uncovered', 'Les tâches exécutées chez OpenAI ne laissent aucun décompte de tokens sur ce Mac.',
      { label: 'Ouvrir la page d’usage', url: 'https://chatgpt.com/codex/settings/usage' }),
    item('chatgpt', 'Conversations ChatGPT', 'uncovered',
      `${chats ? `L’app liste ${plural(chats, 'conversation', 'conversations')}, titres et dates, sans tokens.` : 'Aucun décompte de tokens sur ce Mac.'} L’export officiel permet une estimation.`,
      { label: 'Importer un export ChatGPT', kind: 'import' }),
    item('chatgpt-media', 'Images, voix et dictée', 'uncovered', 'Aucun décompte local pour la génération d’images, la voix et la dictée.'),
  ];
}

const WHO = 'C’est lui qui interroge OpenAI avec ta connexion : rien de tes conversations ne part, et Maxxed ne voit aucun jeton.';
async function quotaLine(roots, settings) {
  const known = (await logged(roots)).length > 0, command = findCodex(roots?.home);
  if (settings.quotaChatgpt) await patient(limits({ roots, settings }));
  return consent({ id: 'chatgpt-quota', label: 'Quota ChatGPT', provider: 'openai', key: 'quotaChatgpt', settings, command, known, last: quota.last,
    from: 'Codex l’écrit dans ses journaux à chaque réponse.',
    offer: `Maxxed peut le demander à Codex toutes les 30 minutes. ${WHO}`, given: `Demandé à Codex toutes les 30 minutes au plus. ${WHO}` });
}

/** Quotas en cours : le relevé demandé à Codex, si la personne l'a accepté, ou celui de ses journaux, s'il est plus récent. */
export async function limits({ roots, settings } = {}) {
  return newest(quota, settings?.quotaChatgpt ? findCodex(roots?.home) : null, settings?.quotaChatgpt, await logged(roots), 'openai');
}
/** Le dernier relevé que Codex écrit dans ses journaux. used : pourcentage déjà utilisé. */
async function logged(roots) {
  const files = (await listRollouts(await resolveRoots(roots))).filter((f) => f.path.endsWith('.jsonl')).sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, 6);
  let last = null;
  for (const f of files) {
    if (last && f.mtimeMs < last.at) break;
    const hit = await lastLimits(f).catch(() => null);
    if (hit && !(last?.at >= hit.at)) last = hit;
  }
  if (!last) return [];
  return windows(last);
}
const windows = ({ at, limits }) => [limits.primary, limits.secondary].filter((w) => Number.isFinite(w?.used_percent) && w.window_minutes > 0)
  .map((w) => ({ provider: 'openai', minutes: w.window_minutes, used: w.used_percent, resetsAt: w.resets_at ? w.resets_at * 1000 : null, at }));

const MONTH = 35 * 864e5, TAIL = 1 << 20;
/** La fin d'un journal, compressé ou non. */
async function tailOf(f) {
  if (!f.path.endsWith('.zst')) {
    const size = Math.min(TAIL, f.size), fh = await open(f.path);
    try { const { buffer, bytesRead } = await fh.read(Buffer.alloc(size), 0, size, f.size - size); return buffer.toString('utf8', 0, bytesRead); } finally { await fh.close(); }
  }
  let was = Buffer.alloc(0), now = was;
  for await (const c of chunks(f.path, 0, () => {})) { was = now; now = c; }
  return Buffer.concat([was, now]).toString('utf8');
}
/** Les relevés du dernier mois, pour le conseil d'abonnement : ceux de la fin de chaque journal touché depuis `since`, tant qu'ils parlent de la même formule. */
export async function history({ roots, since = 0 } = {}) {
  const from = Math.max(since - 6e4, Date.now() - MONTH), found = [];
  for (const f of (await listRollouts(await resolveRoots(roots))).filter((x) => x.mtimeMs > from)) {
    for (const l of (await tailOf(f).catch(() => '')).split('\n')) {
      if (!l.includes('"rate_limits":{')) continue;
      try { const d = JSON.parse(l), limits = d.payload?.rate_limits, at = Date.parse(d.timestamp); if (limits && (limits.limit_id ?? 'codex') === 'codex' && at > from) found.push({ at, limits }); } catch { /* ligne coupée */ }
    }
  }
  const last = found.reduce((a, x) => (a && a.at >= x.at ? a : x), null);
  return found.filter((x) => x.limits.plan_type === last.limits.plan_type).flatMap(windows);
}

// Le relevé suit chaque réponse : la fin du journal suffit, relue plus loin si un gros message la remplit.
async function lastLimits(f) {
  for (const len of [1 << 19, 1 << 23]) {
    const size = Math.min(len, f.size), fh = await open(f.path);
    try {
      const { buffer, bytesRead } = await fh.read(Buffer.alloc(size), 0, size, f.size - size);
      const lines = buffer.toString('utf8', 0, bytesRead).split('\n');
      for (let i = lines.length - 1; i > 0 || (i === 0 && size === f.size); i--) {
        if (!lines[i].includes('"rate_limits":{')) continue;
        try {
          const d = JSON.parse(lines[i]), limits = d.payload?.rate_limits;
          // Certains modèles ont leur propre quota : seul celui de l'abonnement compte ici.
          if (limits && (limits.limit_id ?? 'codex') === 'codex') return { at: Date.parse(d.timestamp), limits };
        } catch { /* ligne coupée */ }
      }
    } finally { await fh.close(); }
    if (size === f.size) break;
  }
  return null;
}
