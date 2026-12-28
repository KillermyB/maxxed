// Des journaux abîmés ou écrits pour nuire. Aucun ne doit arrêter Maxxed, fausser les comptes des autres outils ou occuper le Mac.
//   MAXXED_ESSAIS=2000 MAXXED_GRAINE=mot node --test test/pieges-journaux.test.js   pour chercher plus loin, avec d'autres hasards
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { listFiles, completeLines, modelOf } from '../src/readers/commun.js';
import { projectOf } from '../src/readers/claude-code.js';
import { readers } from '../src/readers/index.js';
import { openStore } from '../src/store.js';
import { answers, pricing, survives, take } from './abime.js';
import { corpus, HOME, plant } from './journaux.js';
import { costOf } from '../src/pricing.js';

const TRIES = Number(process.env.MAXXED_ESSAIS) || 25, SEED = process.env.MAXXED_GRAINE ?? 'maxxed';
const folder = (t) => { const dir = realpathSync(mkdtempSync(join(tmpdir(), 'maxxed-piege-'))); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir; };
const seedOf = (id) => corpus().find((s) => s.id === id), readerOf = (id) => readers.find((r) => r.id === id);
const price = (e) => costOf(pricing, e);

test('chaque outil lu a son journal de départ, et il est compté', async (t) => {
  assert.deepEqual(corpus().map((s) => s.id).sort(), readers.map((r) => r.id).sort());
  for (const s of corpus()) {
    const dir = folder(t), store = openStore(':memory:');
    plant(s, dir);
    assert.equal(await take(store, readerOf(s.id), s.roots(dir), new Map()), 0, s.id);
    assert.ok(answers(store).totals.tokens > 0, s.id);
    store.close();
  }
});

for (const s of corpus()) test(`${s.id} : ${TRIES} journaux abîmés au hasard`, async () => {
  for (let i = 0; i < TRIES; i++) {
    const failed = await survives(s, `${SEED}-${s.id}-${i}`);
    assert.equal(failed, null, failed && `${failed.name}, ${failed.step} : ${failed.e.stack}`);
  }
});

/** Lit ce journal modifié et rend l'écran d'ensemble. */
async function shown(t, id, change) {
  const dir = folder(t), s = seedOf(id), store = openStore(':memory:');
  t.after(() => store.close());
  change(s);
  plant(s, dir);
  await take(store, readerOf(id), s.roots(dir), new Map());
  return { totals: answers(store).totals, store, dir, s };
}
const LOG = 'projects/p/s1.jsonl';

test('un nombre de tokens impossible est écarté, sans emporter le reste du journal', async (t) => {
  for (const bad of [1e12, 1e16, 5e18, 1e300]) {
    const { store } = await shown(t, 'claude-code', (s) => { s.files[LOG].lines[2].message.usage.input_tokens = bad; });
    const rows = store.db.prepare("SELECT id, input FROM events WHERE id LIKE 'cc:%' ORDER BY id").all();
    assert.deepEqual(rows.map((r) => [r.id, r.input]), [['cc:m1', 0], ['cc:m2', 10], ['cc:m3', 10]], String(bad));
  }
  for (const bad of [1e12, 1e16, 5e18, 1e300]) {
    const { store } = await shown(t, 'pi', (s) => { s.files['sessions/--a--/1_s1.jsonl'].lines.push({ ...s.files['sessions/--a--/1_s1.jsonl'].lines[1], id: 'b', message: { ...s.files['sessions/--a--/1_s1.jsonl'].lines[1].message, usage: { input: bad, output: 1 } } }); });
    assert.equal(store.db.prepare('SELECT count(*) n FROM events').get().n, 1, String(bad));
  }
});

test('des milliers de très gros appels au même moment ne débordent pas la somme', () => {
  const store = openStore(':memory:'), ts = Date.parse('2026-05-04T08:00:00Z');
  store.importEvents(Array.from({ length: 10_000 }, (_, i) => ({ id: `g${i}`, ts, source: 'pi', provider: 'autre', model: 'x', sessionId: 's', input: 999_999_999_999, output: 1 })), 'gros', price);
  assert.ok(answers(store).totals.tokens > 9e15);
  store.close();
});

test('un cumul de session impossible ne cache pas les suivants', async (t) => {
  const sheet = '--a--/s1.settings.json', { store, dir, s } = await shown(t, 'droid', (d) => { d.files[sheet].json.tokenUsage.outputTokens = 1e300; });
  assert.equal(store.db.prepare('SELECT count(*) n FROM events').get().n, 0);
  s.files[sheet].json.tokenUsage.outputTokens = 4000;
  plant(s, dir);
  await take(store, readerOf('droid'), s.roots(dir), store.files('droid'));
  assert.equal(store.db.prepare('SELECT sum(output) n FROM events').get().n, 4000);
});

test('une date hors du temps est écartée', async (t) => {
  for (const at of ['9999-12-31T23:59:59Z', '+275760-09-13T00:00:00.000Z', '-271821-04-20T00:00:00.000Z', '1970-01-01T00:00:00Z']) {
    const { store } = await shown(t, 'pi', (s) => { s.files['sessions/--a--/1_s1.jsonl'].lines[1].timestamp = at; });
    assert.equal(store.db.prepare('SELECT count(*) n FROM events').get().n, 0, at);
  }
});

test('une base déjà abîmée par une version d’avant se répare à l’ouverture', (t) => {
  const path = join(folder(t), 'data.db'), ts = Date.parse('2026-05-04T08:00:00Z');
  let store = openStore(path);
  store.importEvents([{ id: 'bon', ts, source: 'pi', provider: 'autre', model: 'x', sessionId: 's', input: 5, output: 5 }, { id: 'mauvais', ts, source: 'pi', provider: 'autre', model: 'x', sessionId: 's', input: 6, output: 5 }], 'j', price);
  store.close();
  const db = new DatabaseSync(path);
  db.exec("UPDATE events SET input=5000000000000000000 WHERE id='mauvais'; DELETE FROM kv WHERE k='possible'; DELETE FROM stale_days");
  db.close();
  store = openStore(path);
  assert.equal(answers(store).totals.tokens, 10);
  store.close();
});

test('un modèle qui porte le nom d’une fonction de JavaScript est un modèle comme un autre', async (t) => {
  for (const model of ['constructor', 'toString', 'hasOwnProperty']) {
    const { store } = await shown(t, 'claude-code', (s) => { s.files[LOG].lines[4].modelUsage[model] = { inputTokens: 40, outputTokens: 2 }; s.files[LOG].lines[2].message.model = model; });
    assert.ok(store.db.prepare('SELECT count(*) n FROM events WHERE model=?').get(model).n >= 1, model);
  }
});

test('les fichiers annexes d’un outil peuvent contenir n’importe quoi', async (t) => {
  const odd = [null, [], 5, 'x', { samples: 'x', entries: 'x', projects: null }, { samples: [null, { t: 'x' }, { t: 5 }], entries: [null, { sessionId: { toString: 1 } }] }];
  for (const json of odd) {
    const dir = folder(t), s = seedOf('claude-code');
    for (const f of ['app/plan-usage-history.json', 'app/local-agent-mode-sessions/o/remote-session-spaces.json', 'app/claude-code-sessions/o/u/local_1.json']) s.files[f] = { json };
    s.files['app/claude-code-sessions/o/u/local_2.json'] = { json: { cliSessionId: 's1', title: { toString: 1 }, bridgeSessionIds: [{ toString: 1 }] } };
    plant(s, dir);
    const r = readerOf('claude-code'), roots = s.roots(dir), store = openStore(':memory:');
    assert.equal(await take(store, r, roots, new Map()), 0);
    assert.ok((await r.coverage({ roots, settings: {} })).length > 2);
    await r.limits({ roots, settings: {} }); await r.history({ roots });
    store.close();
    const { totals } = await shown(t, 'gemini-cli', (g) => { g.files['projects.json'] = { json }; });
    assert.equal(totals.calls, 2);
  }
});

test('un chemin sur un serveur, écrit dans un journal, n’est jamais cherché sur le réseau', (t) => {
  // Le dossier existe et porte un .git : le trouver prouverait que le disque a été interrogé. Deux barres, c'est un serveur pour Windows.
  const dir = folder(t).replaceAll('\\', '/');
  mkdirSync(join(dir, '.git'));
  mkdirSync(join(dir, 'a/b'), { recursive: true });
  assert.equal(projectOf(`${dir}/a/b`, HOME).path, dir);
  assert.notEqual(projectOf(`/${dir}/a/b`, HOME).path, `/${dir}`);
  assert.deepEqual(projectOf('//serveur/partage/Projet/sous', HOME), { name: 'Projet', path: '//serveur/partage/Projet', weak: false });
  for (const odd of ['//serveur', '//serveur/', '//serveur/partage', '//serveur/partage/', '//', '///', '//?/UNC/serveur/partage/x']) assert.equal(typeof projectOf(odd, HOME).name, 'string', odd);
  // WSL et la forme longue d'un disque restent d'ici
  assert.equal(projectOf('//wsl$/Ubuntu/home/moi/Projet', HOME).path, '//wsl$/Ubuntu/home/moi/Projet');
  assert.equal(projectOf('//?/C:/Travail', HOME).path, '//?/C:/Travail');
});

test('des textes écrits pour ralentir la lecture sont traités aussitôt', async (t) => {
  const start = Date.now(), n = 20_000;
  for (const path of ['/scratch-workspaces/'.repeat(n), `/scratch-workspaces/x${'/scratch-2026-12-12-'.repeat(n)}`, '/.claude/worktrees/\n'.repeat(n), '/a'.repeat(n), '/a'.repeat(2000)]) assert.equal(typeof projectOf(path, HOME).name, 'string');
  for (const name of ['-v1'.repeat(n), 'a-'.repeat(n), '@'.repeat(n), '['.repeat(n)]) modelOf(`claude-${name}x`);
  for (const [id, path] of [['droid', '--a--/s1.settings.json'], ['claude-code', null], ['antigravity', null]]) await shown(t, id, (s) => {
    if (path) s.files[path].json.model = '['.repeat(n * 5) + '-'.repeat(n * 5) + 'x';
    else if (id === 'claude-code') s.files[LOG].lines[4].modelUsage = { ['['.repeat(n * 5)]: { inputTokens: 5 } };
    else Object.values(s.bases)[0].rows.at(-1)[1][1].pb[1][21] = '('.repeat(n * 5);
  });
  assert.ok(Date.now() - start < 5000, `${Date.now() - start} ms`);
});

test('une ligne sans fin est passée sans remplir la mémoire, et la suite est lue', async (t) => {
  const path = join(folder(t), 'l.jsonl'), out = [];
  writeFileSync(path, `un\n${'x'.repeat(3_000_000)}\ndeux\n${'y'.repeat(3_000_000)}`);
  for await (const { line, end } of completeLines(path, 0, statSync(path).size, () => {}, 1_000_000)) out.push([line.toString(), end]);
  assert.deepEqual(out, [['un', 3], ['deux', 3_000_009]]);
});

test('un journal de 3 Go sans ligne ni sens ne prend ni la mémoire ni le tour des autres', async (t) => {
  const dir = folder(t), s = seedOf('pi'), log = 'sessions/--a--/1_s1.jsonl', one = JSON.stringify({ ...s.files[log].lines[1], id: 'z', timestamp: '2026-05-04T09:00:00.000Z' });
  plant(s, dir);
  const grow = (rel) => { try { truncateSync(join(dir, rel), 3e9); } catch (e) { if (e.code !== 'ENOSPC') throw e; t.skip('disque plein'); } };
  if (process.platform === 'win32') return t.skip('Windows écrirait vraiment les 3 Go');
  grow(log);
  appendFileSync(join(dir, log), `\n${one}\n`);
  let top = 0;
  const before = process.memoryUsage().rss, watch = setInterval(() => { top = Math.max(top, process.memoryUsage().rss - before); }, 20), store = openStore(':memory:');
  await take(store, readerOf('pi'), s.roots(dir), new Map());
  clearInterval(watch);
  assert.equal(store.db.prepare('SELECT count(*) n FROM events').get().n, 2);
  assert.ok(top < 1e9, `${Math.round(top / 1e6)} Mo`);
  // Un document JSON se lit d'un bloc : trop lourd, il est sauté et dit
  const d = seedOf('droid');
  plant(d, dir);
  truncateSync(join(dir, '--a--/s1.settings.json'), 3e8);
  assert.equal(await take(store, readerOf('droid'), d.roots(dir), new Map()), 1);
  store.close();
});

test('liens en boucle, liens vers un périphérique et tuyaux ne bloquent pas la lecture', { skip: process.platform === 'win32', timeout: 20_000 }, async (t) => {
  const dir = folder(t), s = seedOf('pi');
  plant(s, dir);
  symlinkSync(dir, join(dir, 'sessions/boucle'));
  symlinkSync('soi.jsonl', join(dir, 'sessions/soi.jsonl'));
  symlinkSync('/dev/zero', join(dir, 'sessions/zero.jsonl'));
  symlinkSync('/dev/null', join(dir, 'sessions/nul.jsonl'));
  execFileSync('mkfifo', [join(dir, 'sessions/tuyau.jsonl')]);
  assert.deepEqual((await listFiles(join(dir, 'sessions'), /\.jsonl$/)).map((f) => f.rel), ['--a--/1_s1.jsonl']);
  const store = openStore(':memory:');
  assert.equal(await take(store, readerOf('pi'), s.roots(dir), new Map()), 0);
  assert.equal(store.db.prepare('SELECT count(*) n FROM events').get().n, 1);
  store.close();
});
