import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.js';
import { cloudReports, group, listGroups, measured, overview, sessions, span, ungroup } from '../src/queries.js';
import { checkDates, checkStart, parseReports, saveReports } from '../src/cloud.js';
import { costOf, loadPricing, PRICING_FILE, resolveModel } from '../src/pricing.js';

const pricing = loadPricing(PRICING_FILE), ctx = { pricing, resolveModel, settings: { subscriptions: [] } };
const report = (at, extra = '') => `Project usage report (${at})
Project: Essai - Projet

Threads: 3
Tokens: 3.2M (1K in / 30K out / 3M cache read / 200K cache write)

By current model:
- Opus (2): 1K in / 20K out / 2M cache read / 100K cache write
- Fable (1): 0 in / 10K out / 1M cache read / 100K cache write

Threads:
- Même titre [Opus]: 1M tokens (50%) · cache hit 98% · 500 in / 10K out / 1M cache read / 50K cache write
- Même titre [Opus] (archived): 1M tokens (50%) · cache hit 98% · 500 in / 10K out / 1M cache read / 50K cache write
${extra}
Note: rien.`;
const fable = '- Vu [sur Mac] [Fable]: 1M tokens (1%) · cache hit 97% · 0 in / 10K out / 1M cache read / 100K cache write';
const q = (o) => new URLSearchParams({ from: '2026-12-01', to: '2026-12-27', ...o });

test('rapport : titres en double, archivé, crochets, fil manquant', () => {
  const [r] = parseReports(report('2026-12-27T10:00:00Z', fable));
  assert.deepEqual(r.threads.map((t) => [t.name, t.model, t.output]), [['Même titre', 'Opus', 10000], ['Même titre', 'Opus', 10000], ['Vu [sur Mac]', 'Fable', 10000]]);
  const cut = parseReports(report('2026-12-27T10:00:00Z'))[0].threads.at(-1);
  assert.deepEqual([cut.name, cut.model, cut.output, cut.cacheRead], [null, 'Fable', 10000, 1e6]);
  assert.equal(parseReports(report('2026-12-27T10:00:00Z') + '\n' + report('2026-12-27T11:00:00Z')).length, 2);
  // Fil sans usage ou non chargé, titre avec deux-points, modèle « Other » vide.
  const odd = parseReports(report('2026-12-27T10:00:00Z', `- Refondre : loader [Fable]: 1M tokens (1%) · cache hit 97% · 0 in / 10K out / 1M cache read / 100K cache write
- Rien [Opus]: no usage reported\n- Un titre coupé…: not loaded`).replace('By current model:', 'By current model:\n- Other (1): 0 in / 0 out / 0 cache read / 0 cache write'))[0];
  assert.deepEqual(odd.threads.map((t) => t.name), ['Même titre', 'Même titre', 'Refondre : loader']);
  assert.throws(() => parseReports('bonjour'), /non reconnu/);
});

test('coût, remplacement, période et fil déjà mesuré sur le Mac', () => {
  const s = openStore(':memory:');
  saveReports(s, parseReports(report('2026-12-26T10:00:00Z')));
  saveReports(s, parseReports(report('2026-12-27T10:00:00Z', fable)));
  // Opus : 1K×4 + 20K×20 + 2M×0,2 + 100K×8 = 1,604 ; Fable : 10K×40 + 1M×0,2 + 100K×16 = 2,2 (USD par million)
  const all = overview(s, q({ cloud: '1' }), ctx);
  assert.ok(Math.abs(all.totals.cost - 3.804) < 1e-9);
  assert.equal(all.totals.estimatedCost, all.totals.cost);
  assert.equal(all.totals.sessions, 3);
  assert.equal(all.daily.reduce((n, d) => n + d.cost, 0), 0);
  assert.equal(overview(s, q(), ctx).totals.cost, 0);
  assert.throws(() => saveReports(s, parseReports(report('2026-12-25T10:00:00Z'))), /plus récent/);

  s.commit('claude-code', { file: { path: '/a', size: 1, mtimeMs: 1, offset: 1 }, events: [{ id: '1', ts: Date.parse('2026-12-20T10:00:00Z'), source: 'claude-code', provider: 'anthropic',
    model: 'claude-fable-5-2', project: 'P', sessionId: 'x', sessionTitle: 'Vu [sur Mac]', input: 0, cacheRead: 1001234, cacheWrite1h: 100100, output: 10010 }] }, (e) => costOf(pricing, e));
  assert.equal(cloudReports(s, pricing)[0].onMac, 1);
  assert.equal(overview(s, q({ cloud: '1' }), ctx).totals.sessions, 3);
  assert.equal(sessions(s, q({ cloud: '1', source: 'claude-cloud' }), ctx).total, 2);
  // Le fil continue sur le Mac après le rapport : il reste reconnu.
  s.commit('claude-code', { file: { path: '/b', size: 1, mtimeMs: 1, offset: 1 }, events: [{ id: '2', ts: Date.parse('2026-12-27T15:00:00Z'), source: 'claude-code', provider: 'anthropic',
    model: 'claude-fable-5-2', project: 'P', sessionId: 'x', sessionTitle: 'Vu [sur Mac]', input: 0, cacheRead: 9e6, cacheWrite1h: 0, output: 90000 }] }, (e) => costOf(pricing, e));
  assert.equal(cloudReports(s, pricing)[0].onMac, 1);
  const subs = overview(s, q({ cloud: '1' }), { ...ctx, settings: { subscriptions: [{ provider: 'anthropic', monthlyUsd: 100 }] } }).subscriptions[0];
  assert.ok(Math.abs(subs.undatedCost - 1.604) < 1e-9 && subs.apiCost > subs.undatedCost);
  s.deleteReport('Essai - Projet');
  assert.equal(overview(s, q({ cloud: '1' }), ctx).cloud.projects, 0);
});

test('regrouper des projets additionne sans rien effacer', () => {
  const s = openStore(':memory:');
  saveReports(s, parseReports(report('2026-12-27T10:00:00Z', fable)));
  const names = () => overview(s, q({ cloud: '1' }), ctx).byProject.map((p) => p.key);
  group(s, 'Essai - Projet', 'Dossier');
  assert.deepEqual(names(), ['Dossier']);
  assert.equal(cloudReports(s, pricing)[0].tokens > 0, true);
  group(s, 'Dossier', 'Final');
  assert.deepEqual(listGroups(s), [{ from: 'Dossier', to: 'Final' }, { from: 'Essai - Projet', to: 'Final' }]);
  assert.throws(() => group(s, 'Final', 'Dossier'), /déjà ensemble/);
  ungroup(s, 'Essai - Projet');
  assert.deepEqual(names(), ['Essai - Projet']);
});

test('fils datés : répartis par jour, comptés dans la période, le reste sur la période du projet', () => {
  const s = openStore(':memory:');
  saveReports(s, parseReports(report('2026-12-27T10:00:00Z', fable)));
  const before = overview(s, q({ cloud: '1' }), ctx).totals.cost;
  s.set('cloudDates', checkDates({ 'Essai - Projet': [{ name: 'Même titre', from: '2026-12-10', to: '2026-12-13' }, { name: 'Vu [sur Mac]', from: '2026-12-20' }] }));
  const all = overview(s, q({ cloud: '1' }), ctx), day = (d) => all.daily.find((x) => x.date === d).cost;
  assert.ok(Math.abs(all.totals.cost - before) < 1e-9);
  assert.ok(Math.abs(day('2026-12-10') - 0.802 / 4 - 0.802 / 11) < 1e-9 && Math.abs(day('2026-12-20') - 2.2 - 0.802 / 11) < 1e-9);
  // Le deuxième fil du même titre n'a pas de date : il se répartit du premier au dernier jour connus du projet.
  assert.ok(Math.abs(day('2026-12-15') - 0.802 / 11) < 1e-9);
  assert.equal(all.cloud.undated, 0);
  assert.ok(Math.abs(all.cloud.loose - 0.802) < 1e-9 && Math.abs(all.cloud.weekly - 3.002) < 1e-9);
  assert.equal(all.totals.sessions, 3);
  assert.equal(all.heatmap.length, 0);
  assert.ok(Math.abs(overview(s, q(), ctx).totals.cost - 3.804) < 1e-9);
  // Dates à la semaine près : rien sous sept jours, et cloud=0 écarte tout.
  const short = overview(s, q({ from: '2026-12-10', to: '2026-12-11' }), ctx);
  assert.equal(short.totals.cost, 0);
  assert.equal(short.cloud.skipped, true);
  assert.equal(overview(s, q({ cloud: '0' }), ctx).totals.cost, 0);
  assert.deepEqual(measured(s, pricing), { openai: 0, anthropic: 0, google: 0, autre: 0 });
  assert.throws(() => checkDates({ P: [{ name: 'x', from: '2026-12-10', to: '2026-12-09' }] }), /illisibles/);
});

test('fils datés à la minute : étalés entre leurs deux heures, comptés même sur une journée', () => {
  const s = openStore(':memory:'), at = (day, h) => new Date(2026, 11, day, h).toISOString(), near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} au lieu de ${b}`);
  saveReports(s, parseReports(report('2026-12-27T10:00:00Z', fable)));
  // Le premier passe minuit, le deuxième a continué après le rapport : son montant s'arrête avec lui. Créé après le rapport, un fil de même titre n'est pas le sien.
  s.set('cloudDates', checkDates({ 'Essai - Projet': [{ name: 'Vu [sur Mac]', from: '2026-12-27T11:00:00Z', to: '2026-12-27T12:00:00Z' }, { name: 'Même titre', from: at(10, 18), to: at(11, 6) }, { name: 'Même titre', from: '2026-12-27T09:00:00Z', to: '2026-12-28T09:00:00Z' }] }));
  const day = (d, more) => overview(s, q({ from: d, to: d, ...more }), ctx), hour = 36e5;
  // Le fil « Vu », sans date retenue, couvre la vie du projet : du 10 à 18 h jusqu'au rapport.
  const life = Date.parse('2026-12-27T10:00:00Z') - Date.parse(at(10, 18)), loose = (h) => (2.2 * h * hour) / life;
  near(day('2026-12-10').totals.cost, 0.401 + loose(6)); near(day('2026-12-11').totals.cost, 0.401 + loose(24));
  assert.deepEqual([day('2026-12-10').cloud.skipped, day('2026-12-10').cloud.weekly], [false, 0]); near(day('2026-12-10').cloud.timed, 0.401); near(day('2026-12-10').cloud.loose, loose(6));
  assert.deepEqual(day('2026-12-10').heatmap.map(([, h]) => h), [18, 19, 20, 21, 22, 23]);
  const all = overview(s, q({ cloud: '1' }), ctx);
  near(all.cloud.undated, 0); near(all.totals.cost, 3.804); assert.equal(all.heatmap.length, 0);
  near(all.totals.cost, overview(s, q(), ctx).totals.cost); // plus rien à aller chercher dans « Tout »
  const { items } = sessions(s, q({ from: '2026-12-10', to: '2026-12-11' }), ctx), one = items.find((x) => x.title === 'Même titre'), vague = items.find((x) => x.title !== 'Même titre');
  assert.deepEqual([one.exact, one.loose, one.start, one.end], [true, undefined, Date.parse(at(10, 18)), Date.parse(at(11, 6))]);
  assert.equal(vague.loose, true);
  for (const [from, to] of [['2026-12-10', '2026-12-11T10:00:00Z'], ['2026-12-11T10:00:00', '2026-12-11T11:00:00'], ['2026-12-11T10:00:00Z', '2026-12-11T09:00:00Z']]) assert.throws(() => checkDates({ P: [{ name: 'x', from, to }] }), /illisibles/);
});

test('seulement des projets du cloud : l’app a de quoi s’ouvrir, et l’abonnement compte sur toute la période', () => {
  const store = openStore(':memory:');
  assert.equal(span(store, pricing).cloud, 0);
  saveReports(store, parseReports(report('2026-12-27T10:00:00Z', fable)));
  const s = span(store, pricing);
  assert.deepEqual([s.firstEvent, s.cloud], [null, 1]);
  const [sub] = overview(store, q({ cloud: '1' }), { ...ctx, settings: { subscriptions: [{ provider: 'anthropic', monthlyUsd: 100 }] } }).subscriptions;
  assert.equal(sub.days, 27);
  assert.ok(sub.undatedCost > 0 && sub.undatedCost === sub.apiCost);
});

test('projet sans aucune date : le jour où il a commencé suffit à le placer', () => {
  const s = openStore(':memory:'), near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} au lieu de ${b}`);
  saveReports(s, parseReports(report('2026-12-27T10:00:00Z', fable)));
  assert.equal(overview(s, q(), ctx).totals.cost, 0);
  near(cloudReports(s, pricing)[0].undated, 3.804);
  const start = (from) => { const x = checkStart({ project: 'Essai - Projet', from }, s.reports()); s.set('cloudStarts', x.from ? { [x.project]: x.from } : {}); };
  start('2026-12-18');
  const all = overview(s, q(), ctx);
  near(all.totals.cost, 3.804); near(all.daily.find((d) => d.date === '2026-12-18').cost, 0.3804); near(all.cloud.loose, 3.804);
  assert.equal(all.daily.filter((d) => d.cost > 0).length, 10);
  assert.deepEqual([cloudReports(s, pricing)[0].undated, cloudReports(s, pricing)[0].start], [0, '2026-12-18']);
  // Au jour près seulement : rien sous sept jours. Une vraie date de fil l'emporte.
  assert.equal(overview(s, q({ from: '2026-12-20', to: '2026-12-21' }), ctx).totals.cost, 0);
  s.set('cloudDates', checkDates({ 'Essai - Projet': [{ name: 'Vu [sur Mac]', from: '2026-12-24', to: '2026-12-25' }] }));
  assert.equal(overview(s, q(), ctx).daily.filter((d) => d.cost > 0).length, 2);
  s.set('cloudDates', {}); start('');
  assert.equal(overview(s, q(), ctx).totals.cost, 0);
  for (const bad of [{ project: 'Autre', from: '2026-12-18' }, { project: 'Essai - Projet', from: '2026-12-28' }, { project: 'Essai - Projet', from: '2026-02-31' }, { project: 'Essai - Projet', from: '1999-01-01' }, { project: 'Essai - Projet', from: 5 }, null]) assert.throws(() => checkStart(bad, s.reports()), { status: 400 });
});
