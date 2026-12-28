// La base au démarrage : réparée si elle est abîmée, lue sans rien écrire si le disque est plein. Et une copie de secours par jour.
import { DatabaseSync } from 'node:sqlite';
import { constants, copyFileSync, linkSync, rmSync, statfsSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { COLS, dataDir, explain, localDay, openStore, swapSync } from './store.js';

const DAY = 864e5;
const FILE = () => join(dataDir(), 'data.db');
const copyOf = (path) => `${path}.secours`, draftOf = (path) => `${path}.brouillon-${process.pid}`;
const info = (path) => statSync(path, { throwIfNoEntry: false });
const remove = (path) => { for (const x of ['', '-wal', '-shm', '-journal']) rmSync(path + x, { force: true }); };
const sound = (db) => db.prepare('PRAGMA quick_check(1)').get().quick_check === 'ok';
/** Trois fois plus long : voit aussi une page remplacée par une autre de même taille. À part de l'app, ou quand il y a un doute. */
const intact = (db) => db.prepare('PRAGMA integrity_check(1)').get().integrity_check === 'ok';
// Refaits à l'ouverture ou à l'analyse suivante. Promethee se relit chez lui : repris à moitié, son historique garderait un trou.
const SKIP = new Set(['summary', 'pricingHash', 'lastScan', 'promethee', 'avis']);

// Contrôler une base la lit en entier : une demi-seconde pour 600 Mo, plusieurs si le disque vient de démarrer. Au-delà de cette taille, une base
// copiée il y a peu, donc relue sans faute, s'ouvre d'abord ; copy-worker.js la contrôle juste après, et un défaut laisse un mot pour l'ouverture suivante.
const BIG = 5e7, doubtOf = (path) => `${path}.a-verifier`;
/** Une page abîmée a été vue en marche : l'ouverture suivante contrôle et répare avant tout. */
export function doubt(path = FILE()) { try { writeFileSync(doubtOf(path), '', { mode: 0o600 }); } catch { /* disque plein : la page suivante qui ne se lit pas le redira */ } }
/** Le contrôle remis à plus tard. */
export function verify(store, path = FILE()) { if (!intact(store.db)) { doubt(path); throw explain({ code: 'ERR_SQLITE_ERROR', errcode: 11 }, dirname(path)); } }

/** store.unchecked : la base reste à contrôler, par `verify`. */
export function openSafely(path = FILE(), big = BIG) {
  const file = info(path), seen = file?.ino, age = Date.now() - (info(copyOf(path))?.mtimeMs ?? 0);
  const doubted = info(doubtOf(path)), later = file?.size > big && Math.abs(age) < 7 * DAY && !doubted;
  let store;
  try {
    store = openStore(path);
    if (later) return Object.assign(store, { unchecked: true });
    if ((doubted ? intact : sound)(store.db)) { rmSync(doubtOf(path), { force: true }); return store; }
  } catch (e) {
    const { kind } = explain(e, dirname(path));
    if (kind === 'pleine') { store?.close(); return openStore(path, { alone: true }); }
    if (kind !== 'abimee') throw e;
  }
  store?.close();
  repair(path, seen);
  rmSync(doubtOf(path), { force: true });
  return openStore(path);
}

/** Page ou table illisible : on passe. Disque plein, base occupée ou droits refusés : la réparation s'arrête sans rien toucher. */
function skip(e) { const { kind = 'abimee' } = explain(e); if (e.code !== 'ERR_SQLITE_ERROR' || kind !== 'abimee') throw e; }

/** Les lignes qui se lisent encore : depuis le début, puis depuis la fin si une page abîmée coupe la lecture. Rend true si tout est passé. */
function* readable(db, table, key, seen) {
  for (const order of [key.join(), key.map((k) => `${k} DESC`).join()]) {
    try { for (const row of db.prepare(`SELECT * FROM ${table} ORDER BY ${order}`).iterate()) { seen?.add(row.id); yield row; } return true; } catch (e) { skip(e); }
  }
  return false;
}
/** Entre deux pages abîmées, l'index par jour retrouve le reste, appel par appel. */
function* calls(db) {
  const seen = new Set();
  if (yield* readable(db, 'events', ['id'], seen)) return;
  let one, ids;
  try { one = db.prepare('SELECT * FROM events WHERE id=?'); ids = ['', ' DESC'].map((o) => db.prepare(`SELECT id FROM events INDEXED BY ev_day WHERE day=? ORDER BY id${o}`)); } catch (e) { return skip(e); }
  for (const d = new Date(2020, 0, 1, 12); +d < Date.now() + DAY; d.setDate(d.getDate() + 1)) {
    for (const list of ids) try {
      for (const { id } of list.iterate(localDay(d))) if (!seen.has(id)) {
        seen.add(id);
        let row; try { row = one.get(id); } catch (e) { skip(e); }
        if (row) yield row;
      }
      break;
    } catch (e) { skip(e); }
  }
}

/** Écrit à côté une base neuve : la copie de secours si elle est saine, plus ce que la base abîmée laisse encore lire. Puis échange les deux. */
function repair(path, seen) {
  const draft = draftOf(path), copy = info(copyOf(path));
  let lock;
  remove(draft);
  try {
    // Deux copies de Maxxed lancées ensemble : la seconde attend, puis garde la base que la première vient de réparer.
    lock = new DatabaseSync(`${path}.verrou`, { timeout: 60_000 });
    lock.exec('BEGIN EXCLUSIVE');
    if (info(path)?.ino !== seen) return;
    let from = null;
    if (copy) try {
      const db = new DatabaseSync(copyOf(path), { readOnly: true });
      try { if (intact(db)) from = copy.mtime; } finally { db.close(); }
    } catch (e) { if (explain(e, dirname(path)).kind !== 'abimee') throw e; }
    if (from) copyFileSync(copyOf(path), draft, constants.COPYFILE_FICLONE);
    const store = openStore(draft);
    try { salvage(path, store); } catch (e) { store.close(); throw e; }
    const now = new Date(), aside = `${path}.abimee-${localDay(now)}-${now.toTimeString().slice(0, 8).replaceAll(':', '')}`;
    store.set('avis', `Ta base était abîmée. ${from
      ? `Maxxed a repris sa copie de secours du ${from.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} et relit tes journaux.`
      : 'Maxxed en a refait une avec ce qui se lisait encore et relit tes journaux : des jours anciens peuvent manquer.'} L’ancienne est gardée à côté, sous le nom ${basename(aside)}.`);
    store.db.exec("DELETE FROM kv WHERE k='summary'"); // tout sera résumé de nouveau à l'ouverture
    store.close();
    // Le nom data.db existe à chaque instant : une coupure ici ne laisse pas repartir d'une base vide.
    try { linkSync(path, aside); } catch { swapSync(path, aside); }
    for (const x of ['-wal', '-shm']) if (info(path + x)) swapSync(path + x, aside + x);
    swapSync(draft, path);
  } catch (e) { throw explain(e, dirname(path)); } finally { lock?.close(); remove(draft); } // le verrou reste : l'effacer ferait échouer la copie qui l'attend. clearImports l'enlève plus tard
}

function salvage(path, store) {
  let old;
  try { old = new DatabaseSync(path, { readOnly: true, timeout: 10_000 }); } catch (e) { return skip(e); }
  const { db } = store, json = (v) => { try { return JSON.parse(v) !== null; } catch { return false; } };
  const put = (sql, rows, args, ok = () => true) => {
    const st = db.prepare(sql);
    store.tx(() => { for (const r of rows) if (ok(r)) try { st.run(...args(r)); } catch (e) { if (explain(e).kind) throw e; } }); // une ligne sans queue ni tête est laissée
  };
  try {
    put('INSERT OR REPLACE INTO kv VALUES (?,?)', readable(old, 'kv', ['k']), (r) => [r.k, r.v], (r) => !SKIP.has(r.k) && json(r.v));
    put('INSERT OR REPLACE INTO cloud_reports VALUES (?,?,?)', readable(old, 'cloud_reports', ['project']), (r) => [r.project, r.ts, r.data], (r) => json(r.data));
    put('INSERT OR REPLACE INTO sessions VALUES (?,?,?)', readable(old, 'sessions', ['source', 'id']), (r) => [r.source, r.id, r.title]);
    put(`INSERT INTO events (${COLS}) VALUES (${COLS.map(() => '?')}) ON CONFLICT(id) DO UPDATE SET ${COLS.slice(1).map((c) => `${c}=excluded.${c}`)} WHERE excluded.output > events.output`,
      calls(old), (r) => COLS.map((c) => r[c] ?? null), (r) => typeof r.id === 'string' && Number.isFinite(r.ts) && /^\d{4}-\d\d-\d\d$/.test(r.day));
  } finally { old.close(); }
}

export const copyDue = (path = FILE()) => Math.abs(Date.now() - (info(copyOf(path))?.mtimeMs ?? 0)) >= DAY;
/** Une copie au plus par jour, une seule gardée. Sans rien de Promethee : « Délier » promet de tout effacer du disque.
 *  La base est contrôlée juste avant : VACUUM recopie sans rien dire une page mal rangée ou des lignes en moins, et la bonne copie serait perdue. */
export function keepCopy(store, path = FILE()) {
  if (!copyDue(path) || info(doubtOf(path))) return false;
  const { bavail, bsize } = statfsSync(dirname(path));
  if (bavail * bsize < 3 * (info(path)?.size ?? 0) + 5e8) return false;
  verify(store, path);
  const draft = draftOf(path);
  remove(draft);
  try {
    store.db.prepare('VACUUM INTO ?').run(draft);
    const db = new DatabaseSync(draft);
    try { db.exec("PRAGMA journal_mode=MEMORY; PRAGMA secure_delete=ON; DROP TABLE IF EXISTS focus_sessions; DROP TABLE IF EXISTS focus_days; DROP TABLE IF EXISTS focus_notes; DELETE FROM kv WHERE k='promethee'"); } finally { db.close(); }
    swapSync(draft, copyOf(path));
    return true;
  } catch (e) { throw explain(e, dirname(path)); } finally { remove(draft); }
}
