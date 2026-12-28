import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ohMyPi, pi as reader } from '../src/readers/pi.js';
import { reopen, shut } from './aide.js';

const { coverage, detect, scan } = reader;

const HOME = '/tmp/tmt-faux-home';
const at = (min) => new Date(Date.parse('2026-05-04T08:00:00Z') + min * 60000).toISOString();
const usage = (input, cacheRead, cacheWrite, output, o = {}) => ({ input, output, cacheRead, cacheWrite, totalTokens: input + output + cacheRead + cacheWrite, cost: { total: 0 }, ...o });
const head = (id, min = 0, o = {}) => ({ type: 'session', version: 3, id, timestamp: at(min), cwd: `${HOME}/Documents/Alpha`, ...o });
const entry = (id, min, message) => ({ type: 'message', id, parentId: null, timestamp: at(min), message });
const reply = (id, min, u, o = {}) => entry(id, min, { role: 'assistant', provider: 'openai-codex', model: 'gpt-essai', usage: u, content: [], ...o });
const lines = (...l) => l.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)) + '\n').join('');

function sandbox(t) {
  const pi = mkdtempSync(join(tmpdir(), 'tmt-pi-'));
  t.after(() => rmSync(pi, { recursive: true }));
  const roots = { pi, home: HOME }, files = new Map();
  return {
    roots, path: (rel) => join(pi, 'sessions', rel),
    put(rel, data) { const p = join(pi, 'sessions', rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); return p; },
    async run(onSkip) {
      const batches = [];
      for await (const b of scan({ files, roots, onSkip })) { batches.push(b); files.set(b.file.path, JSON.parse(JSON.stringify(b.file))); }
      return { batches, events: batches.flatMap((b) => b.events) };
    },
  };
}

test('compteurs, écritures de cache 1 h, modèles de passerelle, appels hors conversation', async (t) => {
  const s = sandbox(t);
  s.put('--a--/1_s1.jsonl', lines(head('s1'), entry('u', 0, { role: 'user', content: 'Range le code' }),
    reply('a', 1, usage(10, 100, 30, 50, { cacheWrite1h: 20, reasoning: 40 })),
    reply('b', 2, usage(1, 0, 0, 1), { provider: 'openrouter', model: 'anthropic/claude-essai-4.5' }),
    { type: 'usage', id: 'c', timestamp: at(3), kind: 'cache_warm', provider: 'anthropic', model: 'claude-essai-4-5', usage: usage(0, 500, 0, 0) },
    { type: 'compaction', id: 'd', timestamp: at(4), summary: '…', usage: usage(7, 0, 0, 3) },
    entry('e', 5, { role: 'toolResult', usage: usage(4, 0, 0, 2) })));
  const { events } = await s.run();
  assert.deepEqual(events.map((e) => [e.provider, e.model, e.input, e.cacheRead, e.cacheWrite5m, e.cacheWrite1h, e.output, e.reasoning]), [
    ['openai', 'gpt-essai', 10, 100, 10, 20, 50, 40], ['autre', 'claude-essai-4-5', 1, 0, 0, 0, 1, 0], ['anthropic', 'claude-essai-4-5', 0, 500, 0, 0, 0, 0],
    ['autre', 'claude-essai-4-5', 7, 0, 0, 0, 3, 0], ['autre', 'inconnu', 4, 0, 0, 0, 2, 0]]);
  assert.deepEqual([events[0].source, events[0].sessionId, events[0].sessionTitle, events[0].project, events[0].ts], ['pi', 's1', 'Range le code', 'Alpha', Date.parse(at(1))]);
});

test('reprise, ligne coupée, ligne illisible, journal réécrit avec d’autres ids', async (t) => {
  const s = sandbox(t);
  const p = s.put('--a--/1_s1.jsonl', lines(head('s1'), reply(undefined, 1, usage(10, 0, 0, 5)), '{"usage":', reply('z', 1, usage(0, 0, 0, 0))));
  const first = (await s.run()).events;
  assert.equal(first.length, 1);
  assert.equal((await s.run()).batches.length, 0);
  const next = lines({ type: 'session_info', id: 'n', timestamp: at(2), name: 'Un titre' }, reply('b', 2, usage(20, 0, 0, 5)));
  appendFileSync(p, next.slice(0, -30));
  assert.deepEqual((await s.run()).events, []);
  appendFileSync(p, next.slice(-30));
  assert.deepEqual((await s.run()).events.map((e) => [e.input, e.sessionId, e.sessionTitle]), [[20, 's1', 'Un titre']]);
  // Une session de la version 1 reçoit des ids quand Pi la rouvre
  s.put('--a--/1_s1.jsonl', lines(head('s1', 0, { version: 3 }), reply('nouveau', 1, usage(10, 0, 0, 5)), reply('b', 2, usage(20, 0, 0, 5)), reply('c', 3, usage(30, 0, 0, 5)), 'x'.repeat(200)));
  const { batches, events } = await s.run();
  assert.deepEqual([events.length, events[0].id, batches[0].reset], [3, first[0].id, false]);
});

test('fork : les messages recopiés restent à la session d’origine, sauf si elle a disparu', async (t) => {
  const s = sandbox(t);
  const old = reply('a', 1, usage(10, 0, 0, 5));
  const parentSession = s.put('--a--/1_s1.jsonl', lines(head('s1'), old));
  s.put('--a--/2_s2.jsonl', lines(head('s2', 10, { parentSession }), old, reply('b', 11, usage(20, 0, 0, 5))));
  s.put('--a--/3_s3.jsonl', lines(head('s3', 10, { parentSession: s.path('effacée.jsonl') }), reply('c', 1, usage(30, 0, 0, 5))));
  s.put('--a--/subagent-artifacts/x.jsonl', lines(head('s4'), reply('d', 1, usage(40, 0, 0, 5))));
  assert.deepEqual((await s.run()).events.map((e) => [e.input, e.sessionId]), [[10, 's1'], [20, 's2'], [30, 's3']]);
});

test('detect et couverture : rien sans session', async (t) => {
  const s = sandbox(t);
  const none = { found: false, sessions: 0, lastUsed: null };
  assert.deepEqual(await detect({ roots: join(s.roots.pi, 'absent') }), none);
  writeFileSync(join(s.roots.pi, 'settings.json'), '{}');
  assert.deepEqual(await detect({ roots: s.roots }), none);
  assert.deepEqual(await coverage({ roots: s.roots }), []);
  s.put('--a--/1_s1.jsonl', lines(head('s1')));
  assert.equal((await detect({ roots: s.roots })).sessions, 1);
  assert.equal((await coverage({ roots: s.roots }))[0].status, 'measured');
});

test('dossier ou journal fermé : les autres sont lus, et la couverture le dit', async (t) => {
  const s = sandbox(t);
  s.put('--a--/1_s1.jsonl', lines(head('s1'), reply('a', 1, usage(10, 0, 0, 5))));
  const closed = s.put('--a--/2_s2.jsonl', lines(head('s2'), reply('b', 1, usage(20, 0, 0, 5))));
  const locked = dirname(s.put('--b--/3_s3.jsonl', lines(head('s3'), reply('c', 1, usage(30, 0, 0, 5)))));
  s.put('--c--/4_s4.jsonl', lines(head('s4'), reply('d', 1, usage(40, 0, 0, 5))));
  shut(closed);
  shut(locked);
  let skipped = 0;
  assert.deepEqual((await s.run(() => { skipped++; })).events.map((e) => e.input), [10, 40]);
  assert.equal(skipped, 1);
  assert.match((await coverage({ roots: s.roots, skipped }))[0].detail, / Il manque 1 journal illisible et 1 dossier illisible\.$/);
  reopen(closed);
  reopen(locked);
});
