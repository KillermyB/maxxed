import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { coverage, detect, scan } from '../src/readers/qwen-code.js';
import { reopen, shut } from './aide.js';

const HOME = '/tmp/tmt-faux-home';
const at = (min) => new Date(Date.parse('2026-05-04T08:00:00Z') + min * 60000).toISOString();
const usage = (prompt, cached, candidates, thoughts, total) => ({ promptTokenCount: prompt, cachedContentTokenCount: cached, candidatesTokenCount: candidates, thoughtsTokenCount: thoughts, totalTokenCount: total });
const base = (uuid, min, o) => ({ uuid, parentUuid: null, sessionId: 's1', timestamp: at(min), cwd: `${HOME}/Documents/Alpha`, ...o });
const reply = (uuid, min, usageMetadata, o = {}) => base(uuid, min, { type: 'assistant', model: 'qwen-essai', usageMetadata, ...o });
const lines = (...l) => l.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)) + '\n').join('');

function sandbox(t) {
  const qwen = mkdtempSync(join(tmpdir(), 'tmt-qwen-'));
  t.after(() => rmSync(qwen, { recursive: true }));
  const roots = { qwen, home: HOME }, files = new Map();
  const path = (rel) => { const p = join(qwen, 'projects/a', rel); mkdirSync(dirname(p), { recursive: true }); return p; };
  return {
    roots, path,
    put(rel, data) { const p = path(rel); writeFileSync(p, data); return p; },
    async run() {
      const batches = [];
      for await (const b of scan({ files, roots })) { batches.push(b); files.set(b.file.path, JSON.parse(JSON.stringify(b.file))); }
      return { batches, events: batches.flatMap((b) => b.events) };
    },
  };
}

test('réflexion comprise ou non dans la sortie : le total tranche ; cache retiré de l’entrée', async (t) => {
  const s = sandbox(t);
  s.put('chats/s1.jsonl', lines(base('u', 0, { type: 'user', message: { role: 'user', parts: [{ text: 'Range le code' }] } }),
    reply('m1', 1, usage(1000, 600, 80, 30, 1080)), // comprise
    reply('m2', 2, usage(1000, 600, 50, 30, 1080)), // à part
    reply('m3', 3, usage(1000, 600, 50, 0, undefined)))); // pas de total
  const { events } = await s.run();
  assert.deepEqual(events.map((e) => [e.id, e.input, e.cacheRead, e.output, e.reasoning]),
    [['qwen:m1', 400, 600, 80, 30], ['qwen:m2', 400, 600, 80, 30], ['qwen:m3', 400, 600, 50, 0]]);
  const [e] = events;
  assert.deepEqual([e.source, e.provider, e.model, e.kind, e.project, e.sessionTitle], ['qwen-code', 'autre', 'qwen-essai', 'main', 'Alpha', 'Range le code']);
});

test('reprise, ligne coupée, ligne illisible, journal réécrit', async (t) => {
  const s = sandbox(t);
  const p = s.put('chats/s1.jsonl', lines(reply('m1', 1, usage(10, 0, 5, 0, 15)), '{"usageMetadata":', reply('m0', 1, usage(0, 0, 0, 0, 0))));
  assert.deepEqual((await s.run()).events.map((e) => e.id), ['qwen:m1']);
  assert.equal((await s.run()).batches.length, 0);
  const next = lines(reply('m2', 2, usage(10, 0, 5, 0, 15)));
  appendFileSync(p, next.slice(0, 50));
  assert.deepEqual((await s.run()).events, []);
  appendFileSync(p, next.slice(50));
  assert.deepEqual((await s.run()).events.map((e) => e.id), ['qwen:m2']);
  s.put('chats/s1.jsonl', lines(base('t', 3, { type: 'system', subtype: 'custom_title', systemPayload: { customTitle: 'Un titre' } }), reply('m2', 2, usage(10, 0, 5, 0, 15)), reply('m3', 3, usage(10, 0, 5, 0, 15)), 'x'.repeat(400)));
  const { batches, events } = await s.run();
  assert.deepEqual(events.map((e) => [e.id, e.sessionTitle]), [['qwen:m2', 'Un titre'], ['qwen:m3', 'Un titre']]);
  assert.equal(batches[0].reset, false);
});

test('branche, archive et sous-agents : rien en double', async (t) => {
  const s = sandbox(t);
  const m1 = reply('m1', 1, usage(10, 0, 5, 0, 15));
  const p = s.put('chats/s1.jsonl', lines(m1));
  s.put('chats/s2.jsonl', lines({ ...m1, sessionId: 's2', forkedFrom: { sessionId: 's1', messageUuid: 'm1' } }, reply('m2', 2, usage(10, 0, 5, 0, 15), { sessionId: 's2' })));
  s.put('chats/s3.jsonl', lines({ ...reply('m4', 1, usage(10, 0, 5, 0, 15)), sessionId: 's3', forkedFrom: { sessionId: 'effacée', messageUuid: 'm4' } }));
  s.put('subagents/s1/agent-x.jsonl', lines(base('u', 0, { type: 'user', message: { parts: [{ text: 'Consigne' }] } }), reply('m3', 3, usage(10, 0, 5, 0, 15), { isSidechain: true })));
  const { events } = await s.run();
  assert.deepEqual(events.map((e) => [e.id, e.sessionId, e.kind, e.sessionTitle]).sort(), [['qwen:m1', 's1', 'main', null], ['qwen:m2', 's2', 'main', null], ['qwen:m3', 's1', 'subagent', null], ['qwen:m4', 's3', 'main', null]]);
  renameSync(p, s.path('chats/archive/s1.jsonl'));
  assert.deepEqual((await s.run()).events.map((e) => [e.id, e.sessionId]), [['qwen:m1', 's1']]); // même identifiant : le magasin n'en garde qu'un
});

test('detect et couverture : rien sans session', async (t) => {
  const s = sandbox(t);
  const none = { found: false, sessions: 0, lastUsed: null };
  assert.deepEqual(await detect({ roots: join(s.roots.qwen, 'absent') }), none);
  s.put('chats/s1.runtime.json', '{}');
  assert.deepEqual(await detect({ roots: s.roots }), none);
  assert.deepEqual(await coverage({ roots: s.roots }), []);
  s.put('chats/s1.jsonl', '');
  s.put('subagents/s1/agent-x.jsonl', '');
  assert.equal((await detect({ roots: s.roots })).sessions, 1);
  assert.equal((await coverage({ roots: s.roots }))[0].status, 'measured');
});

test('un dossier fermé ne cache pas les autres sessions', async (t) => {
  const s = sandbox(t);
  s.put('chats/s1.jsonl', '');
  const locked = dirname(s.put('../b/chats/s2.jsonl', ''));
  shut(locked);
  const [{ detail }] = await coverage({ roots: s.roots });
  reopen(locked);
  assert.match(detail, /^1 session, .* Il manque 1 dossier illisible\.$/);
});
