// Maxxed sur des données inventées : un faux dossier personnel, trois mois de journaux, puis le vrai service dessus.
//   node outils/demo.mjs [dossier] [--port 4755] [--neuf | --vide] [--promethee] [--longues] [--graine mot] [--jours 92] [--fin 2026-12-27T17:40] [--fichiers]
// --neuf : premier lancement (journaux trouvés, rien de réglé). --vide : aucun agent. --promethee : relié à un faux Promethee.
// --longues : des fils au contexte très long, repris après de longues pauses. Pour voir « Où partent tes tokens ».
// --fichiers : écrit les journaux sans lancer le service.
// Même graine et même fin, même usage.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { zstdCompressSync } from 'node:zlib';

const { values: opt, positionals } = parseArgs({ allowPositionals: true, options: {
  port: { type: 'string', default: '4755' }, graine: { type: 'string', default: 'lumen' }, jours: { type: 'string', default: '92' },
  fin: { type: 'string' }, neuf: { type: 'boolean' }, vide: { type: 'boolean' }, promethee: { type: 'boolean' }, longues: { type: 'boolean' }, fichiers: { type: 'boolean' },
} });
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const WINDOWS = process.platform === 'win32';
const root = resolve(positionals[0] ?? join(tmpdir(), 'maxxed-demo')), mark = join(root, '.maxxed-demo');
const home = join(root, 'maison'), end = opt.fin ? Date.parse(opt.fin) : Math.floor(Date.now() / MIN) * MIN;
if (!Number.isFinite(end)) throw new Error('--fin attend une date comme 2026-12-27T17:40.');

// Le dossier est refait à chaque fois : seulement s'il est vide ou déjà à la démo.
if (existsSync(root) && readdirSync(root).length && !existsSync(mark)) throw new Error(`${root} contient autre chose que la démo : choisis un autre dossier.`);
rmSync(root, { recursive: true, force: true });
mkdirSync(home, { recursive: true });
writeFileSync(mark, '');

// --- Hasard ------------------------------------------------------------------

function dice(name) {
  let a = createHash('sha1').update(`${opt.graine}/${name}`).digest().readUInt32LE(0);
  const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  const d = {
    next, chance: (p) => next() < p,
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),
    exp: (mean) => -Math.log(1 - next()) * mean,
    log: (spread) => Math.exp(spread * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next())),
    pick: (list) => { let x = next() * list.reduce((s, [, w]) => s + w, 0); return list.find(([, w]) => (x -= w) < 0)?.[0] ?? list[0][0]; },
    hex: (n) => Array.from({ length: n }, () => Math.floor(next() * 16).toString(16)).join(''),
    uuid: () => { const h = d.hex(30); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(12, 15)}-8${h.slice(15, 18)}-${h.slice(18, 30)}`; },
    uuid7: (ms) => { const t = Math.round(ms).toString(16).padStart(12, '0'), h = d.hex(18); return `${t.slice(0, 8)}-${t.slice(8)}-7${h.slice(0, 3)}-8${h.slice(3, 6)}-${h.slice(6)}`; },
  };
  return d;
}

// --- Ce que fait une personne inventée ------------------------------------------

const PROJECTS = [['boussole', 30], ['atelier-lumen', 24], ['meteo-marine', 18], ['petit-potager', 12], ['radio-nuit', 9], ['carnet-de-bord', 7]];
const TITLES = {
  boussole: ['Corriger la dérive du cap', 'Refaire l’écran de calibration', 'Tests du capteur magnétique', 'Mode nuit de la carte', 'Partager un itinéraire', 'Réduire la consommation du GPS', 'Traduire l’app en italien'],
  'atelier-lumen': ['Page d’accueil de l’atelier', 'Calendrier des stages', 'Formulaire d’inscription', 'Images plus légères', 'Galerie des travaux', 'Accessibilité au clavier', 'Rappels par e-mail'],
  'meteo-marine': ['Lire les bulletins côtiers', 'Graphique de la houle', 'Alerte coup de vent', 'Cache des prévisions', 'Horaires des marées', 'Comparer deux modèles de vent'],
  'petit-potager': ['Calendrier des semis', 'Suivi de l’arrosage', 'Import des graines', 'Fiche d’une plante', 'Notifications du matin'],
  'radio-nuit': ['Lecteur audio en arrière-plan', 'Grille des programmes', 'Reprendre une émission', 'Transcrire un épisode'],
  'carnet-de-bord': ['Modèle de note', 'Recherche plein texte', 'Export en PDF', 'Synchroniser deux ordinateurs'],
};
const HOURS = [[8, 3], [9, 9], [10, 12], [11, 10], [12, 3], [13, 5], [14, 11], [15, 12], [16, 11], [17, 8], [18, 4], [20, 3], [21, 6], [22, 4], [23, 2]];

/** Les séances d'un agent : début, projet, titre, nombre d'appels. La dernière est en cours. */
function sittings(agent, perDay) {
  const out = [], last = new Date(end);
  for (let i = Number(opt.jours) - 1; i >= 0; i--) {
    const day = new Date(last.getFullYear(), last.getMonth(), last.getDate() - i), key = `${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`;
    const d = dice(`${agent}/${key}`), mood = dice(`humeur/${key}`), week = dice(`semaine/${Math.floor((day.getTime() / DAY + 3) / 7)}`);
    const weekend = i && [0, 6].includes(day.getDay());
    if (i && mood.chance(weekend ? 0.4 : 0.04)) continue; // aujourd'hui n'est jamais vide
    const habit = 1.25 - 0.6 * (i / opt.jours); // l'usage prend de l'ampleur au fil des semaines
    const count = Math.round(perDay * habit * (weekend ? 0.45 : 1) * mood.log(0.4) * (0.75 + 0.5 * week.next()));
    for (let k = 0; k < count; k++) {
      const project = d.pick(PROJECTS), start = new Date(day).setHours(d.pick(HOURS), d.int(0, 59), d.int(0, 59));
      out.push({ d, start, project, title: d.pick(TITLES[project].map((t) => [t, 1])), calls: Math.round(16 + d.exp(70)) });
    }
  }
  const d = dice(`${agent}/en-cours`), project = PROJECTS[0][0];
  out.push({ d, start: end - 38 * MIN, project, title: d.pick(TITLES[project].map((t) => [t, 1])), calls: 200, until: end - MIN });
  return out.filter((s) => s.start < end).map((s) => ({ ...s, cwd: join(home, 'Documents', s.project) }));
}

/** Les appels d'une séance : le contexte grossit, puis se compacte. [ts, déjà en cache, ajouté, sortie, dont réflexion] */
function calls({ d, start, calls: n, until = end - MIN }, { base, limit, pace, write }) {
  const out = [], rest = opt.longues && dice(`pauses/${start}`); // un hasard à part : sans l'option, rien ne change
  if (rest) limit *= 2;
  let ts = start, context = 0;
  for (let i = 0; i < n; i++) {
    const back = rest && context > 6e4 && rest.chance(0.012);
    ts += 4000 + d.exp(pace) + (back ? rest.int(80, 500) * MIN : 0);
    if (ts > until) break;
    const added = context ? Math.round(300 + d.exp(5200)) : base + d.int(0, 9000), output = Math.round(60 + d.exp(write));
    const held = back ? Math.round(base * 0.6) : context; // après une longue pause, seul le début est encore en cache
    out.push([Math.round(ts), held, added + context - held, output, Math.round(output * d.next() * 0.5)]);
    context = context + added > limit ? base : context + added + output;
  }
  return out;
}

const iso = (ts) => new Date(ts).toISOString();
const quota = { anthropic: [], openai: [] }; // [ts, poids] de chaque appel : les quotas suivent l'usage
function save(path, lines, ts) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l)) + '\n').join(''));
  utimesSync(path, ts / 1000, ts / 1000);
}

/** Remplissage d'une fenêtre à l'instant `at`, en %, pour un plafond jamais tout à fait atteint. `left` : temps avant la remise à zéro. */
function meter(uses, minutes, left) {
  const size = minutes * MIN, shift = (end + left) % size, slot = (ts) => Math.floor((ts - shift) / size);
  const sums = new Map();
  for (const [ts, w] of uses) sums.set(slot(ts), (sums.get(slot(ts)) ?? 0) + w);
  const cap = Math.max(...sums.values(), 1) / 0.93;
  return (at) => ({ used: Math.round(uses.reduce((s, [ts, w]) => (ts <= at && slot(ts) === slot(at) ? s + w : s), 0) / cap * 100), resetsAt: (slot(at) + 1) * size + shift });
}

// --- Claude Code : ~/.claude/projects/<dossier>/<session>.jsonl ------------------

function claude() {
  for (const s of sittings('claude', 5.6)) {
    const { d } = s, sid = d.uuid(), dir = join(home, '.claude/projects', s.cwd.replace(/[^a-zA-Z0-9]/g, '-'));
    const entrypoint = d.pick([['claude-desktop', 6], ['cli', 3], ['claude-vscode', 1]]);
    const main = d.pick([['claude-opus-5-5', 8], ['claude-sonnet-5-5', 3]]);
    const write = (path, model, session, shape, extra = {}) => {
      const rows = calls(session, shape), lines = [];
      if (!extra.agentId) lines.push({ type: 'ai-title', aiTitle: s.title, sessionId: sid });
      for (const [ts, cached, added, output, thinking] of rows) {
        quota.anthropic.push([ts, cached * 0.05 + added * 2 + output * 5]);
        lines.push({ type: 'assistant', timestamp: iso(ts), sessionId: sid, cwd: s.cwd, version: '2.1.0', entrypoint, ...extra, requestId: `req_${d.hex(20)}`,
          message: { id: `msg_${d.hex(24)}`, type: 'message', role: 'assistant', model, usage: {
            input_tokens: d.int(2, 12), cache_read_input_tokens: cached, cache_creation_input_tokens: added,
            cache_creation: { ephemeral_5m_input_tokens: extra.agentId ? added : 0, ephemeral_1h_input_tokens: extra.agentId ? 0 : added },
            output_tokens: output, output_tokens_details: { thinking_tokens: thinking },
            server_tool_use: { web_search_requests: d.chance(0.03) ? 1 : 0 }, speed: 'standard' } } });
      }
      if (rows.length) save(path, lines, rows.at(-1)[0]);
    };
    write(join(dir, `${sid}.jsonl`), main, s, { base: 21000, limit: 175000, pace: 34000, write: 1300 });
    if (!d.chance(0.35)) continue;
    for (let i = d.int(1, 3); i > 0; i--) {
      const agentId = d.hex(17), sub = { d, start: s.start + d.int(3, 25) * MIN, calls: d.int(6, 30) };
      write(join(dir, sid, 'subagents', `agent-${agentId}.jsonl`), d.pick([['claude-haiku-5-5', 3], ['claude-sonnet-5-5', 2]]), sub,
        { base: 12000, limit: 90000, pace: 12000, write: 600 }, { agentId, isSidechain: true });
    }
  }
  claudeQuota();
}

// L'app Claude garde l'historique de son quota et, dans son cache web, la dernière réponse complète.
function claudeQuota() {
  const app = join(home, WINDOWS ? 'AppData/Roaming' : 'Library/Application Support', 'Claude'), org = '00000000-0000-4000-8000-000000000000', at = end - 2 * MIN;
  const [short, week] = [meter(quota.anthropic, 300, 2.4 * HOUR), meter(quota.anthropic, 10080, 2.6 * DAY)];
  const samples = [];
  for (let t = end - 36 * DAY; t <= at; t += t < end - 9 * DAY ? 4 * HOUR : 30 * MIN) samples.push({ t, org, u: { fh: short(t).used, sd: week(t).used } });
  save(join(app, 'plan-usage-history.json'), [{ samples }], at);
  const key = `1/0/https://claude.ai/api/organizations/${org}/usage`;
  const window = (m) => ({ utilization: m.used, resets_at: iso(m.resetsAt) });
  const body = zstdCompressSync(JSON.stringify({ five_hour: window(short(at)), seven_day: window(week(at)) }));
  const head = Buffer.alloc(24);
  head.writeBigUInt64LE(0xfcfb6d1ba7725c30n, 0); head.writeUInt32LE(5, 8); head.writeUInt32LE(key.length, 12);
  const path = join(app, 'Cache/Cache_Data/0000000000000000_0');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.concat([head, Buffer.from(key), body, Buffer.from(`\0date:${new Date(at).toUTCString()}\0`)]));
}

// --- Codex : ~/.codex/sessions/AAAA/MM/JJ/rollout-*.jsonl -----------------------

function codex() {
  const usage = (v) => ({ input_tokens: v[0], cached_input_tokens: v[1], cache_write_input_tokens: v[2], output_tokens: v[3], reasoning_output_tokens: v[4], total_tokens: v[0] + v[3] });
  const plan = sittings('codex', 3).map((s) => ({ ...s, rows: calls(s, { base: 16000, limit: 215000, pace: 30000, write: 1400 }) })).filter((s) => s.rows.length);
  for (const s of plan) for (const [ts, cached, added, output] of s.rows) quota.openai.push([ts, cached * 0.05 + added * 1.2 + output * 5]);
  const [short, week] = [meter(quota.openai, 300, 3.7 * HOUR), meter(quota.openai, 10080, 4.3 * DAY)], index = [];
  const limit = (m, minutes) => ({ used_percent: m.used, window_minutes: minutes, resets_at: Math.floor(m.resetsAt / 1000) });
  for (const s of plan) {
    const { d } = s, sid = d.uuid7(s.start), turn = d.uuid7(s.start + 1500), model = d.pick([['gpt-6.1-sol', 7], ['gpt-6-luna', 2], ['gpt-6-astra', 1]]);
    const lines = [], add = (ts, type, payload) => lines.push({ timestamp: iso(ts), ordinal: lines.length, type, payload });
    add(s.start, 'session_meta', { id: sid, session_id: sid, timestamp: iso(s.start), cwd: s.cwd, originator: d.pick([['Codex Desktop', 7], ['codex-tui', 3]]), source: 'vscode' });
    add(s.start + 1500, 'turn_context', { turn_id: turn, model, cwd: s.cwd });
    let total = [0, 0, 0, 0, 0], last;
    for (const [ts, cached, added, output, thinking] of s.rows) {
      last = [cached + added, cached, Math.round(added * 0.6), output, thinking];
      total = total.map((x, i) => x + last[i]);
      add(ts, 'token_usage_record', { response_id: `resp_${d.hex(24)}`, turn_id: turn, usage: usage(last) });
    }
    const at = s.rows.at(-1)[0];
    add(at, 'event_msg', { type: 'token_count', info: { total_token_usage: usage(total), last_token_usage: usage(last) },
      rate_limits: { limit_id: 'codex', primary: limit(short(at), 300), secondary: limit(week(at), 10080) } });
    const [day, time] = [iso(s.start).slice(0, 10), iso(s.start).slice(0, 19).replaceAll(':', '-')];
    save(join(home, '.codex/sessions', ...day.split('-'), `rollout-${time}-${sid}.jsonl`), lines, at);
    index.push({ id: sid, thread_name: s.title, updated_at: iso(at) });
  }
  save(join(home, '.codex/session_index.jsonl'), index, end);
}

// --- Gemini CLI : ~/.gemini/tmp/<projet>/chats/session-*.jsonl -------------------

function gemini() {
  for (const s of sittings('gemini', 0.9)) {
    const { d } = s, sid = d.uuid(), dir = join(home, '.gemini/tmp', s.project), rows = calls(s, { base: 14000, limit: 300000, pace: 26000, write: 1100 });
    if (!rows.length) continue;
    const model = d.pick([['gemini-3.1-pro-preview', 3], ['gemini-3-flash-preview', 2]]), at = rows.at(-1)[0];
    save(join(dir, '.project_root'), [s.cwd], at);
    save(join(dir, 'chats', `session-${iso(s.start).slice(0, 16).replace(':', '-')}-${sid.slice(0, 8)}.jsonl`), [
      { sessionId: sid, projectHash: s.project, startTime: iso(s.start), lastUpdated: iso(at), kind: 'main' },
      ...rows.map(([ts, cached, added, output, thoughts]) => ({ id: d.uuid(), timestamp: iso(ts), type: 'gemini', content: '', model,
        tokens: { input: cached + added, output: output - thoughts, cached, thoughts, tool: 0, total: cached + added + output } })),
      { $set: { summary: s.title } }], at);
  }
}

// --- OpenCode : ~/.local/share/opencode/opencode.db ------------------------------

function opencode() {
  const path = join(home, '.local/share/opencode/opencode.db');
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE session (id text primary key, parent_id text, directory text, title text, version text, time_created integer, time_updated integer);
    CREATE TABLE message (id text primary key, session_id text, time_created integer, time_updated integer, data text); BEGIN`);
  const session = db.prepare('INSERT INTO session VALUES (?, NULL, ?, ?, ?, ?, ?)'), message = db.prepare('INSERT INTO message VALUES (?, ?, ?, ?, ?)');
  for (const s of sittings('opencode', 0.7)) {
    const { d } = s, sid = `ses_${d.hex(26)}`, rows = calls(s, { base: 11000, limit: 150000, pace: 28000, write: 900 });
    if (!rows.length) continue;
    const [providerID, modelID] = d.pick([[['anthropic', 'claude-sonnet-5-5'], 3], [['openai', 'gpt-6-luna'], 2]]);
    session.run(sid, s.cwd, s.title, '1.4.0', s.start, rows.at(-1)[0]);
    for (const [ts, read, added, output, reasoning] of rows) message.run(`msg_${d.hex(26)}`, sid, ts, ts, JSON.stringify({ role: 'assistant', providerID, modelID,
      time: { created: ts }, tokens: { input: 0, output: output - reasoning, reasoning, cache: { read, write: added }, total: read + added + output } }));
  }
  db.exec('COMMIT');
  db.close();
}

// --- Lancement -------------------------------------------------------------------

for (const [name] of PROJECTS) mkdirSync(join(home, 'Documents', name, '.git'), { recursive: true });
if (!opt.vide) { claude(); codex(); gemini(); opencode(); }
console.log(`Journaux inventés dans ${home}`);

if (!opt.fichiers) {
  const app = fileURLToPath(new URL('..', import.meta.url)), data = join(home, WINDOWS ? 'AppData/Local' : 'Library/Application Support', 'Maxxed');
  const { openStore } = await import('../src/store.js');
  const store = openStore(join(data, 'data.db'));
  store.set('settings', opt.neuf || opt.vide ? { updates: false } : { updates: false, welcomed: true, displayCurrency: 'USD', fxRate: 1,
    subscriptions: [{ provider: 'anthropic', label: 'Claude Max', monthlyUsd: 100 }, { provider: 'openai', label: 'ChatGPT Plus', monthlyUsd: 20 }, { provider: 'google', label: 'Aucun', monthlyUsd: 0 }],
    profile: { name: 'Camille', avatar: 'jeton:2', stamp: 0 } });
  store.close();
  // Environnement refait de zéro : aucune variable d'ici (CODEX_HOME, XDG…) ne ramène vers les vrais dossiers.
  // GitHub et Promethee sont remplacés par une adresse où personne ne répond : la démo n'envoie rien dehors, même si on l'y invite.
  const nobody = 'http://127.0.0.1:9';
  const focus = opt.promethee && await (await import('./faux-promethee.mjs')).fakePromethee({ seed: opt.graine, days: Number(opt.jours), end });
  const env = { HOME: home, ...(WINDOWS ? { USERPROFILE: home, APPDATA: join(home, 'AppData/Roaming'), LOCALAPPDATA: join(home, 'AppData/Local'), SystemRoot: process.env.SystemRoot } : {}), PATH: '/usr/bin:/bin', TMPDIR: tmpdir(), LANG: process.env.LANG ?? 'fr_FR.UTF-8', TMT_DATA_DIR: data, TMT_PORT: opt.port, TMT_PARENT: '1', TMT_UPDATE_BASE: nobody, TMT_PROMETHEE: focus ? focus.url : nobody, ...(process.env.TZ && { TZ: process.env.TZ }) };
  const service = spawn(process.execPath, [join(app, 'src/server.js')], { cwd: root, env, stdio: ['pipe', 'pipe', 'inherit'] });
  service.stdout.pipe(process.stdout);
  service.on('exit', (code) => process.exit(code ?? 0));
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => service.kill());
  if (focus) {
    // La connexion de bout en bout, comme la ferait la personne dans son navigateur.
    const [, base, key] = await new Promise((ok) => { let said = ''; service.stdout.on('data', (c) => { const m = /(http:\/\/127\.0\.0\.1:\d+)\/\?cle=([\w-]+)\n/.exec(said += c); if (m) ok(m); }); }), headers = { 'Maxxed-Cle': key };
    while (!(await (await fetch(`${base}/api/status`, { headers })).json()).lastScan) await new Promise((r) => setTimeout(r, 200)); // Maxxed remonte au premier usage connu
    const next = async (url, options) => (await fetch(url, { redirect: 'manual', ...options })).headers.get('location');
    const { url } = await (await fetch(`${base}/api/promethee/connect`, { method: 'POST', headers })).json();
    const asked = new URL(await next(url)).searchParams.get('authorization_id');
    // Le retour n'accepte qu'un navigateur qui change de page : fetch s'annonce autrement.
    get(await next(`${focus.url}/accord`, { method: 'POST', body: new URLSearchParams({ authorization_id: asked, choix: 'oui' }) }), (res) => res.resume());
  }
}
