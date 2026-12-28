// Des milliers de demandes absurdes à chaque adresse de l'API du vrai service. Il peut refuser, jamais tomber, se taire ou perdre les chiffres.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chew, dice, nasty, twist } from './hasard.js';
import { serve } from './service.js';

const TRIES = Number(process.env.MAXXED_ESSAIS) || 40, SEED = process.env.MAXXED_GRAINE ?? 'maxxed';
const REPORT = `Project usage report (2026-12-20T10:00:00Z)\nProject: Essai\nTokens: 1.2M (1K in / 2K out / 1M cache read / 3K cache write)\n- Opus 5.6 (1): 1K in / 2K out / 1M cache read / 3K cache write\n- Un fil [Opus 5.6]: 1.2M · 1K in / 2K out / 1M cache read / 3K cache write\n`;
const PERIOD = { from: '2026-05-01', to: '2026-05-31', source: 'pi', model: 'gpt-essai', project: 'Alpha', provider: 'openai', cloud: '1', q: 'titre', limit: '50', offset: '0', sort: 'cost', order: 'desc', group: 'day' };
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(40)]);
// Chaque adresse du service, avec une demande juste comme départ. « Relier Promethee » donne une adresse à ouvrir et n'en ouvre aucune.
const ROUTES = {
  'GET /api/overview': { q: PERIOD }, 'GET /api/sessions': { q: PERIOD }, 'GET /api/raisons': { q: PERIOD }, 'GET /api/total': {}, 'GET /api/coverage': {}, 'GET /api/limits': {}, 'GET /api/conseil': {},
  'GET /api/alertes': {}, 'POST /api/alertes': { json: { id: 'anthropic:10080:1' } }, 'GET /api/pricing': {}, 'GET /api/agents': {}, 'GET /api/settings': {},
  'PUT /api/settings': { json: { subscriptions: [{ provider: 'anthropic', label: 'Claude', monthlyUsd: 100 }], others: [{ id: 'cursor', label: 'Cursor', monthlyUsd: 20 }], displayCurrency: 'CHF', fxRate: 0.9, menuBar: 'cout', language: 'fr', semaineVue: '2026-12-21',
    aurasVues: { serie: 1, jour: 1, total: 1 }, welcomed: true, focusInvite: true, quotaAlerts: true, profile: { name: 'Essai', avatar: 'jeton:3' } } },
  'GET /api/avatar': {}, 'PUT /api/avatar': { bytes: PNG }, 'DELETE /api/avatar': {}, 'GET /api/updates': {}, 'POST /api/updates': { few: true }, 'GET /api/retour': {}, 'POST /api/retour': { json: { kind: 'idee', message: 'Un message inventé.', email: 'a@exemple.test', lang: 'fr' } },
  'GET /api/status': { q: { vue: '1' } }, 'POST /api/rescan': { few: true }, 'GET /api/promethee': {}, 'PUT /api/promethee': { json: { note: false } }, 'DELETE /api/promethee': {}, 'POST /api/promethee/connect': { few: true }, 'POST /api/promethee/sync': {}, 'GET /api/focus': { q: PERIOD },
  'POST /api/import': { json: { path: '/tmp/nulle-part.zip' } }, 'GET /api/groups': {}, 'POST /api/groups': { json: { from: 'Beta', to: 'Gamma' } }, 'DELETE /api/groups': { q: { from: 'Beta' } },
  'GET /api/cloud': {}, 'POST /api/cloud': { json: { text: REPORT } }, 'PUT /api/cloud/dates': { json: { dates: { Essai: [{ name: 'Un fil', from: '2026-12-01', to: '2026-12-02' }] } } }, 'PUT /api/cloud/start': { json: { project: 'Essai', from: '2026-12-01' } }, 'DELETE /api/cloud': { q: { project: 'Essai' } },
};
const written = (v) => { try { return encodeURIComponent(typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 9000); } catch { return '%ff%00'; } };
const queried = (q, d) => { const spoiled = twist(q, d); return Object.entries(spoiled ?? {}).map(([k, v]) => `${written(k)}=${written(v)}`).slice(0, 40).join('&').slice(0, 9000); };

test('la liste ci-dessus nomme toutes les adresses du service', () => {
  const said = [...readFileSync(new URL('../src/server.js', import.meta.url), 'utf8').matchAll(/^ {2}'((?:GET|POST|PUT|DELETE) \/api\/[\w/]+)':/gm)].map((m) => m[1]);
  assert.deepEqual(said.sort(), Object.keys(ROUTES).sort());
});

test(`${TRIES} demandes au hasard à chaque adresse : une réponse nette à chacune, et les chiffres restent justes`, { timeout: 60_000 + TRIES * 3000 }, async (t) => {
  const s = await serve(t);
  await s.idle();
  const before = (await s.send('GET', '/api/total')).data, period = async () => (await s.send('GET', '/api/overview?from=2026-05-01&to=2026-05-31')).data.totals;
  assert.ok(before.anthropic > 0, JSON.stringify(before));
  const seen = await period(), slow = [];
  for (let i = 0; i < TRIES; i++) await Promise.all(Object.entries(ROUTES).map(async ([route, { q, json, bytes, few }]) => {
    if (few && i > 4) return;
    const d = dice(`${SEED}-${route}-${i}`), [method, path] = route.split(' ');
    const query = q ? queried(q, d) : d.int(4) ? '' : `x=${written(nasty(d))}`;
    let body = json ? JSON.stringify(twist(json, d)) : bytes;
    if (body !== undefined && d.int(4) === 0) body = chew(Buffer.from(body), d);
    if (method === 'GET' && d.int(8) === 0) body = Buffer.from('{');
    const start = Date.now(), what = `${route}?${query.slice(0, 300)} ${String(body ?? '').slice(0, 300)} (${SEED} ${i})`;
    const res = await s.send(method, query ? `${path}?${query}` : path, { body, headers: { 'Content-Type': 'application/json', ...(body && { 'Content-Length': Buffer.byteLength(body) }) } }).catch((e) => assert.fail(`${what} : ${e.message}`));
    if (Date.now() - start > 3000) slow.push(what);
    assert.ok([200, 400, 404, 409, 413, 415, 502].includes(res.status), `${res.status} ${what} ${res.text.slice(0, 200)} ${s.noise.slice(-600)}`);
    if (res.headers['content-type'].includes('json')) assert.equal(typeof res.data, 'object', what);
    if (res.status !== 200) assert.ok(res.data.error && !/\bat \w+|node:|\/src\//.test(res.data.error), `${what} : ${res.text}`);
  }));
  assert.deepEqual(slow, []);
  assert.equal(s.noise, '');
  // Les réglages et les projets regroupés ont pu changer, pas ce qui a été mesuré
  await s.idle();
  const { cost, tokens, calls } = await period();
  assert.deepEqual([cost, tokens, calls], [seen.cost, seen.tokens, seen.calls]);
  // Tout ce que la page demande en s'ouvrant répond encore
  for (const path of ['overview', 'sessions', 'settings', 'coverage', 'conseil', 'cloud', 'groups', 'limits', 'agents', 'raisons', 'status', 'focus']) assert.equal((await s.send('GET', `/api/${path}`)).status, 200, path);
});
