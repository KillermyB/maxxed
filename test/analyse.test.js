import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { reopen, shut } from './aide.js';

const SRC = new URL('../src/', import.meta.url).href;

test('l’analyse saute un journal impossible, et la couverture du service l’apprend', (t) => {
  let closed;
  const home = mkdtempSync(join(tmpdir(), 'tmt-analyse-'));
  t.after(() => { reopen(closed); rmSync(home, { recursive: true }); });
  const line = (type, payload) => JSON.stringify({ timestamp: '2026-10-01T10:00:05.000Z', type, payload }) + '\n';
  const rollout = (id, model) => {
    const p = join(home, `.codex/sessions/2026/10/01/rollout-${id}.jsonl`);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, line('session_meta', { id, timestamp: '2026-10-01T10:00:00.000Z', cwd: '/x' }) + line('turn_context', { model })
      + line('token_usage_record', { response_id: `r${id}`, usage: { input_tokens: 10, output_tokens: 5 } }));
    return p;
  };
  rollout('a', 'gpt-5.5');
  rollout('b', { x: 1 }); // refusé par la base, pas par le lecteur
  closed = rollout('c', 'gpt-5.5');
  shut(closed);
  rollout('d', 'gpt-5.5');
  // Un vrai processus : le dossier personnel se change par l'environnement, et l'analyse a son propre fil
  const script = `
    import { Worker } from 'node:worker_threads';
    import { coverage } from '${SRC}readers/codex.js';
    import { openStore } from '${SRC}store.js';
    const db = ${JSON.stringify(join(home, 'data.db'))};
    openStore(db).close();
    const error = await new Promise((ok, ko) => new Worker(new URL('${SRC}scan-worker.js'), { workerData: { db }, execArgv: [] }).on('message', (m) => m.done && ok(m.error)).on('error', ko));
    await new Promise((r) => setTimeout(r, 100));
    const store = openStore(db);
    console.log(JSON.stringify([error, store.db.prepare('SELECT COUNT(*) n FROM events').get().n, (await coverage())[0].detail]));
    store.close();`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 20_000, env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, TMT_WSL: '', TMT_DATA_DIR: home } });
  const [error, events, detail] = JSON.parse(r.stdout || JSON.stringify([r.stderr]));
  assert.deepEqual([error, events], [null, 2]);
  assert.match(detail, / Il manque 2 journaux illisibles\.$/);
});

test('le fil gardé ouvert voit ce qui change entre deux analyses, et se ferme quand on le lui dit', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'tmt-garde-')), path = join(home, '.codex/sessions/2026/10/01/rollout-a.jsonl'), db = join(home, 'data.db');
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const line = (type, payload) => JSON.stringify({ timestamp: '2026-10-01T10:00:05.000Z', type, payload }) + '\n';
  const reply = (n) => line('token_usage_record', { response_id: `r${n}`, usage: { input_tokens: 10, output_tokens: 5 } });
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, line('session_meta', { id: 'a', timestamp: '2026-10-01T10:00:00.000Z', cwd: '/x' }) + line('turn_context', { model: 'gpt-5.5' }) + reply(1));
  const script = `
    import { Worker } from 'node:worker_threads';
    import { once } from 'node:events';
    import { appendFileSync } from 'node:fs';
    import { openStore } from '${SRC}store.js';
    const db = ${JSON.stringify(db)}, path = ${JSON.stringify(path)}, seen = [];
    const store = openStore(db), w = new Worker(new URL('${SRC}scan-worker.js'), { workerData: { db, stay: true }, execArgv: [] });
    const done = () => new Promise((ok) => w.on('message', function f(m) { if (m.done) { w.off('message', f); seen.push(m.error ?? store.db.prepare('SELECT COUNT(*) n FROM events').get().n); ok(); } }));
    await done();
    for (const more of [${JSON.stringify(reply(2))}, '', ${JSON.stringify(reply(3) + reply(4))}]) { appendFileSync(path, more); w.postMessage('encore'); await done(); }
    w.postMessage('stop');
    await once(w, 'exit');
    store.close();
    console.log(JSON.stringify(seen));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 20_000, env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, TMT_WSL: '', TMT_DATA_DIR: home } });
  assert.deepEqual(JSON.parse(r.stdout || JSON.stringify(r.stderr)), [1, 2, 2, 4]);
});
