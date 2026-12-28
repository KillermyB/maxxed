import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { kilo, opencode, usageOf } from '../src/readers/opencode.js';

const { coverage, detect, scan } = opencode;

const HOME = '/tmp/tmt-faux-home';
const T0 = Date.parse('2026-05-04T08:00:00Z');
const at = (min) => T0 + min * 60000;
const tokens = (input, read, write, output, reasoning = 0, o = {}) => ({ input, output, reasoning, cache: { read, write }, ...o });
const v1 = (min, t, o = {}) => ({ role: 'assistant', providerID: 'openai', modelID: 'gpt-essai', time: { created: at(min) }, tokens: t, ...o });
const v2 = (min, t, o = {}) => ({ model: { providerID: 'openrouter', id: 'anthropic/claude-essai-4.5' }, time: { created: at(min) }, tokens: t, ...o });

const COLUMNS = 'id text primary key, parent_id text, directory text, title text, version text, time_created integer, time_updated integer';
const TABLES = {
  session: COLUMNS, session_v2: COLUMNS,
  message: 'id text primary key, session_id text, time_created integer, time_updated integer, data text',
  session_message: 'id text primary key, session_id text, type text, seq integer, time_created integer, time_updated integer, data text',
};

function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), 'tmt-opencode-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const roots = { opencode: dir, home: HOME }, files = new Map();
  return {
    dir, roots,
    json(rel, data) { const p = join(dir, 'storage', rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data)); },
    // work reçoit de quoi écrire dans la base, refermée ensuite : OpenCode est alors quitté
    base(work, name = 'opencode.db') {
      const db = new DatabaseSync(join(dir, name));
      db.exec('PRAGMA journal_mode = WAL');
      const make = (...names) => names.forEach((n) => db.exec(`CREATE TABLE IF NOT EXISTS ${n} (${TABLES[n]})`));
      const put = (table, row) => db.prepare(`INSERT OR REPLACE INTO ${table} (${Object.keys(row)}) VALUES (${Object.keys(row).map(() => '?')})`).run(...Object.values(row));
      work({
        db, make,
        session: (id, min, o = {}, table = 'session') => put(table, { id, parent_id: null, directory: `${HOME}/Documents/Alpha`, title: `Titre ${id}`, version: '1.4.0', time_created: at(min), time_updated: at(min), ...o }),
        message: (id, sid, data, updated = data.time.created) => put('message', { id, session_id: sid, time_created: data.time.created, time_updated: updated, data: JSON.stringify(data) }),
        next: (id, sid, type, data) => put('session_message', { id, session_id: sid, type, seq: 0, time_created: data.time.created, time_updated: data.time.created, data: JSON.stringify(data) }),
      });
      return db;
    },
    async run(onSkip) {
      const batches = [];
      for await (const b of scan({ files, roots, onSkip })) { batches.push(b); files.set(b.file.path, JSON.parse(JSON.stringify(b.file))); }
      return { batches, events: batches.flatMap((b) => b.events) };
    },
  };
}
const ids = (events) => events.map((e) => e.id.replace('opencode:', '')).sort();

test('compteurs : le sens de l’entrée et de la sortie suit la version', () => {
  const read = (t, o) => { const u = usageOf(t, o); return [u.input, u.cacheRead, u.cacheWrite5m, u.output, u.reasoning]; };
  // Avant la 1.0.62 : cache dans l’entrée, réflexion dans la sortie, sauf Anthropic (cache à part) et Google (réflexion à part)
  assert.deepEqual(read(tokens(100, 60, 0, 50, 30), { version: '0.15.3', provider: 'openai' }), [40, 60, 0, 50, 30]);
  assert.deepEqual(read(tokens(100, 600, 20, 50), { version: '0.15.3', provider: 'anthropic' }), [100, 600, 20, 50, 0]);
  assert.deepEqual(read(tokens(100, 60, 0, 50, 30), { version: '1.0.9', provider: 'google' }), [40, 60, 0, 80, 30]);
  // Session ouverte avant, continuée après : l’entrée plus petite que le cache prouve qu’il est déjà retiré
  assert.deepEqual(read(tokens(10, 60, 0, 50), { version: '0.15.3', provider: 'openai' }), [10, 60, 0, 50, 0]);
  assert.deepEqual(read(tokens(100, 60, 0, 50, 30), { version: '1.0.62', provider: 'openai' }), [100, 60, 0, 50, 30]);
  // Avec un total : réflexion comprise (1.2), puis à part (1.4)
  assert.deepEqual(read(tokens(40, 60, 0, 50, 30, { total: 150 }), { version: '1.2.0', provider: 'openai' }), [40, 60, 0, 50, 30]);
  assert.deepEqual(read(tokens(40, 60, 0, 20, 30, { total: 150 }), { version: '1.2.0', provider: 'openai' }), [40, 60, 0, 50, 30]);
  assert.deepEqual(read(tokens(40, 60, 5, 20, 30), { version: '0.15.3', provider: 'openai', v2: true }), [40, 60, 5, 50, 30]);
});

test('version 1 : sous-agents, fork, Claude Code piloté, lignes vides ou illisibles', async (t) => {
  const s = sandbox(t);
  s.base(({ db, make, session, message }) => {
    make('session', 'message');
    session('s1', 0);
    session('s2', 5, { parent_id: 's1', title: 'Child session - 2026' });
    session('s3', 20, { title: 'New session - 2026-05-04T08:20:00Z' }); // fork de s1
    message('a', 's1', v1(1, tokens(40, 60, 5, 20)));
    message('b', 's2', v1(6, tokens(10, 0, 0, 5), { providerID: 'google-vertex', modelID: 'gemini-essai' }));
    message('a2', 's3', v1(1, tokens(40, 60, 5, 20)));
    message('c', 's3', v1(21, tokens(10, 0, 0, 5), { providerID: 'amazon-bedrock', modelID: 'us.anthropic.claude-essai-4-5-20250929-v1:0' }));
    message('d', 's1', v1(2, tokens(10, 0, 0, 5), { providerID: 'claude-agent' }));
    message('e', 's1', v1(3, tokens(0, 0, 0, 0)));
    message('f', 's1', { role: 'user', time: { created: at(1) } });
    db.exec(`INSERT INTO message VALUES ('g', 's1', ${at(1)}, ${at(1)}, '{"tokens":{')`);
  }).close();
  const { events } = await s.run();
  const [a, b, c] = events;
  assert.deepEqual(ids(events), ['a', 'b', 'c']);
  assert.deepEqual([a.source, a.provider, a.model, a.input, a.cacheRead, a.cacheWrite5m, a.output, a.kind, a.sessionId, a.sessionTitle, a.project, a.ts],
    ['opencode', 'openai', 'gpt-essai', 40, 60, 5, 20, 'main', 's1', 'Titre s1', 'Alpha', at(1)]);
  assert.deepEqual([b.provider, b.model, b.kind, b.sessionId, b.sessionTitle], ['google', 'gemini-essai', 'subagent', 's1', 'Titre s1']);
  assert.deepEqual([c.provider, c.model, c.sessionId, c.sessionTitle], ['autre', 'claude-essai-4-5-20250929', 's3', null]);
});

test('reprise : réponse complétée sur place, base ouverte par OpenCode, aucun fichier laissé à côté', async (t) => {
  const s = sandbox(t);
  s.base(({ make, session, message }) => {
    make('session', 'message');
    session('s1', 0);
    message('a', 's1', v1(1, tokens(10, 0, 0, 5)));
    message('b', 's1', v1(30, tokens(0, 0, 0, 0)));
  }).close();
  assert.deepEqual(ids((await s.run()).events), ['a']);
  assert.deepEqual(readdirSync(s.dir), ['opencode.db']);
  assert.equal((await s.run()).batches.length, 0);
  const live = s.base(({ message }) => {
    message('b', 's1', v1(30, tokens(20, 0, 0, 5)), at(45));
    message('c', 's1', v1(46, tokens(30, 0, 0, 5)));
  });
  assert.deepEqual(ids((await s.run()).events), ['b', 'c']); // « a » n'est pas relu
  live.prepare('DELETE FROM session').run();
  const { batches } = await s.run();
  assert.deepEqual(batches.map((b) => b.reset), [false]); // une session effacée reste comptée
  live.close();
});

test('base recréée : relue du début', async (t) => {
  const s = sandbox(t);
  const fill = (...list) => s.base(({ make, session, message }) => {
    make('session', 'message');
    session('s1', 0);
    list.forEach((id, i) => message(id, 's1', v1(i + 1, tokens(10, 0, 0, 5))));
  }).close();
  fill('a', 'b', 'c');
  await s.run();
  rmSync(join(s.dir, 'opencode.db'));
  fill('d');
  assert.deepEqual(ids((await s.run()).events), ['d']);
});

test('version 2 : messages repris de la version 1 comptés une fois, compactions', async (t) => {
  const s = sandbox(t);
  s.base(({ make, session, message, next }) => {
    make('session', 'message', 'session_v2', 'session_message');
    session('s1', 0, { version: '1.2.0' });
    message('a', 's1', v1(1, tokens(40, 60, 0, 50, 30, { total: 150 })));
    session('s1', 0, { version: '1.2.0' }, 'session_v2');
    next('a', 's1', 'assistant', v2(1, tokens(40, 60, 0, 50, 30)));
    next('b', 's1', 'assistant', v2(2, tokens(40, 60, 0, 20, 30)));
    next('c', 's1', 'compaction', v2(3, tokens(10, 0, 0, 5), { model: undefined, status: 'failed' }));
    next('d', 's1', 'compaction', { status: 'running', time: { created: at(4) } });
    next('e', 's1', 'user', { text: 'x', time: { created: at(4) } });
  }).close();
  const { events } = await s.run();
  assert.deepEqual(events.map((e) => [e.id, e.provider, e.model, e.output]), [
    ['opencode:a', 'openai', 'gpt-essai', 50], ['opencode:b', 'autre', 'claude-essai-4-5', 50], ['opencode:c', 'autre', 'inconnu', 5]]);
  assert.equal((await detect({ roots: s.roots })).sessions, 1);
});

test('version 1 récente : une session écrite dans les deux tables compte une fois', async (t) => {
  const s = sandbox(t);
  s.base(({ make, session, message, next }) => {
    make('session', 'message', 'session_message');
    session('s1', 0);
    session('s2', 0);
    message('a', 's1', v1(1, tokens(10, 0, 0, 5)));
    next('autre-id', 's1', 'assistant', v2(1, tokens(10, 0, 0, 5)));
    next('b', 's2', 'assistant', v2(1, tokens(10, 0, 0, 5)));
  }).close();
  assert.deepEqual(ids((await s.run()).events), ['a', 'b']);
});

test('fichiers JSON, puis leur passage en base : mêmes identifiants', async (t) => {
  const s = sandbox(t);
  s.json('session/p/s1.json', { id: 's1', directory: `${HOME}/Documents/Alpha`, title: 'Titre', version: '0.15.3', time: { created: at(0) } });
  s.json('session/p/s2.json', { id: 's2', parentID: 's1', directory: `${HOME}/Documents/Alpha`, title: 'x', version: '0.15.3', time: { created: at(1) } });
  s.json('message/s1/a.json', { id: 'a', sessionID: 's1', ...v1(1, tokens(100, 60, 0, 50)) });
  s.json('message/s1/u.json', { id: 'u', sessionID: 's1', role: 'user', time: { created: at(1) } });
  s.json('message/s1/x.json', '{"id":"x"');
  s.json('message/s2/b.json', { id: 'b', sessionID: 's2', ...v1(2, tokens(10, 0, 0, 5)) });
  const { events } = await s.run();
  assert.deepEqual(events.map((e) => [e.id, e.input, e.kind, e.sessionId, e.sessionTitle]), [['opencode:a', 40, 'main', 's1', 'Titre'], ['opencode:b', 10, 'subagent', 's1', 'Titre']]);
  assert.equal((await s.run()).batches.length, 0);
  assert.equal((await detect({ roots: s.roots })).sessions, 2);
  s.json('message/s1/c.json', { id: 'c', sessionID: 's1', ...v1(3, tokens(10, 0, 0, 5)) });
  assert.deepEqual(ids((await s.run()).events), ['a', 'c']);
  s.base(({ make, session, message }) => {
    make('session', 'message');
    session('s1', 0, { version: '0.15.3' });
    message('a', 's1', v1(1, tokens(100, 60, 0, 50)));
  }).close();
  assert.deepEqual((await s.run()).events.map((e) => [e.id, e.input]), [['opencode:a', 40]]);
});

test('detect, couverture et base illisible : aucune erreur', async (t) => {
  const s = sandbox(t);
  const none = { found: false, sessions: 0, lastUsed: null };
  assert.deepEqual(await detect({ roots: join(s.dir, 'absent') }), none);
  writeFileSync(join(s.dir, 'opencode.db'), 'pas une base');
  assert.deepEqual(await detect({ roots: s.roots }), none);
  assert.deepEqual(await coverage({ roots: s.roots }), []);
  let skipped = 0;
  assert.equal((await s.run(() => { skipped++; })).batches.length, 0);
  assert.equal(skipped, 1);
  assert.match((await coverage({ roots: s.roots, skipped }))[0].detail, / Il manque 1 journal illisible\.$/);
  s.base(({ make, session }) => { make('session', 'message'); session('s1', 0); session('s2', 1, { parent_id: 's1' }); }, 'opencode-essai.db').close();
  assert.deepEqual(await detect({ roots: s.roots }), { found: true, sessions: 1, lastUsed: at(0) });
  assert.equal((await coverage({ roots: s.roots }))[0].status, 'measured');
});
