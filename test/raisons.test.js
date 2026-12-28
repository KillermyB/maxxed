// Pourquoi une session a coûté cher : chaque raison vient des appels, chaque économie se refait à la main avec les tarifs.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { costOf, loadPricing, PRICING_FILE, resolveModel } from '../src/pricing.js';
import { dearest } from '../src/queries.js';
import { cheaperModel, explain, openReasons, verdict } from '../src/raisons.js';
import { openStore } from '../src/store.js';

const rates = { input: 4, cacheRead: 0.4, cacheWrite5m: 5, cacheWrite1h: 8, output: 20 };
const model = (id, provider, o = {}) => ({ id, label: id, provider, aliases: [], periods: [{ from: null, ...rates, ...o }] });
const half = { input: 2, cacheRead: 0.2, cacheWrite5m: 2.5, cacheWrite1h: 4, output: 10 };
const pricing = { models: [model('claude-opus-9', 'anthropic', { fast: { input: 8, cacheRead: 0.8, cacheWrite5m: 10, cacheWrite1h: 16, output: 40 } }), model('claude-sonnet-9', 'anthropic', half), model('claude-haiku-9', 'anthropic', { input: 1, cacheRead: 0.1, cacheWrite5m: 1.25, cacheWrite1h: 2, output: 5 }),
  model('gpt-9.1-sol', 'openai', half), model('gpt-9-sol', 'openai', { longContext: { above: 200_000, ...rates, input: 8, cacheRead: 0.8 } })], webSearch: {} };
let n = 0;
const call = (min, o = {}) => {
  const e = { id: `e${n++}`, file: '/a', kind: 'main', ts: +new Date('2026-12-10T08:00:00') + min * 60_000, day: '2026-12-10', provider: 'anthropic', source: 'claude-code', model: 'claude-opus-9', project: 'P', speed: 'standard',
    input: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, output: 0, webSearches: 0, ...o };
  return { ...e, cost: costOf(pricing, e).cost };
};
const why = (...events) => { const parts = explain(events, pricing, resolveModel); return verdict(parts, events.reduce((s, e) => s + e.cost, 0)); };
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what ?? ''} ${a} au lieu de ${b}`);

test('contexte trop long : seule la relecture au-delà de 150 k compte, tarif long compris', () => {
  const w = why(call(0, { cacheRead: 400_000, cacheWrite1h: 10_000 }), call(1, { cacheRead: 100_000 }));
  assert.equal(w.main, 'contexte');
  near(w.causes.contexte, (400_000 - 140_000) * 0.4e-6);
  assert.deepEqual([w.over, w.calls, w.peak, w.context], [1, 2, 410_000, 255_000]);
  const long = why(call(0, { provider: 'openai', model: 'gpt-9-sol', cacheRead: 300_000 }));
  near(long.causes.contexte, 300_000 * 0.8e-6 - 150_000 * 0.4e-6);
});

test('cache perdu : une pause plus longue que le cache, pas une plus courte, pas un résumé', () => {
  const first = call(0, { cacheWrite1h: 100_000 }), again = (min, o) => call(min, { cacheRead: 10_000, cacheWrite1h: 95_000, ...o });
  const w = why(first, again(90));
  assert.deepEqual([w.main, w.pause, w.back], ['cache', true, 1]);
  near(w.causes.cache, 90_000 * (8 - 0.4) * 1e-6);
  assert.equal(why(first, again(50)).back, 0, 'le cache d’une heure tenait encore : le fournisseur l’a perdu, pas la personne');
  assert.equal(why(call(0, { cacheWrite5m: 100_000 }), call(8, { cacheRead: 10_000, cacheWrite5m: 95_000 })).back, 1, 'cache de cinq minutes');
  assert.equal(why(first, call(90, { cacheWrite1h: 40_000 })).back, 0, 'contexte résumé');
  assert.equal(why(first, call(90, { cacheRead: 100_000, cacheWrite1h: 3000 })).back, 0, 'rien de perdu');
  assert.equal(why(first, again(90, { file: '/b' })).back, 0, 'un autre journal est un autre fil');
  const gpt = (min, o) => call(min, { provider: 'openai', model: 'gpt-9.1-sol', ...o });
  near(why(gpt(0, { input: 100_000 }), gpt(45, { input: 100_000 })).causes.cache, 100_000 * (2 - 0.2) * 1e-6, 'sans cache écrit, l’entrée est payée plein tarif :');
  assert.equal(why(gpt(0, { input: 100_000 }), gpt(20, { input: 100_000 })).back, 0);
});

test('changer de modèle en route fait repayer le fil', () => {
  const w = why(call(0, { model: 'claude-sonnet-9', cacheWrite1h: 100_000 }), call(1, { cacheWrite1h: 100_000 }));
  assert.deepEqual([w.main, w.pause, w.swap, w.back], ['cache', false, 1, 0]);
});

test('mode rapide : l’écart avec le tarif normal', () => {
  const w = why(call(0, { speed: 'fast', output: 10_000 }));
  assert.deepEqual([w.main, w.fast], ['rapide', 1]);
  near(w.saved, 0.2);
});

test('modèle : le plus récent de la famille, sinon un cran en dessous, jamais un petit modèle', () => {
  const pick = (id) => { const m = cheaperModel(pricing, resolveModel(pricing, id)); return m && [m.id, m.kind]; };
  assert.deepEqual(pick('gpt-9-sol'), ['gpt-9.1-sol', 'recent']);
  assert.deepEqual(pick('claude-opus-9'), ['claude-sonnet-9', 'cran']);
  assert.equal(pick('claude-sonnet-9'), null);
  const w = why(call(0, { output: 10_000 }));
  assert.deepEqual([w.main, w.alt.label], ['modele', 'claude-sonnet-9']);
  near(w.saved, 0.1);
  near(w.spared, 0, 'le modèle est un choix, il n’entre pas dans l’évitable :');
  const s = why(call(0, { model: 'claude-sonnet-9', output: 10_000 }));
  assert.deepEqual([s.main, s.saved], [null, 0]);
});

test('dans les vrais tarifs, le premier modèle d’une famille est le plus récent', () => {
  const real = loadPricing(PRICING_FILE), seen = new Map();
  for (const m of real.models) {
    const [, version, name] = /^(?:claude|gpt)-(?:([\d.]+)-)?(fable|mythos|opus|sonnet|haiku|astra|sol|terra|luna)/.exec(m.id) ?? [], v = Number(version ?? /-(\d+(?:-\d{1,2})?)$/.exec(m.id)?.[1].replace('-', '.'));
    if (!name || !v) continue;
    if (seen.has(name)) assert.ok(seen.get(name) >= v, `${m.id} doit venir après une version plus récente`); else seen.set(name, v);
  }
  assert.ok(seen.size >= 9);
});

test('les économies d’un même appel ne s’additionnent pas', () => {
  const w = why(call(0, { cacheWrite1h: 300_000 }), call(90, { cacheWrite1h: 300_000, speed: 'fast' }));
  const second = costOf(pricing, call(90, { cacheWrite1h: 300_000, speed: 'fast' })).cost;
  near(w.spared, second - 150_000 * 0.4e-6);
  assert.ok(w.causes.cache + w.causes.rapide > w.spared);
});

test('la réponse suit la période et les filtres, et ne relit que ce qui a bougé', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'maxxed-raisons-')), path = join(dir, 'data.db'), store = openStore(path), price = (e) => costOf(pricing, e);
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  const put = (file, events) => store.commit('x', { file: { path: file, size: 1, mtimeMs: 1, offset: 1 }, events }, price);
  put('/a', [call(0, { sessionId: 'a', cacheRead: 400_000 }), call(1500, { sessionId: 'a', cacheRead: 200_000 })]);
  put('/b', [call(0, { sessionId: 'b', output: 1000, model: 'claude-sonnet-9' }), call(0, { sessionId: 'c', source: 'droid', cacheRead: 9e6 }), call(0, { sessionId: 'd', source: 'claude-ai', quality: 'estimated', output: 50_000 })]);
  const reasons = openReasons(path), ask = (o) => { const q = new URLSearchParams({ from: '2026-12-10', to: '2026-12-11', ...o }); return reasons(dearest(store, q, { pricing }), q, pricing); };
  const both = await ask();
  assert.deepEqual(both.items.map((s) => [s.id, s.why.main, s.why.over]), [['a', 'contexte', 2], ['b', null, 0]]);
  near(both.cost, 600_000 * 0.4e-6 + 0.01);
  assert.ok(both.aside > 3, 'cumul et import comptés à part');
  near((await ask({ to: '2026-12-10' })).spared, 250_000 * 0.4e-6);
  assert.deepEqual((await ask({ model: 'claude-sonnet-9' })).items.map((s) => s.id), ['b']);
  assert.equal((await ask({ session: 'a', de: 'claude-code' })).over, 2);
  assert.equal(await ask({ session: 'c', de: 'droid' }), null);
  put('/a', [call(1501, { sessionId: 'a', cacheRead: 200_000 })]);
  assert.equal((await ask()).items[0].why.over, 3);
  assert.deepEqual((await ask({ project: 'Ailleurs' })).items, []);
});
