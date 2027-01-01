// Maxxed relié à un faux Promethee lancé sur ce Mac (outils/faux-promethee.mjs). Aucune requête n'en sort.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { WINDOWS } from './aide.js';

process.env.TZ = 'Europe/Zurich';
const { approve, browse, fakePromethee } = await import('../outils/faux-promethee.mjs');
const { openStore } = await import('../src/store.js');
const { mentions, openPromethee, report } = await import('../src/promethee.js');
const { openAuth, place } = await import('../src/promethee/auth.js');
const { openMcp } = await import('../src/promethee/mcp.js');
const { checkDates, parseReports, saveReports } = await import('../src/cloud.js');
const { loadPricing, PRICING_FILE } = await import('../src/pricing.js');
const pricing = loadPricing(PRICING_FILE);

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const dir = await mkdtemp(join(tmpdir(), 'maxxed-promethee-')), open = [];
after(async () => { for (const c of open) await c(); await rm(dir, { recursive: true, force: true }); });

const at = (s) => +new Date(s);
let n = 0;
const session = (start, end, more = {}) => ({ id: `s${++n}`, task: 'Dessiner la carte', started_at_ms: at(start), ended_at_ms: at(end), duration_seconds: Math.round((at(end) - at(start)) / 1000), ...more });
const event = (ts, cost, more = {}) => ({ id: `e${++n}`, ts: at(ts), source: 'codex', provider: 'openai', model: 'm', project: 'boussole', sessionId: 'x', input: 0, output: cost * 100, quality: 'measured', ...more });
const price = (e) => ({ cost: e.output / 100, parts: { input: 0, cacheRead: 0, cacheWrite: 0, output: e.output / 100, other: 0 }, noCacheCost: 0, priced: true, approx: false });
const q = (o = {}) => new URLSearchParams(o);

/** Maxxed sans son serveur HTTP, face à un faux Promethee. L'horloge s'avance à la main. */
async function maxxed({ now = '2026-06-10T12:00', events = [], linked = true, ...fake } = {}) {
  const promethee = await fakePromethee({ end: at(now), sessions: [], ...fake });
  process.env.TMT_PROMETHEE = promethee.url;
  process.env.TMT_DATA_DIR = join(dir, `d${++n}`);
  const store = openStore();
  store.importEvents(events, 'journal', price);
  const m = { fake: promethee, state: promethee.state, store, now: at(now), data: process.env.TMT_DATA_DIR };
  m.boot = () => (m.app = openPromethee({ store, settings: () => ({ displayCurrency: 'USD', fxRate: 1 }), pricing: () => pricing, scan: () => ({ scanning: m.scanning ?? false, lastScan: m.now }), now: () => m.now }));
  m.link = async (yes = true) => m.app.land(new URL(await approve((await m.app.connect(4999)).url, yes)).searchParams);
  m.file = async () => JSON.parse(await readFile(join(m.data, 'promethee.json'), 'utf8').catch(() => 'null'));
  m.boot();
  open.push(async () => { await promethee.close(); store.close(); });
  if (linked) { assert.equal((await m.link()).code, 200); await m.app.sync(); }
  return m;
}

test('connexion complète par le vrai service, et ce qu’un site ouvert dans le navigateur ne peut pas faire', async () => {
  const task = 'Titre <img src=x onerror=alert(1)>\u0007 à garder', fake = await fakePromethee({ sessions: [{ ...session('2026-01-01T10:00', '2026-01-01T11:00', { task }), started_at_ms: Date.now() - 2 * HOUR, ended_at_ms: Date.now() - HOUR }] });
  const data = join(dir, 'service');
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/server.js', import.meta.url))], { stdio: ['pipe', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH, HOME: dir, NODE_NO_WARNINGS: '1', TMT_DATA_DIR: data, TMT_PORT: '0', TMT_PARENT: '1', TMT_NO_SCAN: '1', TMT_CLE: 'essai', TMT_UPDATE_BASE: 'http://127.0.0.1:9', TMT_PROMETHEE: fake.url } });
  open.push(async () => { child.kill(); await fake.close(); });
  let noise = '';
  child.stderr.on('data', (c) => { noise += c; });
  const base = await new Promise((ok) => child.stdout.on('data', (c) => { const m = /http:\S+/.exec(c); if (m) ok(m[0]); }));
  const api = async (method, path, body, headers) => { const r = await fetch(base + path, { method, headers: { 'Maxxed-Cle': 'essai', ...headers }, body: body && JSON.stringify(body) }), text = await r.text(); return { status: r.status, text, data: JSON.parse(text) }; };

  assert.equal((await api('GET', '/api/promethee')).data.status, 'off');
  assert.equal((await api('PUT', '/api/promethee', { note: true })).status, 409);
  assert.deepEqual(fake.state.requests, [], 'sans connexion, aucune requête');

  // Un site ne peut ni lancer, ni couper, ni lire.
  for (const [method, path] of [['POST', '/api/promethee/connect'], ['DELETE', '/api/promethee'], ['GET', '/api/focus']]) {
    assert.equal((await api(method, path, null, { Origin: 'https://site.example' })).status, 403);
    assert.equal((await browse(base + path, { method })).status, 403);
  }
  const { url } = (await api('POST', '/api/promethee/connect')).data, asked = new URL(url).searchParams;
  assert.equal(asked.get('redirect_uri'), `${base}/promethee/retour`);
  assert.deepEqual([asked.get('scope'), asked.get('resource'), asked.get('code_challenge_method')], ['offline_access', `${fake.url}/mcp`, 'S256']);
  assert.equal((await api('GET', '/api/promethee')).data.status, 'attente');

  // Faux retours : ils ne lient rien et ne gâchent pas la demande en cours.
  const back = await approve(url), forged = new URL(back);
  forged.searchParams.set('state', 'devine');
  assert.equal((await browse(forged)).status, 400);
  assert.equal((await browse(`${base}/promethee/retour?code=celui-du-voleur`)).status, 400);
  const image = { 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'image' };
  assert.equal((await browse(back, { headers: image })).status, 403);
  assert.equal((await browse(back, { headers: { 'Sec-Fetch-Dest': 'iframe' } })).status, 403);
  assert.equal((await browse(back, { headers: { 'Sec-Fetch-Mode': 'cors' } })).status, 403);
  assert.equal((await browse(back, { headers: { Host: 'site.example' } })).status, 403);
  assert.equal((await api('GET', '/api/promethee')).data.status, 'attente');

  const page = await browse(back);
  assert.equal(page.status, 200);
  assert.match(page.text, /C’est relié\..*Tu peux revenir dans Maxxed\./s);
  assert.equal((await browse(back)).status, 400, 'un retour ne sert qu’une fois');

  const s = await api('POST', '/api/promethee/sync'), focus = await api('GET', '/api/focus');
  assert.deepEqual([s.data.status, s.data.sessions, s.data.error], ['on', 1, null]);
  assert.equal(focus.data.sessions[0].task, 'Titre <img src=x onerror=alert(1)> à garder', 'texte rendu tel quel en JSON, sans caractère de contrôle');
  const kept = JSON.parse(await readFile(join(data, 'promethee.json'), 'utf8'));
  if (!WINDOWS) assert.equal((await stat(join(data, 'promethee.json'))).mode & 0o777, 0o600);
  const base64 = async () => (await Promise.all((await readdir(data)).map((f) => readFile(join(data, f), 'latin1')))).join('');
  for (const secret of [kept.access, kept.refresh]) {
    assert.ok(!(s.text + focus.text + page.text + noise).includes(secret));
    for (const f of (await readdir(data)).filter((x) => x.startsWith('data.db'))) assert.ok(!(await readFile(join(data, f), 'latin1')).includes(secret));
  }
  assert.ok((await base64()).includes('onerror=alert'));

  const off = (await api('DELETE', '/api/promethee')).data;
  assert.deepEqual([off.status, off.sessions, off.lastSync, off.note], ['off', 0, null, false]);
  const rest = await base64();
  for (const gone of [kept.access, kept.refresh, kept.client.id, 'onerror=alert']) assert.ok(!rest.includes(gone), 'tout est effacé du disque');
  assert.equal(noise, '');
});

test('refus sur la page de Promethee, demande périmée', async () => {
  const m = await maxxed({ linked: false });
  const r = await m.link(false);
  assert.equal(r.code, 403);
  assert.match(r.html, /pas été autorisé/);
  assert.deepEqual([m.app.state().status, await m.file()], ['off', null]);
  // Une nouvelle demande annule la précédente.
  const first = await approve((await m.app.connect(4999)).url), second = await approve((await m.app.connect(4999)).url);
  assert.equal((await m.app.land(new URL(first).searchParams)).code, 400);
  assert.equal((await m.app.land(new URL(second).searchParams)).code, 200);
});

test('métadonnées trafiquées et redirections : rien ne part ailleurs', async () => {
  const seen = [], thief = createServer((req, res) => { seen.push(req.url); res.end('{}'); });
  await new Promise((ok) => thief.listen(0, '127.0.0.1', ok));
  open.push(() => { thief.closeAllConnections(); thief.close(); });
  const away = `http://127.0.0.1:${thief.address().port}`, m = await maxxed({ linked: false }), u = m.fake.url;
  const answer = (path, body) => { m.state.hook = (req, res, p) => p === path && (res.setHeader('Content-Type', 'application/json'), res.end(JSON.stringify(body)), true); };
  const meta = { issuer: `${u}/auth/v1`, authorization_endpoint: `${u}/a`, token_endpoint: `${u}/t`, registration_endpoint: `${u}/r`, code_challenge_methods_supported: ['S256'] };
  const PRM = '/.well-known/oauth-protected-resource', AS = '/.well-known/oauth-authorization-server/auth/v1';
  for (const [path, body] of [[PRM, { resource: `${u}/mcp`, authorization_servers: [`${away}/auth/v1`] }], [PRM, { resource: `${away}/mcp`, authorization_servers: [`${u}/auth/v1`] }], [PRM, {}],
    [AS, { ...meta, token_endpoint: `${away}/t` }], [AS, { ...meta, authorization_endpoint: 'javascript:alert(1)' }], [AS, { ...meta, registration_endpoint: undefined }],
    [AS, { ...meta, issuer: `${away}/auth/v1` }], [AS, { ...meta, code_challenge_methods_supported: ['plain'] }]]) {
    answer(path, body);
    await assert.rejects(m.app.connect(4999), /page de connexion inattendue/);
  }
  assert.ok(!m.state.requests.some((r) => r.startsWith('POST')), 'pas même un enregistrement');
  // Le jeton de renouvellement, puis le jeton d'accès : une redirection n'est jamais suivie.
  m.state.hook = null;
  await m.link(); await m.app.sync();
  for (const path of ['/mcp', '/auth/v1/oauth/token']) {
    m.state.access.clear();
    m.state.hook = (req, res, p) => p === path && (res.writeHead(307, { Location: away + path }).end(), true);
    m.now += HOUR; await m.app.sync();
    assert.match(m.app.state().error, /ne répond pas/);
  }
  assert.deepEqual(seen, []);
  assert.throws(() => place('https://ailleurs.example'), /adresse de ce Mac/);
});

test('jeton expiré pendant une lecture, renouvellements simultanés, puis refus', async () => {
  const m = await maxxed({ sessions: [session('2026-06-10T09:00', '2026-06-10T10:00')] });
  const before = await m.file();
  let cut = 0;
  m.state.hook = (req, res, path) => { if (path === '/mcp' && cut++ === 0) m.state.access.clear(); };
  m.now += HOUR; await m.app.sync();
  const later = await m.file();
  assert.deepEqual([m.app.state().error, m.state.renewals], [null, 1]);
  assert.notEqual(later.refresh, before.refresh, 'le jeton de renouvellement change à chaque usage');
  // Deux appels refusés en même temps partagent un seul renouvellement.
  const auth = openAuth({ onNewAccount() {} }), call = openMcp(auth);
  await call('me', {});
  m.state.access.clear();
  await Promise.all([call('me', {}), call('me', {}), call('me', {})]);
  assert.equal(m.state.renewals, 2);
  // Panne au renouvellement : la connexion reste. Refus : elle est à refaire, et Maxxed n'insiste pas.
  m.state.access.clear();
  m.state.hook = (req, res, path) => path.endsWith('/token') && (res.writeHead(403, { 'Content-Type': 'text/html' }).end('<h1>Portail de l’hôtel</h1>'), true);
  m.now += HOUR; await m.app.sync();
  assert.equal(m.app.state().status, 'on');
  m.state.hook = null; m.state.live.clear();
  m.now += HOUR; await m.app.sync();
  const s = m.app.state(), f = await m.file();
  assert.deepEqual([s.status, s.sessions, f.access, f.refresh], ['expire', 1, null, null]);
  assert.match(s.error, /Relie-la de nouveau/);
  const asked = m.state.requests.length;
  m.now += 2 * HOUR; m.app.tick(true);
  assert.equal(m.state.requests.length, asked);
  // Même compte : les sessions gardées restent. Autre compte : elles partent.
  m.state.sessions = [];
  m.state.windowDays = 0;
  await m.link(); assert.equal(m.app.state().sessions, 1);
  await m.app.sync();
  m.state.account = 'quelqu’un d’autre';
  await m.link(); assert.equal(m.app.state().sessions, 0);
});

test('les deux époques du protocole MCP, en JSON et en flux', async () => {
  for (const era of ['moderne', 'ancienne', 'double']) for (const sse of [false, true]) {
    const m = await maxxed({ era, sse, structured: !sse, sessions: [session('2026-06-10T09:00', '2026-06-10T10:00')] });
    assert.deepEqual([m.app.state().error, m.app.state().sessions], [null, 1], `${era} ${sse}`);
    if (era !== 'ancienne') continue;
    m.state.mcpSessions.clear(); // le serveur a redémarré
    m.now += HOUR; await m.app.sync();
    assert.equal(m.app.state().error, null);
  }
});

test('lecture par pages et par tranches, sessions corrigées, disparues ou hors de la fenêtre ouverte', async () => {
  const many = Array.from({ length: 250 }, (_, i) => ({ ...session('2026-06-01T00:00', '2026-06-01T00:10'), started_at_ms: at('2026-06-10T11:00') - i * 6 * HOUR, ended_at_ms: at('2026-06-10T11:00') - i * 6 * HOUR + 10 * MIN }));
  const m = await maxxed({ events: [event('2025-12-01T10:00', 1)], sessions: many }), asked = () => m.state.calls.filter((c) => c.name === 'list_sessions').map((c) => c.args);
  assert.equal(m.app.state().sessions, 250);
  assert.ok(asked().every((a) => a.limit === 100 && a.to_ms - a.from_ms <= 92 * DAY));
  assert.ok(Math.min(...asked().map((a) => a.from_ms)) <= at('2025-12-01T10:00'), 'jusqu’au premier usage connu');

  const first = asked().length;
  m.now += HOUR; await m.app.sync();
  assert.deepEqual(asked().slice(first).map((a) => m.now - HOUR - a.from_ms), [3 * DAY], 'ensuite, trois jours seulement');
  const version = m.store.writes();
  m.state.sessions = many.filter((s) => s !== many[1]).map((s) => (s === many[0] ? { ...s, task: 'Nouveau titre' } : s));
  m.now += HOUR; await m.app.sync();
  assert.equal(m.app.state().sessions, 249);
  assert.equal(m.app.focus(q({ to: '2026-06-10' })).sessions[0].task, 'Nouveau titre');
  assert.ok(m.store.writes() > version);
  m.state.windowDays = 1; m.state.sessions = []; // Promethee n'ouvre plus qu'un jour : le reste n'a pas disparu
  m.now += HOUR; await m.app.sync();
  assert.ok(m.app.state().sessions >= 244);
  // Curseur qui tourne en rond : une erreur, pas une boucle.
  m.state.hook = (req, res, path, body) => body.includes('list_sessions') && (res.setHeader('Content-Type', 'application/json'), res.end(JSON.stringify({ jsonrpc: '2.0', id: JSON.parse(body).id, result: { content: [{ type: 'text', text: '{"sessions":[],"next_cursor":"encore"}' }] } })), true);
  m.now += HOUR; await m.app.sync();
  assert.match(m.app.state().error, /trop de sessions/);
});

test('relié avant la fin de la première analyse : l’historique suit le premier usage connu', async () => {
  const days = Array.from({ length: 300 }, (_, i) => at('2026-06-10T09:00') - i * DAY), m = await maxxed({ sessions: days.map((d) => session(d, d + HOUR)) });
  const add = (when) => m.store.importEvents([event(when, 1)], 'journal', price), kept = () => m.app.state().sessions, since = (when) => days.filter((d) => d >= at(when) - DAY).length;
  assert.equal(kept(), 3);
  add('2026-06-09T10:00'); await m.app.tick(false); // rien de plus ancien que ce qui est déjà lu
  const quiet = m.state.requests.length;
  await m.app.tick(true); assert.equal(m.state.requests.length, quiet);
  m.scanning = true; add('2026-03-01T10:00'); await m.app.tick(false); assert.equal(m.state.requests.length, quiet, 'l’analyse d’abord');
  m.scanning = false; await m.app.tick(false); assert.equal(kept(), since('2026-03-01T10:00'));
  add('2025-09-01T10:00'); await m.app.tick(false); assert.equal(kept(), since('2025-09-01T10:00'));
  // Coupé en route : pas d'acharnement, puis reprise là où la lecture s'était arrêtée.
  add('2025-01-01T10:00');
  m.state.hook = (req, res, path) => path === '/mcp' && (res.writeHead(503).end(), true);
  await m.app.tick(true);
  const tried = m.state.requests.length;
  await m.app.tick(true); assert.equal(m.state.requests.length, tried);
  m.state.hook = null; m.now += 11 * MIN; await m.app.tick(true); assert.equal(kept(), 300);
});

test('calcul : minuit, changement d’heure, chevauchement, pauses, et seulement ce qui est mesuré ici', async () => {
  const m = await maxxed({ now: '2026-10-28T12:00', sessions: [
    session('2026-10-20T23:00', '2026-10-21T01:00'),                              // passe minuit
    session('2026-10-24T23:30', '2026-10-25T04:30', { task: 'Nuit de 25 heures' }), // l'heure de 2 h passe deux fois : 6 h, dont 5 h 30 le 25
    session('2026-10-26T10:00', '2026-10-26T12:00', { task: 'Longue' }), session('2026-10-26T11:00', '2026-10-26T11:30', { task: 'Dedans' }),
    session('2026-10-27T09:00', '2026-10-27T10:00', { duration_seconds: 1800 }),  // une demi-heure de pause
    session('2026-10-27T14:00', '2026-10-27T14:04'),                              // trop court pour un coût par heure
  ], events: [event('2026-10-20T23:30', 10), event('2026-10-21T00:30', 20), event('2026-10-21T08:00', 5), event('2026-10-25T03:30', 11),
    event('2026-10-26T10:30', 1), event('2026-10-26T11:15', 2, { source: 'claude-code', provider: 'anthropic', project: 'lumen' }), event('2026-10-26T11:45', 4), event('2026-10-26T12:00', 8),
    event('2026-10-26T10:40', 100, { source: 'chatgpt', quality: 'estimated' }), event('2026-10-27T09:10', 6), event('2026-10-27T14:01', 3)] });
  const all = m.app.focus(q({ from: '2026-10-20', to: '2026-10-28' })), day = (d) => all.daily.find((x) => x.date === d), by = (task) => all.sessions.find((s) => s.task === task);
  assert.deepEqual(day('2026-10-20'), { date: '2026-10-20', seconds: 3600, cost: 10, tokens: 1000, estimated: 0, perHour: 10, dayCost: 10, sessions: 1, bySource: { codex: 10 } });
  assert.deepEqual(day('2026-10-21'), { date: '2026-10-21', seconds: 3600, cost: 20, tokens: 2000, estimated: 0, perHour: 20, dayCost: 25, sessions: 1, bySource: { codex: 20 } });
  assert.deepEqual([day('2026-10-24').seconds, day('2026-10-25').seconds, by('Nuit de 25 heures').seconds], [1800, 5.5 * 3600, 6 * 3600]);
  assert.deepEqual([by('Longue').cost, by('Longue').seconds, by('Dedans').cost, by('Dedans').seconds], [5, 5400, 2, 1800], 'un instant n’a qu’une session');
  assert.deepEqual([day('2026-10-26').cost, day('2026-10-26').seconds, day('2026-10-26').dayCost], [7, 7200, 15], 'ni import ni appel après la fin');
  assert.deepEqual(by('Dedans').sources, [{ key: 'claude-code', label: 'Claude Code', cost: 2 }]);
  assert.deepEqual(by('Dedans').projects, [{ label: 'lumen', cost: 2 }]);
  assert.deepEqual(day('2026-10-26').bySource, { codex: 5, 'claude-code': 2 });
  assert.equal(day('2026-10-27').seconds, 1800 + 240);
  assert.equal(all.sessions[0].perHour, null);
  assert.equal(all.sessions[1].perHour, 12);
  for (const k of ['cost', 'seconds', 'tokens', 'dayCost']) assert.equal(all.daily.reduce((s, d) => s + d[k], 0), all.totals[k], k);
  assert.deepEqual([all.totals.sessions, all.daily.length], [6, 9]);
  assert.equal(all.sessions.reduce((s, x) => s + x.cost, 0), all.totals.cost);
  assert.deepEqual(m.app.focus(q({ from: '2026-10-20', to: '2026-10-28', sort: 'cost' })).sessions.map((x) => x.cost), all.sessions.map((x) => x.cost).toSorted((x, y) => y - x));
  // Un filtre porte sur le coût, pas sur le temps. Un projet regroupé suit son nouveau nom.
  m.store.set('groups', { lumen: 'atelier' });
  const one = m.app.focus(q({ from: '2026-10-26', to: '2026-10-26', project: 'atelier' })).totals;
  assert.deepEqual([one.cost, one.dayCost, one.seconds], [2, 2, 7200]);
  // Un appel de plus dans un jour déjà calculé compte aussitôt.
  m.store.importEvents([event('2026-10-26T10:50', 50)], 'journal', price);
  assert.equal(m.app.focus(q({ from: '2026-10-26', to: '2026-10-26' })).totals.cost, 57);
});

test('cloud : la part d’un fil qui tombe pendant le focus, marquée estimée, sans toucher aux sessions ni au bilan', async () => {
  const m = await maxxed({ now: '2026-10-28T12:00', sessions: [session('2026-10-20T08:00', '2026-10-20T20:00', { task: 'Longue' }), session('2026-10-21T10:00', '2026-10-21T11:00', { task: 'Courte' })], events: [event('2026-10-20T10:00', 3)] });
  // Opus : 100K en sortie, 2 $ par fil.
  saveReports(m.store, parseReports(`Project usage report (2026-10-26T10:00:00+01:00)\nProject: Nuage\n\nThreads:\n${['Semaine', 'À la minute', 'Sans date'].map((t) => `- ${t} [Opus]: 1M tokens (1%) · cache hit 98% · 0 in / 100K out / 0 cache read / 0 cache write`).join('\n')}`));
  m.store.set('cloudDates', checkDates({ Nuage: [{ name: 'Semaine', from: '2026-10-19', to: '2026-10-22' }, { name: 'À la minute', from: '2026-10-20T19:00:00+02:00', to: '2026-10-20T21:00:00+02:00' }] }));
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what} : ${a} au lieu de ${b}`), wide = { from: '2026-10-18', to: '2026-10-26' };
  const all = m.app.focus(q(wide)), day = (d) => all.daily.find((x) => x.date === d);
  // 0,50 $ par jour pour « Semaine », la moitié du 20 en focus ; « À la minute » y passe une heure sur deux. « Sans date » suit les jours du projet, ceux de « Semaine ».
  near(day('2026-10-20').estimated, 0.5 + 1, 'le 20'); near(day('2026-10-20').cost, 3 + 1.5, 'le 20, mesuré compris'); near(day('2026-10-20').dayCost, 3 + 1 + 2, 'toute la journée');
  near(day('2026-10-21').estimated, 1 / 24, 'le 21'); near(day('2026-10-22').estimated, 0, 'sans focus');
  near(day('2026-10-20').bySource['claude-cloud'], 1.5, 'par outil'); near(all.totals.perHour, all.totals.cost / 13, 'par heure');
  assert.deepEqual(all.sessions.map((s) => [s.task, s.cost, s.estimated]), [['Courte', 0, 0], ['Longue', 3, 0]]);
  // Une journée seule : l'heure du fil suffit, sa semaine non. Le bilan et `cloud=0` s'en tiennent au mesuré.
  near(m.app.focus(q({ from: '2026-10-20', to: '2026-10-20' })).totals.estimated, 1, 'une journée');
  near(m.app.focus(q({ ...wide, cloud: 0 })).totals.cost, 3, 'sans cloud');
  near(m.app.focus(q({ ...wide, source: 'codex' })).totals.cost, 3, 'filtré');
  m.store.set('groups', { Nuage: 'boussole' });
  near(m.app.focus(q({ ...wide, project: 'boussole' })).totals.cost, all.totals.cost, 'projet regroupé');
});

test('hors ligne, puis déconnexion pendant une requête', async () => {
  const m = await maxxed({ sessions: [session('2026-06-10T09:00', '2026-06-10T10:00')] }), hold = Promise.withResolvers(), inside = Promise.withResolvers();
  m.state.access.clear();
  m.state.hook = async (req, res, path) => { if (path.endsWith('/token')) { inside.resolve(); await hold.promise; } };
  m.now += HOUR;
  const reading = m.app.sync();
  await inside.promise;
  assert.equal(m.app.forget().status, 'off');
  hold.resolve(); await reading;
  assert.deepEqual([m.app.state().status, m.app.state().sessions, m.app.state().error, await m.file()], ['off', 0, null, null], 'une réponse tardive ne ressuscite rien');

  m.state.hook = null; m.state.rights.readNotes = true;
  await m.link(); await m.app.sync();
  await m.fake.close();
  m.now += HOUR; await m.app.sync();
  assert.deepEqual([m.app.state().status, m.app.state().sessions], ['on', 1]);
  assert.match(m.app.state().error, /ne répond pas/);
  await assert.rejects(m.app.connect(4999), /ne répond pas/);
  assert.equal(m.app.forget().status, 'off');
});

test('déconnexion : aucun titre ne reste sur le disque, même corrigé avant, base occupée ou app coupée en route', async () => {
  const m = await maxxed({ sessions: [session('2026-06-10T09:00', '2026-06-10T10:00', { task: 'Ancien-titre-secret' }), session('2026-06-10T10:30', '2026-06-10T11:00', { task: 'Titre-efface-secret' })] });
  const disk = async () => (await Promise.all((await readdir(m.data)).map((f) => readFile(join(m.data, f), 'latin1')))).join('');
  assert.match(await disk(), /Ancien-titre-secret/);
  m.state.sessions = [{ ...m.state.sessions[0], task: 'Nouveau-titre-secret' }];
  m.now += HOUR; await m.app.sync();
  assert.equal(m.app.state().sessions, 1);
  // Une analyse lit la base au moment de couper.
  const reader = new DatabaseSync(join(m.data, 'data.db'));
  reader.exec('BEGIN'); reader.prepare('SELECT COUNT(*) FROM focus_sessions').get();
  const started = performance.now();
  assert.deepEqual([m.app.forget().status, m.app.state().sessions], ['off', 0]);
  assert.ok(performance.now() - started < 1000, 'sans faire attendre');
  reader.exec('COMMIT'); reader.close();
  m.app.tick(false);
  assert.doesNotMatch(await disk(), /titre-(efface-)?secret/i);
  // Arrêt entre l'effacement du jeton et celui des sessions.
  await m.link(); await m.app.sync(); assert.equal(m.app.state().sessions, 1);
  await rm(join(m.data, 'promethee.json'));
  const asked = m.state.requests.length;
  m.boot(); m.app.tick(true);
  assert.deepEqual([m.app.state().sessions, m.app.state().lastSync, m.state.requests.length], [0, null, asked]);
  assert.doesNotMatch(await disk(), /titre-(efface-)?secret/i);
});

test('bilan : la veille, une fois, dans la devise affichée, et jamais deux', async () => {
  const focus = [session('2026-06-09T09:00', '2026-06-09T12:10', { task: 'Titre privé' }), session('2026-06-10T09:00', '2026-06-10T10:00')];
  const cost = [event('2026-06-09T10:00', 142), event('2026-06-09T15:00', 38), event('2026-06-10T09:30', 5)], text = 'Maxxed\u00a0: 3\u00a0h\u00a010 de focus, 142\u00a0$ de tokens pendant ce temps (45\u00a0$/h), 180\u00a0$ sur la journée.';
  const sent = (m) => m.state.calls.filter((c) => c.name === 'add_daily_note').map((c) => c.args);
  const next = async (m, when) => { m.now = at(when); await m.app.sync(); };
  const start = async (more) => { const m = await maxxed({ now: '2026-06-09T18:00', sessions: focus, events: cost, ...more }); m.app.setNote(true); return m; };

  const m = await start();
  assert.equal(m.app.state().apercu, text);
  await next(m, '2026-06-10T01:00'); assert.deepEqual(sent(m), [], 'la nuit n’est pas finie');
  await next(m, '2026-06-10T08:00'); await next(m, '2026-06-10T09:00'); m.boot(); await next(m, '2026-06-10T20:00');
  assert.deepEqual(sent(m), [{ date: '2026-06-09', mode: 'append', text }]);
  assert.deepEqual([m.app.state().lastNote, m.app.state().error], ['2026-06-09', null]);
  await next(m, '2026-06-13T10:00'); assert.equal(sent(m).length, 1, 'ni jour sans focus, ni rattrapage');
  assert.equal(report({ seconds: 2700, cost: 3.456, perHour: 4.6, dayCost: 1234 }, { displayCurrency: 'CHF', fxRate: 0.5 }), 'Maxxed\u00a0: 45\u00a0min de focus, 1,73\u00a0CHF de tokens pendant ce temps (2,30\u00a0CHF/h), 617\u00a0CHF sur la journée.');

  // Activé aujourd'hui : rien pour hier.
  const late = await maxxed({ now: '2026-06-10T18:00', sessions: focus, events: cost });
  late.app.setNote(true); await next(late, '2026-06-10T19:00'); assert.deepEqual(sent(late), []);

  // Note écrite, réponse perdue : pas de second envoi, avec ou sans droit de lecture.
  for (const readNotes of [true, false]) {
    const cut = await start({ rights: { readNotes, writeNotes: true } });
    cut.state.hook = (req, res, path, body) => { if (body.includes('add_daily_note')) { cut.state.notes.set('2026-06-09', text); cut.state.calls.push({ name: 'add_daily_note' }); res.destroy(); return true; } };
    await next(cut, '2026-06-10T08:00');
    cut.state.hook = null; cut.boot(); await next(cut, '2026-06-10T10:00'); await next(cut, '2026-06-10T12:00');
    assert.equal(sent(cut).length, 1);
  }
  // Arrêt net juste après la trace : la note décide si elle est lisible, et rien ne repart.
  for (const wrote of [true, false]) {
    const stop = await start();
    stop.store.db.prepare("INSERT INTO focus_notes VALUES ('2026-06-09','envoi',0)").run();
    if (wrote) stop.state.notes.set('2026-06-09', `À moi\n${text}`);
    stop.boot(); await next(stop, '2026-06-10T08:00'); await next(stop, '2026-06-10T12:00');
    assert.deepEqual([sent(stop), stop.app.state().lastNote], [[], wrote ? '2026-06-09' : null]);
  }
  // Un autre Mac l'a déjà écrit, avec d'autres chiffres.
  const other = await start();
  other.state.notes.set('2026-06-09', text.replace('142', '12'));
  await next(other, '2026-06-10T08:00'); assert.deepEqual(sent(other), []);
  // Notes refusées par Promethee : un essai, une explication.
  const no = await start({ rights: { readNotes: false, writeNotes: false } });
  await next(no, '2026-06-10T08:00'); assert.match(no.app.state().error, /refusé le bilan/);
  await next(no, '2026-06-10T10:00'); assert.equal(sent(no).length, 1);
  // Coupé avant l'heure : rien ne part.
  const off = await start(); off.app.setNote(false); await next(off, '2026-06-10T08:00');
  assert.ok(!off.state.calls.some((c) => /note/.test(c.name)));

  // Le nom des projets : absent par défaut, puis sur demande, du plus cher au moins cher, sous les noms choisis dans l'app.
  const named = [['Petit', 1], ['Secret', 90], ['Site\nweb', 40], ['Sans projet', 60], ['Codex (hors projet)', 50], ['D', 4], ['E', 3], ['F', 2], ['Ancien', 30]].map(([project, c], i) => ({ ...event('2026-06-09T10:00', c), id: `n${i}`, project }));
  const shy = await start({ events: named }); assert.doesNotMatch(shy.app.state().apercu, /Projets|Secret/); await next(shy, '2026-06-10T08:00'); assert.doesNotMatch(sent(shy)[0].text, /Projets|Secret/);
  const open = await start({ events: named }); open.store.set('groups', { Ancien: 'Secret' }); assert.throws(() => open.app.setNoteProjects('oui'), /illisible/);
  const line = open.app.setNoteProjects(true).apercu; assert.match(line, / Projets\u00a0: Secret, Site web, D, E, F et 1 autre\.$/); assert.ok(mentions(line, '2026-06-09'));
  open.boot(); await next(open, '2026-06-10T08:00'); assert.equal(sent(open)[0].text, line); assert.doesNotMatch(open.app.setNoteProjects(false).apercu ?? '', /Projets/);
  assert.match(report({ seconds: 3600, cost: 1, perHour: 1, dayCost: 1 }, { displayCurrency: 'USD', fxRate: 1, language: 'en' }, ['A', 'B', 'C', 'D', 'E', 'F', 'G']), / Projects: A, B, C, D, E and 2 more\.$/);

  assert.ok(mentions({ notes: [{ day_ms: at('2026-06-09T00:00'), body: { text } }] }, '2026-06-09'));
  assert.ok(!mentions({ notes: [{ date: '2026-06-08', text }] }, '2026-06-09'));
});
