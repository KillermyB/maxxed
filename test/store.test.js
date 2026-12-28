import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { localDay, openStore, replaceFile, swapSync } from '../src/store.js';
import { WINDOWS } from './aide.js';
import { measured, overview, sessions, span, readRange } from '../src/queries.js';

const price = (e) => ({ cost: e.output / 100, parts: { input: 0, cacheRead: 0, cacheWrite: 0, output: e.output / 100, other: 0 },
  noCacheCost: e.output / 50, priced: e.model !== 'x', approx: false });
const ev = (id, day, o = {}) => ({ id, ts: +new Date(`${day}T10:00:00`), source: 'codex', provider: 'openai', model: 'm', project: 'P',
  sessionId: 's1', kind: 'main', input: 10, cacheRead: 5, cacheWrite5m: 1, cacheWrite1h: 1, output: 100, ...o });
const file = (path) => ({ path, size: 1, mtimeMs: 1, offset: 1, carry: { a: 1 } });
const ctx = { settings: { subscriptions: [{ provider: 'openai', label: 'C', monthlyUsd: 100 }, { provider: 'anthropic', label: 'A', monthlyUsd: null }] },
  pricing: { models: [] }, resolveModel: () => null };

test('upsert, remise à zéro, agrégats et abonnements', () => {
  const s = openStore(':memory:');
  s.commit('codex', { file: file('/a'), events: [ev('1', '2026-12-10', { output: 50, sessionTitle: '100% test' }), ev('1', '2026-12-10'), ev('1', '2026-12-10', { output: 3 })] }, price);
  s.commit('codex', { file: file('/b'), events: [ev('2', '2026-12-12', { sessionId: 's2', model: 'x' })] }, price);
  const q = new URLSearchParams({ from: '2026-12-10', to: '2026-12-12' });
  const o = overview(s, q, ctx);
  assert.equal(o.totals.calls, 2);
  assert.equal(o.totals.cost, 2);
  assert.equal(o.totals.tokens, 234);
  assert.equal(o.totals.unpricedTokens, 117);
  assert.deepEqual(o.daily.map((d) => d.cost), [1, 0, 1]);
  assert.ok(Math.abs(o.subscriptions[0].periodUsd - 9.8563) < 1e-3);
  assert.equal(o.subscriptions[1].saved, null);
  assert.equal(o.byModel.find((m) => m.key === 'x').unpriced, true);
  q.set('q', '100%');
  assert.deepEqual(sessions(s, q, ctx).items.map((i) => i.id), ['s1']);
  assert.equal(sessions(s, q, ctx).total, 1);
  assert.deepEqual(s.files('codex').get('/a').carry, { a: 1 });
  const wide = overview(s, new URLSearchParams({ from: '2026-12-01', to: '2026-12-12' }), ctx).subscriptions[0];
  assert.equal(wide.days, 3);
  s.commit('codex', { file: file('/b'), reset: true, events: [] }, price);
  q.delete('q');
  assert.equal(overview(s, q, ctx).totals.calls, 1);
  s.reprice(() => ({ ...price({ output: 700 }), priced: true }));
  assert.equal(overview(s, q, ctx).totals.cost, 7);
});

test('périodes : changement d’heure, dates invalides', () => {
  assert.equal(readRange(new URLSearchParams({ from: '2026-10-24', to: '2026-10-26' })).days, 3);
  assert.throws(() => readRange(new URLSearchParams({ from: '2026-02-31' })), RangeError);
  assert.throws(() => readRange(new URLSearchParams({ from: '2026-12-02', to: '2026-12-01' })), RangeError);
});

test('le résumé par jour suit les ajouts, les corrections et les remises à zéro', () => {
  const s = openStore(':memory:');
  const cost = () => overview(s, new URLSearchParams({ from: '2026-12-10', to: '2026-12-16' }), ctx).daily.map((d) => d.cost);
  s.commit('codex', { file: file('/a'), events: [ev('1', '2026-12-10'), ev('2', '2026-12-12')] }, price);
  assert.deepEqual(cost(), [1, 0, 1, 0, 0, 0, 0]);
  // La même réponse change de jour, une autre s'ajoute au même jour.
  s.commit('codex', { file: file('/b'), events: [ev('1', '2026-12-14', { output: 200 }), ev('3', '2026-12-12')] }, price);
  assert.deepEqual(cost(), [0, 0, 2, 0, 2, 0, 0]);
  // Le second journal se vide : l'appel que le premier contient aussi reste, l'autre part.
  s.commit('codex', { file: file('/b'), reset: true, events: [] }, price);
  assert.deepEqual(cost(), [0, 0, 1, 0, 2, 0, 0]);
  s.reprice((e) => ({ ...price(e), cost: 5 }));
  assert.deepEqual(cost(), [0, 0, 5, 0, 5, 0, 0]);
  const now = span(s, ctx.pricing);
  assert.equal(now.firstEvent, +new Date('2026-12-12T10:00:00'));
  assert.equal(span(s, ctx.pricing).version, now.version);
});

test('le ratio ne compte que les outils payés par l’abonnement, les totaux comptent tout', () => {
  const s = openStore(':memory:');
  s.commit('x', { file: file('/a'), events: [
    ev('1', '2026-12-12'), ev('2', '2026-12-10', { source: 'opencode' }), ev('3', '2026-12-11', { source: 'opencode', provider: 'google' }),
    ev('4', '2026-12-12', { source: 'gemini-cli', provider: 'google' }), ev('5', '2026-12-12', { source: 'opencode', provider: 'autre' })] }, price);
  const o = overview(s, new URLSearchParams({ from: '2026-12-10', to: '2026-12-12' }), { ...ctx, settings: { subscriptions: ['openai', 'google'].map((provider) => ({ provider, monthlyUsd: 100 })) } });
  assert.equal(o.totals.cost, 5);
  assert.deepEqual(o.subscriptions.map((x) => [x.apiCost, x.days]), [[1, 1], [1, 1]]);
  assert.deepEqual(measured(s, ctx.pricing), { openai: 2, anthropic: 0, google: 2, autre: 1 });
});

test('autres abonnements : un multiple seulement quand l’usage du service est lisible ici', () => {
  const s = openStore(':memory:');
  s.commit('x', { file: file('/a'), events: [ev('1', '2026-12-10'), ev('2', '2026-12-11', { source: 'copilot-cli', provider: 'openai' })] }, price);
  const settings = { subscriptions: [{ provider: 'openai', monthlyUsd: 100 }], others: [{ id: 'copilot', label: 'GitHub Copilot', monthlyUsd: 10 }, { id: 'cursor', label: 'Cursor', monthlyUsd: 20 }, { id: null, label: 'Raycast', monthlyUsd: 8 }] };
  const [codex, copilot, cursor, raycast] = overview(s, new URLSearchParams({ from: '2026-12-01', to: '2026-12-12' }), { ...ctx, settings }).subscriptions;
  assert.deepEqual([codex.apiCost, codex.readable], [1, undefined]);
  assert.deepEqual([copilot.readable, copilot.apiCost, copilot.days, copilot.ratio > 0], [true, 1, 2, true]);
  // Un service non lu compte dans ce qu'on paie depuis le premier usage connu, sans multiple.
  assert.deepEqual([cursor, raycast].map((x) => [x.provider, x.readable, x.apiCost, x.days, x.ratio, x.saved]), [['autre', false, 0, 3, null, null], ['autre', false, 0, 3, null, null]]);
  assert.ok(Math.abs(cursor.periodUsd - (20 * 3 * 12) / 365.25) < 1e-9);
});

test('nouveaux tarifs : seuls les appels et les jours concernés sont réécrits', () => {
  const s = openStore(':memory:');
  s.commit('codex', { file: file('/a'), events: Array.from({ length: 5200 }, (_, i) => ev(`e${i}`, i ? '2026-12-10' : '2026-12-12', { model: i ? 'm' : 'n' })) }, price);
  s.refresh();
  s.reprice(price);
  assert.equal(s.db.prepare('SELECT COUNT(*) n FROM stale_days').get().n, 0);
  s.reprice((e) => ({ ...price(e), cost: e.model === 'n' ? 9 : 1 }));
  assert.deepEqual(s.db.prepare('SELECT day FROM stale_days').all().map((d) => d.day), ['2026-12-12']);
  const o = overview(s, new URLSearchParams({ from: '2026-12-10', to: '2026-12-12' }), ctx);
  assert.deepEqual(o.daily.map((d) => d.cost), [5199, 0, 9]);
});

test('dates impossibles : « Tout » reste lisible, y compris avec celles déjà en base', () => {
  const s = openStore(':memory:'), today = localDay(new Date());
  s.commit('codex', { file: file('/a'), events: [ev('1970', '1970-01-01'), ev('2099', '2099-01-01'), ev('ok', '2026-12-10'), ev('nul', '2026-12-10', { ts: null })] }, price);
  assert.deepEqual(s.db.prepare('SELECT id FROM events ORDER BY id').all().map((r) => r.id), ['2099', 'ok']);
  s.db.exec("UPDATE events SET day='1970-01-01', ts=0 WHERE id='2099'; INSERT INTO stale_days VALUES ('1970-01-01')");
  assert.equal(span(s, ctx.pricing).firstEvent, +new Date('2026-12-10T10:00:00'));
  const o = overview(s, new URLSearchParams({ from: localDay(new Date(span(s, ctx.pricing).firstEvent)), to: today, cloud: '1' }), ctx);
  assert.equal(o.totals.calls, 1);
});

test('un appel présent dans deux journaux survit quand le second est réécrit sans lui', () => {
  const s = openStore(':memory:');
  s.commit('claude-code', { file: file('/a'), events: [ev('commun', '2026-12-10')] }, price);
  s.commit('claude-code', { file: file('/b'), events: [ev('commun', '2026-12-10'), ev('propre', '2026-12-10')] }, price);
  s.commit('claude-code', { file: file('/b'), reset: true, events: [ev('neuf', '2026-12-10')] }, price);
  assert.deepEqual(s.db.prepare('SELECT id FROM events ORDER BY id').all().map((r) => r.id), ['commun', 'neuf']);
});

test('la mémoire suit la base jour par jour, et dit la même chose qu’une lecture complète', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'maxxed-suivi-')), path = join(dir, 'data.db');
  const s = openStore(path), other = openStore(path); // l'analyse écrit par une autre connexion
  t.after(() => { s.close(); other.close(); rmSync(dir, { recursive: true, force: true }); });
  const q = () => new URLSearchParams({ from: '2026-12-01', to: '2026-12-20', cloud: '1' });
  const seen = (store) => { const { version, ...known } = span(store, ctx.pricing); return JSON.parse(JSON.stringify([known, overview(store, q(), ctx), sessions(store, q(), ctx), measured(store, ctx.pricing)])); };
  const check = (what) => { const fresh = openStore(path); try { assert.deepEqual(seen(s), seen(fresh), what); } finally { fresh.close(); } return span(s, ctx.pricing).version; };
  const steps = {
    ajout: () => other.commit('codex', { file: file('/a'), events: [ev('1', '2026-12-02', { sessionTitle: 'Un' }), ev('2', '2026-12-05', { sessionId: 's2' }), ev('3', '2026-12-09', { source: 'claude-code', provider: 'anthropic' })] }, price),
    'appel qui change de jour': () => other.commit('codex', { file: file('/b'), events: [ev('2', '2026-12-07', { sessionId: 's2', output: 200 })] }, price),
    'titre seul': () => other.commit('codex', { file: file('/b'), events: [ev('4', '2026-12-07', { sessionTitle: 'Deux' })] }, price),
    regroupement: () => s.set('groups', { P: 'Q' }),
    'rapport cloud': () => s.saveReport({ project: 'P', ts: +new Date('2026-12-10T10:00:00'), threads: [{ name: 'Fil', model: 'Opus', input: 1, output: 2, cacheRead: 3, cacheWrite: 4 }] }),
    'dates cloud': () => s.set('cloudDates', { P: [{ name: 'Fil', from: '2026-12-03', to: '2026-12-04' }] }),
    séparation: () => s.set('groups', {}),
    tarifs: () => other.reprice((e) => ({ ...price(e), cost: 3 })),
    'journal vidé': () => other.commit('codex', { file: file('/a'), reset: true, events: [] }, price),
  };
  let version = check('vide');
  for (const [what, run] of Object.entries(steps)) { run(); const next = check(what); assert.notEqual(next, version, what); version = next; }
  // Un journal qui grandit sans un seul appel ne fait rien redessiner.
  other.commit('codex', { file: { ...file('/a'), size: 2 }, events: [] }, price);
  assert.equal(check('rien de neuf'), version);
});

test('en pause pendant une analyse : les chiffres restent lisibles, rien n’est résumé', () => {
  const s = openStore(':memory:'), calls = () => overview(s, new URLSearchParams({ from: '2026-12-10', to: '2026-12-12' }), ctx).totals.calls;
  s.commit('codex', { file: file('/a'), events: [ev('1', '2026-12-10')] }, price);
  assert.equal(calls(), 1);
  s.pause(true);
  s.commit('codex', { file: file('/b'), events: [ev('2', '2026-12-10')] }, price);
  assert.equal(calls(), 1);
  s.refresh(true); // demandé exprès, après un import
  assert.equal(calls(), 2);
  s.commit('codex', { file: file('/c'), events: [ev('3', '2026-12-10')] }, price);
  s.pause(false);
  assert.equal(calls(), 3);
});

test('un fichier tenu un instant par un antivirus est quand même remplacé', { skip: !WINDOWS }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'maxxed-tenu-')), path = join(dir, 'a'), draft = join(dir, 'b');
  // Ouvert en lecture sans laisser effacer, comme le fait une analyse, puis relâché.
  const hold = async (ms) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${path}', 'Open', 'Read', 'Read'); 'tenu'; Start-Sleep -Milliseconds ${ms}; $f.Dispose()`]);
    const end = new Promise((r) => { p.once('exit', r); });
    await new Promise((r) => { p.stdout.once('data', r); });
    return { end };
  };
  writeFileSync(path, 'un');
  let held = await hold(700);
  await replaceFile(path, 'deux');
  assert.equal(readFileSync(path, 'utf8'), 'deux'); await held.end;
  writeFileSync(draft, 'trois'); held = await hold(700); swapSync(draft, path);
  assert.equal(readFileSync(path, 'utf8'), 'trois'); await held.end;
  assert.deepEqual(readdirSync(dir), ['a'], 'aucun brouillon oublié');
  rmSync(dir, { recursive: true, force: true });
});
