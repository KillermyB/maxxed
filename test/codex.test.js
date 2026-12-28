import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { scan, coverage, detect, history, limits } from '../src/readers/codex.js';
import { importFile } from '../src/readers/chatgpt-export.js';
import { resolveModel } from '../src/pricing.js';
import { reopen, shut } from './aide.js';

const T0 = Date.parse('2026-10-01T10:00:00Z');
const uuid = (ms, n) => {
  const h = ms.toString(16).padStart(12, '0');
  return `${h.slice(0, 8)}-${h.slice(8)}-7000-8000-${String(n).padStart(12, '0')}`;
};
const usage = (i, c, o, r = 0, w = 0) => ({
  input_tokens: i, cached_input_tokens: c, cache_write_input_tokens: w, output_tokens: o, reasoning_output_tokens: r, total_tokens: i + o,
});

// Petit écrivain de journal : garde l'ordinal et le total cumulé
function rollout(sid, born = T0, meta = {}) {
  const lines = [];
  let sum = [0, 0, 0, 0, 0];
  const j = {
    sid,
    add: (type, payload, ms = 5000) => { lines.push(JSON.stringify({ timestamp: new Date(born + ms).toISOString(), ordinal: lines.length, type, payload })); return j; },
    ev: (type, payload, ms) => j.add('event_msg', { type, ...payload }, ms),
    turn: (model, ms = 1500, at = born + ms) => j.add('turn_context', { turn_id: uuid(at, 9), model }, ms),
    count: (u, ms, total) => {
      const v = Object.values(u).slice(0, 5);
      sum = total ? Object.values(total).slice(0, 5) : sum.map((x, i) => x + v[i]);
      return j.ev('token_count', { info: { total_token_usage: usage(sum[0], sum[1], sum[3], sum[4], sum[2]), last_token_usage: u } }, ms);
    },
    text: () => lines.map((l) => l + '\n').join(''),
  };
  return j.add('session_meta', { id: sid, session_id: sid, timestamp: new Date(born).toISOString(), cwd: '/x/projet', originator: 'Codex Desktop', source: 'vscode', ...meta }, 0);
}

function home(t) {
  const codex = mkdtempSync(join(tmpdir(), 'tmt-codex-'));
  t.after(() => rmSync(codex, { recursive: true, force: true }));
  const put = (sid, data, folder = 'sessions/2026/10/01', ext = '.jsonl') => {
    const path = join(codex, folder, `rollout-2026-10-01T10-00-00-${sid}${ext}`);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, data);
    return path;
  };
  const files = new Map();
  const run = async (onSkip) => {
    const batches = [];
    for await (const b of scan({ files, roots: codex, onSkip })) { files.set(b.file.path, structuredClone(b.file)); batches.push(b); }
    return { batches, events: batches.flatMap((b) => b.events) };
  };
  return { codex, put, run };
}

const A = uuid(T0, 1);
const B = uuid(T0 + 60000, 2);

test('entrée hors cache, réémissions, info nulle, changement de modèle et de palier', async (t) => {
  const h = home(t);
  const j = rollout(A).ev('thread_settings_applied', { thread_id: A, thread_settings: { service_tier: 'default' } })
    .turn('gpt-a').count(usage(100, 60, 10, 4, 5), 5000).count(usage(0, 0, 0), 5100).ev('token_count', { info: null })
    .ev('thread_settings_applied', { thread_id: A, thread_settings: { service_tier: 'priority' } })
    .turn('gpt-b', 6000).count(usage(200, 100, 20), 7000);
  h.put(A, j.text());
  const { events } = await h.run();
  assert.equal(events.length, 2);
  const [a, b] = events;
  assert.deepEqual([a.model, a.input, a.cacheRead, a.cacheWrite5m, a.output, a.reasoning, a.speed], ['gpt-a', 35, 60, 5, 10, 4, 'standard']);
  assert.deepEqual([b.model, b.input, b.speed, b.kind, b.surface, b.project], ['gpt-b', 100, 'fast', 'main', 'Codex Desktop', 'projet']);
});

test('token_usage_record prime sur token_count et porte les compactions', async (t) => {
  const h = home(t);
  const rec = (id, u) => ['token_usage_record', { response_id: id, turn_id: uuid(T0 + 1500, 9), usage: u }];
  const j = rollout(A).turn('gpt-a').count(usage(50, 0, 5), 3000) // avant la mise à jour de Codex
    .add(...rec('resp_1', usage(100, 0, 10))).count(usage(100, 0, 10))
    .add(...rec('resp_compaction', usage(110, 100, 30)))
    .add(...rec('resp_2', usage(40, 0, 4))).count(usage(40, 0, 4));
  h.put(A, j.text());
  const { events } = await h.run();
  assert.deepEqual(events.map((e) => e.output), [5, 10, 30, 4]);
  assert.equal(events[2].id, 'resp_compaction');
});

test('historique recopié dans un sous-agent : seul le travail propre compte', async (t) => {
  const h = home(t);
  h.put(A, rollout(A).turn('gpt-a').count(usage(100, 0, 10)).text());
  const born = T0 + 60000;
  const j = rollout(B, born, { session_id: A, forked_from_id: A, source: { subagent: { thread_spawn: { parent_thread_id: A } } } })
    .add('session_meta', { id: A, timestamp: new Date(T0).toISOString(), cwd: '/y', source: 'vscode' }, 50)
    .turn('gpt-a', 60, T0 + 1500).count(usage(100, 0, 10), 60)
    .turn('gpt-b', 2000).count(usage(30, 0, 3), 5000);
  h.put(B, j.text());
  const { events } = await h.run();
  assert.deepEqual(events.map((e) => [e.sessionId, e.kind, e.output]).sort(), [[A, 'main', 10], [A, 'subagent', 3]]);
});

test('journal réécrit d’un bloc : les appels sont gardés, à l’heure de leur tour', async (t) => {
  const h = home(t);
  const at = T0 + 3600000;
  h.put(A, rollout(A).turn('gpt-a', 100, at).count(usage(10, 0, 1), 100).text());
  const { events } = await h.run();
  assert.deepEqual(events.map((e) => e.ts), [at]);
});

test('total remis à zéro : les appels suivants comptent', async (t) => {
  const h = home(t);
  h.put(A, rollout(A).turn('gpt-a').count(usage(500, 0, 50)).count(usage(20, 0, 2), 6000, usage(20, 0, 2)).text());
  assert.deepEqual((await h.run()).events.map((e) => e.output), [50, 2]);
});

test('revue automatique et son préfiltre noté chez le parent', async (t) => {
  const h = home(t);
  const u = usage(30, 0, 3);
  h.put(A, rollout(A).turn('gpt-a')
    .ev('raw_response_completed', { response_id: 'resp_pre', guardian: { model: 'gpt-mini' }, token_usage: usage(9, 0, 1) })
    .ev('raw_response_completed', { response_id: 'resp_rev', guardian: { model: 'codex-auto-review' }, token_usage: u }).text());
  h.put(B, rollout(B, T0 + 60000, { session_id: A, source: { subagent: { other: 'guardian' } } })
    .add('token_usage_record', { response_id: 'resp_rev', model: 'codex-auto-review', turn_id: uuid(T0 + 61500, 9), usage: u }).text());
  const { events } = await h.run();
  assert.ok(events.every((e) => e.kind === 'review' && e.sessionId === A));
  assert.deepEqual([...new Set(events.map((e) => e.id))].sort(), ['resp_pre', 'resp_rev']);
  assert.equal(events.find((e) => e.id === 'resp_pre').model, 'gpt-mini');
});

test('incrémental : reprise, ligne incomplète, fichier inchangé, réécriture', async (t) => {
  const h = home(t);
  const first = rollout(A).turn('gpt-a').count(usage(10, 0, 1)).text();
  const full = rollout(A).turn('gpt-a').count(usage(10, 0, 1)).count(usage(20, 0, 2), 9000).text();
  const path = h.put(A, first);
  assert.equal((await h.run()).events.length, 1);
  assert.equal((await h.run()).batches.length, 0);
  const rest = full.slice(first.length);
  appendFileSync(path, rest.slice(0, 80));
  let r = await h.run();
  assert.deepEqual([r.events.length, r.batches[0].reset], [0, false]);
  appendFileSync(path, rest.slice(80));
  r = await h.run();
  assert.deepEqual(r.events.map((e) => [e.output, e.model]), [[2, 'gpt-a']]);
  writeFileSync(path, rollout(A).turn('gpt-z').count(usage(77, 0, 7)).count(usage(1, 0, 1), 8000).count(usage(2, 0, 2), 9000).text());
  r = await h.run();
  assert.deepEqual([r.batches[0].reset, r.events.length, r.batches[0].file.offset], [true, 3, statSync(path).size]);
});

test('passage de .jsonl à .jsonl.zst, puis archivage : mêmes identifiants', async (t) => {
  const h = home(t);
  const text = rollout(A).turn('gpt-a').add('response_item', { type: 'message', content: 'x'.repeat(3e6) }).count(usage(10, 0, 1)).text();
  const path = h.put(A, text);
  const plain = (await h.run()).events;
  const zst = h.put(A, zstdCompressSync(text), undefined, '.jsonl.zst');
  assert.equal((await h.run()).batches.length, 0); // les deux coexistent : rien de plus
  rmSync(path);
  const packed = (await h.run()).events;
  assert.equal(plain.length, 1);
  assert.deepEqual(packed, plain);
  rmSync(zst);
  h.put(A, zstdCompressSync(text), 'archived_sessions', '.jsonl.zst');
  assert.deepEqual((await h.run()).events, plain);
});

test('.zst tronqué : ignoré, puis relu une fois complet', async (t) => {
  const h = home(t);
  const z = zstdCompressSync(rollout(A).turn('gpt-a').count(usage(10, 0, 1)).text());
  h.put(A, z.subarray(0, z.length - 20), undefined, '.jsonl.zst');
  assert.equal((await h.run()).batches.length, 0);
  h.put(A, z, undefined, '.jsonl.zst');
  assert.equal((await h.run()).events.length, 1);
});

test('recherches web, titres, worktree et couverture', async (t) => {
  const h = home(t);
  const tree = join(h.codex, 'worktrees/essai/Depot');
  mkdirSync(tree, { recursive: true });
  writeFileSync(join(tree, '.git'), 'gitdir: /x/Parent/.git/worktrees/Depot\n');
  const db = new DatabaseSync(join(h.codex, 'state_5.sqlite'));
  db.exec(`CREATE TABLE threads (id TEXT, title TEXT, name TEXT, source TEXT);
    INSERT INTO threads VALUES ('${A}', 'premier message', 'Nom choisi', 'vscode'), ('x', '', NULL, '{"subagent":{"other":"guardian"}}')`);
  db.close();
  const web = (item) => ['item_completed', { thread_id: A, turn_id: uuid(T0 + 1500, 9), item }];
  h.put(A, rollout(A, T0, { cwd: tree }).turn('gpt-a')
    .ev(...web({ type: 'WebSearch', action: { type: 'search' } }))
    .ev(...web({ type: 'Extension', kind: 'web.search', action: { type: 'search' } }))
    .ev(...web({ type: 'Extension', kind: 'web.search', action: { type: 'openPage' } }))
    .count(usage(10, 0, 1)).text());
  const [e] = (await h.run()).events;
  assert.deepEqual([e.webSearches, e.sessionTitle, e.project], [2, 'Nom choisi', 'Parent']);
  const status = Object.fromEntries((await coverage({ roots: h.codex })).map((c) => [c.id, c.status]));
  assert.deepEqual(status, {
    'codex-sessions': 'measured', 'codex-reviews': 'measured', 'codex-cloud': 'uncovered', chatgpt: 'uncovered', 'chatgpt-media': 'uncovered',
  });
});

test('export ChatGPT : contexte par branche, modèle, estimation', async (t) => {
  const h = home(t);
  const path = join(h.codex, 'conversations.json');
  const node = (id, parent, role, text, extra = {}) => [id, {
    parent, message: role && { id, author: { role }, create_time: 1.79e9, content: { content_type: 'text', parts: [text] }, metadata: {}, ...extra },
  }];
  writeFileSync(path, JSON.stringify([{
    conversation_id: 'c1', title: 'Essai', create_time: 1.79e9, default_model_slug: 'gpt-defaut',
    mapping: Object.fromEntries([
      node('racine', null, null), node('u', 'racine', 'user', 'a'.repeat(40)),
      node('r1', 'u', 'assistant', 'b'.repeat(80), { metadata: { model_slug: 'gpt-x' } }),
      node('r2', 'u', 'assistant', 'c'.repeat(20)), node('u2', 'r1', 'user', 'd'.repeat(40)), node('r3', 'u2', 'assistant', 'e'.repeat(4)),
    ]),
  }]));
  const events = await Array.fromAsync(importFile(path));
  assert.deepEqual(events.map((e) => [e.model, e.input, e.output]), [['gpt-x', 10, 20], ['gpt-defaut', 10, 5], ['gpt-defaut', 40, 1]]);
  assert.ok(events.every((e) => e.quality === 'estimated' && e.source === 'chatgpt' && e.ts === 1.79e12));
  writeFileSync(path, '[{"chat_messages":[]}]');
  await assert.rejects(Array.fromAsync(importFile(path)), /export ChatGPT/);
});

test('quota : dernier relevé de l’abonnement, sans les quotas propres à un modèle', async (t) => {
  const h = home(t), w = (used) => ({ used_percent: used, window_minutes: 10080, resets_at: 1800000000 });
  const line = (s, rate_limits) => JSON.stringify({ timestamp: new Date(T0 + s * 1000).toISOString(), type: 'event_msg', payload: { type: 'token_count', info: null, rate_limits } });
  h.put(A, [line(1, { limit_id: 'codex', primary: w(5), secondary: null }), line(2, { limit_id: 'codex', primary: w(7), secondary: null }), line(3, { limit_id: 'codex_autre', primary: w(99) }), '{"coupé'].join('\n'));
  assert.deepEqual(await limits({ roots: h.codex }), [{ provider: 'openai', minutes: 10080, used: 7, resetsAt: 18e11, at: T0 + 2000 }]);
});

test('quota : les relevés passés, compressés ou non, de la dernière formule seulement', async (t) => {
  const h = home(t), now = Date.now(), line = (days, used, plan_type) => JSON.stringify({ timestamp: new Date(now - days * 864e5).toISOString(), type: 'event_msg', payload: { type: 'token_count', rate_limits: { limit_id: 'codex', plan_type, primary: { used_percent: used, window_minutes: 10080, resets_at: null } } } });
  h.put(A, [line(50, 1, 'pro'), line(20, 90, 'plus'), line(9, 20, 'pro')].join('\n'));
  h.put(B, zstdCompressSync(Buffer.from(`${line(2, 40, 'pro')}\n{"coupé`)), undefined, '.jsonl.zst');
  const used = async (since) => (await history({ roots: h.codex, since })).map((l) => l.used).sort((a, b) => a - b);
  assert.deepEqual([await used(0), await used(now - 5 * 864e5), await history({ roots: join(h.codex, 'absent') })], [[20, 40], [40], []]);
});

test('detect : rien sans journal, sous-agents écartés quand la base est là', async (t) => {
  const h = home(t);
  const none = { found: false, sessions: 0, lastUsed: null };
  assert.deepEqual(await detect({ roots: join(h.codex, 'absent') }), none);
  writeFileSync(join(h.codex, 'config.toml'), '');
  assert.deepEqual(await detect({ roots: h.codex }), none);
  h.put(A, rollout(A).text());
  h.put(B, rollout(B).text(), 'archived_sessions');
  assert.equal((await detect({ roots: h.codex })).sessions, 2);
  const db = new DatabaseSync(join(h.codex, 'state_5.sqlite'));
  db.exec(`CREATE TABLE threads (id TEXT, source TEXT); INSERT INTO threads VALUES ('a', 'vscode'), ('b', '{"subagent":"review"}')`);
  db.close();
  const d = await detect({ roots: h.codex });
  assert.deepEqual([d.found, d.sessions, d.lastUsed > 0], [true, 1, true]);
});

test('dossier fermé, journal fermé ou tronqué : le reste est lu, et la couverture le dit', async (t) => {
  const h = home(t);
  const one = (n) => { const sid = uuid(T0, n); return [sid, rollout(sid).turn('gpt-5.5').count(usage(10, 0, n)).text()]; };
  h.put(...one(1));
  const closed = h.put(...one(2));
  const packed = zstdCompressSync(Buffer.from(one(3)[1].repeat(50)));
  h.put(uuid(T0, 3), packed.subarray(0, packed.length >> 1), undefined, '.jsonl.zst');
  const locked = dirname(h.put(...one(4), 'sessions/2026/10/02'));
  h.put(...one(5), 'archived_sessions');
  shut(closed);
  shut(locked);
  let skipped = 0;
  const { events } = await h.run(() => { skipped++; });
  assert.deepEqual([events.map((e) => e.output).sort(), skipped], [[1, 5], 2]);
  assert.match((await coverage({ roots: h.codex, skipped }))[0].detail, / Il manque 2 journaux illisibles et 1 dossier illisible\.$/);
  assert.deepEqual(await limits({ roots: h.codex }), []); // un journal fermé n'empêche pas de chercher les quotas
  reopen(closed);
  reopen(locked);
  assert.deepEqual((await h.run()).events.map((e) => e.output).sort(), [2, 4]);
});

test('fournisseur choisi dans Codex : hors de l’abonnement, sauf openai', async (t) => {
  const h = home(t);
  const as = (n, model_provider) => h.put(uuid(T0, n), rollout(uuid(T0, n), T0, { model_provider }).turn('gpt-5.5').count(usage(10, 0, n)).text());
  as(1, 'openai'); as(2, 'azure'); as(3, 'openrouter'); as(4, undefined);
  h.put(uuid(T0, 5), rollout(uuid(T0, 5), T0, { model_provider: 'openai' }).turn('gpt-5.5')
    .ev('thread_settings_applied', { thread_settings: { model_provider_id: 'amazon-bedrock' } }).count(usage(10, 0, 5)).text());
  const { events } = await h.run();
  assert.deepEqual(events.sort((a, b) => a.output - b.output).map((e) => e.provider), ['openai', 'autre', 'autre', 'openai', 'autre']);
});

test('Codex fermé : sa base est lue sans rien laisser à côté', async (t) => {
  const h = home(t);
  h.put(A, rollout(A).turn('gpt-5.5').count(usage(10, 0, 1)).text());
  const db = new DatabaseSync(join(h.codex, 'state_5.sqlite'));
  db.exec(`PRAGMA journal_mode = WAL; CREATE TABLE threads (id TEXT, title TEXT, name TEXT, source TEXT); INSERT INTO threads VALUES ('${A}', 'Mon titre', NULL, 'cli')`);
  db.close();
  const before = readdirSync(h.codex).sort();
  assert.equal((await h.run()).events[0].sessionTitle, 'Mon titre');
  await detect({ roots: h.codex });
  await coverage({ roots: h.codex });
  assert.deepEqual(readdirSync(h.codex).sort(), before);
});

test('les anciens modèles de Codex ont un tarif', () => {
  const pricing = JSON.parse(readFileSync(new URL('../data/pricing.json', import.meta.url), 'utf8'));
  for (const m of ['gpt-5', 'gpt-5-codex', 'gpt-5-mini', 'gpt-5.1-codex', 'gpt-5.1-codex-max', 'gpt-5.1-codex-mini', 'gpt-5.2-codex', 'codex-mini-latest', 'o3', 'o4-mini']) assert.equal(resolveModel(pricing, m)?.id, m);
});
