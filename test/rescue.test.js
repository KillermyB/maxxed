// Base abîmée, occupée, interdite ou sans place : ce qui se répare, et ce qui ne doit surtout pas l'être.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { chmodSync, closeSync, existsSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, statSync, truncateSync, utimesSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { explain, openStore } from '../src/store.js';
import { doubt, keepCopy, openSafely, verify } from '../src/rescue.js';
import { span } from '../src/queries.js';
import { freeze, thaw, WINDOWS } from './aide.js';

const price = () => ({ cost: 1, parts: {}, noCacheCost: 1, priced: true });
const ev = (i, o = {}) => ({ id: `cc:msg_${String((i * 7919) % 100_000).padStart(6, '0')}`, ts: Date.UTC(2026, 10, 1 + (i % 40), 10), source: 'claude-code', provider: 'anthropic', sessionId: `s${i % 9}`, sessionTitle: 'Essai', output: 10, ...o });
const place = (t) => { const dir = mkdtempSync(join(tmpdir(), 'maxxed-base-')); t.after(() => { thaw(dir); rmSync(dir, { recursive: true, force: true }); }); return { dir, path: join(dir, 'data.db') }; };
const count = (s) => s.db.prepare('SELECT COUNT(*) n FROM events').get().n;
const aside = (dir) => readdirSync(dir).filter((n) => /abimee-\d{4}-\d\d-\d\d-\d{6}$/.test(n));
function fill(path, n) {
  const s = openStore(path);
  s.importEvents(Array.from({ length: n }, (_, i) => ev(i)), '/a', price);
  s.set('settings', { displayCurrency: 'CHF', profile: { name: 'Essai' } });
  s.set('lastScan', 1);
  s.saveReport({ project: 'Cloud', ts: 1, threads: [] });
  s.db.exec("CREATE TABLE IF NOT EXISTS focus_sessions (id TEXT PRIMARY KEY, task TEXT) WITHOUT ROWID; INSERT INTO focus_sessions VALUES ('f', 'Titre très privé')");
  s.set('promethee', { lastSync: 1, secret: 'Titre très privé' });
  s.refresh();
  return s;
}
/** Écrase une page d'appels sur `step`, ou une seule au milieu. */
function damage(path, step = Infinity) {
  const db = new DatabaseSync(path), size = db.prepare('PRAGMA page_size').get().page_size;
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  db.close();
  const file = readFileSync(path), pages = Array.from({ length: file.length / size }, (_, p) => p).filter((p) => p && file.subarray(p * size, (p + 1) * size).includes('cc:msg_'));
  const fd = openSync(path, 'r+');
  for (let i = Math.min(step, pages.length >> 1); i < pages.length; i += step) writeSync(fd, Buffer.alloc(size, 0x41), 0, size, pages[i] * size);
  closeSync(fd);
}

test('base abîmée, sans copie : ce qui se lit est gardé, l’ancienne reste à côté', (t) => {
  const { dir, path } = place(t);
  fill(path, 6000).close();
  damage(path, 10);
  const old = readFileSync(path), s = openSafely(path);
  assert.deepEqual([s.get('settings').displayCurrency, s.reports()[0].project, s.get('lastScan')], ['CHF', 'Cloud', null]);
  assert.ok(count(s) > 3000 && count(s) < 6000, `${count(s)} appels repris sur 6000`);
  s.refresh();
  assert.equal(s.summary()[0].title, 'Essai');
  assert.equal(s.summary().reduce((n, r) => n + r.calls, 0), count(s));
  assert.equal(aside(dir).length, 1);
  assert.deepEqual(readFileSync(join(dir, aside(dir)[0])), old);
  assert.match(s.get('avis'), new RegExp(`^Ta base était abîmée\\. .*${aside(dir)[0]}\\.$`));
  // Repris à moitié, l'historique de Promethee garderait un trou : il se relit chez lui.
  assert.equal(s.get('promethee'), null);
  assert.deepEqual(readdirSync(dir).filter((n) => /brouillon/.test(n)), []);
  s.close();
  const again = openSafely(path);
  assert.equal(aside(dir).length, 1);
  again.close();
});

test('base abîmée, avec copie : tout revient, plus ce qui a changé depuis', (t) => {
  const { dir, path } = place(t), s = fill(path, 6000);
  assert.equal(keepCopy(s, path), true);
  assert.equal(keepCopy(s, path), false); // une par jour
  s.set('settings', { displayCurrency: 'EUR' });
  s.close();
  damage(path, 10);
  const back = openSafely(path);
  assert.equal(count(back), 6000);
  assert.equal(back.get('settings').displayCurrency, 'EUR');
  assert.match(back.get('avis'), /copie de secours du \d/);
  back.close();
  // Copie illisible elle aussi, et base qui n'en est plus une : on repart de rien, sans bloquer.
  writeFileSync(`${path}.secours`, 'x'.repeat(9000));
  writeFileSync(path, 'x'.repeat(9000));
  for (const x of ['-wal', '-shm']) rmSync(path + x, { force: true });
  const empty = openSafely(path);
  assert.equal(count(empty), 0);
  assert.ok(aside(dir).length >= 1);
  empty.close();
});

test('la copie de secours ne garde rien de Promethee, et une base abîmée ne la remplace pas', (t) => {
  const { dir, path } = place(t), copy = `${path}.secours`, s = fill(path, 6000);
  keepCopy(s, path);
  assert.equal(readFileSync(copy).includes('Titre très privé'), false);
  assert.deepEqual(readdirSync(dir).filter((n) => n.includes('brouillon')), []);
  s.close();
  damage(path);
  utimesSync(copy, 1, 1);
  const before = readFileSync(copy), sick = openStore(path);
  assert.throws(() => keepCopy(sick, path), { kind: 'abimee' });
  assert.deepEqual(readFileSync(copy), before);
  sick.close();
});

test('occupée, interdite ou pleine : rien n’est renommé, et la vraie cause est dite', (t) => {
  const { dir, path } = place(t), sql = (errcode) => explain({ code: 'ERR_SQLITE_ERROR', errcode }, dir).kind;
  assert.deepEqual([5, 6, 261, 517, 13, 8, 14, 1032, 11, 26, 267, 1, 19].map(sql),
    ['occupee', 'occupee', 'occupee', 'occupee', 'pleine', 'refusee', 'refusee', 'refusee', 'abimee', 'abimee', 'abimee', undefined, undefined]);
  assert.equal(explain(Object.assign(new Error(), { code: 23 })).kind, undefined); // code d'une autre famille d'erreurs
  const s = fill(path, 50);
  // Base au maximum de sa taille : SQLite annule seul, et l'échec du ROLLBACK ne doit pas cacher la cause.
  s.db.exec(`PRAGMA max_page_count=${s.db.prepare('PRAGMA page_count').get().page_count}`);
  assert.throws(() => s.importEvents(Array.from({ length: 5000 }, (_, i) => ev(100 + i)), '/b', price), { kind: 'pleine', status: 507, message: /^Disque plein, / });
  assert.equal(count(s), 50);
  // Un jour qui ne peut pas être résumé n'empêche pas de lire les autres.
  s.db.exec("INSERT OR IGNORE INTO stale_days SELECT DISTINCT day FROM events; CREATE TRIGGER plein BEFORE DELETE ON stale_days BEGIN INSERT INTO kv VALUES ('gros', zeroblob(9000000)); END");
  s.refresh();
  assert.equal(s.summary().reduce((n, r) => n + r.calls, 0), 50);
  s.db.exec('DROP TRIGGER plein');
  s.close();
  freeze(dir);
  assert.throws(() => openSafely(path), { kind: 'refusee' });
  thaw(dir);
  assert.deepEqual(aside(dir), []);
  // Coupée net, elle est abîmée pour de bon.
  truncateSync(path, Math.floor(statSync(path).size / 8192) * 4096);
  openSafely(path).close();
  assert.equal(aside(dir).length, 1);
  assert.equal(existsSync(path), true);
});

test('disque plein au premier lancement d’une nouvelle version : les chiffres s’ouvrent sans rien créer dans la base', (t) => {
  const { path } = place(t), s = fill(path, 50);
  s.db.exec('DROP TABLE revisions'); // une base d'avant
  s.close();
  const alone = openStore(path, { alone: true });
  assert.equal(alone.db.prepare("SELECT COUNT(*) n FROM main.sqlite_schema WHERE name='revisions'").get().n, 0);
  assert.equal(span(alone, { models: [] }).firstEvent, Date.UTC(2026, 10, 1, 10));
  alone.close();
});

test('disque plein jusqu’au dernier octet : une base bien fermée se lit sans aucun fichier à côté', { skip: WINDOWS }, (t) => {
  const { dir, path } = place(t), s = fill(path, 50);
  s.db.exec("INSERT INTO stale_days VALUES ('2026-11-01')"); // un jour resté à résumer
  s.close();
  freeze(dir); // plus aucun fichier ne peut naître ici : SQLite échoue comme sur un disque plein
  const alone = openStore(path, { alone: true });
  assert.equal(count(alone), 50);
  assert.equal(span(alone, { models: [] }).firstEvent, Date.UTC(2026, 10, 1, 10));
  assert.throws(() => alone.set('settings', {}), { kind: 'pleine' });
  alone.close();
  thaw(dir);
  assert.deepEqual(readdirSync(dir), ['data.db']);
  // Des écritures attendent encore dans le -wal : les ignorer montrerait de vieux chiffres.
  writeFileSync(`${path}-wal`, 'x'); chmodSync(`${path}-wal`, 0);
  freeze(dir);
  assert.throws(() => openStore(path, { alone: true }));
});

test('grosse base copiée il y a peu : ouverte d’abord, contrôlée ensuite, et réparée à l’ouverture d’après', (t) => {
  const { dir, path } = place(t), mark = `${path}.a-verifier`, s = fill(path, 6000);
  s.close();
  let now = openSafely(path, 1000);
  assert.equal(now.unchecked, undefined); // sans copie, rien ne dit qu'elle a déjà été relue : contrôlée avant tout
  assert.equal(keepCopy(now, path), true);
  now.close();
  now = openSafely(path);
  assert.equal(now.unchecked, undefined); // petite : le contrôle ne coûte rien
  now.close();
  now = openSafely(path, 1000);
  assert.equal(now.unchecked, true);
  verify(now, path);
  assert.equal(existsSync(mark), false);
  now.close();
  damage(path);
  now = openSafely(path, 1000);
  assert.throws(() => verify(now, path), { kind: 'abimee', message: /Quitte et rouvre Maxxed/ });
  assert.equal(existsSync(mark), true);
  now.close();
  const back = openSafely(path, 1000);
  assert.deepEqual([count(back), aside(dir).length, existsSync(mark)], [6000, 1, false]);
  back.close();
  // Un doute sur une base saine : contrôlée, rien de réparé, et le mot s'efface. Une vieille copie ne rassure pas non plus.
  doubt(path);
  openSafely(path, 1000).close();
  assert.deepEqual([aside(dir).length, existsSync(mark)], [1, false]);
  utimesSync(`${path}.secours`, new Date(Date.now() - 8 * 864e5), new Date(Date.now() - 8 * 864e5));
  now = openSafely(path, 1000);
  assert.equal(now.unchecked, undefined);
  now.close();
});

test('une base abîmée en marche ne remplace jamais la bonne copie', (t) => {
  const { path } = place(t), copy = `${path}.secours`, s = fill(path, 6000);
  assert.equal(keepCopy(s, path), true);
  const old = new Date(Date.now() - 2 * 864e5), size = s.db.prepare('PRAGMA page_size').get().page_size;
  s.close(); utimesSync(copy, old, old);
  const good = readFileSync(copy), file = readFileSync(path);
  // Une page d'appels recopiée sur une autre : tout se lit encore, VACUUM et le contrôle rapide ne disent rien, et des appels manquent.
  const calls = Array.from({ length: file.length / size }, (_, p) => p * size).filter((at) => at && [10, 13].includes(file[at]) && file.subarray(at, at + size).includes('cc:msg_'));
  const half = calls.length >> 1; file.copy(file, calls[half], calls[half - 1], calls[half - 1] + size);
  writeFileSync(path, file);
  const hurt = openStore(path);
  assert.throws(() => keepCopy(hurt, path), { kind: 'abimee' });
  assert.equal(keepCopy(hurt, path), false); // le doute est noté : plus de copie avant la réparation
  hurt.close();
  assert.deepEqual(readFileSync(copy), good);
  const back = openSafely(path);
  assert.equal(count(back), 6000);
  back.close();
});
