// Les calculs de la page qui n'ont pas besoin d'un navigateur : dates choisies, mois, compteur, heures d'une journée.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const element = () => ({ append() {}, setAttribute() {}, addEventListener() {}, style: { setProperty() {} } }), stored = new Map();
Object.assign(globalThis, {
  document: { createElement: element, createElementNS: element, getElementById: (id) => (id === 'fiche' ? element() : null), querySelectorAll: () => [], addEventListener() {}, documentElement: element() }, window: {}, location: { search: '', pathname: '/' }, history: { pushState() {}, replaceState() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }),
  ResizeObserver: class { observe() {} }, IntersectionObserver: class { observe() {} unobserve() {} }, localStorage: { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v) },
});
const { state, readUrl, isDay, range } = await import('../public/js/state.js');
const { monthly } = await import('../public/js/analyse.js');
const { liveGain, takeGain } = await import('../public/js/gain.js');
const { balance } = await import('../public/js/sources.js');
const { facts } = await import('../public/js/partage/faits.js');
const f = await import('../public/js/format.js');
/** Une même heure partout dans le test, dans le fuseau voulu. */
function at(zone, run) { const was = process.env.TZ; process.env.TZ = zone; try { return run(); } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; } }
const today = f.iso(new Date());

test('dates choisies : un jour impossible, trop ancien ou à venir est refusé', () => {
  for (const no of ['', '2026-13-45', '2026-02-30', '0002-12-28', '1999-01-01', f.addDays(today, 1), '2026-1-1', 'x']) assert.equal(isDay(no), false, no);
  for (const yes of ['2020-01-01', '2024-02-29', today]) assert.equal(isDay(yes), true, yes);
  for (const [du, au, want] of [['2026-13-45', '2026-01-02', '30j'], ['2026-01-02', '2026-01-05', 'dates'], ['0002-01-01', today, '30j']]) { location.search = `?periode=dates&du=${du}&au=${au}`; readUrl(); assert.equal(state.periode, want, du); }
  location.search = '?periode=dates&du=2026-01-05&au=2026-01-02'; readUrl();
  assert.deepEqual(range(null), { from: '2026-01-02', to: '2026-01-05' }, 'dates inversées, remises dans l’ordre');
  location.search = '?periode=tout'; readUrl();
  assert.equal(range('2025-03-04').from, '2025-03-04'); assert.equal(range(null).from, f.addDays(today, -29));
});

test('mois : celui où la fenêtre commence n’est pas donné pour entier', () => {
  const daily = (from, n) => Array.from({ length: n }, (_, i) => ({ date: f.addDays(from, i), bySource: { codex: { cost: 1, tokens: 10 } } })), subs = [{ provider: 'openai', monthlyUsd: 31 }], names = (l) => l.map((m) => m.ym);
  assert.deepEqual(names(monthly(daily('2025-12-30', 60), subs, '2025-03-01')), ['2026-01', '2026-02'], 'deux jours de décembre ne font pas un mois');
  assert.deepEqual(names(monthly(daily('2025-12-30', 60), subs, '2025-12-30')), ['2025-12', '2026-01', '2026-02'], 'l’historique commence là : rien ne manque');
  assert.deepEqual(names(monthly(daily('2025-12-01', 60), subs, '2025-03-01')), ['2025-12', '2026-01'], 'mois entier');
  assert.deepEqual(monthly(daily('2026-01-01', 31), subs, '2026-01-01').map((m) => [m.cost, Math.round(m.paid), m.current]), [[31, 31, true]]);
});

test('abonnement adopté après la période : ni prix ni multiple', () => {
  const b = balance([{ provider: 'openai', monthlyUsd: 20, periodUsd: 0, apiCost: 0, days: 0 }, { provider: 'anthropic', monthlyUsd: 100, periodUsd: 100, apiCost: 300, days: 30 }]);
  assert.deepEqual([b.paying.length, b.paid, b.ratio], [1, 100, 3]);
});

test('compteur : de nouveaux tarifs ne passent pas pour une dépense', async () => {
  const total = (openai, tarifs) => async () => ({ openai, anthropic: 0, at: 1, tarifs });
  assert.equal(await takeGain(total(100, 'a')), null, 'premier relevé');
  assert.equal((await takeGain(total(123, 'a'))).cost, 23);
  assert.equal((await takeGain(total(500, 'b'))).cost, 0);
  assert.equal((await liveGain(total(502, 'b'))).cost, 2);
  assert.equal(await liveGain(total(900, 'c')), null);
  assert.equal((await liveGain(total(901, 'c'))).cost, 1);
});

test('partage d’une journée : l’heure est celle du mur, même le jour du changement d’heure', () => {
  const main = (day) => ({ range: { from: day, to: day, days: 1 }, totals: { cost: 1, tokens: 1, calls: 1 }, bySource: [], byModel: [], byProject: [], daily: [{ date: day, cost: 1, tokens: 1, bySource: {} }], heatmap: [], subscriptions: [], previous: {} });
  for (const [zone, day] of [['Europe/Zurich', '2026-03-29'], ['Europe/Zurich', '2026-10-25'], ['America/New_York', '2026-03-08'], ['Europe/Zurich', '2026-06-10']]) at(zone, () => {
    const [y, m, d] = day.split('-').map(Number), t = (h, min = 0) => +new Date(y, m - 1, d, h, min);
    const { focus } = facts({ main: main(day), base: main(day), hours: [], focus: { totals: { seconds: 7200, cost: 1, tokens: 1 }, daily: [], sessions: [{ start: t(14), end: t(15, 30) }, { start: t(-1), end: t(1) }, { start: t(23), end: t(26) }] }, jour: day });
    assert.deepEqual(focus.spans, [[14, 15.5], [0, 1], [23, 24]], `${zone} ${day}`);
  });
});

test('étiquettes : l’annonce du bilan ne donne pas sa mise en page aux étiquettes « jeton signal »', async () => {
  const { readFileSync } = await import('node:fs'), css = readFileSync(new URL('../public/css/app.css', import.meta.url), 'utf8');
  assert.match(css, /\.signal-place > \.signal \{ display: flex/);
  assert.doesNotMatch(css, /(^|[},]\s*)\.signal \{/m, 'une règle .signal seule étirerait le pourcentage du filtre sur toute la largeur');
});

test('colonnes : une fois arrivées, plus rien ne les retient', async () => {
  const { climb } = await import('../public/js/gestes.js'), was = { ...document }, on = new Set(), frames = [];
  Object.assign(document, { hidden: false, addEventListener: (type, fn) => on.add(fn), removeEventListener: (type, fn) => on.delete(fn) });
  Object.assign(globalThis, { requestAnimationFrame: (fn) => frames.push(fn), cancelAnimationFrame() {} });
  try {
    const seen = [], run = climb({ from: [0, 0], to: [3, 5], paint: (i, v) => { seen[i] = v; } });
    assert.equal(on.size, 1, 'pendant la montée, une fenêtre cachée doit pouvoir finir le dessin');
    for (let t = 0; frames.length; t += 100) frames.shift()(t);
    assert.deepEqual([seen, run.levels(), on.size], [[3, 5], [3, 5], 0]);
  } finally { Object.assign(document, was); delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame; }
});

test('écrans quittés : les événements de la fenêtre se suivent par follow, jamais par une écoute propre à un écran', async () => {
  const { readdirSync, readFileSync } = await import('node:fs'), dir = new URL('../public/js/', import.meta.url);
  for (const file of readdirSync(dir).filter((x) => x.endsWith('.js') && !['main.js', 'accueil.js', 'portrait.js'].includes(x))) assert.doesNotMatch(readFileSync(new URL(file, dir), 'utf8'), /(^|[^.\w])addEventListener\('(theme|profil|promethee)'/m, file);
});

test('ligne de carreaux : elle s’allume par un seul fondu, puis il ne reste que ses carreaux', async () => {
  const { readFileSync } = await import('node:fs'), css = readFileSync(new URL('../public/css/app.css', import.meta.url), 'utf8');
  assert.doesNotMatch(/\.bande i \{[^}]*\}/.exec(css)[0], /transition/); // des centaines de carreaux animés un par un coûtaient plus que tout le reste de la page
  assert.match(css, /@keyframes allume-bande \{ to \{ -webkit-mask-position: 0 0; mask-position: 0 0; \} \}/);
});
