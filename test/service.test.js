// Le vrai service, lancé comme par l'app : copie du code, faux dossier personnel, port libre, faux GitHub local. Rien ne sort de ce Mac.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createServer, request } from 'node:http';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, truncate, utimes, writeFile } from 'node:fs/promises';
import { appendFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { openStore } from '../src/store.js';
import { compareVersions, releaseVersion, repoOf } from '../src/updates.js';
import { WINDOWS } from './aide.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let dir, app, github, base, tariffs;
const web = { pricing: null, release: null, report: null, hits: [] }; // réponses du faux GitHub : une fonction (res), ou null pour un 404
const running = [], KEY = 'cle-des-essais', WITH = { 'Maxxed-Cle': KEY };
const PORTRAIT = ['avatar-clair.png', 'avatar-sombre.png', ...['endort', 'dort', 'reveille'].flatMap((m) => [`${m}-clair.webp`, `${m}-sombre.webp`])];

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'maxxed-test-'));
  app = join(dir, 'app');
  await Promise.all(['src', 'data'].map((d) => cp(join(root, d), join(app, d), { recursive: true })));
  await symlink(join(root, 'public'), join(app, 'public'));
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  await writeFile(join(app, 'package.json'), JSON.stringify({ ...pkg, version: '1.9.0', repository: 'github:essai/maxxed' }));
  tariffs = { ...JSON.parse(await readFile(join(root, 'data/pricing.json'), 'utf8')), checkedAt: '2026-01-01' };
  await writeFile(join(app, 'data/pricing.json'), JSON.stringify(tariffs));
  github = createServer((req, res) => {
    web.hits.push({ url: req.url, headers: req.headers });
    if (req.url === '/api/retour' && web.report) { let body = ''; req.on('data', (c) => { body += c; }); req.on('end', () => web.report(res, req, body)); return; }
    const answer = req.url === '/essai/maxxed/main/data/pricing.json' ? web.pricing : req.url === '/repos/essai/maxxed/releases/latest' ? web.release : null;
    if (answer) answer(res); else { res.statusCode = 404; res.end('404: Not Found'); }
  });
  await new Promise((r) => { github.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${github.address().port}`;
});
after(async () => {
  await Promise.all(running.map(({ child }) => (child.exitCode === null && child.signalCode === null ? new Promise((r) => { child.once('exit', r); child.kill(); }) : null)));
  const noise = running.map((s) => s.noise).join('');
  github.closeAllConnections();
  github.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  // Agent absent, dépôt introuvable, hors ligne : rien de tout cela n'est une panne.
  assert.equal(noise, '');
});

/** Lance le service ; TMT_UPDATE_BASE pointe toujours vers ce Mac. */
async function start(name, env = {}) {
  const home = join(dir, name);
  await mkdir(home, { recursive: true });
  const child = spawn(process.execPath, [join(app, 'src/server.js')], { stdio: ['pipe', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, LOCALAPPDATA: join(home, 'AppData/Local'), APPDATA: join(home, 'AppData/Roaming'), NODE_NO_WARNINGS: '1', TMT_PORT: '0', TMT_PARENT: '1', TMT_UPDATE_BASE: base, TMT_UPDATE_TIMEOUT: '3000', TMT_CLE: KEY, TMT_WSL: '', TMT_DATA_DIR: join(home, 'donnees/pas/encore'), ...env } });
  const s = { child, home, noise: '' };
  running.push(s);
  child.stderr.on('data', (c) => { s.noise += c; });
  s.url = await new Promise((ok, ko) => {
    let out = '';
    s.said = async (what) => { for (let i = 0; i < 200; i++) { const m = what.exec(out); if (m) return m[1]; await wait(25); } assert.fail(`jamais dit : ${what}`); };
    child.stdout.on('data', (c) => { out += c; const m = /http:\/\/127\.0\.0\.1:\d+(?=\n)/.exec(out); if (m) ok(m[0]); });
    child.on('exit', () => ko(new Error(`service arrêté : ${s.noise}`)));
  });
  s.call = async (method, path, body, headers) => {
    const res = await fetch(`${s.url}/api/${path}`, { method, headers: { ...WITH, ...headers }, body: body === undefined || Buffer.isBuffer(body) ? body : JSON.stringify(body) });
    const type = res.headers.get('content-type'), data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, type, data };
  };
  s.get = async (path) => { const r = await s.call('GET', path); assert.equal(r.status, 200, path); return r.data; };
  s.until = async (path, test) => { for (let i = 0; i < 200; i++) { const d = await s.get(path); if (test(d)) return d; await wait(25); } assert.fail(`${path} : rien au bout de 5 s`); };
  s.idle = () => s.until('status', (x) => !x.scanning && x.lastScan);
  return s;
}

test('premier lancement : aucun agent, aucun journal, dossier de données absent', async () => {
  const s = await start('neuf');
  const status = await s.idle();
  assert.equal(status.error, null);
  assert.equal(status.firstEvent, null);
  const agents = await s.get('agents');
  assert.deepEqual(agents.slice(0, 2).map((a) => a.id), ['claude-code', 'codex']);
  for (const a of agents) assert.deepEqual([a.found, a.sessions, a.lastUsed, Object.keys(a).length, a.url.startsWith('https://')], [false, 0, null, 7, true], a.id);
  assert.deepEqual(await s.get('settings'), {
    subscriptions: [{ provider: 'anthropic', label: 'Claude', monthlyUsd: null }, { provider: 'openai', label: 'ChatGPT', monthlyUsd: null }, { provider: 'google', label: 'Gemini', monthlyUsd: null }],
    displayCurrency: 'USD', fxRate: 1, welcomed: false, others: [], updates: true, focusInvite: true, menuBar: 'cout', language: 'fr', quotaAntigravity: false, quotaChatgpt: false, quotaClaude: false, quotaAlerts: true, semaineVue: null, aurasVues: null, profile: { name: '', avatar: null, stamp: null, portrait: false, own: null },
  });
  assert.equal((await s.get('overview')).totals.cost, 0);
  assert.equal((await s.get('sessions')).total, 0);
  assert.ok((await s.get('coverage')).items.length);
  assert.deepEqual(await s.get('limits'), []);
  const { tarifs, ...total } = await s.get('total');
  assert.match(tarifs, /^[0-9a-f]{40}$/);
  assert.deepEqual(total, { openai: 0, anthropic: 0, google: 0, autre: 0, at: status.lastScan });
});

test('les agents ne sont pas recherchés à chaque demande, sauf quand la personne relance la lecture', async () => {
  const s = await start('agents'), found = async () => (await s.get('agents'))[0].sessions;
  await s.idle();
  await s.until('coverage', (c) => c.items.length);
  assert.equal(await found(), 0);
  const day = join(s.home, '.claude/projects/p');
  await mkdir(day, { recursive: true });
  await writeFile(join(day, 'a.jsonl'), '');
  assert.equal(await found(), 0);
  await s.call('POST', 'rescan');
  assert.equal(await found(), 1);
});

test('alertes de quota : dites à l’app, confirmées une fois, coupées par le réglage, gardées après une relance', async () => {
  const s = await start('alertes'), row = (used) => ({ timestamp: new Date().toISOString(), type: 'event_msg', payload: { type: 'token_count', rate_limits: { limit_id: 'codex', primary: { used_percent: used, window_minutes: 10080, resets_at: Math.floor(Date.now() / 1000) + 2 * 86400 } } } });
  await s.idle();
  assert.deepEqual(await s.get('alertes'), []);
  const day = join(s.home, '.codex/sessions/2026/12/28'), log = join(day, 'rollout-2026-12-28T04-00-00-0190aaaa-0000-7000-8000-000000000001.jsonl');
  await mkdir(day, { recursive: true });
  await writeFile(log, `${JSON.stringify(row(83))}\n`);
  await s.call('POST', 'rescan');
  const [a] = await s.until('alertes', (l) => l.length);
  assert.match(a.title, /^ChatGPT\u00a0: 83\u00a0% de ta semaine$/);
  assert.match(a.text, /^Remise à zéro \p{L}+ à \d\d:\d\d\.$/u);
  await s.call('PUT', 'settings', { language: 'en' });
  assert.equal((await s.get('alertes'))[0].title, 'ChatGPT: 83% of your week');
  await s.call('PUT', 'settings', { language: 'fr', quotaAlerts: false });
  assert.deepEqual(await s.get('alertes'), []);
  await s.call('PUT', 'settings', { quotaAlerts: true });
  for (const [id, ok] of [['x', false], [a.id, true]]) assert.deepEqual((await s.call('POST', 'alertes', { id })).data, { ok });
  assert.deepEqual([await s.get('alertes'), (await s.call('POST', 'alertes', null)).data], [[], { ok: false }]);
  await new Promise((r) => { s.child.once('exit', r); s.child.kill(); });
  const again = await start('alertes');
  await again.idle();
  appendFileSync(log, `${JSON.stringify(row(96))}\n`);
  await again.call('POST', 'rescan');
  assert.deepEqual((await again.until('alertes', (l) => l.length)).map((x) => x.title), ['ChatGPT\u00a0: 96\u00a0% de ta semaine']);
});

test('conseil : les relevés du dernier mois servent dès le premier lancement, et suivent la formule choisie', async () => {
  const name = 'conseil', logs = join(dir, name, '.codex/sessions/2026/12/28'), DAY = 864e5, reset = Date.now() + 2 * DAY;
  const row = (used, ago, plan_type = 'plus') => JSON.stringify({ timestamp: new Date(reset - ago * DAY - 36e5).toISOString(), type: 'event_msg', payload: { type: 'token_count', rate_limits: { limit_id: 'codex', plan_type, primary: { used_percent: used, window_minutes: 10080, resets_at: Math.round((reset - Math.floor(ago / 7) * 7 * DAY) / 1000) } } } });
  await mkdir(logs, { recursive: true });
  await writeFile(join(logs, 'rollout-2026-12-28T04-00-00-0190aaaa-0000-7000-8000-000000000001.jsonl'), `${[row(99, 28.5, 'free'), row(100, 21), row(60, 14), row(100, 7), row(30, 3)].join('\n')}\n`);
  const s = await start(name);
  await s.idle();
  assert.deepEqual(await s.get('conseil'), { lead: { kind: 'aucun', provider: null }, plans: [] });
  await s.call('PUT', 'settings', { subscriptions: [{ provider: 'openai', label: 'ChatGPT Plus', monthlyUsd: 20 }] });
  const a = await s.until('conseil', (x) => x.plans[0]?.weeks.length === 4), [p] = a.plans;
  assert.deepEqual([a.lead, p.verdict, p.other.label, p.full, p.weeks.map((w) => w.used)], [{ kind: 'petit', provider: 'openai' }, 'petit', 'ChatGPT Pro 100', 2, [100, 60, 100, 30]]);
  await s.call('PUT', 'settings', { subscriptions: [{ provider: 'openai', label: 'ChatGPT', monthlyUsd: 33 }] });
  assert.equal((await s.get('conseil')).plans[0].verdict, 'libre');
});

test('langue : une installation neuve suit l’ordinateur, une base déjà là garde la sienne, le choix passe devant', async () => {
  const run = async (name, lang, choose) => {
    const s = await start(name, { TMT_LANGUE: lang }), { language, welcomed } = await s.get('settings');
    assert.equal(welcomed, false);
    assert.match((await (await fetch(s.url)).text()).slice(0, 200), new RegExp(`<html lang="${language}"`));
    if (choose) await s.call('PUT', 'settings', { language: choose });
    await new Promise((r) => { s.child.once('exit', r); s.child.kill(); });
    return language;
  };
  assert.deepEqual([await run('langue-en', 'en', 'fr'), await run('langue-en', 'en')], ['en', 'fr']);
  assert.deepEqual([await run('langue-fr', 'fr'), await run('langue-fr', 'en')], ['fr', 'fr']);
});

// WebKit ressert les modules importés du chargement précédent : une même adresse ne doit jamais dire deux langues.
test('langue : chaque langue a ses adresses de scripts, dans la page comme dans le widget', async () => {
  const s = await start('langue-adresses'), read = async (path) => { const r = await fetch(s.url + path); return [r.status, r.headers.get('content-type'), await r.text()]; };
  const scripts = (html) => [...html.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map((m) => m[1]);
  const before = await read('/js/state.js');
  for (const [language, from] of [['en', '/en/js/'], ['fr', '/js/']]) {
    await s.call('PUT', 'settings', { language });
    for (const page of ['/', '/widget.html']) { const all = scripts((await read(page))[2]); assert.ok(all.length > 1); for (const src of all) assert.ok(src.startsWith(from), `${language} ${page} ${src}`); }
    assert.deepEqual(await read('/js/state.js'), before);
    const [code, type, text] = await read('/en/js/state.js');
    assert.deepEqual([code, type.startsWith('text/javascript'), /["'`]Today["'`]/.test(text), text.includes('Auj.')], [200, true, true, false]);
  }
  for (const path of ['/en/js/absent.js', '/en/js/../index.html', '/en/js/..%2f..%2fpackage.json', '/en/', '/en/css/app.css']) assert.equal((await read(path))[0], 404, path);
});

test('réglages : une clé absente garde sa valeur, une valeur fausse est refusée', async () => {
  const s = await start('reglages'), put = async (body) => (await s.call('PUT', 'settings', body)).data;
  let r = await put({ subscriptions: [{ provider: 'openai', monthlyUsd: '20' }] });
  assert.deepEqual(r.subscriptions.map((x) => x.monthlyUsd), [null, 20, null]);
  // L'accueil reste ouvert tant qu'il n'est pas fini, même après le choix d'un abonnement.
  assert.equal(r.welcomed, false);
  r = await put({ welcomed: true, profile: { name: `  ${'é'.repeat(50)}\n` } });
  assert.deepEqual([r.welcomed, r.profile.name, r.profile.avatar, r.subscriptions[1].monthlyUsd], [true, 'é'.repeat(40), null, 20]);
  r = await put({ profile: { avatar: 'jeton:3', stamp: 5, portrait: true }, displayCurrency: 'CHF', fxRate: 0.9 });
  assert.deepEqual(r.profile, { name: 'é'.repeat(40), avatar: 'jeton:3', stamp: null, portrait: false, own: null });
  assert.deepEqual([r.displayCurrency, r.fxRate, (await put({ updates: false })).fxRate], ['CHF', 0.9, 0.9]);
  assert.equal((await put({ profile: { name: '', avatar: null } })).profile.name, '');
  // Un avatar composé reste au choix quand on en prend un autre.
  const own = `carreaux:${'1'.repeat(91)}:4`;
  assert.deepEqual([(await put({ profile: { avatar: own } })).profile.avatar, (await put({ profile: { avatar: 'jeton:1' } })).profile.own], [own, own]);
  // Les autres abonnements : la liste envoyée remplace l'ancienne, et y toucher ne change rien au reste.
  r = await put({ others: [{ id: 'cursor', label: ' Cursor\n', monthlyUsd: '20' }, { id: '../x', label: 'Raycast', monthlyUsd: 8.5, secret: 1 }] });
  assert.deepEqual(r.others, [{ id: 'cursor', label: 'Cursor', monthlyUsd: 20 }, { id: null, label: 'Raycast', monthlyUsd: 8.5 }]);
  assert.deepEqual([r.subscriptions[1].monthlyUsd, (await put({ updates: false })).others.length, (await put({ others: [] })).others], [20, 2, []]);
  assert.equal((await put({ semaineVue: '2026-12-21' })).semaineVue, '2026-12-21');
  await put({ aurasVues: { serie: 3, jour: 2, total: 0 } });
  assert.deepEqual((await put({ aurasVues: { serie: 1, jour: 4, total: 0 } })).aurasVues, { serie: 3, jour: 4, total: 0 }, 'un palier déjà vu ne redescend pas');
  const before = await s.get('settings');
  for (const bad of [[], null, 'x', { subscriptions: {} }, { subscriptions: [{ provider: 'openai', monthlyUsd: -1 }] }, { subscriptions: [{ provider: 'openai', monthlyUsd: true }] },
    { displayCurrency: 'BTC' }, { fxRate: 'abc' }, { welcomed: 'oui' }, { updates: 1 }, { focusInvite: 'non' }, { quotaAntigravity: 1 }, { quotaChatgpt: 'oui' }, { quotaClaude: 1 }, { quotaAlerts: 'oui' }, { menuBar: 'tout' }, { semaineVue: 'lundi' }, { semaineVue: null }, { aurasVues: null }, { aurasVues: { serie: 8, jour: 0, total: 0 } }, { aurasVues: { serie: 1 } }, { profile: 'x' }, { profile: { name: 4 } }, { profile: { avatar: 'jeton:8' } },
    { profile: { avatar: '../x' } }, { profile: { avatar: 'carreaux:12:0' } }, { others: 'x' }, { others: [{ label: ' ', monthlyUsd: 5 }] }, { others: [{ label: 'Cursor' }] }, { others: [{ label: 'Cursor', monthlyUsd: -1 }] }, { profile: { avatar: 'photo' } }, { profile: { avatar: 'portrait' } }]) assert.equal((await s.call('PUT', 'settings', bad)).status, 400, JSON.stringify(bad));
  assert.equal((await s.call('PUT', 'settings', { profile: { name: 'x'.repeat(2e5) } })).status, 413);
  assert.deepEqual(await s.get('settings'), before);
});

test('photo et portrait : octets vérifiés, noms en liste fermée', async () => {
  const s = await start('photo'), data = join(s.home, 'donnees/pas/encore');
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(100, 1)]), jpeg = Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), Buffer.alloc(100, 2)]);
  const webp = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1'), Buffer.alloc(100, 3)]);
  assert.equal((await s.call('GET', 'avatar')).status, 404);
  const first = (await s.call('PUT', 'avatar', png)).data.profile;
  assert.deepEqual([first.avatar, first.stamp > 0], ['photo', true]);
  await wait(5);
  const second = (await s.call('PUT', 'avatar', jpeg, { 'Content-Type': 'text/html' })).data.profile;
  assert.notEqual(second.stamp, first.stamp);
  let got = await s.call('GET', 'avatar');
  assert.deepEqual([got.type, got.data.equals(jpeg)], ['image/jpeg', true]);
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  for (const [body, status] of [[svg, 415], [Buffer.alloc(0), 415], [Buffer.concat([png, Buffer.alloc(2 * 1024 * 1024)]), 413], [Buffer.alloc(12e6), 413]]) assert.equal((await s.call('PUT', 'avatar', body)).status, status);
  got = await s.call('GET', 'avatar');
  assert.ok(got.data.equals(jpeg));
  // Un autre avatar garde la photo pour y revenir ; l'effacer la retire du disque.
  await s.call('PUT', 'settings', { profile: { avatar: 'jeton:0' } });
  assert.equal((await s.call('PUT', 'settings', { profile: { avatar: 'photo' } })).status, 200);
  assert.deepEqual((await s.call('DELETE', 'avatar')).data.profile, { name: '', avatar: null, stamp: null, portrait: false, own: null });
  assert.equal((await s.call('GET', 'avatar')).status, 404);
  assert.ok(!(await readdir(data)).some((f) => f.startsWith('avatar')));

  assert.equal((await s.call('GET', 'portrait/avatar-clair.png')).status, 404);
  await mkdir(join(data, 'portrait'));
  for (const n of [...PORTRAIT, 'autre.png']) await writeFile(join(data, 'portrait', n), n.endsWith('png') ? png : webp);
  assert.deepEqual((await s.get('settings')).profile, { name: '', avatar: null, stamp: null, portrait: true, own: null });
  assert.equal((await s.call('PUT', 'settings', { profile: { avatar: 'portrait' } })).data.profile.avatar, 'portrait');
  assert.equal((await s.call('GET', 'portrait/dort-sombre.webp')).type, 'image/webp');
  for (const n of ['autre.png', '..', '..%2Fdata.db', '%2e%2e/data.db', 'avatar-clair.png/x', '']) assert.equal((await s.call('GET', `portrait/${n}`)).status, 404, n);
  assert.equal((await s.call('PUT', 'portrait/dort-sombre.webp', png)).status, 404);
});

test('un site ouvert dans le navigateur ne lit ni ne change rien', async () => {
  const s = await start('securite'), port = new URL(s.url).port;
  const raw = (method, path, headers) => new Promise((ok, ko) => { const r = request({ host: '127.0.0.1', port, method, path, headers: { ...WITH, ...headers } }, (res) => { res.resume(); ok(res.statusCode); }); r.on('error', ko); r.end(); });
  for (const path of ['/api/settings', '/api/agents', '/api/avatar', '/api/portrait/dort-clair.webp', '/api/updates', '/']) {
    assert.equal(await raw('GET', path, { Host: 'pirate.example' }), 403, path);
    assert.equal(await raw('GET', path, { 'Sec-Fetch-Site': 'cross-site' }), 403, path);
  }
  for (const [method, path] of [['PUT', '/api/avatar'], ['DELETE', '/api/avatar'], ['POST', '/api/updates'], ['PUT', '/api/settings']]) {
    for (const Origin of ['https://pirate.example', 'null', `http://127.0.0.1:${port}0`]) assert.equal(await raw(method, path, { Origin }), 403, `${method} ${path}`);
  }
  assert.equal(await raw('GET', '/', { Origin: s.url, 'Sec-Fetch-Site': 'same-origin' }), 200);
  assert.equal(await raw('GET', '//[', {}), 400);
  for (const path of ['/../package.json', '/%2e%2e/package.json', '/..%2fsrc/server.js']) assert.equal(await raw('GET', path, {}), 404, path);
});

test('sans la clé de l’app, un autre compte ou une autre app du même ordinateur n’obtient rien', async () => {
  const s = await start('cle'), port = new URL(s.url).port, get = (path, headers = {}) => fetch(s.url + path, { headers, redirect: 'manual' });
  for (const headers of [{}, { 'Maxxed-Cle': '' }, { 'Maxxed-Cle': `${KEY}x` }, { Cookie: `maxxed-${port}=faux` }, { Cookie: `maxxed-1=${KEY}` }]) {
    for (const path of ['settings', 'overview', 'sessions', 'inconnue']) assert.equal((await get(`/api/${path}`, headers)).status, 403, path);
  }
  for (const [method, path] of [['PUT', 'settings'], ['POST', 'import'], ['DELETE', 'promethee'], ['POST', 'promethee/connect']]) assert.equal((await fetch(`${s.url}/api/${path}`, { method })).status, 403, path);
  assert.match((await (await get('/api/settings')).json()).error, /^Ouvre Maxxed depuis son app/);

  // La page l'échange contre un cookie, et l'adresse affichée ne la contient plus.
  const first = await get(`/?periode=30j&cle=${KEY}`), jar = first.headers.get('set-cookie');
  assert.deepEqual([first.status, first.headers.get('location')], [302, '/?periode=30j']);
  assert.match(jar, new RegExp(`^maxxed-${port}=${KEY}; Path=/; HttpOnly; SameSite=Strict`));
  assert.equal((await get('/api/settings', { Cookie: `autre=1; ${jar.split(';')[0]}` })).status, 200);
  assert.equal((await get('//pirate.example/?cle=' + KEY)).headers.get('location'), '/');
  const wrong = await get('/?cle=faux');
  assert.deepEqual([wrong.status, wrong.headers.get('set-cookie')], [403, null]);
});

test('lancé à la main, le service tire sa clé et donne l’adresse à ouvrir', async () => {
  const s = await start('main', { TMT_CLE: '' });
  assert.equal((await s.call('GET', 'settings')).status, 403);
  const key = await s.said(/\?cle=([\w-]{43})\n/);
  assert.equal((await s.call('GET', 'settings', undefined, { 'Maxxed-Cle': key })).status, 200);
});

test('port pris, ancien dossier de données et réglages d’avant', async () => {
  const home = join(dir, 'ancien'), support = join(home, WINDOWS ? 'AppData/Local' : 'Library/Application Support'), old = WINDOWS ? 'Maxxed' : 'TrackMyToken';
  await mkdir(join(support, old), { recursive: true });
  const db = openStore(join(support, `${old}/data.db`));
  db.set('settings', { subscriptions: [{ provider: 'anthropic', label: 'Claude Max', monthlyUsd: 100 }, { provider: 'openai', label: 'ChatGPT', monthlyUsd: null }], displayCurrency: 'CHF', fxRate: 0.8 });
  db.close();
  // Son portrait animé, rangé à côté de la base, s'affiche sans rien choisir.
  await mkdir(join(support, `${old}/portrait`));
  for (const n of PORTRAIT) await writeFile(join(support, `${old}/portrait`, n), 'x');
  const left = join(support, `${old}/import-abc`);
  await mkdir(left);
  await utimes(left, 1, 1);
  const s = await start('ancien', { TMT_DATA_DIR: '' });
  assert.deepEqual(await s.get('settings'), {
    subscriptions: [{ provider: 'anthropic', label: 'Claude Max', monthlyUsd: 100 }, { provider: 'openai', label: 'ChatGPT', monthlyUsd: null }, { provider: 'google', label: 'Gemini', monthlyUsd: null }],
    displayCurrency: 'CHF', fxRate: 0.8, welcomed: true, others: [], updates: true, focusInvite: true, menuBar: 'cout', language: 'fr', quotaAntigravity: false, quotaChatgpt: false, quotaClaude: false, quotaAlerts: true, semaineVue: null, aurasVues: null, profile: { name: '', avatar: 'portrait', stamp: null, portrait: true, own: null },
  });
  if (!WINDOWS) assert.ok(!existsSync(join(support, 'Maxxed')));
  for (let i = 0; existsSync(left) && i < 100; i++) await wait(10);
  assert.ok(!existsSync(left));
  const other = await start('voisin', { TMT_DATA_DIR: '', TMT_PORT: new URL(s.url).port });
  assert.notEqual(other.url, s.url);
  await other.idle();
  assert.ok(existsSync(join(other.home, WINDOWS ? 'AppData/Local' : 'Library/Application Support', 'Maxxed/data.db')));
});

test('mises à jour : bons tarifs, tarifs piégés, versions, coupure', async () => {
  const home = join(dir, 'maj'), journal = join(home, '.claude/projects/essai');
  await mkdir(journal, { recursive: true });
  await writeFile(join(journal, '00000000-0000-4000-8000-000000000001.jsonl'), `${JSON.stringify({ type: 'assistant', sessionId: 's', cwd: join(home, 'essai'), timestamp: new Date().toISOString(),
    message: { id: 'm1', model: 'claude-opus-5-5', usage: { input_tokens: 0, output_tokens: 1e6 } } })}\n`);
  // Le dépôt n'est pas encore public : tout répond 404, sans bruit.
  const s = await start('maj'), check = async () => (await s.call('POST', 'updates')).data;
  await s.idle();
  let u = await s.until('updates', (x) => x.pricing.lastCheck);
  const { lastCheck, ...rest } = u.pricing;
  assert.deepEqual({ ...u, pricing: rest }, { enabled: true, repo: 'essai/maxxed', version: '1.9.0', latest: null, newer: false, url: 'https://github.com/essai/maxxed/releases/latest',
    command: WINDOWS ? 'irm https://raw.githubusercontent.com/essai/maxxed/main/install.ps1 | iex' : 'curl -fsSL https://raw.githubusercontent.com/essai/maxxed/main/install.sh | bash', error: null, pricing: { checkedAt: '2026-01-01', bundled: true, error: null } });
  assert.ok(Date.now() - lastCheck < 5000);
  assert.deepEqual([...new Set(web.hits.map((h) => h.url))].sort(), ['/essai/maxxed/main/data/pricing.json', '/repos/essai/maxxed/releases/latest']);
  assert.deepEqual(web.hits.map((h) => h.headers['user-agent']).filter((a) => a !== 'Maxxed'), []);
  assert.ok(web.hits.every((h) => !h.headers.cookie && !h.headers.authorization && !h.headers.referer));
  const cost = async () => (await s.get('overview')).totals.cost;
  const priced = tariffs.models.find((m) => m.id === 'claude-opus-5-5').periods[0].output;
  assert.equal(await cost(), priced);

  const send = (body) => (res) => res.end(typeof body === 'string' ? body : JSON.stringify(body));
  const change = (fn, checkedAt = '2026-02-01') => { const t = structuredClone(tariffs); t.checkedAt = checkedAt; fn(t, t.models.find((m) => m.id === 'claude-opus-5-5')); return t; };
  web.pricing = send(change((t, m) => { m.periods[0].output = priced * 2; t.inconnu = '<script>'; }));
  web.release = send({ tag_name: 'v1.10.0', draft: false, prerelease: false });
  u = await check();
  assert.deepEqual([u.latest, u.newer, u.pricing.checkedAt, u.pricing.bundled, u.pricing.error], ['1.10.0', true, '2026-02-01', false, null]);
  // Les coûts suivent sans relancer l'app.
  await s.until('overview', (o) => o.totals.cost === priced * 2);
  assert.equal((await s.get('pricing')).inconnu, undefined);

  // Même date : une correction passe. Plus ancien : ignoré sans erreur.
  web.pricing = send(change((t, m) => { m.periods[0].output = priced * 3; }));
  await check();
  await s.until('overview', (o) => o.totals.cost === priced * 3);
  web.pricing = send(change((t, m) => { m.periods[0].output = 1; }, '2025-12-01'));
  assert.deepEqual([(await check()).pricing.checkedAt, (await check()).pricing.error], ['2026-02-01', null]);

  const good = await s.get('pricing');
  const bad = (fn) => send(change(fn, '2026-03-01'));
  for (const [name, answer, said] of [
    ['pas du JSON', send('<html>'), /illisible/], ['liste', send([]), /refusés/], ['vide', send({}), /refusés/], ['nul', send('null'), /refusés/],
    ['prix négatif', bad((t, m) => { m.periods[0].output = -1; }), /output/], ['prix nul', bad((t, m) => { m.periods[0].input = 0; }), /input/],
    ['prix en texte', bad((t, m) => { m.periods[0].input = '4'; }), /input/], ['prix absent', bad((t, m) => { delete m.periods[0].cacheRead; }), /cacheRead/],
    ['prix infini', send(JSON.stringify(change(() => {}, '2026-03-01')).replace(/"input":\d+/, '"input":1e999')), /input/],
    ['fournisseur', bad((t, m) => { m.provider = 'pirate'; }), /fournisseur/], ['doublon', bad((t) => { t.models.push(t.models[0]); }), /double/],
    ['périodes', bad((t, m) => { m.periods.push({ ...m.periods[0], from: '2026-05-01' }, { ...m.periods[0], from: '2026-04-01' }); }), /ordre/], ['sans période', bad((t, m) => { m.periods = []; }), /période/],
    ['adresse', bad((t, m) => { m.source = 'javascript:alert(1)'; }), /source/], ['libellé énorme', bad((t, m) => { m.label = 'x'.repeat(1e4); }), /libellé/],
    ['abonnement', bad((t) => { t.plans[0].monthlyUsd = null; }), /abonnement/], ['devise', bad((t) => { t.currency = 'EUR'; }), /unité/],
    ['date future', send(change(() => {}, '2999-01-01')), /futur/], ['fausse date', send(change(() => {}, '2026-02-31')), /date/],
    ['modèles effacés', bad((t) => { t.models = t.models.slice(0, 5); }), /disparu/], ['trop gros', (res) => res.end(Buffer.alloc(3e6, 32)), /gros/],
    ['erreur', (res) => { res.statusCode = 500; res.end(); }, /500/], ['lent', () => {}, /répond pas/], ['coupé', (res) => { res.write('{'); setTimeout(() => res.destroy(), 20); }, /connexion/],
  ]) {
    web.pricing = answer;
    const { pricing } = await check();
    assert.match(pricing.error ?? '', said, name);
    assert.equal(pricing.checkedAt, '2026-02-01', name);
  }
  assert.deepEqual(await s.get('pricing'), good);
  assert.deepEqual((await readdir(join(home, 'donnees/pas/encore'))).filter((f) => f.startsWith('pricing')), ['pricing.json']);

  web.pricing = null;
  for (const [release, latest] of [[{ tag_name: 'v1.10.0-beta.1' }, null], [{ tag_name: 'v2.0.0', prerelease: true }, null], [{ tag_name: 'v2.0.0', draft: true }, null], [{ tag_name: 'v1.9.0' }, '1.9.0'], [{ tag_name: '1.8.12' }, '1.8.12'], [[], null]]) {
    web.release = send(release);
    u = await check();
    assert.deepEqual([u.latest, u.newer], [latest, false], JSON.stringify(release));
  }
  web.release = send({ tag_name: 'v2.0' });
  assert.equal((await check()).newer, true);
  // Panne de GitHub : la version déjà connue reste.
  web.release = (res) => { res.statusCode = 503; res.end(); };
  u = await check();
  assert.deepEqual([u.latest, u.error], ['2.0', 'GitHub a répondu par une erreur 503.']);

  // Réglage coupé : rien ne part tout seul, un clic sur « Vérifier » marche encore.
  await s.call('PUT', 'settings', { updates: false });
  let hits = web.hits.length;
  assert.equal((await s.get('updates')).enabled, false);
  assert.equal(web.hits.length, hits);
  await check();
  assert.equal(web.hits.length, hits += 2);

  // Relancé hors ligne, le service garde les tarifs reçus et ne dit rien.
  s.child.kill();
  const off = await start('maj', { TMT_UPDATE_BASE: 'http://127.0.0.1:9' });
  assert.equal((await off.get('pricing')).checkedAt, '2026-02-01');
  await off.call('PUT', 'settings', { updates: true });
  const o = await off.until('updates', (x) => x.pricing.error);
  assert.deepEqual([o.pricing.error, o.latest, web.hits.length], ['Pas de connexion à GitHub.', '2.0', hits]);
});

/** Un journal de Claude Code inventé : un appel par identifiant. */
async function journal(home, name, ids) {
  await mkdir(join(home, '.claude/projects/-essai'), { recursive: true });
  await writeFile(join(home, `.claude/projects/-essai/${name}.jsonl`), ids.map((id) => `${JSON.stringify({ type: 'assistant', cwd: '/tmp/essai', sessionId: name, entrypoint: 'cli', timestamp: '2026-12-01T10:00:00Z',
    message: { id, model: 'claude-opus-5-6', usage: { input_tokens: 10, output_tokens: 1000 } } })}\n`).join(''));
}
const calls = async (s) => (await s.get('overview?from=2026-12-01&to=2026-12-02')).totals.calls;

test('deux copies lancées ensemble au tout premier démarrage', async () => {
  for (let i = 0; i < 4; i++) {
    const pair = await Promise.all([start(`double${i}`), start(`double${i}`)]);
    for (const s of pair) { assert.equal((await s.idle()).error, null); s.child.kill(); }
  }
});

test('base abîmée : le service démarre, le dit une fois, et garde l’ancienne', async () => {
  const home = join(dir, 'abimee'), data = join(home, 'donnees/pas/encore');
  await mkdir(data, { recursive: true });
  await writeFile(join(data, 'data.db'), 'x'.repeat(20_000));
  await journal(home, 'S1', ['m1', 'm2']);
  const pair = await Promise.all([start('abimee'), start('abimee')]);
  assert.equal((await readdir(data)).filter((n) => n.startsWith('data.db.abimee-')).length, 1);
  const s = pair[0];
  await s.idle();
  // Sans fenêtre à l'écran, personne ne l'a lu : l'avis attend.
  assert.match((await s.get('status')).error, /^Ta base était abîmée/);
  assert.match((await s.get('status?vue=1')).error, /^Ta base était abîmée/);
  assert.equal(await calls(s), 2);
  for (const x of pair) x.child.kill();
  const again = await start('abimee');
  await again.idle();
  assert.equal((await again.get('status?vue=1')).error, null);
});

test('disque plein : l’app reste ouverte, démarre quand même et le dit', async (t) => {
  // Un vrai petit volume, jamais montré dans le Finder.
  const image = join(dir, 'plein.dmg'), volume = join(dir, 'volume'), plug = join(volume, 'bouchon');
  await mkdir(volume);
  const tool = (...args) => spawnSync('/usr/bin/hdiutil', [...args, '-quiet']).status === 0;
  if (!tool('create', '-size', '12m', '-fs', 'APFS', '-volname', 'essai', image) || !tool('attach', image, '-nobrowse', '-noautoopen', '-mountpoint', volume)) return t.skip('pas de volume d’essai ici');
  const mine = [], env = { TMT_DATA_DIR: join(volume, 'données') };
  const fill = () => { try { for (;;) appendFileSync(plug, Buffer.alloc(4096, 1)); } catch (e) { assert.equal(e.code, 'ENOSPC'); } };
  // APFS rend de la place un peu après une écriture annulée : le bouchon la reprend tant que le disque doit rester plein.
  let again; const plein = () => { fill(); again = setInterval(fill, 20); }, vide = () => { clearInterval(again); return rm(plug); };
  const stop = async (s) => { if (s.child.exitCode === null && s.child.signalCode === null) { s.child.kill(); await new Promise((r) => s.child.once('exit', r)); } s.noise = ''; };
  const open = async () => { const s = await start('plein', env); mine.push(s); return s; };
  try {
    await journal(join(dir, 'plein'), 'S1', ['m1']);
    let s = await open();
    await s.idle();
    plein();
    await journal(join(dir, 'plein'), 'S2', Array.from({ length: 3000 }, (_, i) => `n${i}`));
    await s.call('POST', 'rescan');
    const full = /^Disque plein, .*\.$/;
    assert.match((await s.until('status', (x) => !x.scanning && x.error)).error, full);
    const put = await s.call('PUT', 'settings', { displayCurrency: 'CHF' });
    // Un réglage pèse quelques octets : il trouve parfois sa place dans le journal déjà réservé par SQLite. Sinon, l'app dit pourquoi.
    assert.ok(put.status === 200 || (put.status === 507 && full.test(put.data.error)), `${put.status} ${put.data.error}`);
    assert.equal(await calls(s), 1);
    // La place revient : le suivi reprend sans relancer l'app.
    await vide();
    await s.call('POST', 'rescan');
    assert.equal((await s.until('status', (x) => !x.scanning)).error, null);
    assert.equal(await calls(s), 3001);
    await stop(s);
    await journal(join(dir, 'plein'), 'S3', Array.from({ length: 3000 }, (_, i) => `p${i}`));
    plein();
    s = await open();
    // Ouverte de justesse, l'app ne le dit qu'à la fin de sa première lecture.
    assert.match((await s.until('status', (x) => !x.scanning && x.error)).error, full);
    assert.equal(await calls(s), 3001);
    await stop(s);
    await vide();
    s = await open();
    assert.deepEqual([(await s.until('status', (x) => !x.scanning)).error, await calls(s)], [null, 6001]);
    assert.deepEqual((await readdir(env.TMT_DATA_DIR)).filter((n) => n.includes('abimee')), []);
  } finally {
    clearInterval(again);
    for (const s of mine) await stop(s);
    tool('detach', volume, '-force');
  }
});

// conversations.json chiffré avec le mot de passe x
const LOCKED = Buffer.from('UEsDBAoACQAAADYRnF0pu0wNDgAAAAIAAAASABwAY29udmVyc2F0aW9ucy5qc29uVVQJAAPYtjFr2LYxa3V4CwABBPUBAAAEAAAAAOImukeOolHm0GN+2yaPUEsHCCm7TA0OAAAAAgAAAFBLAQIeAwoACQAAADYRnF0pu0wNDgAAAAIAAAASABgAAAAAAAEAAACkgQAAAABjb252ZXJzYXRpb25zLmpzb25VVAUAA9i2MWt1eAsAAQT1AQAABAAAAABQSwUGAAAAAAEAAQBYAAAAagAAAAAA', 'base64');
test('import : un export fautif reçoit une phrase utile, jamais « Erreur interne »', async () => {
  const s = await start('import', { TMT_NO_SCAN: '1' }), path = join(s.home, 'conversations.json');
  const send = async (file) => { const { status, data } = await s.call('POST', 'import', { path: file }, { 'Content-Type': 'application/json' }); return [status, data.error ?? data.imported]; };
  for (const [text, said] of [['[{"chat_messages":[{', /incomplet ou abîmé/], ['{"mapping": 3}', /pas à un export ChatGPT/], ['[{"mapping": 3}]', /pas à un export ChatGPT/], ['{"chat_messages": {}}', /pas à un export claude\.ai/], ['bonjour', /Format non reconnu/]]) {
    await writeFile(path, text);
    const [status, error] = await send(path);
    assert.equal(status, 400, text);
    assert.match(error, said);
  }
  await writeFile(path, '[{"mapping":{');
  await truncate(path, 604e6); // creux : rien n'est écrit sur le disque
  assert.deepEqual(await send(path), [400, 'Export trop gros : 604 Mo, et Maxxed lit des fichiers de 500 Mo au plus.']);
  await rm(path);
  const chat = JSON.stringify([{ uuid: 'c', chat_messages: [{ uuid: 'm', sender: 'assistant', text: 'x'.repeat(70), created_at: '2026-12-01T10:00:00Z' }] }]);
  const zip = async (name) => {
    const from = join(s.home, 'archives', name), to = join(s.home, `${name.replace('*', '')}.zip`);
    await mkdir(from, { recursive: true });
    await writeFile(join(from, 'conversations.json'), chat);
    if (WINDOWS) execFileSync(`${process.env.SystemRoot}\\System32\\tar.exe`, ['-a', '-cf', to, '-C', join(s.home, 'archives', name), 'conversations.json']);
    else execFileSync('/usr/bin/zip', ['-qr', to, name], { cwd: join(s.home, 'archives') });
    return to;
  };
  for (const name of ['export [2026]', 'données été', ...(WINDOWS ? [] : ['a*b'])]) assert.deepEqual(await send(await zip(name)), [200, 1], name);
  const odd = async (name, data) => { await writeFile(join(s.home, name), data); return (await send(join(s.home, name)))[1]; };
  assert.match(await odd('secret.zip', LOCKED), /mot de passe/);
  const whole = await readFile(await zip('entier'));
  for (const cut of [whole.subarray(0, -30), Buffer.concat([whole.subarray(0, 60), whole.subarray(75)]), Buffer.from('PK\x03\x04 rien')]) assert.match(await odd('coupe.zip', cut), /Archive abîmée/);
  assert.deepEqual((await readdir(join(s.home, 'donnees/pas/encore'))).filter((n) => n.startsWith('import-')), []);
});

test('signalement : rien ne part sans demande, et seulement ce qui est montré', async () => {
  const s = await start('signalement'), got = [];
  let reply = [200, { ok: true }];
  web.report = (res, req, body) => { got.push({ body: JSON.parse(body), headers: req.headers }); res.statusCode = reply[0]; res.end(JSON.stringify(reply[1])); };
  const send = async (o) => { const r = await fetch(`${s.url}/api/retour`, { method: 'POST', headers: WITH, body: JSON.stringify(o) }); return [r.status, await r.json()]; };
  try {
    const shown = await (await fetch(`${s.url}/api/retour`, { headers: WITH })).json();
    assert.deepEqual(Object.keys(shown), ['version', 'system']);
    assert.equal(shown.version, '1.9.0');
    assert.match(shown.system, WINDOWS ? /^Windows/ : /^(macOS [\d.]+|linux)$/);
    for (const bad of [{}, null, { message: 'court' }, { message: 'x'.repeat(3001) }, { message: 'un vrai message', email: 'pas une adresse' }]) assert.equal((await send(bad))[0], 400);
    assert.equal(got.length, 0);
    assert.deepEqual(await send({ kind: 'idee', message: '  Une idée assez longue  ', email: '', lang: 'fr', projet: 'secret' }), [200, { ok: true }]);
    assert.deepEqual(got[0].body, { kind: 'idee', message: 'Une idée assez longue', email: '', lang: 'fr', app: shown });
    assert.equal(got[0].headers['user-agent'], 'Maxxed');
    assert.equal(got[0].headers.origin, undefined);
    reply = [429, { ok: false, code: 'trop' }];
    assert.match((await send({ message: 'Encore un message' }))[1].error, /Trop de messages/);
    reply = [403, { ok: false, code: 'origine' }];
    const [status, { error }] = await send({ message: 'Encore un message' });
    assert.equal(status, 502); assert.match(error, /n’est pas passé/);
  } finally { web.report = null; }
});

test('numéros de version et adresse du dépôt', () => {
  assert.deepEqual(['1.9', '1.10', '1.9.1', '2.0.0', '1.10.0'].sort(compareVersions), ['1.9', '1.9.1', '1.10', '1.10.0', '2.0.0']);
  assert.deepEqual(['v1.2.3', '1.2', 'v1', 'maxxed-1.2.3', '1.2.3-rc1', '1.2.3; rm', null].map((tag_name) => releaseVersion({ tag_name })), ['1.2.3', '1.2', null, null, null, null, null]);
  for (const r of ['github:a-b/c.d', 'a-b/c.d', 'https://github.com/a-b/c.d', 'git+https://github.com/a-b/c.d.git', { type: 'git', url: 'git+https://github.com/a-b/c.d.git' }, { url: 'git@github.com:a-b/c.d.git' }]) assert.equal(repoOf(r), 'a-b/c.d');
  for (const r of [undefined, null, {}, '', 'gitlab:a/b', 'https://pirate.example/a/b', 'https://github.com/a', 'a/b;rm']) assert.equal(repoOf(r), null);
});
