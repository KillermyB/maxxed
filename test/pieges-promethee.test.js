// Un Promethee détourné ou en panne, qui répond n'importe quoi, et de faux retours de connexion. Aucune requête ne sort de ce Mac.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chew, dice, nasty, twist } from './hasard.js';
import { approve, fakePromethee } from '../outils/faux-promethee.mjs';
import { openPromethee } from '../src/promethee.js';
import { openStore } from '../src/store.js';
import { costOf } from '../src/pricing.js';
import { pricing } from './abime.js';

const TRIES = Number(process.env.MAXXED_ESSAIS) || 60, SEED = process.env.MAXXED_GRAINE ?? 'maxxed', HOUR = 36e5;
const dir = mkdtempSync(join(tmpdir(), 'maxxed-piege-promethee-')), open = [];
after(async () => { for (const c of open) await c(); rmSync(dir, { recursive: true, force: true }); });
let n = 0;
async function maxxed() {
  const now = Date.parse('2026-06-10T12:00:00Z'), session = (id, at) => ({ id, task: 'Dessiner', started_at_ms: at, ended_at_ms: at + HOUR, duration_seconds: 3600 });
  const fake = await fakePromethee({ end: now, sessions: [session('a', now - 5 * HOUR), session('b', now - 9 * HOUR)] });
  Object.assign(process.env, { TMT_PROMETHEE: fake.url, TMT_DATA_DIR: join(dir, `d${++n}`) });
  const store = openStore(), app = openPromethee({ store, settings: () => ({ displayCurrency: 'USD', fxRate: 1 }), pricing: () => pricing, scan: () => ({ scanning: false, lastScan: now }), now: () => now });
  store.importEvents([{ id: 'e', ts: now - 5 * HOUR + 6e5, source: 'codex', provider: 'openai', model: 'm', project: 'boussole', sessionId: 'x', input: 0, output: 100 }], 'j', (e) => costOf(pricing, e));
  open.push(async () => { await fake.close(); store.close(); });
  return { fake, store, app };
}
const errors = async (run) => { const said = [], real = console.error; console.error = (e) => said.push(e?.stack ?? String(e)); try { await run(); } finally { console.error = real; } return said; };

test(`${TRIES} réponses d’outils abîmées au hasard : une phrase d’erreur, jamais une panne`, { timeout: 60_000 + TRIES * 500 }, async () => {
  const { fake, app } = await maxxed();
  assert.equal((await app.land(new URL(await approve((await app.connect(4999)).url)).searchParams)).code, 200);
  await app.sync();
  const good = { sessions: [{ id: 'a', task: 'Dessiner', started_at_ms: 1781078400000, ended_at_ms: 1781082000000, duration_seconds: 3600 }], next_cursor: null, window_start_ms: 1780000000000, locked_before_window: false };
  let d;
  fake.state.hook = (req, res, path, body) => {
    if (path !== '/mcp' && !/mcp/.test(req.url)) return false;
    const asked = JSON.parse(String(body || '{}'));
    const said = { 'tools/call': { structuredContent: good, content: [{ type: 'text', text: JSON.stringify(good) }] }, 'server/discover': { supportedVersions: ['2025-06-18'] }, initialize: { protocolVersion: '2025-06-18', capabilities: {} } }[asked.method];
    if (!said || (asked.method !== 'tools/call' && d.int(2))) return false;
    const answer = twist({ jsonrpc: '2.0', id: asked.id, result: said }, d);
    let out = Buffer.from(JSON.stringify(answer) ?? '');
    if (d.int(4) === 0) out = chew(out, d);
    res.writeHead(d.pick([200, 200, 200, 200, 400, 404, 500]), { 'Content-Type': d.pick(['application/json', 'application/json', 'text/event-stream', 'text/html']) });
    res.end(out);
    return true;
  };
  for (let i = 0; i < TRIES; i++) {
    d = dice(`${SEED}-outil-${i}`);
    assert.deepEqual(await errors(() => app.sync()), [], `${SEED} ${i}`);
    const { error } = app.state(), out = app.focus(new URLSearchParams({ from: '2026-01-01', to: '2026-12-31' }));
    assert.ok(error == null || !/undefined|not a|Cannot|\bat /.test(error), `${i} : ${error}`);
    JSON.stringify(await out, (k, v) => { assert.ok(typeof v !== 'number' || Number.isFinite(v), `${i} : ${k} = ${v}`); return v; });
  }
  fake.state.hook = null;
  await app.sync();
  assert.equal(app.state().error ?? null, null);
});

test('un faux retour de connexion ne relie rien, et ne gêne pas la vraie demande', async () => {
  const { fake, app } = await maxxed(), { url } = await app.connect(4999), state = new URL(url).searchParams.get('state');
  for (let i = 0; i < 200; i++) {
    const d = dice(`${SEED}-retour-${i}`), q = new URLSearchParams();
    for (const k of ['code', 'state', 'iss', 'error']) if (d.int(3)) q.set(k, k === 'state' && d.int(2) ? state.slice(0, d.int(state.length)) + d.pick(['', 'x', ' ', '\0']) : String(JSON.stringify(nasty(d))).slice(0, 2000));
    const { code, html } = await app.land(q);
    assert.equal(code, 400);
    assert.ok(!html.includes('<img') && !html.includes('<script'), html);
  }
  assert.equal(fake.state.access.size, 0);
  assert.equal((await app.land(new URL(await approve(url)).searchParams)).code, 200);
  // Le même retour, rejoué : il ne sert qu'une fois
  assert.equal((await app.land(new URLSearchParams({ state, code: 'x' }))).code, 400);
});

test('une adresse de connexion trafiquée ne reçoit rien', async () => {
  for (const where of ['http://pirate.example/x', 'https://pirate.example/x', 'http://127.0.0.1:1@pirate.example/', 'javascript:alert(1)', '//pirate.example', null, 5, ['http://pirate.example']]) for (const field of ['authorization_endpoint', 'token_endpoint', 'registration_endpoint', 'issuer']) {
    const { fake, app } = await maxxed();
    fake.state.hook = (req, res) => {
      if (!req.url.startsWith('/.well-known/oauth-authorization-server')) return false;
      const base = `${fake.url}`, meta = { issuer: `${base}/auth/v1`, authorization_endpoint: `${base}/auth/v1/oauth/authorize`, token_endpoint: `${base}/auth/v1/oauth/token`, registration_endpoint: `${base}/auth/v1/oauth/clients/register`, code_challenge_methods_supported: ['S256'] };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ...meta, [field]: where }));
      return true;
    };
    await assert.rejects(app.connect(4999), (e) => e.status === 502, `${field} ${where}`);
    assert.equal(fake.state.clients.size, 0, `${field} ${where}`);
  }
});
