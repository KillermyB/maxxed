import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkPricing, loadPricing, resolveModel, costOf, PRICING_FILE } from '../src/pricing.js';

// Les tarifs de l'app, pas ceux que ce Mac a pu recevoir depuis.
const pricing = loadPricing(PRICING_FILE);
const at = (iso) => Date.parse(iso);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
const event = (fields) => ({
  ts: at('2026-12-20T12:00:00Z'), model: 'claude-opus-5-5', input: 0, cacheRead: 0, cacheWrite5m: 0,
  cacheWrite1h: 0, output: 0, reasoning: 0, webSearches: 0, speed: 'standard', ...fields,
});

test('pricing.json : structure complète', () => {
  const ids = new Set();
  for (const model of pricing.models) {
    for (const id of [model.id, ...model.aliases]) {
      assert.ok(!ids.has(id), `doublon ${id}`);
      ids.add(id);
    }
    assert.match(model.source, /^https:\/\//);
    assert.equal(model.periods[0].from, null);
    if (model.approx) assert.ok(model.note);
    for (const p of model.periods) {
      const tiers = [p, p.longContext, p.fast, p.fast?.longContext, p.ultrafast, p.ultrafast?.longContext];
      for (const rates of tiers.filter(Boolean)) {
        for (const key of ['input', 'cacheRead', 'cacheWrite5m', 'cacheWrite1h', 'output']) {
          assert.ok(rates[key] > 0, `${model.id} ${key}`);
        }
      }
    }
  }
});

test('les tarifs de l’app passent le contrôle de ceux qui viennent d’Internet, sans rien perdre', () => {
  assert.deepEqual(checkPricing(pricing, pricing), pricing);
});

test('loadPricing : les tarifs reçus servent s’ils sont plus récents et lisibles', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'maxxed-tarifs-')), was = process.env.TMT_DATA_DIR;
  process.env.TMT_DATA_DIR = dir;
  t.after(() => { if (was === undefined) delete process.env.TMT_DATA_DIR; else process.env.TMT_DATA_DIR = was; rmSync(dir, { recursive: true }); });
  const put = (o) => writeFileSync(join(dir, 'pricing.json'), typeof o === 'string' ? o : JSON.stringify({ ...pricing, ...o }));
  const later = new Date(Date.parse(pricing.checkedAt) + 864e5).toISOString().slice(0, 10);
  assert.equal(loadPricing().checkedAt, pricing.checkedAt);
  put({ checkedAt: later });
  // Le lendemain du relevé peut être dans le futur au moment du test : le contrôle l'admet jusqu'à deux jours.
  assert.equal(loadPricing().checkedAt, later);
  for (const bad of [{ checkedAt: '2020-01-01' }, { checkedAt: later, models: [] }, '{"checkedAt":']) {
    put(bad);
    assert.equal(loadPricing().checkedAt, pricing.checkedAt);
  }
});

test('les modèles courants ont un tarif', () => {
  for (const id of ['claude-opus-5-5', 'claude-opus-5-6', 'gpt-5.6-sol', 'gpt-6-astra', 'gpt-6-sol', 'gpt-6.1-sol',
    'gpt-6.2-sol', 'gpt-6.3-astra', 'codex-auto-review', 'gpt-reserve', 'claude-haiku-5-5', 'claude-haiku-4-5']) {
    assert.equal(resolveModel(pricing, id)?.id, id);
  }
});

test('resolveModel : exact, alias, version datée, inconnu', () => {
  assert.equal(resolveModel(pricing, 'gpt-5.6').id, 'gpt-5.6-sol');
  assert.equal(resolveModel(pricing, 'claude-haiku-4-5-20251001').id, 'claude-haiku-4-5');
  assert.equal(resolveModel(pricing, 'claude-opus-4-1-20250805').id, 'claude-opus-4-1');
  assert.equal(resolveModel(pricing, 'claude-opus-5-5[1m]').id, 'claude-opus-5-5');
  assert.equal(resolveModel(pricing, 'gpt-4o-mini-2024-07-18').id, 'gpt-4o-mini');
  for (const id of ['claude-opus-5-7', 'gpt-5.4-pro', 'gpt-6.3', 'gpt-6-solar', '<synthetic>', 'claude-ai-inconnu', '', null, undefined]) {
    assert.equal(resolveModel(pricing, id), null, String(id));
  }
});

test('Opus 5.5 : cache, sortie, recherches web', () => {
  // 1000*4 + 100000*0.20 + 2000*5 + 3000*8 + 500*20 = 4000+20000+10000+24000+10000 = 68000 / 1e6
  const r = costOf(pricing, event({
    input: 1000, cacheRead: 100000, cacheWrite5m: 2000, cacheWrite1h: 3000, output: 500, reasoning: 200, webSearches: 2,
  }));
  near(r.parts.input, 0.004);
  near(r.parts.cacheRead, 0.02);
  near(r.parts.cacheWrite, 0.034);
  near(r.parts.output, 0.01);
  near(r.parts.other, 0.02);
  near(r.cost, 0.088);
  near(r.noCacheCost, 0.454); // 106000*4/1e6 + 0.01 + 0.02
  assert.equal(r.priced, true);
  assert.equal(r.approx, false);
});

test('mode rapide Opus 5.5 : prix doublé, cache compris', () => {
  const r = costOf(pricing, event({ input: 1000, cacheRead: 10000, output: 1000, speed: 'fast' }));
  near(r.cost, 0.052); // 1000*8 + 10000*0.40 + 1000*40
  assert.equal(r.approx, false);
});

test('palier sans prix publié : prix standard, approximatif', () => {
  const r = costOf(pricing, event({ model: 'claude-sonnet-5-6', input: 1000, speed: 'fast' }));
  near(r.cost, 0.002);
  assert.equal(r.approx, true);
});

test('contexte long OpenAI : strictement au-dessus de 272 000, cache compris', () => {
  const under = costOf(pricing, event({ model: 'gpt-6.1-sol', input: 2000, cacheRead: 270000, output: 1000 }));
  near(under.cost, 0.041); // 2000*2 + 270000*0.10 + 1000*10
  const over = costOf(pricing, event({ model: 'gpt-6.1-sol', input: 2001, cacheRead: 270000, output: 1000 }));
  near(over.cost, 0.077004); // 2001*4 + 270000*0.20 + 1000*15
  near(over.noCacheCost, 1.103004); // 272001*4 + 1000*15
  const fast = costOf(pricing, event({ model: 'gpt-6.1-sol', input: 2001, cacheRead: 270000, output: 1000, speed: 'priority' }));
  near(fast.cost, 0.154008);
  const writes = costOf(pricing, event({ model: 'gpt-6.1-sol', cacheWrite5m: 272001 }));
  near(writes.cost, 1.360005); // 272001*5
});

test('contexte long Haiku 5.5 : seuil de 100 000', () => {
  near(costOf(pricing, event({ model: 'claude-haiku-5-5', input: 100000 })).cost, 0.01);
  near(costOf(pricing, event({ model: 'claude-haiku-5-5', input: 100001 })).cost, 0.0500005);
});

test('ultrafast', () => {
  near(costOf(pricing, event({ model: 'gpt-6.1-sol', input: 1000, output: 1000, speed: 'ultrafast' })).cost, 0.072);
});

test('périodes : GPT-5.6 Sol, Auto-review, Sonnet 5.5', () => {
  const million = { input: 100000, output: 100000 };
  const sol = (iso) => costOf(pricing, event({ model: 'gpt-5.6-sol', ts: at(iso), ...million })).cost;
  near(sol('2026-08-20T23:59:59Z'), 3.5);
  near(sol('2026-08-21T00:00:00Z'), 2.4);
  near(sol('2026-11-29T23:59:59Z'), 2.4);
  near(sol('2026-11-30T00:00:00Z'), 3.5);
  const review = (iso) => costOf(pricing, event({ model: 'codex-auto-review', ts: at(iso), ...million }));
  near(review('2026-07-29T12:00:00Z').cost, 1.75);
  near(review('2026-07-30T12:00:00Z').cost, 0.14);
  assert.equal(review('2026-12-01T00:00:00Z').approx, true);
  const sonnet = (iso) => costOf(pricing, event({ model: 'claude-sonnet-5-5', ts: at(iso), cacheRead: 1000000 })).cost;
  near(sonnet('2026-10-06T00:00:00Z'), 0.2);
  near(sonnet('2026-10-08T00:00:00Z'), 0.1);
});

test('modèle inconnu : jamais facturé en silence', () => {
  assert.deepEqual(costOf(pricing, event({ model: 'gpt-9', input: 1e6, webSearches: 3 })), {
    cost: 0, parts: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, other: 0 },
    noCacheCost: 0, priced: false, approx: false,
  });
});

test('champs absents ou nuls : zéro, pas NaN', () => {
  near(costOf(pricing, { model: 'claude-opus-5-6', input: 1000, output: null }).cost, 0.004);
});

test('un événement agrégé ne déclenche pas le seuil de contexte long', () => {
  const r = costOf(pricing, { id: 'cc-hidden:s:h:0', model: 'claude-haiku-5-5', ts: Date.now(), input: 1e6, output: 0 });
  assert.ok(Math.abs(r.cost - 0.1) < 1e-9);
  assert.equal(r.approx, true);
});
