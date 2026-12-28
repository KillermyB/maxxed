import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { coverage, detect, hiddenUsage, history, limits, planSignal, projectOf, scan } from '../src/readers/claude-code.js';
import { importFile } from '../src/readers/claude-export.js';
import { resolveModel } from '../src/pricing.js';
import { openStore } from '../src/store.js';
import { reopen, shut, WINDOWS } from './aide.js';

const HOME = '/tmp/tmt-faux-home';
const T0 = Date.parse('2026-12-01T10:00:00Z');
const at = (min) => new Date(T0 + min * 60000).toISOString();

const reply = (id, min, { out = 10, cwd = `${HOME}/Documents/Alpha`, sid = 's1', model = 'claude-test-1', ...o } = {}) => ({
  type: 'assistant', timestamp: at(min), sessionId: sid, cwd, requestId: `req_${id}`, entrypoint: 'claude-desktop', ...o,
  message: { id, model, usage: {
    input_tokens: 2, cache_read_input_tokens: 100, cache_creation_input_tokens: 30, output_tokens: out,
    cache_creation: { ephemeral_5m_input_tokens: 10, ephemeral_1h_input_tokens: 20 },
    output_tokens_details: { thinking_tokens: 4 }, server_tool_use: { web_search_requests: 1 }, speed: 'standard',
  } },
});
const cost = (modelUsage) => ({ type: 'cost-state', sessionId: 's1', startTime: T0, modelUsage });
const usage = (i, r, w5, w1, o) => ({ inputTokens: i, cacheReadInputTokens: r, cacheCreationInputTokens: w5 + w1,
  cacheCreationEphemeral5mInputTokens: w5, cacheCreationEphemeral1hInputTokens: w1, outputTokens: o });
const lines = (...l) => l.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)) + '\n').join('');

function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), 'tmt-claude-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const projects = join(dir, 'projects'), app = join(dir, 'app');
  const files = new Map();
  const put = (base, name, data) => {
    const p = join(base, name);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, data);
    return p;
  };
  return {
    app, projects, files, roots: { projects, app, home: HOME },
    journal: (name, data) => put(projects, name, data),
    appFile: (name, data) => put(app, name, Buffer.isBuffer(data) ? data : JSON.stringify(data)),
    async run(onSkip) {
      const batches = [];
      for await (const b of scan({ files, roots: this.roots, onSkip })) {
        batches.push(b);
        files.set(b.file.path, JSON.parse(JSON.stringify(b.file)));
      }
      return { batches, events: batches.flatMap((b) => b.events) };
    },
  };
}

test('une réponse répétée sur plusieurs lignes compte une fois, avec sa plus grande sortie', async (t) => {
  const s = sandbox(t);
  s.journal('p/s1.jsonl', lines(reply('m1', 0, { out: 5 }), reply('m1', 1, { out: 50 }), reply('m1', 2, { out: 50 }), '{cassé',
    reply('m2', 3, { model: '<synthetic>' })));
  const { events } = await s.run();
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], {
    source: 'claude-code', provider: 'anthropic', quality: 'measured', id: 'cc:m1', ts: T0, surface: 'Claude Desktop',
    model: 'claude-test-1', sessionId: 's1', kind: 'main', speed: 'standard', input: 2, cacheRead: 100, cacheWrite5m: 10,
    cacheWrite1h: 20, output: 50, reasoning: 4, webSearches: 1, project: 'Alpha', projectPath: `${HOME}/Documents/Alpha`,
    sessionTitle: null,
  });
});

test('lecture incrémentale : rien si inchangé, ligne incomplète laissée, réécriture détectée', async (t) => {
  const s = sandbox(t);
  const partial = JSON.stringify(reply('m2', 1));
  const p = s.journal('p/s1.jsonl', lines(reply('m1', 0)) + partial.slice(0, 40));
  assert.deepEqual((await s.run()).events.map((e) => e.id), ['cc:m1']);
  assert.equal((await s.run()).batches.length, 0);
  appendFileSync(p, partial.slice(40) + '\n');
  const next = await s.run();
  assert.deepEqual(next.events.map((e) => e.id), ['cc:m2']);
  assert.equal(next.batches[0].reset, false);
  writeFileSync(p, lines(reply('autre', 0), reply('m1', 1), reply('m3', 2)));
  const again = await s.run();
  assert.equal(again.batches[0].reset, true);
  assert.deepEqual(again.events.map((e) => e.id), ['cc:autre', 'cc:m1', 'cc:m3']);
});

test('une session ouverte dans un dossier fourre-tout prend le projet où elle travaille ensuite', async (t) => {
  const s = sandbox(t);
  const p = s.journal('p/s1.jsonl', lines(reply('m1', 0, { cwd: `${HOME}/Documents` })));
  assert.equal((await s.run()).events[0].project, 'Documents');
  appendFileSync(p, lines(reply('m2', 1), reply('m3', 2, { cwd: `${HOME}/Documents` })));
  const { batches } = await s.run();
  assert.equal(batches[0].reset, true);
  assert.deepEqual(batches[0].events.map((e) => e.project), ['Alpha', 'Alpha', 'Alpha']);
});

test('noms de projet : worktrees, sous-dossiers, brouillons', () => {
  const name = (p) => projectOf(p, HOME).name;
  assert.equal(name(`${HOME}/Documents/ChatGPT/Beta/.claude/worktrees/essai-1a2b/src`), 'Beta');
  assert.equal(name(`${HOME}/Documents/Gamma/src/lib`), 'Gamma');
  const scratch = `${HOME}/Library/Application Support/Claude/scratch-workspaces/a/b/scratch-2026-01-02-abc123`;
  assert.equal(name(scratch), 'Brouillon du 2026-01-02');
  assert.equal(name(`${scratch}/mon-app/src`), 'mon-app');
});

test('cost-state : seuls les tokens absents des journaux (sous-agents compris) sont ajoutés', async (t) => {
  const s = sandbox(t);
  s.appFile('claude-code-sessions/o/u/local_1.json', { cliSessionId: 's1', title: 'Mon titre' });
  s.journal('p/s1/subagents/agent-a.jsonl', lines(reply('a1', 1, { isSidechain: true, agentId: 'a' })));
  const p = s.journal('p/s1.jsonl', lines(reply('m1', 0), reply('m2', 2),
    cost({ 'claude-test-1[1m]': usage(6, 300, 30, 60, 30), 'claude-petit': usage(500, 0, 0, 0, 7) })));
  const one = await s.run();
  assert.equal(one.events.find((e) => e.id === 'cc:a1').kind, 'subagent');
  const hidden = (r) => r.events.filter((e) => e.id.startsWith('cc-hidden:'));
  assert.deepEqual(hidden(one).map((e) => [e.model, e.input, e.output, e.sessionTitle]), [['claude-petit', 500, 7, 'Mon titre']]);
  assert.equal((await s.run()).batches.length, 0);
  // compteur suivant : 1000 tokens relus par une compaction
  appendFileSync(p, lines(reply('m3', 5), cost({ 'claude-test-1': usage(8, 1400, 40, 80, 90), 'claude-petit': usage(500, 0, 0, 0, 7) })));
  const two = hidden(await s.run()).filter((e) => e.id.endsWith(':1'));
  assert.deepEqual(two.map((e) => [e.model, e.input, e.cacheRead, e.output]), [['claude-test-1', 0, 1000, 50]]);
});

test('cost-state sans détail 5 min/1 h ou remis à zéro', () => {
  const v = (...x) => [...x, 0, 0];
  const cs = (ts, u, g) => ({ ts, u: { m: u }, g: { m: g } });
  assert.deepEqual(hiddenUsage({ cs: [cs(1, v(2, 0, 100, 0, 5), v(2, 0, 0, 100, 5))] }, []), []);
  const r = hiddenUsage({ cs: [cs(1, v(10, 0, 0, 0, 10), v(10, 0, 0, 0, 10)), cs(2, v(5, 0, 0, 0, 4), v(12, 0, 0, 0, 13))] }, []);
  assert.deepEqual(r.map((x) => x.v), [v(3, 0, 0, 0, 1)]);
});

test('signal du quota : hausses sans appel local, remises à zéro comprises', () => {
  const s = (t, sd, org = 'o') => ({ t, org, u: { sd } });
  const r = planSignal([s(0, 10), s(10, 30), s(20, 40), s(30, 5), s(40, 5)], [15]);
  assert.equal(r.rise, 35);
  assert.equal(r.outside, 25);
});

test('couverture : le cloud reste non couvert, avec les sessions distantes repérées', async (t) => {
  const s = sandbox(t);
  s.journal('p/s1.jsonl', lines(reply('m1', 0)));
  s.appFile('claude-code-sessions/o/u/local_1.json', { cliSessionId: 's1', bridgeSessionIds: ['cse_AAA'] });
  s.appFile('local-agent-mode-sessions/o/u/remote-session-spaces.json', { entries: [{ sessionId: 'session_AAA' }, { sessionId: 'session_BBB' }] });
  s.appFile('plan-usage-history.json', { samples: [{ t: T0 + 6e4, org: 'o', u: { sd: 0 } }, { t: T0 + 9e6, org: 'o', u: { sd: 40 } }] });
  const items = Object.fromEntries((await coverage({ roots: s.roots })).map((i) => [i.id, i]));
  assert.equal(items['claude-code-local'].status, 'measured');
  assert.equal(items['claude-code-subagents'].status, 'uncovered');
  assert.equal(items['claude-code-cloud'].status, 'uncovered');
  assert.match(items['claude-code-cloud'].detail, /1 sessions? distantes?/);
  assert.match(items['claude-code-cloud'].detail, /100 %/);
  assert.equal(items['claude-ai'].status, 'uncovered');
});

test('export claude.ai : estimation avec historique renvoyé, variantes tolérées', async (t) => {
  const s = sandbox(t);
  const conv = [{ uuid: 'c1', name: 'Essai', created_at: at(0), chat_messages: [
    { uuid: 'u1', sender: 'human', text: 'x'.repeat(35), attachments: [{ extracted_content: 'y'.repeat(70) }] },
    { uuid: 'r1', sender: 'assistant', created_at: at(1), text: 'ignoré', content: [
      { type: 'thinking', thinking: 'p'.repeat(7) }, { type: 'text', text: 'r'.repeat(35) },
      { type: 'tool_result', content: [{ type: 'text', text: 'z'.repeat(14) }] }] },
    { uuid: 'u2', sender: 'human', content: [{ type: 'text', text: 'x'.repeat(7) }] },
    { uuid: 'r2', sender: 'assistant', text: 'r'.repeat(7) },
  ] }, { uuid: 'vide', chat_messages: [] }, { uuid: 'autre' }];
  const events = await Array.fromAsync(importFile(s.journal('conversations.json', JSON.stringify(conv))));
  assert.deepEqual(events.map((e) => [e.id, e.input, e.output, e.reasoning, e.quality]), [
    ['claude-ai:c1:r1', 34, 12, 2, 'estimated'],
    ['claude-ai:c1:r2', 48, 2, 0, 'estimated'],
  ]);
  await assert.rejects(Array.fromAsync(importFile(s.journal('x.json', '[{"mapping":{}}]'))), /claude\.ai/);
});

test('quota : le dernier relevé compte, et seulement les fenêtres présentes', async (t) => {
  const s = sandbox(t);
  s.appFile('plan-usage-history.json', { samples: [{ t: T0 + 9e6, org: 'a', u: { sd: 40, xu: 100 } }, { t: T0, org: 'b', u: { fh: 3, sd: 90 } }] });
  assert.deepEqual(await limits({ roots: s.roots }), [{ provider: 'anthropic', minutes: 10080, used: 40, resetsAt: null, at: T0 + 9e6 }]);
});

test('quota : l’historique rend les relevés du dernier compte, sans les anciens', async (t) => {
  const s = sandbox(t);
  assert.deepEqual(await history({ roots: s.roots }), []);
  s.appFile('plan-usage-history.json', { samples: [{ t: T0, org: 'a', u: { sd: 10 } }, { t: T0 + 6e6, org: 'b', u: { sd: 90 } }, { t: T0 + 9e6, org: 'a', u: { fh: 12, sd: 40 } }] });
  const row = (minutes, used, at) => ({ provider: 'anthropic', minutes, used, resetsAt: null, at });
  assert.deepEqual(await history({ roots: s.roots }), [row(10080, 10, T0), row(300, 12, T0 + 9e6), row(10080, 40, T0 + 9e6)]);
  assert.equal((await history({ roots: s.roots, since: T0 + 9e6 })).length, 2);
});

test('quota : la réponse gardée par l’app Claude donne le chiffre et la remise à zéro', { skip: WINDOWS && 'le cache de l’app est rangé autrement' }, async (t) => {
  const s = sandbox(t), soon = Date.now() - 3e5, reset = new Date(soon + 36e5 * 24);
  const entry = (name, url, body, at) => {
    const key = Buffer.from(url), head = Buffer.alloc(24);
    head.writeBigUInt64LE(0xfcfb6d1ba7725c30n); head.writeUInt32LE(key.length, 12);
    s.appFile(`Cache/Cache_Data/${name}_0`, Buffer.concat([head, key, zstdCompressSync(JSON.stringify(body)), Buffer.from(`fin\0date:${new Date(at).toUTCString()}\0server:x\0`)]));
  };
  const week = (percent) => ({ kind: 'weekly_all', percent, resets_at: reset.toISOString() }), base = '1/0/https://claude.ai/api/organizations/a/usage';
  entry('0a', `${base}?skip_spend=1`, { limits: [week(33)] }, soon - 6e5);
  entry('0b', `${base}?via=plan`, { five_hour: { utilization: 12, resets_at: null }, limits: [week(34), { kind: 'weekly_scoped', percent: 0, scope: { model: { display_name: 'Un' } } }, { kind: 'weekly_scoped', percent: 9, resets_at: reset.toISOString(), scope: { model: { display_name: 'Deux' } } }] }, soon);
  entry('0c', 'https://claude.ai/api/organizations/a/usage/autre', { limits: [week(99)] }, Date.now());
  entry('0d', 'https://exemple.test/api/organizations/a/usage', { limits: [week(99)] }, Date.now());
  s.appFile('Cache/Cache_Data/0e_0', 'illisible');
  s.appFile('plan-usage-history.json', { samples: [{ t: soon - 36e5, org: 'a', u: { sd: 25 } }] });
  const at = Math.floor(soon / 1000) * 1000, row = { provider: 'anthropic', minutes: 10080, resetsAt: +reset, at };
  assert.deepEqual(await limits({ roots: s.roots }), [{ ...row, used: 34 }, { ...row, used: 9, model: 'Deux' }, { ...row, minutes: 300, used: 12, resetsAt: null }]);
  // Un historique plus récent reprend la main, avec la remise à zéro déjà connue.
  s.appFile('plan-usage-history.json', { samples: [{ t: soon + 2e5, org: 'a', u: { sd: 36 } }] });
  assert.deepEqual(await limits({ roots: s.roots }), [{ ...row, used: 36, at: soon + 2e5 }]);
});

test('Mac sans app Claude ni journal : rien trouvé, aucun quota, aucune erreur', async (t) => {
  const s = sandbox(t);
  assert.deepEqual(await limits({ roots: s.roots }), []);
  assert.deepEqual(await detect({ roots: s.roots }), { found: false, sessions: 0, lastUsed: null });
  assert.deepEqual((await s.run()).batches, []);
  s.appFile('plan-usage-history.json', { samples: [] });
  assert.deepEqual(await limits({ roots: s.roots }), []);
});

test('detect : une session par journal, sous-agents à part', async (t) => {
  const s = sandbox(t);
  s.journal('p/s1.jsonl', lines(reply('a', 0)));
  s.journal('p/s1/subagents/agent-1.jsonl', lines(reply('b', 1)));
  const d = await detect({ roots: s.roots });
  assert.deepEqual([d.found, d.sessions, d.lastUsed > 0], [true, 1, true]);
});

// Le vrai magasin : c'est lui qui dédoublonne et qui efface les events d'un journal relu de zéro
function magasin() {
  const store = openStore(':memory:');
  const price = () => ({ cost: 0, parts: {}, noCacheCost: 0, priced: true });
  return {
    rows: () => store.db.prepare('SELECT id, input, output, file FROM events ORDER BY id').all().map((r) => ({ ...r })),
    commit: (b) => store.commit('claude-code', b, price),
    async pass(s) { (await s.run()).batches.forEach(this.commit); return this.rows(); },
  };
}
const detail = async (s, o) => (await coverage({ roots: s.roots, ...o }))[0].detail;

test('un dossier illisible n’enlève que ses propres journaux, et la couverture le dit', async (t) => {
  const s = sandbox(t), m = magasin();
  s.journal('a/s1.jsonl', lines(reply('m1', 0)));
  const p = s.journal('b/s2.jsonl', lines(reply('m2', 0, { sid: 's2' })));
  await m.pass(s);
  shut(dirname(p));
  s.journal('c/s3.jsonl', lines(reply('m3', 0, { sid: 's3' })));
  assert.deepEqual((await m.pass(s)).map((r) => r.id), ['cc:m1', 'cc:m2', 'cc:m3']); // m2, déjà lu, reste
  assert.equal((await detect({ roots: s.roots })).sessions, 2);
  const text = await detail(s);
  reopen(dirname(p));
  assert.match(text, /^2 sessions lues .* Il manque 1 dossier illisible\.$/);
});

test('un journal anormal ou fermé n’arrête pas les suivants', async (t) => {
  const s = sandbox(t);
  s.journal('p/a.jsonl', lines(reply('m1', 0, { cwd: { x: 1 }, entrypoint: 3, sid: 'a' })));
  s.journal('p/b.jsonl', lines(reply('m2', 0, { sid: 'b' }), { type: 'cost-state', sessionId: 'b', modelUsage: { 'claude-test-1': null } }));
  const p = s.journal('p/c.jsonl', lines(reply('m3', 0, { sid: 'c' })));
  s.journal('p/d.jsonl', lines(reply('m4', 0, { sid: 'd' })));
  shut(p);
  let skipped = 0;
  const { events } = await s.run(() => { skipped++; });
  assert.deepEqual([events.map((e) => e.id), events[0].project, skipped], [['cc:m1', 'cc:m2', 'cc:m4'], 'Sans projet', 1]);
  assert.match(await detail(s, { skipped }), / Il manque 1 journal illisible\.$/);
  reopen(p);
  assert.deepEqual((await s.run()).events.map((e) => e.id), ['cc:m3']); // réessayé
});

test('appels payés ailleurs : hors de l’abonnement, sur preuve seulement', async (t) => {
  const s = sandbox(t);
  const route = (provider, credential) => ({ type: 'api-request-route', sessionId: 's1', provider, credential });
  s.journal('p/s1.jsonl', lines(reply('m0', 0), route('anthropic', 'login'), reply('m1', 1), route('bedrock', 'login'), reply('m2', 2), route('anthropic', 'api-key'), reply('m3', 3),
    cost({ 'claude-test-1': usage(6, 300, 30, 60, 30), 'claude-petit': usage(500, 0, 0, 0, 7) })));
  s.journal('p/s1/subagents/agent-a.jsonl', lines(reply('a1', 1, { isSidechain: true })));
  s.journal('p/s2.jsonl', lines(reply('msg_bdrk_1', 0, { sid: 's2' }), reply('msg_vrtx_1', 1, { sid: 's2' }), reply('m4', 2, { sid: 's2', model: 'autre-marque-5' }),
    reply('m5', 3, { sid: 's2', model: 'us.anthropic.claude-essai-4-5-20250929-v1:0' }), reply('m6', 4, { sid: 's2' }), route('anthropic', 'jeton-inconnu'), reply('m7', 5, { sid: 's2' })));
  const { events } = await s.run();
  const by = Object.fromEntries(events.map((e) => [e.id, e.provider]));
  assert.deepEqual(by, { 'cc:m0': 'anthropic', 'cc:m1': 'anthropic', 'cc:m2': 'autre', 'cc:m3': 'autre', 'cc:a1': 'autre', 'cc-hidden:s1:claude-petit:0': 'autre',
    'cc:msg_bdrk_1': 'autre', 'cc:msg_vrtx_1': 'autre', 'cc:m4': 'autre', 'cc:m5': 'autre', 'cc:m6': 'anthropic', 'cc:m7': 'anthropic' });
  assert.equal(events.find((e) => e.id === 'cc:m5').model, 'claude-essai-4-5-20250929');
});

test('journal copié sous un autre nom : les appels annexes comptent une fois, même dans une base d’avant', async (t) => {
  const s = sandbox(t), m = magasin();
  s.journal('p/s1/subagents/agent-a.jsonl', lines(reply('a1', 1, { isSidechain: true })));
  const p = s.journal('p/s1.jsonl', lines(reply('m1', 0), cost({ 'claude-petit': usage(500, 0, 0, 0, 7) })));
  cpSync(p, p.replace('s1.jsonl', 's1 2.jsonl'));
  const gone = s.journal('p/s9.jsonl', lines(reply('m9', 0, { sid: 's9' })));
  const right = await m.pass(s);
  assert.deepEqual(right.map((r) => r.id), ['cc-hidden:s1:claude-petit:0', 'cc:a1', 'cc:m1', 'cc:m9']);
  // Base d'avant : la copie y a son propre identifiant, tiré du nom du fichier, et un journal a été effacé depuis
  const copy = p.replace('s1.jsonl', 's1 2.jsonl'), was = s.files.get(copy);
  m.commit({ file: was, reset: false, events: [{ id: 'cc-hidden:s1 2:claude-petit:0', ts: T0, source: 'claude-code', provider: 'anthropic', output: 7 }] });
  assert.equal(m.rows().length, 5);
  for (const f of s.files.values()) delete f.carry.v;
  rmSync(gone);
  for (const [path, carry] of [['p/vieux.jsonl', { sid: 'vieux' }], ['p/s1/subagents/agent-vieux.jsonl', { sid: 's1', sub: true }]]) s.files.set(join(s.projects, path), { path: join(s.projects, path), size: 1, mtimeMs: 1, offset: 1, carry }); // d'un format plus ancien encore
  assert.deepEqual(await m.pass(s), right);
  assert.equal((await s.run()).batches.length, 0);
});

test('sous-agent lu après coup : ses tokens quittent l’écart, sans compter deux fois', async (t) => {
  const s = sandbox(t), m = magasin();
  s.journal('p/s1.jsonl', lines(reply('m1', 0), reply('m2', 5), cost({ 'claude-test-1': usage(6, 300, 30, 60, 30) })));
  const p = s.journal('p/s1/subagents/agent-a.jsonl', lines(reply('a1', 1, { isSidechain: true })));
  shut(p);
  const sum = (rows) => rows.reduce((k, r) => k + r.output, 0);
  assert.equal(sum(await m.pass(s)), 30);
  reopen(p);
  const rows = await m.pass(s);
  assert.deepEqual([rows.map((r) => r.id), sum(rows)], [['cc:a1', 'cc:m1', 'cc:m2'], 30]);
  // Puis effacé : l'écart ne le reprend pas
  rmSync(p);
  appendFileSync(join(s.projects, 'p/s1.jsonl'), lines(reply('m3', 6), cost({ 'claude-test-1': usage(8, 400, 40, 80, 40) })));
  assert.equal(sum(await m.pass(s)), 40);
});

test('dossier de réglages lié à un autre : chaque session une seule fois', async (t) => {
  const s = sandbox(t);
  s.journal('p/s1.jsonl', lines(reply('m1', 0)));
  const link = join(dirname(s.projects), 'lien');
  symlinkSync(s.projects, link);
  s.roots.projects = [s.projects, link];
  assert.equal((await detect({ roots: s.roots })).sessions, 1);
  assert.equal((await s.run()).batches.length, 1);
});

test('les modèles de 2025 ont un tarif', () => {
  const pricing = JSON.parse(readFileSync(new URL('../data/pricing.json', import.meta.url), 'utf8'));
  for (const m of ['claude-3-7-sonnet-20250219', 'claude-3-5-haiku-20241022', 'claude-3-5-sonnet-20241022']) assert.ok(resolveModel(pricing, m), m);
});
