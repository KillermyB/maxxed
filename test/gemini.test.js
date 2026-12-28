import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { coverage, detect, scan } from '../src/readers/gemini-cli.js';
import { reopen, shut } from './aide.js';

const HOME = '/tmp/tmt-faux-home';
const at = (min) => new Date(Date.parse('2026-05-04T08:00:00Z') + min * 60000).toISOString();
const tokens = (input, cached, output, thoughts = 0, tool = 0) => ({ input, output, cached, thoughts, tool, total: input + output + thoughts + tool });
const head = (sid, o = {}) => ({ sessionId: sid, projectHash: 'h', startTime: at(0), lastUpdated: at(0), kind: 'main', ...o });
const user = (id, text) => ({ id, timestamp: at(0), type: 'user', content: [{ text }] });
const reply = (id, min, t, o = {}) => ({ id, timestamp: at(min), type: 'gemini', content: 'ok', model: 'gemini-essai', tokens: t, ...o });
const lines = (...l) => l.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)) + '\n').join('');

function sandbox(t) {
  const gemini = mkdtempSync(join(tmpdir(), 'tmt-gemini-'));
  t.after(() => rmSync(gemini, { recursive: true }));
  const roots = { gemini, home: HOME }, files = new Map();
  return {
    roots, files,
    put(rel, data) { const p = join(gemini, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); return p; },
    async run() {
      const batches = [];
      for await (const b of scan({ files, roots })) { batches.push(b); files.set(b.file.path, JSON.parse(JSON.stringify(b.file))); }
      return { batches, events: batches.flatMap((b) => b.events) };
    },
  };
}

test('cache retiré de l’entrée, réflexion ajoutée à la sortie, retour des outils ajouté à l’entrée', async (t) => {
  const s = sandbox(t);
  s.put('tmp/alpha/.project_root', `${HOME}/Documents/Alpha`);
  s.put('tmp/alpha/chats/session-a.jsonl', lines(head('s1'), user('u0', '/stats'), user('u1', 'Range  le\ncode'), reply('m1', 1, tokens(1000, 700, 50, 30, 5))));
  const { events: [e, ...rest] } = await s.run();
  assert.equal(rest.length, 0);
  assert.deepEqual([e.id, e.input, e.cacheRead, e.output, e.reasoning, e.cacheWrite5m, e.cacheWrite1h], ['gemini:m1', 305, 700, 80, 30, 0, 0]);
  assert.deepEqual([e.source, e.provider, e.model, e.kind, e.sessionId, e.sessionTitle, e.project], ['gemini-cli', 'google', 'gemini-essai', 'main', 's1', 'Range le code', 'Alpha']);
  assert.equal(e.ts, Date.parse(at(1)));
});

test('message réécrit par ses outils, retour en arrière, ligne illisible, appel vide', async (t) => {
  const s = sandbox(t);
  s.put('tmp/a/chats/session-a.jsonl', lines(head('s1'), reply('m1', 1, tokens(10, 0, 5)), '{"id":"x","tokens":', reply('m1', 1, tokens(10, 0, 5), { toolCalls: [] }),
    reply('m2', 2, tokens(20, 0, 5)), { $rewindTo: 'm1' }, reply('m3', 3, null), reply('m4', 4, tokens(0, 0, 0)), { $set: { summary: 'Un titre' } }));
  const { events } = await s.run();
  assert.deepEqual(events.map((e) => [e.id, e.sessionTitle]), [['gemini:m1', 'Un titre'], ['gemini:m2', 'Un titre']]);
});

test('reprise : seulement la suite, dernière ligne incomplète gardée pour plus tard, fichier inchangé muet', async (t) => {
  const s = sandbox(t);
  const p = s.put('tmp/a/chats/session-a.jsonl', lines(head('s1'), user('u1', 'Bonjour'), reply('m1', 1, tokens(10, 0, 5))));
  await s.run();
  assert.equal((await s.run()).batches.length, 0);
  const next = lines(reply('m2', 2, tokens(20, 0, 5)));
  appendFileSync(p, next.slice(0, 40));
  assert.deepEqual((await s.run()).events, []);
  appendFileSync(p, next.slice(40));
  const { events } = await s.run();
  assert.deepEqual(events.map((e) => [e.id, e.sessionId, e.sessionTitle]), [['gemini:m2', 's1', 'Bonjour']]);
});

test('journal réécrit : relu du début, sans effacer les appels déjà comptés', async (t) => {
  const s = sandbox(t);
  s.put('tmp/a/chats/session-a.jsonl', lines(head('s1'), reply('m1', 1, tokens(10, 0, 5)), reply('m2', 2, tokens(20, 0, 5))));
  await s.run();
  s.put('tmp/a/chats/session-a.jsonl', lines(head('s1'), reply('m2', 2, tokens(20, 0, 5)), reply('m3', 3, tokens(30, 0, 5)), { $set: { summary: 'Plus long que le journal de départ' } }));
  const { batches, events } = await s.run();
  assert.deepEqual(events.map((e) => e.id), ['gemini:m2', 'gemini:m3']);
  assert.equal(batches[0].reset, false);
});

test('ancien format .json, puis sa reprise en .jsonl : mêmes identifiants', async (t) => {
  const s = sandbox(t);
  const doc = { ...head('s1'), summary: 'Titre', messages: [user('u1', 'Salut'), reply('m1', 1, tokens(10, 4, 5))] };
  s.put('tmp/a/chats/session-a.json', JSON.stringify(doc, null, 2));
  s.put('tmp/a/chats/session-b.json', '{"sessionId": "coupé');
  assert.deepEqual((await s.run()).events.map((e) => [e.id, e.input, e.sessionTitle]), [['gemini:m1', 6, 'Titre']]);
  s.put('tmp/a/chats/session-a.jsonl', lines(head('s1'), { $set: { messages: doc.messages } }, reply('m2', 2, tokens(10, 4, 5))));
  assert.deepEqual((await s.run()).events.map((e) => e.id), ['gemini:m1', 'gemini:m2']);
});

test('sous-agents, même imbriqués : rattachés à la session de départ, sans changer son titre', async (t) => {
  const s = sandbox(t);
  s.put('tmp/a/chats/session-a.jsonl', lines(head('s1')));
  s.put('tmp/a/chats/s1/s2.jsonl', lines(head('s2', { kind: 'subagent' }), user('u1', 'Consigne'), reply('m1', 1, tokens(10, 0, 5))));
  s.put('tmp/a/chats/s2/s3.jsonl', lines(head('s3', { kind: 'subagent' }), reply('m2', 1, tokens(10, 0, 5))));
  const { events } = await s.run();
  assert.deepEqual(events.map((e) => [e.id, e.kind, e.sessionId, e.sessionTitle]), [['gemini:m1', 'subagent', 's1', null], ['gemini:m2', 'subagent', 's1', null]]);
});

test('projet : registre, empreinte du chemin, nom court, inconnu', async (t) => {
  const s = sandbox(t);
  const hash = (x) => createHash('sha256').update(x).digest('hex');
  s.put('projects.json', JSON.stringify({ projects: { [`${HOME}/Documents/Beta`]: 'beta' } }));
  for (const [i, slug] of ['beta', hash(`${HOME}/Documents/Beta`), hash('/ailleurs'), 'gamma'].entries()) {
    s.put(`tmp/${slug}/chats/session-${i}.jsonl`, lines(head(`s${i}`), reply(`m${i}`, i, tokens(10, 0, 5))));
  }
  const { events } = await s.run();
  assert.deepEqual(events.sort((a, b) => a.ts - b.ts).map((e) => e.project), ['Beta', 'Beta', 'Sans projet', 'gamma']);
});

test('detect et couverture : rien sans session, même si le dossier existe', async (t) => {
  const s = sandbox(t);
  const none = { found: false, sessions: 0, lastUsed: null };
  assert.deepEqual(await detect({ roots: join(s.roots.gemini, 'absent') }), none);
  s.put('settings.json', '{}');
  s.put('tmp/a/logs.json', '[]');
  assert.deepEqual(await detect({ roots: s.roots }), none);
  assert.deepEqual(await coverage({ roots: s.roots }), []);
  assert.equal((await s.run()).batches.length, 0);
  s.put('tmp/a/chats/session-a.jsonl', lines(head('s1')));
  s.put('tmp/a/chats/s1/s2.jsonl', lines(head('s2')));
  const d = await detect({ roots: s.roots });
  assert.deepEqual([d.found, d.sessions, d.lastUsed > 0], [true, 1, true]);
  assert.deepEqual((await coverage({ roots: s.roots })).map((c) => c.status), ['measured', 'uncovered']);
});

test('un dossier fermé ne cache pas les autres sessions', async (t) => {
  const s = sandbox(t);
  s.put('tmp/a/chats/session-a.jsonl', '');
  const locked = dirname(s.put('tmp/b/chats/session-b.jsonl', ''));
  shut(locked);
  const [{ detail }] = await coverage({ roots: s.roots });
  reopen(locked);
  assert.match(detail, /^1 session, .* Il manque 1 dossier illisible\.$/);
});
