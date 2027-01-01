// Un journal abîmé, de sa lecture jusqu'aux réponses que la page affiche. Rend ce qui n'a pas tenu, ou null.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { costOf, loadPricing, PRICING_FILE, resolveModel } from '../src/pricing.js';
import { dearest, overview, sessions, span, spending } from '../src/queries.js';
import { explain } from '../src/raisons.js';
import { readers } from '../src/readers/index.js';
import { openStore } from '../src/store.js';
import { chew, dice, twist } from './hasard.js';
import { plant } from './journaux.js';

export const pricing = loadPricing(PRICING_FILE);
const price = (e) => costOf(pricing, e), settings = { subscriptions: [{ provider: 'anthropic', label: 'Claude', monthlyUsd: 100 }], others: [] };
const WHOLE = new URLSearchParams({ from: '2020-01-01', to: '2029-12-31', cloud: '1' });
const sane = (v, path = '') => { if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error(`nombre impossible : ${path} = ${v}`); } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) sane(x, `${path}.${k}`); return v; };

/** Tout ce que la page demande, sur cette base. Une panne ici se voit à l'écran. */
export function answers(store) {
  const ctx = { settings, pricing, resolveModel };
  store.refresh(true);
  const o = sane(overview(store, WHOLE, ctx)), s = sane(sessions(store, new URLSearchParams([...WHOLE, ['limit', '500'], ['q', 'a']]), ctx));
  sane(span(store, pricing)); spending(store, pricing, Date.parse('2020-01-02'));
  const { found, keep } = dearest(store, WHOLE, ctx);
  for (const f of found.slice(0, 20)) sane(explain(store.db.prepare('SELECT * FROM events WHERE source=? AND sessionId=?').all(f.source, f.id), pricing, resolveModel).filter(keep));
  store.reprice(price);
  JSON.stringify([o, s]);
  return o;
}

/** Comme scan-worker.js : un lot aux valeurs impossibles est sauté, une panne de la base arrête tout. */
export async function take(store, reader, roots, files) {
  let skipped = 0;
  for await (const batch of reader.scan({ files, roots, onSkip: () => { skipped++; } })) {
    try { store.commit(reader.id, batch, price); files.set(batch.file.path, JSON.parse(JSON.stringify(batch.file))); } catch (e) { if (e.code === 'ERR_SQLITE_ERROR') throw e; skipped++; }
  }
  return skipped;
}

const base = mkdtempSync(join(tmpdir(), 'maxxed-abime-'));
process.on('exit', () => rmSync(base, { recursive: true, force: true }));
let turn = 0;
export async function survives(seed, name) {
  const d = dice(name), reader = readers.find((r) => r.id === seed.id), dir = join(base, String(turn++)), store = openStore(':memory:'), files = new Map();
  let step = 'écriture';
  mkdirSync(dir);
  try {
    // Un appel sain, d'un autre outil : son compte ne doit pas bouger.
    store.importEvents([{ id: 'sain', ts: Date.parse('2026-12-01T10:00:00Z'), source: 'chatgpt', provider: 'openai', model: 'gpt-essai', project: 'Sain', sessionId: 'sain', input: 7, output: 3 }], 'sain', price);
    const bytes = d.int(3) === 0, spoiled = bytes ? seed : { ...seed, files: Object.fromEntries(Object.entries(seed.files).map(([k, f]) => [k, d.int(2) && f.text === undefined ? { ...f, ...('lines' in f ? { lines: twist(f.lines, d) } : { json: twist(f.json, d) }) } : f])), bases: Object.fromEntries(Object.entries(seed.bases ?? {}).map(([k, b]) => [k, { sql: b.sql, rows: b.rows.map(([t, v]) => [t, twist(v, d)]) }])) };
    plant(spoiled, dir, (b) => (bytes && d.int(2) ? chew(b, d) : b));
    step = 'lecture'; await take(store, reader, seed.roots(dir), files);
    step = 'réponses'; const o = answers(store);
    if (o.byProject.find((p) => p.key === 'Sain')?.tokens !== 10) throw new Error('le projet sain a changé');
    step = 'couverture'; await reader.detect({ roots: seed.roots(dir) }); await reader.coverage({ roots: seed.roots(dir), settings: {} });
    if (reader.limits) await reader.limits({ roots: seed.roots(dir), settings: {} });
    if (reader.history) await reader.history({ roots: seed.roots(dir) });
    step = 'seconde lecture'; plant(seed, dir); await take(store, reader, seed.roots(dir), files); answers(store);
    if ({}.pollue !== undefined || [].pollue !== undefined) throw new Error('prototype pollué');
    return null;
  } catch (e) { return { name, step, e }; } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
}
