// Un petit journal inventé pour chaque agent lu par Maxxed, écrit comme son outil l'écrit. Sert de départ aux tests qui l'abîment au hasard.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const HOME = '/tmp/tmt-faux-home';
const CWD = `${HOME}/Documents/Alpha`, UID = '01a0f6e8-1500-7000-8000-000000000001';
const T = (min) => Date.parse('2026-05-04T08:00:00Z') + min * 60000, iso = (min) => new Date(T(min)).toISOString();

// Un protobuf inventé : { numéro: nombre | texte | message }.
const varint = (n) => { const out = []; for (let v = BigInt(Math.max(0, Math.trunc(Number.isFinite(n) ? n : 0))) & 0xffffffffffffffffn; ; v >>= 7n) { if (v < 128n) return [...out, Number(v)]; out.push(Number(v & 127n) | 128); } };
export const pb = (o) => Buffer.concat(Object.entries(o ?? {}).filter(([k, v]) => v != null && Number(k) > 0).map(([k, v]) => {
  if (typeof v === 'number') return Buffer.from([...varint(k * 8), ...varint(v)]);
  const b = typeof v === 'object' ? pb(v) : Buffer.from(String(v));
  return Buffer.concat([Buffer.from([...varint(k * 8 + 2), ...varint(b.length)]), b]);
}));

const use = { input_tokens: 10, cache_read_input_tokens: 60, cache_creation_input_tokens: 5, output_tokens: 20 };
const claude = (id, min, o = {}) => ({ type: 'assistant', timestamp: iso(min), sessionId: 's1', cwd: CWD, entrypoint: 'cli', message: { id, model: 'claude-sonnet-5-6', usage: { ...use, cache_creation: { ephemeral_5m_input_tokens: 2, ephemeral_1h_input_tokens: 3 }, output_tokens_details: { thinking_tokens: 4 }, server_tool_use: { web_search_requests: 1 }, speed: 'standard' } }, ...o });
const codexUse = { input_tokens: 100, cached_input_tokens: 60, cache_write_input_tokens: 5, output_tokens: 20, reasoning_output_tokens: 5 };
const cline = (id, dir) => ({ id, roots: (d) => ({ [id]: [join(d, 'taches')], home: HOME }), files: {
  'taches/1746345600000/ui_messages.json': { json: [{ ts: T(0), type: 'say', say: 'text', text: 'Range le code' }, { ts: T(1), type: 'say', say: 'api_req_started', text: JSON.stringify({ tokensIn: 100, cacheReads: 60, cacheWrites: 10, tokensOut: 20 }) }] },
  'taches/1746345600000/api_conversation_history.json': { json: [{ role: 'user', ts: T(0), content: [{ type: 'text', text: `# Current Workspace Directory (${CWD}) Files\n<model>gpt-essai</model>` }] }] }, ...dir } });
const pi = (id) => ({ id, roots: (d) => ({ [id]: d, home: HOME }), files: { 'sessions/--a--/1_s1.jsonl': { lines: [{ type: 'session', version: 3, id: 's1', timestamp: iso(0), cwd: CWD },
  { type: 'message', id: 'a', timestamp: iso(1), message: { role: 'assistant', provider: 'openai-codex', model: 'gpt-essai', usage: { input: 10, output: 5, cacheRead: 60, cacheWrite: 2 } } }] } } });
const opencode = (id) => ({ id, roots: (d) => ({ [id]: d, home: HOME }), files: { 'storage/session/p/s2.json': { json: { id: 's2', directory: CWD, title: 'Un titre' } },
  'storage/message/s2/b.json': { json: { id: 'b', sessionID: 's2', role: 'assistant', providerID: 'openai', modelID: 'gpt-essai', time: { created: T(1) }, tokens: { input: 40, output: 50, reasoning: 30, cache: { read: 60, write: 0 } } } } },
bases: { [`${id}.db`]: { sql: 'CREATE TABLE session (id text primary key, parent_id text, directory text, title text, version text, time_created integer, time_updated integer); CREATE TABLE message (id text primary key, session_id text, time_created integer, time_updated integer, data text)',
  rows: [['session', ['s1', null, CWD, 'Un titre', '1.4.0', T(0), T(0)]], ['message', ['a', 's1', T(1), T(1), { role: 'assistant', providerID: 'openai', modelID: 'gpt-essai', time: { created: T(1) }, tokens: { input: 40, output: 50, reasoning: 30, cache: { read: 60, write: 0 } } }]]] } } });

/** Dans une base, un objet est écrit en JSON, et { pb } en protobuf. */
export const corpus = () => [
  { id: 'claude-code', roots: (d) => ({ projects: [join(d, 'projects')], app: join(d, 'app'), home: HOME }), files: {
    'projects/p/s1.jsonl': { lines: [{ type: 'ai-title', aiTitle: 'Un titre' }, { type: 'api-request-route', provider: 'anthropic' }, claude('m1', 1), claude('m2', 2),
      { type: 'cost-state', sessionId: 's1', startTime: T(0), modelUsage: { 'claude-haiku-5-5': { inputTokens: 500, cacheReadInputTokens: 0, cacheCreationInputTokens: 5, cacheCreationEphemeral1hInputTokens: 0, outputTokens: 7 } } }] },
    'projects/p/s1/subagents/agent-a.jsonl': { lines: [claude('m3', 1, { isSidechain: true, agentId: 'a' })] },
    'app/claude-code-sessions/o/u/local_1.json': { json: { cliSessionId: 's1', title: 'Un titre', bridgeSessionIds: ['cse_1'] } },
    'app/plan-usage-history.json': { json: { samples: [{ t: T(0), org: 'o', u: { fh: 1, sd: 2 } }, { t: T(9), org: 'o', u: { fh: 3, sd: 4 } }] } } } },
  { id: 'codex', roots: (d) => ({ codex: d, home: HOME }), files: {
    [`sessions/2026/10/01/rollout-2026-10-01T10-00-00-${UID}.jsonl`]: { lines: [{ timestamp: iso(0), ordinal: 0, type: 'session_meta', payload: { id: UID, session_id: UID, timestamp: iso(0), cwd: CWD, originator: 'codex-tui', source: 'cli', model_provider: 'openai' } },
      { timestamp: iso(1), ordinal: 1, type: 'turn_context', payload: { turn_id: 't1', model: 'gpt-essai' } },
      { timestamp: iso(1), ordinal: 2, type: 'token_usage_record', payload: { response_id: 'r1', model: 'gpt-essai', usage: codexUse } },
      { timestamp: iso(2), ordinal: 3, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { ...codexUse, input_tokens: 300 }, last_token_usage: { ...codexUse, input_tokens: 200 } }, rate_limits: { limit_id: 'codex', plan_type: 'pro', primary: { used_percent: 20, window_minutes: 10080, resets_at: T(9000) / 1000 } } } }] },
    'session_index.jsonl': { lines: [{ id: UID, thread_name: 'Un titre' }] } },
  bases: { 'state_5.sqlite': { sql: 'CREATE TABLE threads (id TEXT PRIMARY KEY, title TEXT, name TEXT, source TEXT)', rows: [['threads', [UID, 'Un titre', null, 'cli']]] } } },
  { id: 'gemini-cli', roots: (d) => ({ gemini: d, home: HOME }), files: { 'tmp/a/.project_root': { text: CWD }, 'projects.json': { json: { projects: { [CWD]: 'a' } } },
    'tmp/a/chats/session-a.jsonl': { lines: [{ sessionId: 's1', projectHash: 'h', startTime: iso(0), lastUpdated: iso(0), kind: 'main' },
      { id: 'm1', timestamp: iso(1), type: 'gemini', content: 'ok', model: 'gemini-essai', tokens: { input: 20, output: 5, cached: 3, thoughts: 1, tool: 0, total: 25 } }, { $set: { summary: 'Un titre' } }] },
    'tmp/a/chats/session-b.json': { json: { sessionId: 's2', projectHash: 'h', startTime: iso(0), messages: [{ id: 'm2', timestamp: iso(1), type: 'gemini', content: 'ok', model: 'gemini-essai', tokens: { input: 20, output: 5, cached: 3, thoughts: 1, tool: 0, total: 25 } }] } } } },
  { id: 'antigravity', roots: (d) => ({ gemini: d, home: HOME }), files: {}, bases: { 'antigravity-cli/conversations/conv-1.db': {
    sql: 'CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB); CREATE TABLE trajectory_metadata_blob (data BLOB)',
    rows: [['trajectory_metadata_blob', [{ pb: { 1: { 1: 'file:///Users/essai/vitrine' }, 2: { 1: T(0) / 1000 } } }]], ['steps', [0, { pb: { 1: { 1: T(1) / 1000 }, 12: 'etape-1' } }]],
      ['gen_metadata', [0, { pb: { 1: { 3: 'une demande', 4: { 1: 1298, 2: 100, 3: 20, 4: 5, 5: 60, 7: 'b', 9: 5, 10: 15, 11: 'rep-1' }, 9: { 4: { 1: T(1) / 1000, 2: 5 } }, 19: 'gemini-essai', 21: 'Gemini Essai (High)' }, 4: 'etape-1' } }]],
      ['gen_metadata', [1, { pb: { 1: { 4: { 2: 100, 3: 20 }, 21: 'Gemini Essai (High)' }, 4: 'etape-1' } }]]] } } },
  opencode('opencode'), opencode('kilo'),
  { id: 'qwen-code', roots: (d) => ({ qwen: d, home: HOME }), files: { 'projects/a/chats/s1.jsonl': { lines: [{ uuid: 'u1', sessionId: 's1', timestamp: iso(0), type: 'user', cwd: CWD, message: { role: 'user', parts: [{ text: 'Range le code' }] } },
    { uuid: 'a1', sessionId: 's1', timestamp: iso(1), type: 'assistant', cwd: CWD, model: 'qwen-essai', message: { role: 'model', parts: [{ text: 'ok' }] }, usageMetadata: { promptTokenCount: 100, cachedContentTokenCount: 60, candidatesTokenCount: 20, thoughtsTokenCount: 5, totalTokenCount: 125 } }] } } },
  pi('pi'), pi('oh-my-pi'),
  { id: 'copilot-cli', roots: (d) => ({ 'copilot-cli': d, home: HOME }), files: { 'session-state/s1/events.jsonl': { lines: [{ type: 'session.start', timestamp: iso(0), data: { sessionId: 's1', context: { cwd: CWD } } },
    { type: 'session.model_change', timestamp: iso(0), data: { newModel: 'gpt-essai' } }, { type: 'session.usage_record', id: 'a', timestamp: iso(1), data: { usage: { inputTokens: 100, cacheReadTokens: 60, cacheWriteTokens: 10, outputTokens: 20, reasoningTokens: 5 } } },
    { type: 'session.shutdown', id: 'z', timestamp: iso(3), data: { modelMetrics: { 'gpt-essai': { usage: { inputTokens: 107, outputTokens: 21 } } } } }] },
  'session-state/s2/events.jsonl': { lines: [{ type: 'session.start', timestamp: iso(0), data: { sessionId: 's2' } }, { type: 'session.shutdown', id: 'y', timestamp: iso(3), data: { modelMetrics: { 'gpt-essai': { usage: { inputTokens: 107, cacheReadTokens: 7, outputTokens: 21 } } } } }] } } },
  cline('cline', { 'taches/s1/s1.json': { json: { session_id: 's1', provider: 'anthropic', model: 'claude-essai-4-5', cwd: CWD, metadata: { title: 'Un titre' } } },
    'taches/s1/s1.messages.json': { json: { sessionId: 's1', agent: 'lead', messages: [{ role: 'user', content: 'Salut' }, { role: 'assistant', id: 'a', ts: T(1), modelInfo: { id: 'gpt-essai', provider: 'openai' }, metrics: { inputTokens: 100, cacheReadTokens: 60, cacheWriteTokens: 10, outputTokens: 20 } }] } } }),
  cline('roo-code'), cline('kilo-code'),
  { id: 'goose', roots: (d) => ({ goose: [d], home: HOME }), files: {}, bases: { 'sessions/sessions.db': { sql: `CREATE TABLE sessions (id TEXT PRIMARY KEY, name TEXT, working_dir TEXT, provider_name TEXT, model_config_json TEXT);
    CREATE TABLE usage_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, created_timestamp INTEGER, model TEXT, input_tokens INTEGER, output_tokens INTEGER, total_tokens INTEGER, cache_read_tokens INTEGER, cache_write_tokens INTEGER, cost_source TEXT)`,
  rows: [['sessions', ['s1', 'Un titre', CWD, 'anthropic', { model_name: 'claude-essai-4-5' }]], ['usage_ledger', [1, 's1', T(1) / 1000, null, 100, 20, 190, 60, 10, 'provider']]] } } },
  { id: 'kimi', roots: (d) => ({ kimi: [d], home: HOME }), files: { 'kimi.json': { json: { work_dirs: [{ path: CWD }] } }, 'workspaces.json': { json: { workspaces: { alpha: { root: CWD } } } },
    'sessions/g/s1/wire.jsonl': { lines: [{ type: 'metadata' }, { timestamp: T(0) / 1000, message: { type: 'TurnBegin', payload: { user_input: 'Range le code' } } }, { timestamp: T(1) / 1000, message: { type: 'StatusUpdate', payload: { message_id: 'a', token_usage: { input_other: 10, input_cache_read: 60, input_cache_creation: 2, output: 20 } } } }] },
    'sessions/alpha/s2/agents/main/wire.jsonl': { lines: [{ type: 'llm.request', time: T(1), model: 'kimi-code/kimi-essai' }, { type: 'usage.record', usageScope: 'turn', time: T(1), model: '__kimi_env_model__', usage: { inputOther: 10, inputCacheRead: 60, inputCacheCreation: 2, output: 20 } }] } } },
  { id: 'openclaw', roots: (d) => ({ openclaw: d, home: HOME }), files: { 'main/sessions/s1.jsonl': { lines: [{ type: 'session', id: 's1' }, { type: 'message', message: { role: 'user', content: 'Range le code' } },
    { type: 'message', id: 'a', timestamp: iso(1), message: { role: 'assistant', provider: 'anthropic', model: 'claude-essai-4-5', timestamp: T(1), usage: { input: 10, cacheRead: 60, cacheWrite: 2, output: 20 } } }] } },
  bases: { 'main/agent/openclaw-agent.sqlite': { sql: `CREATE TABLE session_windows (session_id TEXT PRIMARY KEY, model TEXT, model_provider TEXT, display_name TEXT);
    CREATE TABLE transcript_events (session_id TEXT, seq INTEGER, event_json TEXT, event_zstd BLOB, created_at INTEGER, PRIMARY KEY (session_id, seq))`,
  rows: [['transcript_events', ['s1', 1, { type: 'message', id: 'b', timestamp: iso(2), message: { role: 'assistant', provider: 'anthropic', model: 'claude-essai-4-5', timestamp: T(2), usage: { input: 10, cacheRead: 60, cacheWrite: 2, output: 30 } } }, null, T(1)]]] } } },
  { id: 'droid', roots: (d) => ({ droid: d, home: HOME }), files: { '--a--/s1.jsonl': { lines: [{ type: 'session_start', id: 's1', title: 'Range le code', cwd: CWD }] },
    '--a--/s1.settings.json': { json: { model: 'custom:Claude-Essai-4.5-[Anthropic]-0', providerLock: 'anthropic', tokenUsage: { inputTokens: 10, cacheReadTokens: 60, cacheCreationTokens: 2, outputTokens: 20, thinkingTokens: 5 } } } } },
  { id: 'mistral-vibe', roots: (d) => ({ 'mistral-vibe': d, home: HOME }), files: {
    'session_1/meta.json': { json: { session_id: 's1', title: 'Un titre', environment: { working_directory: CWD }, config: { active_model: 'mistral-essai' }, stats: { session_prompt_tokens: 100, session_cached_tokens: 60, session_completion_tokens: 20 } } },
    'unified/s2/meta.json': { json: { session_id: 's2', config: { active_model: '', models: { 'autre-essai': {} } } } }, 'unified/s2/CURRENT': { json: { generation: '2' } },
    'unified/s2/generations/2/projection-state.json': { json: { snapshot: { session: { tokenUsage: { inputTokens: 200, outputTokens: 30, cachedInputTokens: 40 } } } } },
    'unified/s2/journal/001.jsonl': { lines: [{ type: 'action_result', payload: { result: { type: 'completion_succeeded', result: { usage: { input_tokens: 50, cached_input_tokens: 10, cache_write_tokens: 5, output_tokens: 5, reasoning_tokens: 1 } } } } }] } } },
  { id: 'zed', roots: (d) => ({ zed: d, home: HOME }), files: {}, bases: { 'threads/threads.db': { sql: 'CREATE TABLE threads (id TEXT PRIMARY KEY, summary TEXT, updated_at TEXT, folder_paths TEXT, data_type TEXT, data BLOB)',
    rows: [['threads', ['f1', '', iso(1), CWD, 'json', { title: 'Un titre', model: { provider: 'zed.dev', model: 'claude-essai-4-5' }, request_token_usage: { a: use, b: use } }]]] } } },
  { id: 'hermes', roots: (d) => ({ hermes: d, home: HOME }), files: {}, bases: { 'state.db': {
    sql: `CREATE TABLE sessions (id TEXT PRIMARY KEY, title TEXT, started_at REAL, ended_at REAL, model TEXT, billing_provider TEXT, input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER, cache_write_tokens INTEGER, reasoning_tokens INTEGER)`,
    rows: [['sessions', ['s1', 'Un titre', T(0) / 1000, T(1) / 1000, 'claude-essai-4-5', 'anthropic', 10, 20, 60, 2, 1]]] } } },
];

const cell = (v) => (v === undefined || v === null ? null : typeof v === 'boolean' ? Number(v) : typeof v !== 'object' ? v : v.pb ? pb(v.pb) : Buffer.isBuffer(v) ? v : JSON.stringify(v));
/** Écrit un de ces journaux sous dir. spoil(octets) : ce qui est fait de chaque fichier texte juste avant de l'écrire. */
export function plant({ files, bases = {} }, dir, spoil = (b) => b) {
  const place = (rel) => { const p = join(dir, rel); mkdirSync(dirname(p), { recursive: true }); return p; };
  for (const [rel, f] of Object.entries(files)) writeFileSync(place(rel), spoil(Buffer.from('lines' in f ? f.lines.map((l) => JSON.stringify(l) + '\n').join('') : 'json' in f ? JSON.stringify(f.json) ?? '' : String(f.text ?? ''))));
  for (const [rel, { sql, rows }] of Object.entries(bases)) {
    rmSync(place(rel), { force: true });
    const db = new DatabaseSync(place(rel));
    db.exec(`PRAGMA journal_mode=MEMORY; PRAGMA synchronous=OFF; ${sql}`);
    for (const [table, values] of rows) try { db.prepare(`INSERT OR REPLACE INTO ${table} VALUES (${values.map(() => '?')})`).run(...values.map(cell)); } catch { /* SQLite refuse cette valeur : l'outil n'aurait pas pu l'écrire */ }
    db.close();
  }
}
