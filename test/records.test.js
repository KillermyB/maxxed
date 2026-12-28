// Les records et leurs paliers : les mêmes chiffres que le dessin « Jours », et une date pour chaque palier.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AURAS, deed, figure, nowSeen, records, STEPS, unseen } from '../public/js/paliers.js';
import { rhythm } from '../public/js/rythme.js';
import { aura, HEART, partAt, PITCH } from '../public/js/aura.js';
import { addDays, setCurrency } from '../public/js/format.js';

const plain = (s) => s.replace(/\s/g, ' ');
/** marks : la dépense de chaque jour, à partir d'un lundi ; cloud : du Claude cloud réparti sur chaque jour. */
const make = (marks, { cloud = 0, tokens = 1e6 } = {}) => marks.map((v, i) => ({ date: addDays('2026-01-05', i), cost: v + cloud, tokens: v * tokens, bySource: { ...(v && { codex: { cost: v, tokens: v * tokens } }), ...(cloud && { 'claude-cloud': { cost: cloud, tokens: cloud * tokens } }) } }));
const won = (R) => Object.fromEntries(R.families.map((x) => [x.id, x.won]));

test('records : la série, les jours et le meilleur jour sont ceux de « Jours »', () => {
  let seed = 5; const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const cloud of [0, 40]) for (const part of [0.1, 0.5, 0.95]) for (const n of [1, 6, 40, 200]) {
    const daily = make(Array.from({ length: n }, () => (next() < part ? 1 + next() * 60 : 0)), { cloud }), R = records(daily), beat = rhythm(daily.map((d) => ({ date: d.date, by: d.bySource, cost: d.cost })), false);
    assert.deepEqual([R.record?.n ?? 0, R.unit, R.apart, R.best?.from, R.best?.cost], [beat.streak, beat.unit, beat.apart, beat.best?.from, beat.best?.cost]);
  }
});

test('records : une série vit encore tant que la journée n’est pas finie', () => {
  const live = (marks) => records(make(marks)).live?.n ?? 0;
  assert.deepEqual([live([1, 1, 1]), live([1, 1, 0]), live([1, 0, 0]), live([0, 1]), live([0, 0])], [3, 2, 0, 1, 0]);
});

test('paliers : chacun porte le jour où il est tombé, et le suivant ce qui manque', () => {
  const R = records(make([2, 12, 60, 1, 0, 1, 1])), [serie, jour, total] = R.families;
  assert.deepEqual(won(R), { serie: 1, jour: 2, total: 0 });
  assert.deepEqual([serie.tiers[0].start, serie.tiers[0].date], ['2026-01-05', '2026-01-07']);
  assert.deepEqual([jour.tiers[0].date, jour.tiers[1].date], ['2026-01-06', '2026-01-07']);
  assert.deepEqual([serie.next.level, serie.next.progress], [2, 2 / 7]);
  assert.deepEqual([jour.next.level, jour.next.progress], [3, 0.6]);
  assert.ok(total.next.level === 1 && Math.abs(total.next.progress - 0.77) < 1e-9);
  assert.deepEqual([R.latest.family, R.latest.level, R.won, R.of], ['jour', 2, 3, 21]);
  assert.deepEqual(records(make([0, 0])).latest, null);
});

test('paliers : la dépense se compte dans la devise affichée', () => {
  setCurrency({ displayCurrency: 'CHF', fxRate: 0.8 });
  assert.equal(won(records(make([60]))).jour, 1);
  setCurrency({ displayCurrency: 'USD' });
  assert.equal(won(records(make([60]))).jour, 2);
});

test('paliers : presque tout au cloud, les séries se comptent en semaines', () => {
  const R = records(make(Array(35).fill(0), { cloud: 3 })), tier = R.families[0].tiers[1];
  assert.deepEqual([R.unit, R.record.n, tier.on, tier.date], ['semaine', 5, true, '2026-02-01']);
  assert.deepEqual([plain(deed(tier, R.unit)), figure(tier, R.unit)], ['4 semaines d’affilée', ['4', 'semaines']]);
});

test('paliers : écrits en court', () => {
  const at = (family, level) => ({ family, level, goal: (STEPS[family].jour ?? STEPS[family])[level - 1] });
  assert.deepEqual([at('serie', 4), at('jour', 6), at('total', 4)].map((x) => plain(deed(x, 'jour'))), ['30 jours d’affilée', '1 000 $ en un jour', '5 Md de tokens']);
  assert.deepEqual([at('serie', 4), at('jour', 4), at('total', 2)].map((x) => figure(x, 'jour')), [['30', 'jours'], ['250', '$'], ['500', 'M']]);
  for (const s of [STEPS.serie.jour, STEPS.serie.semaine, STEPS.jour, STEPS.total]) assert.ok(s.length === AURAS.length && s.every((v, i) => !i || v > s[i - 1]));
});

test('paliers : un palier ne se fête qu’une fois', () => {
  const R = records(make([2, 12, 60]));
  assert.equal(unseen(R, null).length, R.won);
  const seen = nowSeen(R, { serie: 0, jour: 5, total: 0 });
  assert.deepEqual(seen, { serie: 1, jour: 5, total: 0 });
  assert.equal(unseen(R, seen).length, 0);
});

test('aura : une couronne par niveau, jamais hors du cadre ni sur le chiffre', () => {
  let before = 0;
  for (let level = 1; level <= 7; level++) {
    const all = aura(level); assert.ok(all.length > before); before = all.length;
    assert.equal(new Set(all.map((c) => c.ring)).size, level);
    for (const c of all) { const r = Math.hypot(c.x, c.y); assert.ok(r > HEART && r < HEART + level * PITCH && c.at >= 0 && c.at < 1); }
  }
  assert.deepEqual([0, 0.59, 0.6, 0.99].map((x) => partAt([['a', 0.6], ['b', 0.4]], x)), ['a', 'a', 'b', 'b']);
});
