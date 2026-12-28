import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { coverage, detect, fields, scan } from '../src/readers/antigravity.js';

// Un protobuf inventé : { numéro: nombre | texte | message }.
const varint = (n) => { const out = []; for (let v = BigInt(n); ; v >>= 7n) { if (v < 128n) return [...out, Number(v)]; out.push(Number(v & 127n) | 128); } };
const pb = (o) => Buffer.concat(Object.entries(o).filter(([, v]) => v != null).map(([k, v]) => {
  if (typeof v === 'number') return Buffer.from([...varint(k * 8), ...varint(v)]);
  const b = Buffer.isBuffer(v) ? v : typeof v === 'string' ? Buffer.from(v) : pb(v);
  return Buffer.concat([Buffer.from([...varint(k * 8 + 2), ...varint(b.length)]), b]);
}));
const T0 = Date.UTC(2026, 11, 20, 10) / 1000;
const gen = ({ at, model, label, id, step, bot, input = 0, output = 0, thinking = 0, read = 0, write = 0 }) => pb({
  1: { 3: 'une demande inventée', 4: { 1: 1298, 2: input, 3: output, 4: write, 5: read, 7: bot, 9: thinking, 10: output - thinking, 11: id }, 9: at ? { 4: { 1: at, 2: 500_000_000 } } : { 10: Buffer.alloc(8, 7) }, 19: model, 21: label }, 4: step });

function base(gemini, folder, name, rows, { steps = [], workspace = 'file:///Users/essai/vitrine' } = {}) {
  const dir = join(gemini, folder);
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, `${name}.db`));
  db.exec('CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB); CREATE TABLE trajectory_metadata_blob (data BLOB)');
  db.prepare('INSERT INTO trajectory_metadata_blob VALUES (?)').run(pb({ 1: { 1: workspace }, 2: { 1: T0 - 60 } }));
  steps.forEach((m, i) => db.prepare('INSERT INTO steps VALUES (?,?)').run(i, m));
  rows.forEach((r, i) => db.prepare('INSERT INTO gen_metadata VALUES (?,?)').run(i, r));
  return db;
}
const read = async (roots, files = new Map()) => {
  const events = [];
  for await (const b of scan({ files, roots, onSkip: () => events.push('illisible') })) { files.set(b.file.path, b.file); events.push(...b.events); }
  return events;
};
const roots = () => { const gemini = join(mkdtempSync(join(tmpdir(), 'maxxed-ag-')), '.gemini'); return { gemini, home: '/Users/essai' }; };

test('une conversation : tokens, modèle, projet et date de chaque réponse', async () => {
  const r = roots();
  base(r.gemini, 'antigravity-cli/conversations', 'conv-1', [
    gen({ at: T0, model: 'gemini-3.7-flash-tiered', label: 'Gemini 3.7 Flash (High)', id: 'rep-1', input: 1200, output: 300, thinking: 120 }),
    gen({ at: T0 + 30, label: 'Gemini 3.7 Flash (High)', id: 'rep-2', input: 200, output: 50, read: 9000 }), // sans identifiant de modèle
    gen({ at: T0 + 60, model: 'claude-sonnet-4-6-thinking', id: 'rep-3', input: 10, output: 20, write: 400 }),
    gen({ at: T0 + 90, id: 'vide' }),
    Buffer.from([255, 255, 255]),
  ]).close();
  const [a, b, c, ...rest] = await read(r);
  assert.equal(rest.length, 0);
  assert.deepEqual([a.id, a.ts, a.model, a.provider, a.surface, a.project, a.input, a.output, a.reasoning], ['antigravity:rep-1', T0 * 1000 + 500, 'gemini-3.7-flash-tiered', 'google', 'CLI', 'vitrine', 1200, 300, 120]);
  assert.deepEqual([b.model, b.cacheRead, b.sessionId], ['gemini-3.7-flash-tiered', 9000, 'conv-1']);
  assert.deepEqual([c.model, c.provider, c.cacheWrite5m], ['claude-sonnet-4-6-thinking', 'anthropic', 400]);
});

test('une version qui ne date plus ses réponses : la date vient de l’étape, puis de la réponse d’avant', async () => {
  const r = roots();
  base(r.gemini, 'antigravity/conversations', 'conv-2', [
    gen({ label: 'Gemini 3.1 Pro (Low)', step: 'etape-1', input: 5, output: 5 }),
    gen({ label: 'Gemini 3.1 Pro (Low)', bot: 'bot-2', input: 5, output: 5 }),
    gen({ label: 'Claude Opus 4.6 (Thinking)', input: 5, output: 5 }),
  ], { steps: [pb({ 1: { 1: T0 + 5 }, 12: 'etape-1' }), pb({ 1: { 1: T0 + 9 }, 9: { 7: 'bot-2' } })] }).close();
  const list = await read(r);
  assert.deepEqual(list.map((e) => e.ts), [(T0 + 5) * 1000, (T0 + 9) * 1000, (T0 + 9) * 1000]);
  assert.deepEqual(list.map((e) => [e.id, e.model]), [['antigravity:conv-2:0', 'gemini-3.1-pro'], ['antigravity:conv-2:1', 'gemini-3.1-pro'], ['antigravity:conv-2:2', 'claude-opus-4-6']]);
});

test('reprise : seule la suite est lue, rien ne change sans écriture, rien n’est laissé à côté de la base', async () => {
  const r = roots(), files = new Map(), row = (n) => gen({ at: T0 + n, model: 'gemini-3.6-flash', id: `rep-${n}`, input: n, output: 1 });
  const db = base(r.gemini, 'antigravity-cli/conversations', 'conv-3', [1, 2, 3, 4].map(row));
  db.close();
  assert.equal((await read(r, files)).length, 4);
  assert.deepEqual(await read(r, files), []);
  const dir = join(r.gemini, 'antigravity-cli/conversations'), again = new DatabaseSync(join(dir, 'conv-3.db'));
  again.prepare('INSERT INTO gen_metadata VALUES (?,?)').run(4, row(5));
  again.close();
  utimesSync(join(dir, 'conv-3.db'), new Date(), new Date(Date.now() + 5000));
  assert.deepEqual((await read(r, files)).map((e) => e.id), ['antigravity:rep-3', 'antigravity:rep-4', 'antigravity:rep-5']);
  assert.deepEqual(readdirSync(dir), ['conv-3.db']);
});

test('base abîmée, autre base et dossier absent', async () => {
  const r = roots();
  assert.deepEqual(await detect({ roots: r }), { found: false, sessions: 0, lastUsed: null });
  assert.deepEqual(await coverage({ roots: r }), []);
  mkdirSync(join(r.gemini, 'antigravity'), { recursive: true });
  const other = new DatabaseSync(join(r.gemini, 'antigravity/reglages.db'));
  other.exec('CREATE TABLE autre (x)');
  other.close();
  assert.deepEqual(await read(r), []);
  assert.equal((await detect({ roots: r })).found, false);
  assert.equal(fields(Buffer.from([8])), null);
  assert.equal(fields(Buffer.from([10, 200, 1])), null);
  assert.equal(fields(Buffer.from([11])), null);
});
