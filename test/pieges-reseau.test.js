// Ce que peuvent tenter une page web ouverte dans le navigateur, une autre app ou un autre compte de cet ordinateur, contre le vrai service.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dice, NASTY } from './hasard.js';
import { KEY, serve } from './service.js';

const SEED = process.env.MAXXED_GRAINE ?? 'maxxed';
const settings = async (s) => (await s.send('GET', '/api/settings')).text;
/** Des octets bruts sur le port, comme le ferait un autre programme. Rend ce qui est revenu. */
const bytes = (port, data, wait = 1500) => new Promise((ok) => { const c = connect(port, '127.0.0.1'); let got = ''; c.setTimeout(wait, () => c.destroy()); c.on('data', (d) => { got += d; }); c.on('error', () => {}); c.on('close', () => ok(got)); c.write(data); });

test('une page web, même avec la clé, ne lit ni ne change rien', async (t) => {
  const s = await serve(t), before = await settings(s), port = s.port;
  // DNS rebinding : le nom du pirate mène à 127.0.0.1, mais il reste dans Host
  for (const host of ['pirate.example', `pirate.example:${port}`, `127.0.0.1.pirate.example:${port}`, `localhost.pirate.example:${port}`, `127.0.0.1:${port}.pirate.example`, `127.0.0.1:${port}@pirate.example`, `127.0.0.1`, `127.0.0.1:${port + 1}`, `[::1]:${port}`, `0.0.0.0:${port}`, `127.1:${port}`, `2130706433:${port}`, `LOCALHOST.:${port}`])
    for (const path of ['/', '/api/settings', `/?cle=${KEY}`]) assert.equal((await s.send('GET', path, { headers: { Host: host } })).status, 403, `${host} ${path}`);
  // Une requête d'une autre origine, y compris d'un autre port de cet ordinateur
  for (const Origin of ['https://pirate.example', 'null', `http://127.0.0.1:${port}0`, `https://127.0.0.1:${port}`, `http://127.0.0.1:${port}.pirate.example`, `http://127.0.0.1:${port}/`, 'http://localhost', `http://localhost:${port + 1}`, 'file://', 'chrome-extension://abc'])
    for (const [method, path] of [['GET', '/api/overview'], ['PUT', '/api/settings'], ['POST', '/api/import'], ['DELETE', '/api/promethee'], ['OPTIONS', '/api/settings'], ['GET', '/']]) {
      const r = await s.send(method, path, { headers: { Origin } });
      assert.equal(r.status, 403, `${Origin} ${method} ${path}`);
      assert.equal(r.headers['access-control-allow-origin'], undefined);
    }
  for (const site of ['cross-site', 'same-site', 'CROSS-SITE', 'x']) for (const mode of ['navigate', 'no-cors', 'cors', 'websocket']) for (const path of ['/', '/api/settings', '/js/app.js', '/promethee/retour?code=x&state=y'])
    if (!(path.startsWith('/promethee') && mode === 'navigate')) assert.equal((await s.send('GET', path, { headers: { 'Sec-Fetch-Site': site, 'Sec-Fetch-Mode': mode, 'Sec-Fetch-Dest': 'iframe' } })).status, 403, `${site} ${mode} ${path}`);
  assert.equal(await settings(s), before);
  assert.equal(s.noise, '');
});

test('chaque réponse interdit d’être affichée, copiée ou gardée ailleurs', async (t) => {
  const s = await serve(t);
  for (const path of ['/', '/js/app.js', '/api/settings', '/api/inconnue', '/rien', '/promethee/retour?state=x', `/?cle=${KEY}`]) {
    const { headers: h } = await s.send('GET', path);
    const csp = h['content-security-policy'];
    for (const rule of ["default-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'"]) assert.ok(csp.includes(rule), `${path} ${rule}`);
    assert.ok(!/script-src[^;]*unsafe|unsafe-eval/.test(csp), path);
    assert.deepEqual([h['x-content-type-options'], h['referrer-policy'], h['cache-control'], h['cross-origin-resource-policy']], ['nosniff', 'no-referrer', 'no-store', 'same-origin'], path);
  }
});

test('sans la clé exacte, aucune adresse de l’API ne répond', async (t) => {
  const s = await serve(t), d = dice(`${SEED}-cle`), text = readFileSync(fileURLToPath(new URL('../src/server.js', import.meta.url)), 'utf8');
  const routes = [...text.matchAll(/^ {2}'((?:GET|POST|PUT|DELETE) \/api\/[\w/]+)':/gm)].map((m) => m[1].split(' '));
  assert.ok(routes.length > 30);
  for (const [method, path] of [...routes, ['GET', '/api/portrait/dort-clair.webp'], ['PATCH', '/api/settings']]) assert.equal((await s.send(method, path, { key: false })).status, 403, `${method} ${path}`);
  const wrong = ['', ' ', KEY.slice(1), KEY.slice(0, -1), `${KEY} x`, KEY.toUpperCase(), 'undefined', 'null', '[object Object]', ...Array.from({ length: 200 }, () => Array.from({ length: 1 + d.int(60) }, () => String.fromCharCode(33 + d.int(90))).join(''))];
  for (const key of wrong) {
    assert.equal((await s.send('GET', '/api/settings', { key: false, headers: { 'Maxxed-Cle': key } })).status, 403, key);
    assert.equal((await s.send('GET', '/api/settings', { key: false, headers: { Cookie: `maxxed-${s.port}=${key}` } })).status, 403, key);
    assert.equal((await s.send('GET', `/?cle=${encodeURIComponent(key)}`, { key: false })).status, 403, key);
  }
  // Dans l'adresse d'une demande de chiffres, même la bonne clé ne vaut rien : elle resterait dans un historique
  assert.equal((await s.send('GET', `/api/settings?cle=${KEY}`, { key: false })).status, 403);
  assert.equal((await s.send('GET', '/api/settings', { key: false, headers: { Cookie: `maxxed-${s.port + 1}=${KEY}` } })).status, 403);
});

test('la clé ne sort ni dans une réponse, ni dans le journal, ni dans les fichiers gardés', async (t) => {
  const s = await serve(t);
  await s.idle();
  for (const path of ['/', '/js/app.js', '/rien', ...['settings', 'status', 'overview', 'coverage', 'agents', 'promethee', 'retour', 'updates', 'pricing', KEY].map((p) => `/api/${p}`)]) {
    const r = await s.send('GET', path);
    assert.ok(!r.text.includes(KEY) && !JSON.stringify(r.headers).includes(KEY), path);
  }
  const { headers } = await s.send('GET', `/?cle=${KEY}&periode=30j`, { key: false });
  assert.ok(!headers.location.includes(KEY));
  assert.match(headers['set-cookie'][0], /; Path=\/; HttpOnly; SameSite=Strict/);
  assert.equal(s.noise, '');
  for (const f of readdirSync(join(s.dir, 'donnees'), { recursive: true, withFileTypes: true })) if (f.isFile()) assert.ok(!readFileSync(join(f.parentPath, f.name)).includes(KEY), f.name);
});

test('l’échange de la clé ne renvoie jamais vers un autre site', async (t) => {
  const s = await serve(t);
  for (const path of ['//pirate.example/', '///pirate.example', '/\\pirate.example', '/\\/pirate.example', '/.//pirate.example', '/..//pirate.example', '/%2f/pirate.example', '/%5cpirate.example', '/\t/pirate.example'.replace('\t', '%09'), '/@pirate.example', '/?x=//pirate.example', '//pirate.example/%2f..']) {
    const { status, headers } = await s.send('GET', `${path}${path.includes('?') ? '&' : '?'}cle=${KEY}`, { key: false });
    if (status !== 302) { assert.ok([400, 403, 404].includes(status), path); continue; }
    assert.equal(new URL(headers.location, `http://127.0.0.1:${s.port}/`).host, `127.0.0.1:${s.port}`, `${path} : ${headers.location}`);
    assert.ok(!/^\/[\/\\]/.test(headers.location), headers.location);
  }
});

test('aucun chemin ne sort du dossier de la page', async (t) => {
  const s = await serve(t), d = dice(`${SEED}-chemins`);
  writeFileSync(join(s.dir, 'secret.txt'), 'SECRET-DU-MAC');
  const up = ['..', '%2e%2e', '.%2e', '%252e%252e', '..;', '....', '%c0%ae%c0%ae', '..%00', '..\\', '%2e%2e%5c'], gap = ['/', '%2f', '//', '\\', '%5c', '/./'], goal = ['package.json', 'src/server.js', 'etc/passwd', 'data/pricing.json', 'Users', 'README.md'];
  for (let i = 0; i < 400; i++) {
    let path = '/' + d.pick(['', 'js/', 'en/js/', 'fonts/', 'en/js/js/']);
    for (let k = 1 + d.int(9); k; k--) path += d.pick(up) + d.pick(gap);
    path += d.pick(goal);
    const r = await s.send('GET', path);
    assert.ok([400, 403, 404].includes(r.status), `${r.status} ${path}`);
    assert.ok(!/SECRET-DU-MAC|root:|"scripts"|createServer/.test(r.text), path);
  }
  for (const name of NASTY.filter((x) => typeof x === 'string' && x.length < 5000 && x.isWellFormed())) assert.ok([200, 400, 404].includes((await s.send('GET', `/api/portrait/${encodeURIComponent(name)}`)).status));
});

test('des octets qui ne sont pas du HTTP, des milliers de connexions et des envois sans fin ne l’arrêtent pas', { timeout: 60_000 }, async (t) => {
  const s = await serve(t), d = dice(`${SEED}-octets`), host = `Host: 127.0.0.1:${s.port}\r\n`;
  const raw = ['\0'.repeat(5000), 'GET / HTTP/9.9\r\n\r\n', `GET / HTTP/1.1\r\n${host}X: ${'a'.repeat(200_000)}\r\n\r\n`, `GET ${'/a'.repeat(100_000)} HTTP/1.1\r\n${host}\r\n`, `POST /api/import HTTP/1.1\r\n${host}Content-Length: 99999999999\r\n\r\nx`,
    `POST /api/settings HTTP/1.1\r\n${host}Content-Length: 5\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\nGET /api/settings HTTP/1.1\r\n${host}\r\n`, `GET / HTTP/1.1\r\n${host}${host.replace('127.0.0.1', 'pirate.example')}\r\n`, `GET http://pirate.example/api/settings HTTP/1.1\r\n${host}\r\n`, `GET /api/settings HTTP/1.1\r\nHost:\r\nMaxxed-Cle: ${KEY}\r\n\r\n`, `GET /api/settings HTTP/1.0\r\nMaxxed-Cle: ${KEY}\r\n\r\n`,
    `CONNECT pirate.example:443 HTTP/1.1\r\n${host}\r\n`, `GET / HTTP/1.1\r\n${host}Upgrade: websocket\r\nConnection: Upgrade\r\nOrigin: http://pirate.example\r\n\r\n`, ...Array.from({ length: 60 }, () => Buffer.from(Array.from({ length: d.int(400) }, () => d.int(256))))];
  const got = await Promise.all(raw.map((r) => bytes(s.port, r)));
  for (const answer of got) assert.ok(!/monthlyUsd/.test(answer), answer.slice(0, 200));
  const idle = Array.from({ length: 300 }, () => { const c = connect(s.port, '127.0.0.1'); c.on('error', () => {}); c.write(`GET / HTTP/1.1\r\n${host}`); return c; });
  const start = Date.now();
  assert.equal((await s.send('GET', '/api/settings')).status, 200);
  assert.ok(Date.now() - start < 2000);
  for (const c of idle) c.destroy();
  // Un corps trop gros est refusé sans être gardé
  assert.equal((await s.send('PUT', '/api/settings', { body: Buffer.alloc(3e6, 32) })).status, 413);
  assert.equal((await s.send('PUT', '/api/avatar', { body: Buffer.alloc(3e6) })).status, 413);
  assert.equal(s.noise, '');
});

test('la page n’a aucun moyen d’exécuter un texte venu d’un journal', () => {
  const root = fileURLToPath(new URL('../public/', import.meta.url)), found = [];
  for (const f of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!f.isFile() || !/\.(js|html)$/.test(f.name)) continue;
    const text = readFileSync(join(f.parentPath, f.name), 'utf8');
    if (f.name.endsWith('.js')) for (const m of text.matchAll(/\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|srcdoc|DOMParser|setHTMLUnsafe|eval\(|new Function|setTimeout\(\s*['"`]|javascript:)/g)) found.push(`${f.name} : ${m[1]}`);
    else for (const m of text.matchAll(/<script(?![^>]*\ssrc=)[^>]*>|\son[a-z]+\s*=|javascript:|https?:\/\/[^"' ]+\.js/g)) found.push(`${f.name} : ${m[0]}`);
  }
  assert.deepEqual(found, []);
});
