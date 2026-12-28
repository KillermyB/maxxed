// Copilot CLI, Cline et ses cousins, Kilo CLI, Goose, Kimi, OpenClaw, Oh My Pi : journaux inventés, d'après le code de chaque outil.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync, zstdCompressSync } from 'node:zlib';
import { copilotCli } from '../src/readers/copilot-cli.js';
import { droid, hermes, vibe, zed } from '../src/readers/cumuls.js';
import { goose } from '../src/readers/goose.js';
import { readers } from '../src/readers/index.js';
import { kimi } from '../src/readers/kimi.js';
import { kilo } from '../src/readers/opencode.js';
import { openclaw } from '../src/readers/openclaw.js';
import { ohMyPi } from '../src/readers/pi.js';
import { cline, kiloCode, rooCode } from '../src/readers/taches.js';
import { modelOf } from '../src/readers/commun.js';
import { checkPricing, costOf, loadPricing, PRICING_FILE, resolveModel } from '../src/pricing.js';

const HOME = '/tmp/tmt-faux-home', CWD = `${HOME}/Documents/Alpha`;
const T = (min) => Date.parse('2026-05-04T08:00:00Z') + min * 60000;
const iso = (min) => new Date(T(min)).toISOString();
const lines = (...l) => l.map((x) => JSON.stringify(x) + '\n').join('');
const counts = (e) => [e.input, e.cacheRead, e.cacheWrite5m, e.output];

function sandbox(t, reader, inside = (dir) => dir) {
  const dir = mkdtempSync(join(tmpdir(), 'tmt-autres-')), files = new Map(), roots = { [reader.id]: inside(dir), home: HOME };
  t.after(() => rmSync(dir, { recursive: true }));
  const path = (rel) => { const p = join(dir, rel); mkdirSync(dirname(p), { recursive: true }); return p; };
  return {
    dir, roots, path, files,
    // Windows date parfois deux écritures du même instant : la seconde, de même longueur, passerait inaperçue.
    put(rel, data) {
      const p = path(rel), was = statSync(p, { throwIfNoEntry: false })?.mtimeMs;
      writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data));
      if (was >= statSync(p).mtimeMs) utimesSync(p, new Date(), new Date(was + 20));
      return p;
    },
    base(rel, sql) { const db = new DatabaseSync(path(rel)); db.exec(sql); return db; },
    async run(onSkip) {
      const events = [];
      for await (const b of reader.scan({ files, roots, onSkip })) { events.push(...b.events); this.reset = b.reset; files.set(b.file.path, JSON.parse(JSON.stringify(b.file))); }
      return events;
    },
  };
}

test('sans rien d’installé : ni erreur ni ligne de couverture', async () => {
  for (const r of readers.slice(3)) {
    const roots = { home: '/tmp/tmt-nulle-part' };
    assert.equal((await r.detect({ roots })).found, false, r.id);
    if (r.id !== 'antigravity') assert.deepEqual(await r.coverage({ roots, settings: {} }), [], r.id);
  }
  assert.equal(new Set(readers.map((r) => r.id)).size, readers.length);
});

test('Copilot CLI : un relevé par appel, cache compris dans l’entrée', async (t) => {
  const s = sandbox(t, copilotCli);
  const record = (id, min, usage) => ({ type: 'session.usage_record', id, timestamp: iso(min), data: { usage } });
  s.put('session-state/s1/events.jsonl', lines({ type: 'session.start', timestamp: iso(0), data: { sessionId: 's1', context: { cwd: CWD } } },
    { type: 'user.message', timestamp: iso(0), data: { content: 'Range le code' } }, { type: 'session.model_change', timestamp: iso(0), data: { newModel: 'gpt-essai' } },
    record('a', 1, { inputTokens: 100, cacheReadTokens: 60, cacheWriteTokens: 10, outputTokens: 20, reasoningTokens: 5 }), record('b', 2, { model: 'claude-essai-4.5', inputTokens: 7, outputTokens: 1 }),
    // Le cumul de fermeture répète ces appels
    { type: 'session.shutdown', id: 'z', timestamp: iso(3), data: { modelMetrics: { 'gpt-essai': { usage: { inputTokens: 107, outputTokens: 21 } } } } }));
  const events = await s.run();
  assert.deepEqual(events.map((e) => [e.model, e.provider, ...counts(e), e.reasoning]), [['gpt-essai', 'autre', 30, 60, 10, 20, 5], ['claude-essai-4-5', 'autre', 7, 0, 0, 1, 0]]);
  assert.deepEqual([events[0].sessionTitle, events[0].project, events[0].sessionId, events[0].ts], ['Range le code', 'Alpha', 's1', T(1)]);
  assert.equal((await s.run()).length, 0);
});

test('Copilot CLI, anciennes versions : seule la hausse du cumul compte', async (t) => {
  const s = sandbox(t, copilotCli);
  const stop = (id, min, inputTokens, cacheReadTokens, outputTokens) => ({ type: 'session.shutdown', id, timestamp: iso(min), data: { modelMetrics: { 'gpt-essai': { usage: { inputTokens, cacheReadTokens, outputTokens } } } } });
  const start = { type: 'session.start', timestamp: iso(0), data: { sessionId: 's1' } };
  s.put('session-state/s1/events.jsonl', lines(start, stop('a', 1, 100, 60, 20)));
  assert.deepEqual((await s.run()).map(counts), [[40, 60, 0, 20]]);
  s.put('session-state/s1/events.jsonl', lines(start, stop('a', 1, 100, 60, 20), stop('b', 2, 150, 90, 30), stop('c', 3, 150, 90, 30)));
  assert.deepEqual((await s.run()).map(counts), [[20, 30, 0, 10]]);
  s.put('session-state/s2/events.jsonl', lines(stop('d', 1, 900, 0, 90), stop('e', 2, 950, 0, 95))); // début perdu
  assert.deepEqual((await s.run()).map(counts), [[50, 0, 0, 5]]);
});

test('Cline, Roo Code, Kilo Code : même format, l’entrée ne dit pas la même chose', async (t) => {
  const said = (min, text, o = {}) => ({ ts: T(min), type: 'say', say: 'api_req_started', text: JSON.stringify(text), ...o });
  const use = { tokensIn: 100, cacheReads: 60, cacheWrites: 10, tokensOut: 20 };
  const talk = [{ role: 'user', ts: T(0), content: [{ type: 'text', text: `<environment_details>\n# Current Workspace Directory (${CWD}) Files\n<model>gpt-essai</model>` }] }];
  for (const [reader, input] of [[cline, 100], [rooCode, 30], [kiloCode, 30]]) {
    const s = sandbox(t, reader, (dir) => [dir]);
    s.put('1746345600000/ui_messages.json', [{ ts: T(0), type: 'say', say: 'text', text: 'Range le code' }, said(1, use), said(2, { request: '…' }), said(3, use, { modelInfo: { providerId: 'claude-code', modelId: 'x' } })]);
    s.put('1746345600000/api_conversation_history.json', talk);
    const [e, ...rest] = await s.run();
    assert.deepEqual([rest.length, e.id, e.model, ...counts(e), e.project, e.sessionTitle], [0, `${reader.id}:1746345600000:${T(1)}`, 'gpt-essai', input, 60, 10, 20, 'Alpha', 'Range le code']);
    assert.match((await reader.coverage({ roots: s.roots }))[0].detail, /^1 tâche, /);
  }
  // Avant novembre 2025, Roo Code tenait le cache à part, sauf pour les API d’OpenAI
  const s = sandbox(t, rooCode, (dir) => [dir]), before = Date.parse('2025-06-01T08:00:00Z');
  s.put('1/ui_messages.json', [{ ...said(0, use), ts: before }, { ...said(0, { ...use, apiProtocol: 'openai' }), ts: before + 1 }]);
  assert.deepEqual((await s.run()).map((e) => e.input), [100, 30]);
});

test('Cline, nouveau moteur : cache compris dans l’entrée, fournisseur et titre de la session', async (t) => {
  const s = sandbox(t, cline, (dir) => [dir]);
  s.put('s1/s1.json', { session_id: 's1', provider: 'anthropic', model: 'claude-essai-4-5', cwd: CWD, metadata: { title: 'Un titre' } });
  s.put('s1/s1.messages.json', { sessionId: 's1', agent: 'lead', messages: [{ role: 'user', content: 'Salut' },
    { role: 'assistant', id: 'a', ts: T(1), metrics: { inputTokens: 100, cacheReadTokens: 60, cacheWriteTokens: 10, outputTokens: 20 } },
    { role: 'assistant', id: 'b', ts: T(2), modelInfo: { id: 'gpt-essai', provider: 'openai' }, metrics: { inputTokens: 5, outputTokens: 1 } }] });
  assert.deepEqual((await s.run()).map((e) => [e.id, e.provider, e.model, ...counts(e), e.sessionTitle, e.project]),
    [['cline:a', 'anthropic', 'claude-essai-4-5', 30, 60, 10, 20, 'Un titre', 'Alpha'], ['cline:b', 'openai', 'gpt-essai', 5, 0, 0, 1, 'Un titre', 'Alpha']]);
});

test('Cline, nouveau moteur : rien n’est compté deux fois après une reprise, un import, une branche ou un sous-agent', async (t) => {
  const s = sandbox(t, cline, (dir) => [dir]), metrics = { inputTokens: 100, cacheReadTokens: 60, cacheWriteTokens: 10, outputTokens: 20 };
  const said = (id, min, o = {}) => ({ role: 'assistant', id, ts: T(min), metrics, ...o }), sheet = (id, metadata = {}) => s.put(`${id}/${id}.json`, { session_id: id, provider: 'anthropic', model: 'claude-essai-4-5', cwd: CWD, metadata });
  // Une ancienne tâche reprise : son cumul est recopié sur sa dernière réponse, avant l'avertissement
  sheet('reprise');
  s.put('reprise/reprise.messages.json', { messages: [{ role: 'assistant', metrics: { ...metrics, outputTokens: 9000 } }, { role: 'user', content: [{ type: 'text', text: 'Warning: this is a legacy conversation, which means tool names may have changed.' }] }, said('r', 1)] });
  // Une session importée garde les compteurs de l'outil d'origine
  sheet('import', { title: 'Un titre', importedFrom: { tool: 'codex', importedAt: iso(10) } });
  s.put('import/import.messages.json', { messages: [{ role: 'assistant', id: 'x', metrics }, said('y', 9), said('z', 11)] });
  // Une branche recopie les messages, avec leurs identifiants
  sheet('branche');
  s.put('branche/branche.messages.json', { messages: [said('r', 1), said(undefined, 12)] });
  // Un sous-agent écrit à côté de sa session de départ, sans fiche à lui
  s.put('branche/agent-1.messages.json', { sessionId: 'branche__agent-1', agent: 'subagent', messages: [said('s', 13)] });
  const by = new Map((await s.run()).map((e) => [e.id, e]));
  assert.deepEqual([...by.keys()].sort(), ['cline:branche:1', 'cline:r', 'cline:s', 'cline:z']);
  const sub = by.get('cline:s');
  assert.deepEqual([sub.sessionId, sub.kind, sub.model, sub.project, by.get('cline:z').kind], ['branche', 'subagent', 'claude-essai-4-5', 'Alpha', 'main']);
  assert.equal((await cline.detect({ roots: s.roots })).sessions, 3);
});

test('un journal lu avant une correction est relu en entier, et remplacé une seule fois', async (t) => {
  const s = sandbox(t, cline, (dir) => [dir]);
  s.put('s1/s1.json', { session_id: 's1', model: 'claude-essai-4-5' });
  s.put('s1/s1.messages.json', { messages: [{ role: 'assistant', id: 'a', ts: T(1), metrics: { inputTokens: 5, outputTokens: 1 } }] });
  assert.deepEqual([(await s.run()).length, s.reset, (await s.run()).length], [1, false, 0]);
  for (const f of s.files.values()) delete f.carry.v; // tel que l'écrivait la version d'avant
  assert.deepEqual([(await s.run()).length, s.reset, (await s.run()).length], [1, true, 0]);
});

test('Kilo CLI : la base d’OpenCode, sous un autre nom', async (t) => {
  const s = sandbox(t, kilo);
  const db = s.base('kilo.db', `CREATE TABLE session (id text primary key, parent_id text, directory text, title text, version text, time_created integer, time_updated integer);
    CREATE TABLE message (id text primary key, session_id text, time_created integer, time_updated integer, data text)`);
  db.prepare('INSERT INTO session VALUES (?,?,?,?,?,?,?)').run('s1', null, CWD, 'Un titre', '7.0.0', T(0), T(0));
  const data = { role: 'assistant', providerID: 'kilo', modelID: 'anthropic/claude-essai-4.5', time: { created: T(1) }, tokens: { input: 10, output: 5, reasoning: 0, cache: { read: 60, write: 2 }, total: 77 } };
  db.prepare('INSERT INTO message VALUES (?,?,?,?,?)').run('m1', 's1', T(1), T(1), JSON.stringify(data));
  db.close();
  s.base('opencode.db', 'CREATE TABLE message (id text)').close();
  assert.deepEqual((await s.run()).map((e) => [e.id, e.source, e.surface, e.provider, e.model, ...counts(e)]), [['kilo:m1', 'kilo', 'Kilo CLI', 'autre', 'claude-essai-4-5', 10, 60, 2, 5]]);
});

test('Goose : une ligne par appel, sans les agents qu’il pilote ni les totaux reportés', async (t) => {
  const s = sandbox(t, goose, (dir) => [dir]);
  const db = s.base('sessions/sessions.db', `CREATE TABLE sessions (id TEXT PRIMARY KEY, name TEXT, working_dir TEXT, provider_name TEXT, model_config_json TEXT);
    CREATE TABLE usage_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, created_timestamp INTEGER, model TEXT, input_tokens INTEGER, output_tokens INTEGER, total_tokens INTEGER, cache_read_tokens INTEGER, cache_write_tokens INTEGER, cost_source TEXT)`);
  const add = (sid, model, i, o, r, w, source = 'provider') => db.prepare('INSERT INTO usage_ledger (session_id, created_timestamp, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_source) VALUES (?,?,?,?,?,?,?,?)').run(sid, T(1) / 1000, model, i, o, r, w, source);
  for (const [id, provider] of [['s1', 'anthropic'], ['s2', 'claude-code']]) db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?)').run(id, 'Un titre', CWD, provider, '{"model_name":"claude-essai-4-5"}');
  add('s1', null, 100, 20, 60, 10); add('s1', null, 9000, 900, null, null, 'carried_forward'); add('s2', null, 50, 5, 0, 0);
  assert.deepEqual((await s.run()).map((e) => [e.id, e.provider, e.model, ...counts(e), e.ts, e.sessionTitle, e.project]), [['goose:s1:1', 'anthropic', 'claude-essai-4-5', 30, 60, 10, 20, T(1), 'Un titre', 'Alpha']]);
  add('s1', 'gpt-essai', 7, 1, null, null);
  assert.deepEqual((await s.run()).map((e) => [e.id, e.model, ...counts(e)]), [['goose:s1:4', 'gpt-essai', 7, 0, 0, 1]]);
  db.close();
});

test('Kimi CLI : un relevé grossit sous le même identifiant, ou en garde un sans message_id, projet retrouvé par son empreinte', async (t) => {
  const s = sandbox(t, kimi, (dir) => [dir]), group = createHash('md5').update(CWD).digest('hex');
  const status = (min, id, output) => ({ timestamp: T(min) / 1000, message: { type: 'StatusUpdate', payload: { message_id: id, token_usage: { input_other: 10, input_cache_read: 60, input_cache_creation: 2, output } } } });
  s.put('kimi.json', { work_dirs: [{ path: CWD }] });
  s.put(`sessions/${group}/s1/wire.jsonl`, lines({ type: 'metadata' }, { timestamp: T(0) / 1000, message: { type: 'TurnBegin', payload: { user_input: 'Range le code' } } }, status(1, 'a', 3), status(1, 'a', 20), status(2, null, 99), status(2, null, 99)));
  assert.deepEqual((await s.run()).map((e) => [e.id, e.model, ...counts(e), e.ts, e.project, e.sessionTitle]), [['kimi:a', 'inconnu', 10, 60, 2, 20, T(1), 'Alpha', 'Range le code'], [`kimi:${T(2) / 1000}:10.60.2.99`, 'inconnu', 10, 60, 2, 99, T(2), 'Alpha', 'Range le code']]);
});

test('Kimi Code : une ligne par appel, compactions et suggestions comprises, et un fork ne compte pas deux fois', async (t) => {
  const s = sandbox(t, kimi, (dir) => [dir]);
  const record = (min, usageScope, output, model = '__kimi_env_model__') => ({ type: 'usage.record', usageScope, time: T(min), model, usage: { inputOther: 10, inputCacheRead: 60, inputCacheCreation: 2, output } });
  const log = lines({ type: 'llm.request', time: T(1), model: 'kimi-code/kimi-essai' }, record(1, 'turn', 20), record(2, 'session', 900), record(3, 'prediction', 1), record(4, undefined, 2));
  s.put('workspaces.json', { workspaces: { alpha: { root: CWD } } });
  s.put('sessions/alpha/s1/agents/main/wire.jsonl', log);
  s.put('sessions/alpha/s2/agents/main/wire.jsonl', log);
  s.put('sessions/alpha/s1/agents/sub-1/wire.jsonl', lines(record(5, 'turn', 5, 'kimi-essai')));
  const events = await s.run();
  assert.equal(new Set(events.map((e) => e.id)).size, 5);
  assert.deepEqual(events.filter((e) => e.sessionId === 's1').map((e) => [e.model, ...counts(e), e.project, e.kind]), [...[20, 900, 1, 2].map((n) => ['kimi-essai', 10, 60, 2, n, 'Alpha', 'main']), ['kimi-essai', 10, 60, 2, 5, 'Alpha', 'subagent']]);
  assert.equal((await kimi.detect({ roots: s.roots })).sessions, 2);
});

test('OpenClaw : journaux puis base, mêmes identifiants, copies et réponses de Codex écartées', async (t) => {
  const s = sandbox(t, openclaw), thread = '01234567-89ab-cdef-0123-456789abcdef';
  const reply = (id, min, output, o = {}) => ({ type: 'message', id, timestamp: iso(min), message: { role: 'assistant', provider: 'anthropic', model: 'claude-essai-4-5', timestamp: T(min), usage: { input: 10, cacheRead: 60, cacheWrite: 2, output }, ...o } });
  s.put('main/sessions/s1.jsonl', lines({ type: 'session', id: 's1' }, { type: 'message', message: { role: 'user', content: 'Range le code' } }, reply('a', 1, 20), reply('c', 1, 9, { api: 'openclaw-transcript' })));
  s.put('main/sessions/s2.jsonl.reset.2026', lines(reply('a', 1, 20)));
  const old = await s.run();
  assert.deepEqual([new Set(old.map((e) => e.id)).size, old[0].provider, ...counts(old[0]), old[0].sessionTitle], [1, 'anthropic', 10, 60, 2, 20, 'Range le code']);

  const home = join(s.dir, 'maison');
  s.put(`maison/.codex/sessions/2026/05/04/rollout-2026-05-04T08-00-00-${thread}.jsonl`, '');
  s.roots.home = home;
  const db = s.base('main/agent/openclaw-agent.sqlite', `CREATE TABLE session_windows (session_id TEXT PRIMARY KEY, model TEXT, model_provider TEXT, display_name TEXT);
    CREATE TABLE transcript_events (session_id TEXT, seq INTEGER, event_json TEXT, event_zstd BLOB, created_at INTEGER, PRIMARY KEY (session_id, seq))`);
  const add = (seq, e, packed) => db.prepare('INSERT INTO transcript_events VALUES (?,?,?,?,?)').run('s1', seq, packed ? null : JSON.stringify(e), packed ? zstdCompressSync(JSON.stringify(e)) : null, T(1));
  add(1, reply('a', 1, 20)); add(2, reply('b', 2, 30), true);
  add(3, reply('x', 3, 40, { idempotencyKey: `codex-app-server:${thread}:t1:assistant` })); add(4, reply('y', 4, 50, { idempotencyKey: 'codex-app-server:ffffffff-89ab-cdef-0123-456789abcdef:t1:assistant' }));
  db.close();
  const next = await s.run();
  assert.deepEqual(next.map((e) => e.output), [20, 30, 50]);
  assert.equal(next[0].id, old[0].id);
});

test('OpenClaw : conversation réécrite, archives froides, commandes pilotées, cache d’une heure', async (t) => {
  const s = sandbox(t, openclaw), home = join(s.dir, 'maison'), thread = '01234567-89ab-cdef-0123-456789abcdef';
  s.roots.home = home;
  s.put(`maison/.codex/archived_sessions/rollout-2026-05-04T08-00-00-${thread}.jsonl`, '');
  const reply = (id, min, output, o = {}, e = {}) => ({ type: 'message', id, timestamp: iso(min), ...e, message: { role: 'assistant', provider: 'anthropic', model: 'claude-essai-4-5', timestamp: T(min), usage: { input: 10, cacheRead: 60, cacheWrite: 5, cacheWrite1h: 3, output }, ...o } });
  s.put('main/sessions/s1.jsonl', lines({ type: 'session', id: 's1' }, reply('a', 1, 20), reply('a2', 1, 20, {}, { supersedesEntryId: 'a', timestamp: iso(9) }),
    reply('b', 2, 30, { api: 'cli', provider: 'google-gemini-cli' }), reply('c', 3, 40, { provider: 'claude-cli' }), reply('d', 4, 50, { idempotencyKey: `codex-app-server:${thread}:t1:assistant` })));
  const first = await s.run();
  assert.deepEqual(first.map((e) => [...counts(e), e.cacheWrite1h]), [[10, 60, 2, 20, 3]]);
  // Après 30 jours sans activité, OpenClaw compresse la conversation et la retire de sa base
  const row = (seq, e) => ({ kind: 'event', row: { seq, event_json: JSON.stringify(e), created_at: T(1) } });
  s.put(`main/sessions/cold/${'a'.repeat(64)}.jsonl.zst`, '');
  writeFileSync(s.path(`main/sessions/cold/${'a'.repeat(64)}.jsonl.zst`), zstdCompressSync(lines({ kind: 'header', version: 1, sessionId: 's1' }, row(1, reply('a', 1, 20)), { kind: 'event', row: { event_json: '{' } }, row(2, reply('e', 5, 60)))));
  const cold = await s.run();
  assert.deepEqual(cold.map((e) => [e.sessionId, e.output, e.ts]), [['s1', 20, T(1)], ['s1', 60, T(5)]]);
  assert.equal(cold[0].id, first[0].id);
  assert.equal((await s.run()).length, 0);
});

test('Oh My Pi : le format de Pi, titres et sous-agents en plus', async (t) => {
  const s = sandbox(t, ohMyPi);
  const reply = (min, output) => ({ type: 'message', timestamp: iso(min), message: { role: 'assistant', provider: 'anthropic', model: 'claude-essai-4-5', usage: { input: 10, cacheRead: 60, cacheWrite: 2, output } } });
  const head = (id) => ({ type: 'session', version: 3, id, timestamp: iso(0), cwd: CWD });
  s.put('sessions/--a--/1_s1.jsonl', lines({ type: 'title', title: 'Un titre' }, head('s1'), reply(1, 20)));
  s.put('sessions/--a--/1_s1/Relecture.jsonl', lines(head('s1-Relecture'), reply(2, 5)));
  assert.deepEqual((await s.run()).map((e) => [e.source, e.sessionTitle, ...counts(e), e.kind]), [['oh-my-pi', 'Un titre', 10, 60, 2, 20, 'main'], ['oh-my-pi', null, 10, 60, 2, 5, 'subagent']]);
  assert.equal((await ohMyPi.detect({ roots: s.roots })).sessions, 1);
});

test('Oh My Pi : sessions importées, « agy », agents internes, cache d’une heure, profils et sessions compressées', async (t) => {
  const s = sandbox(t, ohMyPi, (dir) => [join(dir, 'agent'), join(dir, 'profiles')]);
  const reply = (min, output, o = {}, u = {}) => ({ type: 'message', timestamp: iso(min), message: { role: 'assistant', provider: 'anthropic', model: 'claude-essai-4-5', usage: { input: 10, cacheRead: 60, cacheWrite: 5, output, ...u }, ...o } });
  const head = (id) => ({ type: 'session', version: 3, id, timestamp: iso(0), cwd: CWD });
  s.put('agent/sessions/a/1_s1.jsonl', lines(head('s1'), reply(1, 900), { type: 'custom', customType: 'foreign_session_import', data: { source: 'claude' } }, reply(2, 20, {}, { cttl: { ephemeral1h: 4 }, reasoningTokens: 7 }),
    reply(3, 800, { provider: 'antigravity-cli', api: 'antigravity-acp' }), reply(4, 30, { provider: 'openai-codex', model: 'gpt-essai' }, { orchestration: { input: 100, cacheRead: 40, output: 3 } })));
  s.put('agent/sessions/a/1_s1/local/copie.jsonl', lines(head('x'), reply(5, 700)));
  s.put('profiles/essai/agent/sessions/a/2_s2.jsonl', lines(head('s2'), reply(6, 40)));
  const events = await s.run();
  assert.deepEqual(events.map((e) => [e.sessionId, ...counts(e), e.cacheWrite1h, e.reasoning, e.kind]), [['s1', 10, 60, 1, 20, 4, 7, 'main'], ['s1', 110, 100, 5, 33, 0, 0, 'main'], ['s2', 10, 60, 5, 40, 0, 0, 'main']]);
  // « omp gc » compresse une vieille session sur place
  rmSync(s.path('profiles/essai/agent/sessions/a/2_s2.jsonl'));
  writeFileSync(s.path('profiles/essai/agent/sessions/a/2_s2.jsonl.gz'), gzipSync(lines(head('s2'), reply(6, 40)).trimEnd()));
  assert.deepEqual((await s.run()).map((e) => e.id), [events[2].id]);
});

test('Droid : la hausse du cumul depuis la dernière lecture, jamais une baisse', async (t) => {
  const s = sandbox(t, droid), usage = (inputTokens, cacheReadTokens, cacheCreationTokens, outputTokens, thinkingTokens) => ({ inputTokens, cacheReadTokens, cacheCreationTokens, outputTokens, thinkingTokens });
  s.put('--a--/s1.jsonl', lines({ type: 'session_start', id: 's1', title: 'Range le code', cwd: CWD }));
  const save = (tokenUsage) => s.put('--a--/s1.settings.json', { model: 'custom:Claude-Essai-4.5-[Anthropic]-0', providerLock: 'anthropic', tokenUsage });
  save(usage(10, 60, 2, 20, 5));
  const [e] = await s.run();
  assert.deepEqual([e.id, e.provider, e.model, ...counts(e), e.reasoning, e.project, e.sessionTitle], ['droid:s1:97', 'anthropic', 'claude-essai-4-5', 10, 60, 2, 20, 5, 'Alpha', 'Range le code']);
  assert.equal((await s.run()).length, 0);
  save(usage(15, 60, 2, 28, 5));
  assert.deepEqual((await s.run()).map((x) => [x.id, ...counts(x)]), [['droid:s1:110', 5, 0, 0, 8]]);
  save(usage(1, 0, 0, 1, 0));
  assert.equal((await s.run()).length, 0);
  save(usage(16, 60, 2, 28, 5));
  assert.deepEqual((await s.run()).map(counts), [[1, 0, 0, 0]]);
});

test('Mistral Vibe : cumul de la session, ancien et nouveau rangement', async (t) => {
  const s = sandbox(t, vibe);
  s.put('session_1/meta.json', { session_id: 's1', title: 'Un titre', environment: { working_directory: CWD }, config: { active_model: 'mistral-essai' }, stats: { session_prompt_tokens: 100, session_cached_tokens: 60, session_completion_tokens: 20 } });
  s.put('unified/s2/meta.json', { session_id: 's2', config: { active_model: '', models: { 'autre-essai': {} } } });
  const done = (input_tokens, output_tokens) => ({ type: 'action_result', payload: { result: { type: 'completion_succeeded', result: { usage: { input_tokens, cached_input_tokens: 10, cache_write_tokens: 5, output_tokens, reasoning_tokens: 1 } } } } });
  s.put('unified/s2/journal/001.jsonl', lines(done(50, 5), done(60, 6)));
  const by = (l) => Object.fromEntries(l.map((e) => [e.sessionId, [e.model, ...counts(e), e.project]]));
  assert.deepEqual(by(await s.run()), { s1: ['mistral-essai', 40, 60, 0, 20, 'Alpha'], s2: ['autre-essai', 80, 20, 10, 11, 'Sans projet'] });
  // Le premier morceau est effacé, son compte est passé dans le cumul de la session
  s.put('unified/s2/CURRENT', { generation: '2' });
  s.put('unified/s2/generations/2/projection-state.json', { snapshot: { session: { tokenUsage: { inputTokens: 200, outputTokens: 30, cachedInputTokens: 40 } } } });
  s.put('unified/s2/journal/001.jsonl', lines(done(10, 1)));
  assert.deepEqual((await s.run()).map((e) => [e.sessionId, ...counts(e)]), [['s2', 75, 20, 0, 19]]);
});

test('Zed : ses fils, sans ceux importés', async (t) => {
  const s = sandbox(t, zed);
  const db = s.base('threads/threads.db', 'CREATE TABLE threads (id TEXT PRIMARY KEY, summary TEXT, updated_at TEXT, folder_paths TEXT, data_type TEXT, data BLOB)');
  const use = (o) => ({ input_tokens: 10, cache_read_input_tokens: 60, cache_creation_input_tokens: 2, output_tokens: 20, ...o }), model = { provider: 'zed.dev', model: 'claude-essai-4-5' };
  const add = (id, d, packed) => db.prepare('INSERT OR REPLACE INTO threads VALUES (?,?,?,?,?,?)').run(id, '', iso(1), `${CWD}\n/tmp/autre`, packed ? 'zstd' : 'json', packed ? zstdCompressSync(JSON.stringify(d)) : Buffer.from(JSON.stringify(d)));
  add('f1', { title: 'Un titre', model, request_token_usage: { a: use(), b: use() } }, true);
  add('f2', { model, imported: true, request_token_usage: { a: use() } });
  add('f3', { model: { provider: 'openai-subscribed', model: 'gpt-essai' }, request_token_usage: { a: use() }, cumulative_token_usage: use({ output_tokens: 90 }) });
  assert.deepEqual((await s.run()).map((e) => [e.sessionId, e.provider, e.model, ...counts(e), e.ts, e.project, e.sessionTitle]),
    [['f1', 'autre', 'claude-essai-4-5', 20, 120, 4, 40, T(1), 'Alpha', 'Un titre'], ['f3', 'openai', 'gpt-essai', 10, 60, 2, 90, T(1), 'Alpha', null]]);
  add('f1', { model, request_token_usage: { a: use(), b: use(), c: use() } });
  assert.deepEqual((await s.run()).map((e) => [e.sessionId, ...counts(e)]), [['f1', 10, 60, 2, 20]]);
  db.close();
});

test('Hermes : un cumul par session et par modèle, profils compris', async (t) => {
  const s = sandbox(t, hermes), columns = 'input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER, cache_write_tokens INTEGER, reasoning_tokens INTEGER';
  const db = s.base('state.db', `CREATE TABLE sessions (id TEXT PRIMARY KEY, title TEXT, started_at REAL, ended_at REAL, model TEXT, billing_provider TEXT, ${columns});
    CREATE TABLE session_model_usage (session_id TEXT, model TEXT, billing_provider TEXT, task TEXT, last_seen REAL, ${columns})`);
  db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?,?,?,?)').run('s1', 'Un titre', T(0) / 1000, null, 'claude-essai-4-5', 'anthropic', 999, 999, 0, 0, 0);
  for (const [model, task, min, out] of [['claude-essai-4-5', 'a', 1, 20], ['claude-essai-4-5', 'b', 2, 5], ['gpt-essai', 'a', 3, 7]]) db.prepare('INSERT INTO session_model_usage VALUES (?,?,?,?,?,?,?,?,?,?)').run('s1', model, null, task, T(min) / 1000, 10, out, 60, 2, 1);
  db.close();
  const old = s.base('profiles/essai/state.db', `CREATE TABLE sessions (id TEXT PRIMARY KEY, started_at REAL, model TEXT, billing_provider TEXT, ${columns})`);
  old.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?,?)').run('s2', T(4) / 1000, 'gpt-essai', 'openai', 1, 2, 3, 4, 0);
  old.close();
  assert.deepEqual((await s.run()).map((e) => [e.sessionId, e.provider, e.model, ...counts(e), e.ts, e.sessionTitle]),
    [['s1', 'autre', 'claude-essai-4-5', 20, 120, 4, 25, T(2), 'Un titre'], ['s1', 'autre', 'gpt-essai', 10, 60, 2, 7, T(3), 'Un titre'], ['s2', 'openai', 'gpt-essai', 1, 3, 4, 2, T(4), null]]);
});

test('les noms de modèles qu’écrivent ces outils ont un tarif', () => {
  const pricing = checkPricing(loadPricing(PRICING_FILE)), of = (name) => resolveModel(pricing, modelOf(name))?.id;
  for (const [name, id] of [['k3.1-pro', 'kimi-k3.1-pro'], ['kimi-for-coding', 'kimi-for-coding'], ['moonshotai/kimi-k3', 'kimi-k3'], ['z-ai/glm-5.3', 'glm-5.3'], ['MiniMax-M4', 'minimax-m4'], ['qwen3.7-max-2026-05-20', 'qwen3.7-max'],
    ['mistral-large-4-0', 'mistral-large-4-0'], ['mistral-medium-3.5', 'mistral-medium-3-5'], ['deepseek/deepseek-v4.1-flash', 'deepseek-flash'], ['x-ai/grok-4.7', 'grok-4.7'],
    ['claude-opus-4-6-thinking', 'claude-opus-4-6'], ['gemini-3.7-flash-tiered', 'gemini-3.8-flash'], ['gemini-3-flash-agent', 'gemini-3.5-flash'], ['gemini-pro-orchestrator', 'gemini-4-carbon']]) assert.equal(of(name), id, name);
  for (const name of ['glm-5.3-prime', 'kimi-k9', 'inconnu']) assert.equal(of(name), undefined, name);
  // Le tarif long de Grok commence à 200 000 tokens pile
  assert.deepEqual([199999, 200000].map((input) => costOf(pricing, { model: 'grok-4.7', input }).cost.toFixed(3)), ['0.400', '0.800']);
});

test('base illisible : sautée et dite, sans arrêter les autres', async (t) => {
  const s = sandbox(t, goose, (dir) => [dir]);
  s.put('sessions/sessions.db', 'pas une base');
  let skipped = 0;
  assert.deepEqual(await s.run(() => { skipped++; }), []);
  assert.equal(skipped, 1);
});
