// Lecteur des journaux Claude Code (~/.claude/projects/**/*.jsonl). Voir docs/COUVERTURE-CLAUDE.md.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';
import { claudeApp, slashed } from '../poste.js';
import { wslHomes, wslPlace } from '../wsl.js';
import { cachedUsage } from './claude-quota.js';
import { findClaude, quota } from './claude-usage.js';
import { consent, newest, patient } from './commande.js';
import { completeLines, gaps, lastUse, listFiles, modelOf, MOST, plural, skippedBy, tailHash } from './commun.js';

export const id = 'claude-code';
export const agent = { label: 'Claude Code', provider: 'anthropic', url: 'https://claude.com/product/claude-code' };

const HOME = homedir();
const RECENT = 64; // réponses gardées en mémoire entre deux lectures, pour ne pas recompter leurs répétitions
const FORMAT = 2; // change quand un journal déjà lu doit l'être à nouveau : identifiants, fournisseur

// roots : { projects: [dossiers], app: dossier de Claude Desktop, home }, ou directement la liste des dossiers de journaux
async function resolveRoots(roots, who) {
  if (typeof roots === 'string') roots = [roots];
  if (Array.isArray(roots)) return { projects: roots, app: null, home: HOME };
  if (roots) return { projects: [roots.projects ?? []].flat(), app: roots.app ?? null, home: roots.home ?? HOME };
  const dirs = [process.env.CLAUDE_CONFIG_DIR, join(HOME, '.claude'), join(HOME, '.config/claude'), ...(await wslHomes(who)).flatMap((h) => [join(h, '.claude'), join(h, '.config/claude')])];
  return { projects: [...new Set(dirs.filter(Boolean).map((d) => join(d, 'projects')))], app: claudeApp(), home: HOME };
}

// ~/.config/claude est parfois un lien vers ~/.claude : seen évite de lire deux fois les mêmes journaux.
async function listJournals(dirs, closed) {
  const seen = new Set(), out = [];
  for (const dir of dirs) out.push(...await listFiles(dir, /\.jsonl$/, { closed, seen }));
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Présence de l'outil sur ce Mac, d'après ses journaux seulement : un dossier vide ne compte pas. */
export async function detect({ roots } = {}) {
  const mains = (await listJournals((await resolveRoots(roots)).projects)).filter((f) => !journalSession(f.path).sub);
  return { found: mains.length > 0, sessions: mains.length, lastUsed: lastUse(mains) };
}

// Sous-agents : <projet>/<session>/subagents/**/agent-*.jsonl
function journalSession(path) {
  const parts = path.split(sep);
  const i = parts.lastIndexOf('subagents');
  return i > 0 ? { sid: parts[i - 1], sub: true } : { sid: basename(path, '.jsonl'), sub: false };
}

// --- Projet -----------------------------------------------------------------

const CONTAINERS = ['', 'Documents', 'Desktop', 'Downloads', 'Documents/ChatGPT'];
const gitRoots = new Map();
const LONGEST = 4096; // aucun système n'a de chemin plus long, et les expressions ci-dessous y passeraient des secondes
// \\serveur\partage\… : y chercher un .git ferait contacter ce serveur par Windows, avec l'identité de la personne, sur la foi d'un journal.
const FAR = /^\/\/(?!wsl(?:\$|\.localhost)\/|[?.]\/[a-z]:\/)[^/]*\/[^/]*\/?/i; // « //?/C:/… » est un disque d'ici

function gitRoot(dir, home, mount) {
  const key = mount + dir;
  if (gitRoots.has(key)) return gitRoots.get(key);
  const up = dirname(dir);
  const found = dir === home || up === dir ? null : existsSync(join(key, '.git')) ? dir : gitRoot(up, home, mount);
  gitRoots.set(key, found);
  return found;
}

// weak : dossier fourre-tout (~/Documents…), à remplacer par le vrai projet dès que la session s'y déplace
// mount : où chercher ce chemin depuis Windows, s'il vient de WSL
export function projectOf(cwd, home = HOME, mount = '') {
  if (!cwd || typeof cwd !== 'string' || cwd.length > LONGEST) return { name: 'Sans projet', path: null, weak: true };
  home = slashed(home);
  const dir = slashed(cwd).replace(/\/\.claude\/worktrees\/.*$/, '');
  const scratch = dir.match(/^(.*\/scratch-workspaces\/.*?\/scratch-(\d{4}-\d\d-\d\d)-[^/]+)(?:\/([^/]+))?/);
  if (scratch) {
    return scratch[3]
      ? { name: scratch[3], path: `${scratch[1]}/${scratch[3]}`, weak: false }
      : { name: `Brouillon du ${scratch[2]}`, path: scratch[1], weak: true };
  }
  const containers = CONTAINERS.map((c) => (c ? `${home}/${c}` : home));
  if (containers.includes(dir)) return { name: dir === home ? 'Dossier personnel' : basename(dir), path: dir, weak: true };
  const far = !mount && FAR.exec(dir)?.[0];
  if (far) {
    const first = dir.slice(far.length).split('/')[0];
    return { name: first || basename(dir) || dir, path: far + first, weak: false };
  }
  const git = gitRoot(dir, home, mount);
  if (git) return { name: basename(git), path: git, weak: false };
  const base = containers.filter((c) => dir.startsWith(`${c}/`)).sort((a, b) => b.length - a.length)[0];
  const path = base ? `${base}/${dir.slice(base.length + 1).split('/')[0]}` : dir;
  return { name: basename(path) || dir, path, weak: false };
}

const surfaceOf = (entry) => {
  if (!entry || typeof entry !== 'string') return 'Claude Code';
  if (entry.startsWith('claude-desktop')) return 'Claude Desktop';
  if (entry === 'cli') return 'CLI';
  if (entry === 'claude-vscode') return 'VS Code';
  if (entry.startsWith('sdk')) return 'SDK';
  return entry;
};

// --- Tokens : vecteurs [input, cacheRead, write5m, write1h, output, reasoning, webSearches] ---

const n = (v) => (Number.isFinite(v) ? v : 0);
const tokens = (v) => (Number.isFinite(v) && Math.abs(v) < MOST ? v : 0);
const add = (a, b, k = 1) => a.map((v, i) => v + k * b[i]);
const ZERO = [0, 0, 0, 0, 0, 0, 0];
const bump = (map, model, v, k = 1) => { map[model] = add(Object.hasOwn(map, model) ? map[model] : ZERO, v, k); }; // un modèle peut s'appeler « constructor »

function usageVector(u) {
  const w = tokens(u.cache_creation_input_tokens);
  const w1h = tokens(u.cache_creation?.ephemeral_1h_input_tokens);
  // Sans détail 5 min/1 h (anciennes versions), l'écriture est comptée en 5 min, durée par défaut de l'API.
  const w5m = Math.max(tokens(u.cache_creation?.ephemeral_5m_input_tokens), w - w1h);
  return [tokens(u.input_tokens), tokens(u.cache_read_input_tokens), w5m, w1h, tokens(u.output_tokens),
    tokens(u.output_tokens_details?.thinking_tokens), tokens(u.server_tool_use?.web_search_requests)];
}

function costStateVector(m) {
  m ??= {};
  // Certaines versions du compteur ne séparent pas 5 min et 1 h : tout arrive en 5 min, hiddenUsage rééquilibre.
  const w1h = tokens(m.cacheCreationEphemeral1hInputTokens);
  return [tokens(m.inputTokens), tokens(m.cacheReadInputTokens), Math.max(0, tokens(m.cacheCreationInputTokens) - w1h), w1h,
    tokens(m.outputTokens), tokens(m.thinkingTokens), tokens(m.webSearchRequests)];
}

// Ce que l'abonnement ne paie pas, sur preuve écrite dans le journal. Dans le doute, l'appel reste à l'abonnement.
const otherRoute = (d) => (typeof d.provider === 'string' && d.provider !== 'anthropic') || /key/i.test(d.credential);
// Bedrock et Vertex signent leurs réponses et nomment les modèles à leur façon ; une passerelle sert aussi d'autres marques.
const otherModel = (model) => /anthropic[./]|@/.test(model) || !model.includes('claude');
const otherReply = (m) => /^msg_(bdrk|vrtx)_/.test(m.id) || otherModel(m.model);

const event = ({ apart, ...o }, v) => ({
  source: id, provider: apart ? 'autre' : 'anthropic', quality: 'measured', ...o,
  input: v[0], cacheRead: v[1], cacheWrite5m: v[2], cacheWrite1h: v[3], output: v[4], reasoning: v[5], webSearches: v[6],
});

// --- Lecture d'un journal ----------------------------------------------------

const WANTED = ['"type":"assistant"', '"type":"cost-state"', '"type":"api-request-route"', '"type":"custom-title"', '"type":"ai-title"'].map((s) => Buffer.from(s));

// route : celle de la session, pour ses sous-agents, dont le journal n'en dit rien
async function readJournal(f, old, { titles, home, mount, route }, onBytes) {
  const { sid, sub } = journalSession(f.path);
  let offset = old?.offset ?? 0;
  const carry = old ? structuredClone(old.carry) : null;
  const c = carry ?? { v: FORMAT, sid, sub, title: null, project: null, surface: null, lastTs: null, route: null, apart: false,
    ...(sub ? { calls: [] } : { logged: {}, recent: [], cs: [] }) };
  c.route ??= route ?? null;
  const recent = new Map((sub ? c.calls : c.recent).map((r) => [r[0], r]));
  const pending = new Map();
  let resolvedLate = false;

  for await (const { line, end } of completeLines(f.path, offset, f.size, onBytes)) {
    offset = end;
    if (!WANTED.some((w) => line.includes(w))) continue;
    let d;
    try { d = JSON.parse(line.toString('utf8')); } catch { continue; }
    if (d.type === 'custom-title') { c.title = d.customTitle || c.title; continue; }
    if (d.type === 'ai-title') { c.title ??= d.aiTitle || null; continue; }
    if (d.type === 'api-request-route') { c.route = otherRoute(d); continue; }
    // Un journal copié ou repris sous un autre nom garde l'identifiant de sa session : c'est lui qui compte.
    if (!sub && typeof d.sessionId === 'string') c.sid = d.sessionId;
    if (d.type === 'cost-state' && !sub && d.modelUsage) {
      // Compteur cumulé de la session, sans horodatage : on lui donne celui du dernier appel journalisé.
      const u = {};
      for (const [m, v] of Object.entries(d.modelUsage)) bump(u, modelOf(m.slice(0, 200).replace(/\[.*\]$/, '')), costStateVector(v));
      const cs = { sid: c.sid, ts: c.lastTs ?? n(d.startTime), apart: c.apart, u, g: { ...c.logged } };
      const last = c.cs.at(-1);
      if (cs.ts && JSON.stringify(last) !== JSON.stringify(cs)) c.cs.push(cs);
      continue;
    }
    const m = d.message;
    // <synthetic> : message d'erreur écrit par l'app, aucun appel au modèle
    if (d.type !== 'assistant' || !m?.usage || !m.id || !m.model || m.model === '<synthetic>') continue;
    const ts = Date.parse(d.timestamp);
    if (!Number.isFinite(ts)) continue;
    const v = usageVector(m.usage), model = modelOf(m.model);
    c.apart = Boolean(c.route) || otherReply(m);

    const here = projectOf(d.cwd, home, mount);
    if (!here.weak) {
      if (c.project?.weak && carry) resolvedLate = true; // des events déjà rendus portent encore le dossier fourre-tout
      c.project = here;
    } else c.project ??= here;
    c.surface = surfaceOf(d.entrypoint);
    c.lastTs = Math.max(c.lastTs ?? 0, ts);

    // Une réponse occupe une ligne par bloc de contenu, chacune avec le même usage : une seule compte.
    const seen = recent.get(m.id);
    if (seen && seen[3][4] > v[4]) continue;
    if (!sub) { if (seen) bump(c.logged, seen[2], seen[3], -1); bump(c.logged, model, v); }
    recent.set(m.id, [m.id, seen?.[1] ?? ts, model, v]);
    pending.set(m.id, event({
      id: `cc:${m.id}`, ts: seen?.[1] ?? ts, surface: c.surface, model, apart: c.apart,
      projectRef: c.project, sessionId: d.sessionId || sid,
      kind: sub || d.isSidechain || d.agentId ? 'subagent' : 'main', speed: m.usage.speed || 'standard',
    }, v));
  }

  if (sub) c.calls = [...recent.values()];
  else c.recent = [...recent.values()].slice(-RECENT);
  c.tail = await tailHash(f.path, offset);
  const events = [...pending.values()].map(({ projectRef, ...e }) => {
    const p = projectRef.weak ? c.project : projectRef;
    return { ...e, project: p.name, projectPath: p.path, sessionTitle: sub ? null : titles.get(c.sid) ?? c.title };
  });
  return { state: { path: f.path, size: f.size, mtimeMs: f.mtimeMs, offset, carry: c }, events, resolvedLate };
}

// --- Appels absents des journaux ----------------------------------------------

function splitWrites(u, logged) {
  if (u[3] || !logged?.[3]) return u;
  const w5m = Math.min(u[2], logged[2]);
  return u.with(2, w5m).with(3, u[2] - w5m);
}

// Titres, compaction, lecture de pages web… ne laissent pas de ligne « assistant », mais entrent dans le compteur
// cost-state de la session (sous-agents compris). L'écart entre ce compteur et les lignes journalisées donne leurs tokens.
export function hiddenUsage(main, subs) {
  const calls = new Map(subs.flatMap((s) => s.calls).map((k) => [k[0], k])); // un journal copié répète les siens
  const nth = {}; // rang du relevé dans sa session : le même dans toutes les copies du journal
  const out = [];
  let base = {}; // déjà journalisé avant une remise à zéro du compteur
  let given = {}; // écart déjà attribué, par modèle
  let prev = null;
  for (const [at, cs] of main.cs.entries()) {
    const sid = cs.sid ?? main.sid, index = nth[sid] = (nth[sid] ?? -1) + 1;
    const logged = { ...cs.g };
    for (const [, ts, model, v] of calls.values()) if (ts <= cs.ts) bump(logged, model, v);
    if (prev && Object.keys(prev.u).some((m) => (cs.u[m]?.[4] ?? 0) < prev.u[m][4])) { base = prev.logged; given = {}; }
    for (const [model, raw] of Object.entries(cs.u)) {
      const u = splitWrites(raw, logged[model]);
      const gap = add(add(u, logged[model] ?? ZERO, -1), base[model] ?? ZERO);
      const had = given[model] ?? ZERO;
      const v = gap.map((g, k) => Math.max(0, g - had[k]));
      if (!v.slice(0, 5).some(Boolean)) continue;
      given[model] = add(had, v);
      out.push({ sid, index, at, ts: cs.ts, model, apart: cs.apart || otherModel(model), v });
    }
    prev = { u: cs.u, logged };
  }
  return out;
}

async function appTitles(app) {
  const titles = new Map();
  if (!app) return titles;
  for (const s of await appSessions(app)) {
    if (s.cliSessionId && typeof s.title === 'string' && s.title && !/^Local session \(from a project\)$/i.test(s.title)) titles.set(s.cliSessionId, s.title);
  }
  return titles;
}

// Ces fichiers pèsent parfois plusieurs Mo et sont relus à chaque analyse : tant qu'un fichier n'a pas bougé, ses trois champs utiles suffisent.
const appFiles = new Map(); // fichier -> { key, session }
async function appSessions(app) {
  const list = await listFiles(join(app, 'claude-code-sessions'), /(^|\/)local_[^/]*\.json$/);
  const all = [];
  for (const { path, size, mtimeMs } of list) {
    const key = `${size}:${mtimeMs}`, hit = appFiles.get(path);
    if (hit?.key === key) { all.push(hit.session); continue; }
    const s = await readJson(path);
    const session = s?.cliSessionId ? { cliSessionId: s.cliSessionId, title: s.title, bridgeSessionIds: s.bridgeSessionIds } : null;
    if (s) appFiles.set(path, { key, session }); // illisible : en cours d'écriture, il sera relu
    all.push(session);
  }
  return all.filter(Boolean);
}

export async function* scan({ files = new Map(), roots, onProgress = () => {}, onSkip = () => {} } = {}) {
  const r = await resolveRoots(roots, id);
  gitRoots.clear();
  const journals = await listJournals(r.projects);
  const titles = await appTitles(r.app);
  // Effacé ou illisible, un journal reste connu par sa dernière lecture : sans ses appels, l'écart ci-dessous les recompterait.
  const states = new Map([...files].filter(([, s]) => s.carry));
  const routes = new Map();
  const learn = ({ carry: c }) => { if (!c.sub) routes.set(c.sid, c.route); };
  const todo = [];
  let total = 0;
  for (const f of journals) {
    const old = files.get(f.path);
    const known = old?.carry?.v === FORMAT;
    if (known) learn(old);
    if (known && old.size === f.size && old.mtimeMs === f.mtimeMs) continue;
    const resume = known && f.size >= old.offset && await tailHash(f.path, old.offset).catch(() => null) === old.carry.tail;
    todo.push({ f, old: resume ? old : null, reset: !!old && !resume });
    total += f.size - (resume ? old.offset : 0);
  }
  let done = 0;
  onProgress({ done, total });
  const onBytes = (b) => { done += b; onProgress({ done: Math.min(done, total), total }); };

  // Les sessions avant leurs sous-agents, qui en tiennent leur route.
  for (const { f, old, reset } of todo.sort((a, b) => journalSession(a.f.path).sub - journalSession(b.f.path).sub)) {
    const { sid, sub } = journalSession(f.path);
    const context = { titles, home: r.home, ...wslPlace(f.path), route: sub ? routes.get(sid) : null };
    let out, wipe = reset;
    try {
      out = await readJournal(f, old, context, onBytes);
      if (out.resolvedLate) { out = await readJournal(f, null, context, () => {}); wipe = true; }
    } catch (e) {
      if (e.code !== 'ENOENT') onSkip(); // illisible ou anormal : réessayé au prochain passage, sans arrêter les autres
      continue;
    }
    states.set(f.path, out.state);
    learn(out.state);
    yield { file: out.state, reset: wipe, events: out.events };
  }

  const subsOf = Map.groupBy([...states.values()].filter((s) => s.carry.sub && Array.isArray(s.carry.calls)), (s) => s.carry.sid);
  for (const s of states.values()) {
    const c = s.carry;
    if (c.v !== FORMAT || c.sub || !c.cs.length) continue; // un journal effacé avant un changement de format n'a pas forcément ces champs
    const subs = [...new Set(c.cs.map((x) => x.sid ?? c.sid))].flatMap((sid) => subsOf.get(sid) ?? []).map((x) => x.carry);
    // Ce relevé vit dans carry : une analyse interrompue avant cette étape la refera au prochain passage.
    const last = c.hidden, calls = subs.reduce((k, x) => k + x.calls.length, 0);
    if (last?.cs === c.cs.length && last.calls === calls) continue;
    const weigh = (list) => list.reduce((k, h) => k + h.v.slice(0, 5).reduce((a, b) => a + b), 0);
    let found = hiddenUsage(c, subs), state = s, again = null;
    if (last && weigh(found.filter((h) => h.at < last.cs)) < last.sum) {
      // Un sous-agent lu après coup : ses appels étaient comptés dans l'écart, qui repart de zéro.
      again = await readJournal(s, null, { titles, home: r.home, ...wslPlace(s.path) }, () => {}).catch(() => null);
      if (!again) continue;
      state = again.state;
      found = hiddenUsage(state.carry, subs);
    }
    const project = c.project ?? projectOf(null);
    const events = found.map((h) => event({
      id: `cc-hidden:${h.sid}:${h.model}:${h.index}`, ts: h.ts, surface: c.surface ?? 'Claude Code', model: h.model, apart: h.apart,
      project: project.name, projectPath: project.path, sessionId: h.sid, sessionTitle: titles.get(h.sid) ?? c.title,
      kind: 'main', speed: 'standard',
    }, h.v));
    const hidden = { cs: state.carry.cs.length, calls, sum: weigh(found) };
    yield { file: { ...state, carry: { ...state.carry, hidden } }, reset: Boolean(again), events: [...again?.events ?? [], ...events] };
  }
  onProgress({ done: total, total });
}

// --- Couverture ----------------------------------------------------------------

const callTimes = new Map(); // journal -> { key, size, read, times } : un journal qui a grandi n'est relu qu'à partir de la fin connue

async function timesOf(f) {
  const key = `${f.size}:${f.mtimeMs}`;
  const hit = callTimes.get(f.path);
  if (hit?.key === key) return hit.times;
  const more = hit && f.size > hit.size, times = more ? hit.times : [];
  let read = more ? hit.read : 0;
  for await (const { line, end } of completeLines(f.path, read, f.size, () => {})) {
    read = end;
    if (!line.includes(WANTED[0])) continue;
    try {
      const d = JSON.parse(line.toString('utf8'));
      if (d.type === 'assistant' && d.message?.model !== '<synthetic>') times.push(Date.parse(d.timestamp));
    } catch { /* ligne illisible */ }
  }
  callTimes.set(f.path, { key, size: f.size, read, times });
  return times;
}

// Hausse du quota hebdomadaire du compte pendant des intervalles sans aucun appel local : usage certain hors de ces journaux.
// Aucune conversion en tokens : la formule du quota n'est pas publiée, et le pourcentage plafonne à 100.
export function planSignal(samples, times) {
  const sorted = Float64Array.from(times).sort();
  const none = (a, b) => {
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < a) lo = mid + 1; else hi = mid; }
    return lo === sorted.length || sorted[lo] > b;
  };
  let rise = 0, outside = 0, from = null, to = null;
  for (const list of Map.groupBy(samples, (s) => s.org).values()) {
    const seq = list.filter((s) => Number.isFinite(s.u?.sd)).sort((a, b) => a.t - b.t);
    for (let i = 1; i < seq.length; i++) {
      const [a, b] = [seq[i - 1], seq[i]];
      // Après une remise à zéro, seule la valeur atteinte depuis est certaine.
      const d = b.u.sd < a.u.sd ? b.u.sd : b.u.sd - a.u.sd;
      from = Math.min(from ?? a.t, a.t);
      to = Math.max(to ?? b.t, b.t);
      rise += d;
      if (d > 0 && none(a.t, b.t)) outside += d;
    }
  }
  return { rise, outside, share: rise ? outside / rise : 0, from, to };
}

const readJson = (p) => readFile(p, 'utf8').then(JSON.parse).catch(() => null);
const listOf = (v) => (Array.isArray(v) ? v : []);
/** Les relevés d'usage que l'app Claude garde. */
const samplesOf = async (app) => (app ? listOf((await readJson(join(app, 'plan-usage-history.json')))?.samples).filter((s) => Number.isFinite(s?.t)) : []);
const day = (t) => new Date(t).toLocaleDateString('fr-CH', { day: 'numeric', month: 'long' });

export async function coverage({ roots, settings, skipped = skippedBy(id) } = {}) {
  const { projects, app } = await resolveRoots(roots);
  const closed = new Set();
  const journals = await listJournals(projects, closed);
  const mains = journals.filter((f) => !journalSession(f.path).sub);
  const subs = journals.length - mains.length;
  const sids = new Set(mains.map((f) => journalSession(f.path).sid));
  const known = app ? await appSessions(app) : [];
  const missing = known.filter((s) => !sids.has(s.cliSessionId)).length;

  const item = (o) => ({ provider: 'anthropic', action: null, ...o });
  const items = [
    item({ id: 'claude-code-local', label: 'Claude Code sur ce Mac', status: mains.length ? 'measured' : 'uncovered',
      detail: (mains.length
        ? `${plural(mains.length, 'session lue', 'sessions lues')} dans les journaux locaux${known.length ? missing ? `, ${missing} connues de Claude Desktop sans journal` : ', aucune session connue de Claude Desktop ne manque' : ''}.`
        : 'Aucun journal Claude Code trouvé.') + gaps(skipped, closed) }),
    item({ id: 'claude-code-subagents', label: 'Sous-agents Claude Code', status: subs ? 'measured' : 'uncovered',
      detail: subs ? `${plural(subs, 'journal de sous-agent, rattaché à sa session', 'journaux de sous-agents, rattachés à leur session')}.` : 'Aucun journal de sous-agent trouvé.' }),
  ];

  const spaces = [];
  if (app) {
    for (const f of await listFiles(join(app, 'local-agent-mode-sessions'), /(^|\/)remote-session-spaces\.json$/)) spaces.push(...listOf((await readJson(f.path))?.entries));
  }
  const bare = (s) => (typeof s === 'string' ? s : '').replace(/^(cse|session)_/, '');
  const bridged = new Set(known.flatMap((s) => listOf(s.bridgeSessionIds)).map(bare));
  const remote = new Set(spaces.map((s) => bare(s?.sessionId)).filter((s) => !bridged.has(s))).size;
  const samples = await samplesOf(app);
  let signal = null;
  if (samples.length > 1) {
    const first = samples.reduce((a, s) => Math.min(a, s.t), Infinity);
    const times = [];
    for (const f of journals) if (f.mtimeMs >= first) times.push(...await timesOf(f).catch(() => []));
    signal = planSignal(samples, times);
  }
  const parts = ['Leurs tokens ne sont pas enregistrés sur ce Mac.'];
  if (remote) parts.push(remote > 1 ? `${remote} sessions distantes repérées.` : '1 session distante repérée.');
  if (signal?.outside) {
    parts.push(`Du ${day(signal.from)} au ${day(signal.to)}, au moins ${Math.floor(signal.share * 100)} % de la hausse relevée du quota hebdomadaire a eu lieu sans aucun appel Claude Code local (cloud, claude.ai ou autre appareil).`);
  }
  const asked = settings && await quotaLine(roots, settings);
  if (asked) items.push(asked);
  items.push(
    item({ id: 'claude-code-cloud', label: 'Projets et sessions Claude Code dans le cloud', status: 'uncovered', detail: parts.join(' '),
      action: { label: 'Voir les tokens par fil : réglages du projet, Usage', url: 'https://claude.ai/code' }, signal }),
    item({ id: 'claude-ai', label: 'Conversations claude.ai', status: 'uncovered',
      detail: 'Absentes de ce Mac. L’export officiel permet une estimation à partir du texte.',
      action: { label: 'Importer un export claude.ai', kind: 'import' } }),
  );
  return items;
}

const WHO = 'C’est elle qui interroge Anthropic avec ta connexion : rien de tes conversations ne part, et Maxxed ne voit aucun jeton.';
async function quotaLine(roots, settings) {
  const known = (await kept(roots)).length > 0, command = findClaude(roots?.home);
  if (settings.quotaClaude) await patient(limits({ roots, settings }));
  return consent({ id: 'claude-quota', label: 'Quota Claude', provider: 'anthropic', key: 'quotaClaude', settings, command, known, last: quota.last,
    from: 'L’app Claude le donne tant qu’elle est ouverte.',
    offer: `Maxxed peut le demander à la commande « claude » toutes les 30 minutes. ${WHO}`, given: `Demandé à la commande « claude » quand l’app Claude n’a rien donné depuis 30 minutes. ${WHO} Lecture nouvelle : compare-la avec /usage.` });
}
/** Quota en cours : ce que l'app Claude garde, ou le relevé demandé à Claude Code, si la personne l'a accepté et s'il est plus récent. */
export async function limits({ roots, settings } = {}) {
  return newest(quota, settings?.quotaClaude ? findClaude(roots?.home) : null, settings?.quotaClaude, await kept(roots), 'anthropic');
}

/** Les relevés du dernier mois que l'app Claude garde, pour le conseil d'abonnement : ceux du dernier compte utilisé, sans remise à zéro. */
export async function history({ roots, since = 0 } = {}) {
  const { app } = await resolveRoots(roots), all = await samplesOf(app);
  const last = all.reduce((a, s) => (a && a.t >= s.t ? a : s), null);
  return all.filter((s) => s.org === last.org && s.t > since - 36e5).flatMap((s) => [['fh', 300], ['sd', 10080]].filter(([k]) => Number.isFinite(s.u?.[k])).map(([k, minutes]) => ({ provider: 'anthropic', minutes, used: s.u[k], resetsAt: null, at: s.t })));
}

/** Quota en cours de tout le compte, cloud compris : le plus récent entre la réponse d'usage gardée par l'app Claude, qui donne
 *  la remise à zéro, et son historique, qui n'a que des pourcentages. */
async function kept(roots) {
  const { app } = await resolveRoots(roots);
  if (!app) return [];
  const [cache, history] = await Promise.all([cachedUsage(app), samplesOf(app)]);
  const last = history.reduce((a, s) => (a && a.t >= s.t ? a : s), null);
  const row = (at) => (w) => ({ provider: 'anthropic', ...w, at });
  // Les deux sont écrits à la suite de la même réponse : à une minute près, la réponse complète l'emporte.
  if (cache && !(last?.t > cache.at + 60_000)) return cache.windows.map(row(cache.at));
  if (!last) return []; // Mac sans app Claude
  return [['fh', 300], ['sd', 10080]].filter(([k]) => Number.isFinite(last.u?.[k])).map(([k, minutes]) => {
    const same = cache && cache.org === last.org && cache.windows.find((w) => w.minutes === minutes && !w.model);
    return { minutes, used: last.u[k], resetsAt: same && same.resetsAt > last.t && last.u[k] >= same.used ? same.resetsAt : null };
  }).map(row(last.t));
}
