import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, renameSync, statfsSync, statSync } from 'node:fs';
import { rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { ownDirs } from './poste.js';
import { MOST } from './readers/commun.js';

/** L'app s'appelait TrackMyToken : ce dossier, s'il existe, garde l'historique de ceux qui l'avaient déjà. */
export function dataDir() {
  if (process.env.TMT_DATA_DIR) return process.env.TMT_DATA_DIR;
  const dirs = ownDirs();
  return existsSync(dirs[0]) ? dirs[0] : dirs.at(-1);
}

/** Sous Windows, un antivirus ou une sauvegarde tient parfois un fichier un instant, et le renommer échoue : deux secondes de patience. Ailleurs, un refus est définitif. */
const held = (e, tries) => process.platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes(e.code) && tries < 20;
export async function swap(from, to) {
  for (let i = 0; ; i++) try { return await rename(from, to); } catch (e) { if (!held(e, i)) throw e; await wait(100); }
}
/** La même, sans rendre la main : pour l'ouverture de la base et la copie de secours. */
export function swapSync(from, to) {
  for (let i = 0; ; i++) try { return renameSync(from, to); } catch (e) { if (!held(e, i)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); }
}

/** Remplace un fichier d'un coup : une coupure laisse l'ancien ou le nouveau, jamais une moitié. */
export async function replaceFile(path, data) {
  const draft = `${path}.${process.pid}-${Date.now()}`;
  try { await writeFile(draft, data, { mode: 0o600 }); await swap(draft, path); } catch (e) { await rm(draft, { force: true }); throw e; }
}

const SAID = {
  pleine: [507, 'Disque plein, rien de nouveau n’est enregistré. Tes chiffres restent lisibles : libère de la place, puis quitte et rouvre Maxxed.'],
  occupee: [503, 'La base est occupée par un autre programme. Maxxed réessaie tout seul.'],
  abimee: [503, 'La base est abîmée. Quitte et rouvre Maxxed : il la répare à l’ouverture.'],
  refusee: [503, 'Maxxed n’a pas le droit d’écrire dans son dossier de données. Vérifie les droits de ce dossier, puis rouvre Maxxed.'],
};
export const PHRASES = Object.values(SAID).map(([, text]) => text);
// Codes de base de SQLite : https://www.sqlite.org/rescode.html. Seuls 11 et 26 disent que le fichier est abîmé.
const KIND = { 11: 'abimee', 26: 'abimee', 5: 'occupee', 6: 'occupee', 15: 'occupee', 13: 'pleine', ENOSPC: 'pleine', EDQUOT: 'pleine', 3: 'refusee', 8: 'refusee', 14: 'refusee', 23: 'refusee' };
const tight = (dir) => { try { const { bavail, bsize } = statfsSync(dir); return bavail * bsize < 2e7; } catch { return false; } };
const told = (kind, cause) => Object.assign(new Error(SAID[kind][1], { cause }), { kind, status: SAID[kind][0], code: cause.code, errcode: cause.errcode });
/** Une panne de la base ou du disque, avec sa phrase et son `kind`. Toute autre erreur ressort telle quelle. */
export function explain(e, dir = dataDir()) {
  if (e?.kind) return e;
  const code = e?.code === 'ERR_SQLITE_ERROR' ? e.errcode & 255 : typeof e?.code === 'string' ? e.code : null;
  // Sans un octet libre, SQLite ne peut pas créer ses fichiers de travail et parle d'entrée-sortie ou d'ouverture (10, 14).
  const kind = (code === 10 || code === 14) && tight(dir) ? 'pleine' : KIND[code];
  return kind ? told(kind, e) : e;
}

const NUM = ['input', 'cacheRead', 'cacheWrite5m', 'cacheWrite1h', 'output', 'reasoning', 'webSearches'];
export const COLS = [
  'id', 'ts', 'day', 'hour', 'wd', 'source', 'provider', 'surface', 'model', 'project', 'projectPath',
  'sessionId', 'kind', ...NUM, 'speed', 'quality', 'file',
  'cost', 'cInput', 'cRead', 'cWrite', 'cOutput', 'cOther', 'noCache', 'priced', 'approx',
];
const COST_COLS = ['cost', 'cInput', 'cRead', 'cWrite', 'cOutput', 'cOther', 'noCache', 'priced', 'approx'];

// TOTAL et non SUM, qui échoue quand une somme d'entiers dépasse ce que SQLite sait compter.
// Une ligne par jour, heure, modèle, projet et session : quelques milliers au lieu de centaines de milliers d'appels.
const SUMMARY = `SELECT day, hour, wd, source, provider, model, project, kind, sessionId, MIN(ts) start, MAX(ts) "end",
  SUM(cost) cost, TOTAL(input) input, TOTAL(cacheRead) cacheRead, TOTAL(cacheWrite5m+cacheWrite1h) cacheWrite,
  TOTAL(output) output, TOTAL(reasoning) reasoning, COUNT(*) calls,
  SUM(cInput) pInput, SUM(cRead) pRead, SUM(cWrite) pWrite, SUM(cOutput) pOutput, SUM(cOther) pOther,
  SUM(noCache-cost) cacheSavings, SUM(CASE WHEN quality='estimated' THEN cost ELSE 0 END) estimatedCost,
  TOTAL(CASE WHEN priced=0 THEN input+cacheRead+cacheWrite5m+cacheWrite1h+output ELSE 0 END) unpricedTokens,
  MAX(approx) approx, MIN(priced) priced, SUM(quality='estimated') guesses
  FROM events`;
export const SUMMARY_COLS = ['day', 'hour', 'wd', 'source', 'provider', 'model', 'project', 'kind', 'sessionId', 'start', 'end',
  'cost', 'input', 'cacheRead', 'cacheWrite', 'output', 'reasoning', 'calls', 'pInput', 'pRead', 'pWrite', 'pOutput', 'pOther',
  'cacheSavings', 'estimatedCost', 'unpricedTokens', 'approx', 'priced', 'guesses'];
const GROUP = 'GROUP BY day, hour, wd, source, provider, model, project, kind, sessionId';

export const TITLES = 'titres'; // à côté des jours, dans la table revisions
// Avant, aucun agent de code n'existait : une date plus ancienne vient d'une horloge déréglée ou d'un export fautif.
const OLDEST = +new Date(2020, 0, 1), NEWEST = +new Date(2100, 0, 1);
// Un numéro qui monte à chaque jour résumé de nouveau : queries.js ne relit que ce qui a bougé.
const REVISIONS = 'revisions (what TEXT PRIMARY KEY, n INTEGER NOT NULL) WITHOUT ROWID;';
const SCHEMA = `
    PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY, ts INTEGER NOT NULL, day TEXT NOT NULL, hour INTEGER, wd INTEGER,
      source TEXT, provider TEXT, surface TEXT, model TEXT, project TEXT, projectPath TEXT,
      sessionId TEXT, kind TEXT, input INTEGER, cacheRead INTEGER, cacheWrite5m INTEGER, cacheWrite1h INTEGER,
      output INTEGER, reasoning INTEGER, webSearches INTEGER, speed TEXT, quality TEXT, file TEXT,
      cost REAL, cInput REAL, cRead REAL, cWrite REAL, cOutput REAL, cOther REAL, noCache REAL,
      priced INTEGER, approx INTEGER) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS ev_day ON events(day);
    CREATE INDEX IF NOT EXISTS ev_session ON events(source, sessionId);
    CREATE INDEX IF NOT EXISTS ev_file ON events(file);
    CREATE TABLE IF NOT EXISTS sessions (source TEXT, id TEXT, title TEXT, PRIMARY KEY(source, id)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS files (reader TEXT, path TEXT, size INTEGER, mtimeMs REAL, offset INTEGER, carry TEXT,
      PRIMARY KEY(reader, path)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS cloud_reports (project TEXT PRIMARY KEY, ts INTEGER, data TEXT) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS summary AS ${SUMMARY} WHERE 0 ${GROUP};
    CREATE INDEX IF NOT EXISTS sum_day ON summary(day);
    CREATE TABLE IF NOT EXISTS stale_days (day TEXT PRIMARY KEY) WITHOUT ROWID;
    INSERT OR IGNORE INTO stale_days SELECT DISTINCT day FROM events WHERE NOT EXISTS (SELECT 1 FROM kv WHERE k='summary');
    INSERT OR IGNORE INTO kv VALUES ('summary', '1');`;

function connect(path, alone) {
  const db = new DatabaseSync(path, { timeout: 10_000 });
  // Disque plein : rien ne peut plus être créé dans la base. Une version neuve de Maxxed garde alors sa table des révisions en mémoire.
  try { db.exec(alone ? `PRAGMA locking_mode=EXCLUSIVE; PRAGMA temp_store=MEMORY; ${SCHEMA} CREATE TEMP TABLE ${REVISIONS}` : `${SCHEMA} CREATE TABLE IF NOT EXISTS ${REVISIONS} CREATE INDEX IF NOT EXISTS rev_n ON revisions(n);`); return db; } catch (e) { db.close(); throw e; }
}

/**
 * Disque si plein que même le fichier -wal ne peut pas naître. Une base bien fermée n'en a plus besoin : elle est lue comme un fichier figé.
 * S'il reste un -wal rempli, il porte des écritures que cette lecture ne verrait pas : elle est alors refusée.
 */
function frozen(path) {
  if (statSync(`${path}-wal`, { throwIfNoEntry: false })?.size) return null;
  const db = new DatabaseSync(new URL(`${pathToFileURL(path)}?immutable=1`), { readOnly: true });
  try { db.exec(`PRAGMA temp_store=MEMORY; CREATE TEMP TABLE ${REVISIONS}`); return db; } catch (e) { db.close(); throw e; }
}

/** `alone` : sans fichier de travail à côté de la base, donc lisible sur un disque plein, mais fermée aux autres connexions. */
export function openStore(path = join(dataDir(), 'data.db'), { alone = false } = {}) {
  const dir = dirname(path);
  if (path !== ':memory:') try { mkdirSync(dir, { recursive: true, mode: 0o700 }); } catch (e) { throw e.code === 'ENOSPC' ? explain(e, dir) : told('refusee', e); }
  let db;
  // Deux copies lancées ensemble créent la base en même temps : SQLite répond parfois « verrouillée » sans attendre son délai.
  for (const start = Date.now(); !db;) try { db = connect(path, alone); } catch (e) {
    if (alone && [8, 10, 13, 14].includes(e.errcode & 255) && (db = frozen(path))) break;
    const why = explain(e, dir);
    if (why.kind !== 'occupee' || Date.now() - start > 9000) throw why;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
  // Lue comme un fichier figé, la base refuse toute écriture : la vraie cause est le disque.
  const say = (e) => (alone && (e?.errcode & 255) === 8 ? told('pleine', e) : explain(e, dir));
  const st = {
    // À sortie égale, la version la plus récente gagne : une réponse est journalisée plusieurs fois pendant le flux.
    // Présente dans deux journaux, elle reste au premier lu : le second, celui de la session reprise, est le plus souvent réécrit.
    upsert: db.prepare(`INSERT INTO events (${COLS}) VALUES (${COLS.map(() => '?')})
      ON CONFLICT(id) DO UPDATE SET ${COLS.slice(1).filter((c) => c !== 'file').map((c) => `${c}=excluded.${c}`)} WHERE excluded.output >= events.output`),
    title: db.prepare(`INSERT INTO sessions VALUES (?,?,?) ON CONFLICT(source,id) DO UPDATE SET title=excluded.title WHERE title IS NOT excluded.title`),
    wipe: db.prepare('DELETE FROM events WHERE file=?'),
    file: db.prepare('INSERT OR REPLACE INTO files VALUES (?,?,?,?,?,?)'),
    files: db.prepare('SELECT path,size,mtimeMs,offset,carry FROM files WHERE reader=?'),
    // Une plage et pas un LIKE : la clé y mène tout droit, au lieu de relire l'état de chaque journal.
    wsl: db.prepare(String.raw`SELECT path FROM files WHERE reader=? AND path>='\\wsl' AND path<'\\wsm'`),
    dayOf: db.prepare('SELECT day FROM events WHERE id=?'),
    stale: db.prepare('INSERT OR IGNORE INTO stale_days VALUES (?)'),
    staleFile: db.prepare('INSERT OR IGNORE INTO stale_days SELECT DISTINCT day FROM events WHERE file=?'),
    anyStale: db.prepare('SELECT day FROM stale_days'),
    clearDay: db.prepare('DELETE FROM summary WHERE day=?'),
    sumDay: db.prepare(`INSERT INTO summary ${SUMMARY} WHERE day=? ${GROUP}`),
    fresh: db.prepare('DELETE FROM stale_days WHERE day=?'),
    revise: db.prepare('INSERT OR REPLACE INTO revisions SELECT ?, COALESCE(MAX(n), 0) + 1 FROM revisions'),
    revised: db.prepare('SELECT what, n FROM revisions WHERE n>? ORDER BY n'),
    titles: db.prepare('SELECT source, id, title FROM sessions'),
    titleOf: db.prepare('SELECT title FROM sessions WHERE source=? AND id=?'),
    get: db.prepare('SELECT v FROM kv WHERE k=?'),
    set: db.prepare('INSERT OR REPLACE INTO kv VALUES (?,?)'),
  };
  const cols = SUMMARY_COLS.map((c) => `"${c}"`);
  const wholeSummary = db.prepare(`SELECT ${cols} FROM summary`), summaryOf = db.prepare(`SELECT ${cols} FROM summary WHERE day=?`);
  for (const s of [wholeSummary, summaryOf]) s.setReturnArrays(true);
  let paused = false;
  let writes = 0; // PRAGMA data_version ne voit que les écritures des autres connexions
  const tx = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    // Disque plein : SQLite a souvent déjà annulé, et l'échec du ROLLBACK cacherait la vraie cause.
    try { fn(); db.exec('COMMIT'); } catch (e) { try { db.exec('ROLLBACK'); } catch { /* déjà annulé */ } throw e; }
    writes++;
  };
  const costValues = (c) => [
    c.cost, c.parts.input, c.parts.cacheRead, c.parts.cacheWrite, c.parts.output, c.parts.other,
    c.noCacheCost, c.priced ? 1 : 0, c.approx ? 1 : 0,
  ].map((v) => v ?? 0);
  // Les jours touchés sont notés dans la même transaction que les événements, puis résumés à la lecture suivante.
  const addEvents = (events, file, costOf) => {
    const days = new Set();
    let named = 0;
    for (const e of events) {
      if (!(e.ts >= OLDEST && e.ts < NEWEST) || NUM.some((k) => e[k] >= MOST)) continue;
      const d = new Date(e.ts), was = st.dayOf.get(e.id)?.day;
      days.add(localDay(d)); if (was) days.add(was);
      st.upsert.run(
        e.id, e.ts, localDay(d), d.getHours(), (d.getDay() + 6) % 7, e.source, e.provider, e.surface ?? null,
        e.model || 'inconnu', e.project || 'Sans projet', e.projectPath ?? null, e.sessionId || e.id, e.kind || 'main',
        ...NUM.map((k) => Math.max(0, Math.round(e[k] || 0))), e.speed || 'standard', e.quality || 'measured', file,
        ...costValues(costOf(e)));
      if (e.sessionTitle) named += st.title.run(e.source, e.sessionId || e.id, String(e.sessionTitle).slice(0, 300)).changes;
    }
    for (const day of days) st.stale.run(day);
    if (named) st.revise.run(TITLES);
  };
  // Un journal abîmé, lu par une version d'avant ce contrôle, a pu laisser des nombres que la base ne sait plus additionner.
  try {
    if (!st.get.get('possible')) tx(() => {
      const wrong = `ts>=${NEWEST} OR ${NUM.map((k) => `${k}>=${MOST}`).join(' OR ')}`;
      db.exec(`INSERT OR IGNORE INTO stale_days SELECT DISTINCT day FROM events WHERE ${wrong}; DELETE FROM events WHERE ${wrong}`);
      st.set.run('possible', '1');
    });
  } catch { /* disque plein ou base occupée : la prochaine ouverture s'en chargera */ }
  const store = {
    db, tx,
    writes: () => writes,
    get: (k, fallback = null) => { const r = st.get.get(k); return r ? JSON.parse(r.v) : fallback; },
    set: (k, v) => st.set.run(k, JSON.stringify(v)),
    wslFiles: (reader) => st.wsl.all(reader).map((f) => f.path),
    files: (reader) => new Map(st.files.all(reader).map((f) => [f.path, { ...f, carry: f.carry ? JSON.parse(f.carry) : null }])),
    // Événements et position de lecture dans la même transaction : une coupure ne perd ni ne double rien.
    commit: (reader, { file, reset, events }, costOf) => tx(() => {
      if (reset) { st.staleFile.run(file.path); st.wipe.run(file.path); }
      addEvents(events, file.path, costOf);
      st.file.run(reader, file.path, file.size, file.mtimeMs, file.offset, file.carry ? JSON.stringify(file.carry) : null);
    }),
    // Les identifiants arrivent dans le désordre : avec les 2 Mo d'origine, chaque ajout à une grosse base la relit sur le disque.
    // Un huitième de la base suffit, 64 Mo au plus : une petite base ne prend pas plus de mémoire qu'avant.
    stretch: () => {
      const { page_count: pages } = db.prepare('PRAGMA page_count').get(), { page_size: size } = db.prepare('PRAGMA page_size').get();
      db.exec(`PRAGMA cache_size=-${Math.round(Math.min(65_536, Math.max(2000, (pages * size) / 8192)))}`);
    },
    // Entre deux analyses : rend la mémoire du cache, sans fermer la base.
    rest: () => db.exec('PRAGMA shrink_memory'),
    // Pendant une analyse, l'autre connexion écrit sans arrêt : attendre son tour ici figerait toutes les réponses. Elle résume elle-même à la fin.
    pause: (on) => { paused = on; },
    refresh: (now = false) => {
      if (paused && !now) return;
      try { for (const { day } of st.anyStale.all()) tx(() => { st.clearDay.run(day); st.sumDay.run(day); st.fresh.run(day); st.revise.run(day); }); } catch (e) {
        if (!['pleine', 'occupee'].includes(say(e).kind)) throw e; // ce qui est déjà résumé reste lisible, le reste attend
      }
    },
    // Ce qui a changé depuis la révision n : des jours, ou TITLES pour les titres de sessions.
    revised: (n) => st.revised.all(n),
    titles: () => st.titles.iterate(),
    titleOf: (source, id) => st.titleOf.get(source, id)?.title ?? null,
    summaryRows: (day = null) => (day === null ? wholeSummary.iterate() : summaryOf.iterate(day)),
    summary: () => db.prepare('SELECT r.*, s.title FROM summary r LEFT JOIN sessions s ON s.source=r.source AND s.id=r.sessionId').all(),
    reports: () => db.prepare('SELECT data FROM cloud_reports ORDER BY project').all().map((r) => JSON.parse(r.data)),
    saveReport: (r) => tx(() => db.prepare('INSERT OR REPLACE INTO cloud_reports VALUES (?,?,?)').run(r.project, r.ts, JSON.stringify(r))),
    deleteReport: (project) => tx(() => db.prepare('DELETE FROM cloud_reports WHERE project=?').run(project)),
    importEvents: (events, file, costOf) => tx(() => addEvents(events, file, costOf)),
    // Par paquets, et seulement ce qui change : de nouveaux tarifs arrivent pendant que l'app répond, elle ne doit pas attendre la base.
    reprice: (costOf) => {
      const up = db.prepare(`UPDATE events SET ${COST_COLS.map((c) => `${c}=?`)} WHERE id=?`);
      const next = db.prepare('SELECT * FROM events WHERE id>? ORDER BY id LIMIT 5000');
      for (let list = next.all(''); list.length; list = next.all(list.at(-1).id)) {
        const changed = list.map((e) => [e, costValues(costOf(e))]).filter(([e, v]) => COST_COLS.some((c, i) => e[c] !== v[i]));
        if (changed.length) tx(() => { for (const [e, v] of changed) { up.run(...v, e.id); st.stale.run(e.day); } });
      }
    },
    close: () => db.close(),
  };
  for (const [name, run] of Object.entries(store)) if (typeof run === 'function') store[name] = (...args) => { try { return run(...args); } catch (e) { throw say(e); } };
  return Object.assign(store, { alone });
}

export function localDay(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
