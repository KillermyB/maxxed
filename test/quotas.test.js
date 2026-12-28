// Quotas demandés aux commandes codex et claude : rien sans accord, une fois toutes les demi-heures, et rien d'elles ne s'affiche en cas d'échec.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
process.env.TMT_DATA_DIR = mkdtempSync(join(tmpdir(), 'maxxed-quotas-'));
Object.assign(process.env, { CLAUDE_CODE_OAUTH_TOKEN: 'secret', ANTHROPIC_API_KEY: 'secret', OPENAI_API_KEY: 'secret', CODEX_ACCESS_TOKEN: 'secret' });
const claude = await import('../src/readers/claude-code.js'), codex = await import('../src/readers/codex.js');
const { findCommand, HALF_HOUR, reading } = await import('../src/readers/commande.js');
const { windowsOf: ofCodex } = await import('../src/readers/codex-quota.js');
const { resetOf, windowsOf: ofClaude } = await import('../src/readers/claude-usage.js');
const unix = { skip: process.platform === 'win32' };

test('réponse de Codex : les fenêtres de l’abonnement seulement', () => {
  const week = { usedPercent: 7, windowDurationMins: 10080, resetsAt: 1799022062 }, own = { limitId: 'codex_autre', primary: { usedPercent: 90, windowDurationMins: 300 } };
  assert.deepEqual(ofCodex({ rateLimits: { limitId: 'codex', primary: week, secondary: null } }), [{ minutes: 10080, used: 7, resetsAt: 1799022062000 }]);
  assert.deepEqual(ofCodex({ rateLimits: own, rateLimitsByLimitId: { codex_autre: own, codex: { primary: { ...week, resetsAt: null } } } }), [{ minutes: 10080, used: 7, resetsAt: null }]);
  for (const odd of [null, {}, { rateLimits: own }, { rateLimits: { primary: { usedPercent: '7', windowDurationMins: 300 } } }]) assert.deepEqual(ofCodex(odd), []);
});

test('réponse de « /usage » : session, semaine, et la semaine d’un modèle une fois entamée', () => {
  const now = Date.parse('2026-12-12T23:00:00Z');
  assert.deepEqual(ofClaude(`You are currently using your subscription to power your Claude Code usage

\x1b[1mCurrent session:\x1b[0m 43% used · 3h 14m of 5h · resets Dec 13 at 1:50am (Europe/Warsaw)
Current week (all models): 17.5% used · day 3 of 7 · resets Dec 17 at 9am (Europe/Warsaw)
Current week (Fable): 0% used · resets Dec 17 at 9am (Europe/Warsaw)
Current week (Opus): 4% used

Last 24h · 117 requests · 5 sessions
  75%  Check which models your subagents use`, now), [
    { minutes: 300, used: 43, resetsAt: Date.parse('2026-12-13T00:50:00Z') }, { minutes: 10080, used: 17.5, resetsAt: Date.parse('2026-12-17T08:00:00Z') },
    { minutes: 10080, used: 4, resetsAt: null, model: 'Opus' }]);
  assert.deepEqual(ofClaude('Total cost: $0.0000\nUsage: 0 input, 0 output'), []);
});
test('remise à zéro : fuseau, midi, minuit, passage d’année et changement d’heure', () => {
  const of = (text, now) => new Date(resetOf(`resets ${text}`, Date.parse(now))).toISOString();
  assert.equal(of('Jan 2 at 12am (America/New_York)', '2026-12-31T20:00:00Z'), '2027-01-02T05:00:00.000Z');
  assert.equal(of('Dec 31 at 12:05pm (Asia/Tokyo)', '2027-01-01T01:00:00Z'), '2026-12-31T03:05:00.000Z');
  assert.equal(of('Mar 29 at 9am (Europe/Paris)', '2026-03-28T12:00:00Z'), '2026-03-29T07:00:00.000Z');
  for (const odd of ['', 'resets soon', 'resets Foo 2 at 3pm', 'resets Jan 2 at 3pm (Pas/Un_Fuseau)']) assert.equal(resetOf(odd), null);
});

/** Une fausse commande : elle note ses appels et les jetons qu'elle verrait. */
function fake(name, body) {
  const home = mkdtempSync(join(tmpdir(), 'maxxed-commande-')), bin = join(home, '.local/bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, name), `#!/bin/sh\necho "$* jetons=$CLAUDE_CODE_OAUTH_TOKEN$ANTHROPIC_API_KEY$OPENAI_API_KEY$CODEX_ACCESS_TOKEN" >> "${home}/appels"\nopen https://exemple.invalid && echo ouvert >> "${home}/appels"\n${body}\n`, { mode: 0o755 });
  return { roots: { home, codex: join(home, '.codex'), projects: join(home, 'projets'), claude: join(home, '.claude'), app: null }, calls: () => { try { return readFileSync(join(home, 'appels'), 'utf8').trim().split('\n'); } catch { return []; } } };
}
const line = async (reader, id, a, settings) => (await reader.coverage({ roots: a.roots, settings })).find((i) => i.id === id);
const SERVER = (answer) => `while read -r l; do case "$l" in *initialize\\"*) echo '{"method":"bruit"}'; echo pas du json; echo '{"id":1,"result":{}}';; *rateLimits*) echo '${JSON.stringify(answer)}';; esac; done`;

test('ChatGPT : rien sans accord, puis un relevé toutes les demi-heures, sans jeton ni navigateur', unix, async () => {
  const a = fake('codex', SERVER({ id: 2, result: { rateLimits: { limitId: 'codex', primary: { usedPercent: 3, windowDurationMins: 10080, resetsAt: 1799022062 } } } }));
  const off = await line(codex, 'chatgpt-quota', a, {});
  assert.deepEqual([off.status, off.action.patch], ['uncovered', { quotaChatgpt: true }]);
  assert.match(off.detail, /requête à OpenAI/);
  assert.deepEqual([await codex.limits({ roots: a.roots, settings: {} }), a.calls()], [[], []]);
  const on = { quotaChatgpt: true }, [given, shown] = await Promise.all([codex.limits({ roots: a.roots, settings: on }), line(codex, 'chatgpt-quota', a, on)]);
  assert.deepEqual(given.map(({ at, ...l }) => l), [{ provider: 'openai', minutes: 10080, used: 3, resetsAt: 1799022062000 }]);
  assert.deepEqual([shown.status, shown.action.patch], ['measured', { quotaChatgpt: false }]);
  await codex.limits({ roots: a.roots, settings: on });
  assert.deepEqual(a.calls(), ['app-server jetons=']);
  assert.deepEqual(await codex.limits({ roots: a.roots, settings: {} }), []);
});
test('ChatGPT : un relevé récent des journaux évite la question', unix, async () => {
  const a = fake('codex', SERVER({ id: 2, result: {} })), dir = join(a.roots.codex, 'sessions/2026/12/28');
  mkdirSync(dir, { recursive: true });
  const row = { timestamp: new Date(Date.now() - 60_000).toISOString(), type: 'event_msg', payload: { type: 'token_count', rate_limits: { limit_id: 'codex', primary: { used_percent: 12, window_minutes: 300, resets_at: 1799022062 } } } };
  writeFileSync(join(dir, 'rollout-2026-12-28T04-00-00-0190aaaa-0000-7000-8000-000000000001.jsonl'), `${JSON.stringify(row)}\n`);
  assert.deepEqual((await codex.limits({ roots: a.roots, settings: { quotaChatgpt: true } })).map((l) => l.used), [12]);
  assert.deepEqual(a.calls(), []);
  await codex.limits({ roots: a.roots, settings: {} });
});
test('ChatGPT : refus ou commande en échec, rien d’elle ne s’affiche', unix, async () => {
  for (const [body, said] of [[SERVER({ id: 2, error: { message: 'camille@exemple.invalid' } }), /connecté à ton compte ChatGPT/], ['echo camille@exemple.invalid; exit 3', /n’a pas répondu/]]) {
    const it = await line(codex, 'chatgpt-quota', fake('codex', body), { quotaChatgpt: true });
    assert.equal(it.status, 'uncovered'); assert.match(it.detail, said); assert.ok(!it.detail.includes('camille'));
    await codex.limits({ roots: {}, settings: {} });
  }
});

const CLAUDE = (version, signed, usage) => `case "$1" in --version) echo "${version} (Claude Code)";; auth) echo '{"loggedIn":${signed}}'; ${signed ? '' : 'exit 1'};; *) echo "${usage}";; esac`;
test('Claude : la connexion est vérifiée avant de demander l’usage', unix, async () => {
  const on = { quotaClaude: true }, a = fake('claude', CLAUDE('2.1.304', true, 'Current week (all models): 8% used · resets Jan 3 at 9am (Europe/Zurich)'));
  assert.deepEqual([(await line(claude, 'claude-quota', a, {})).action.patch, a.calls()], [{ quotaClaude: true }, []]);
  assert.deepEqual((await claude.limits({ roots: a.roots, settings: on })).map((l) => [l.provider, l.minutes, l.used]), [['anthropic', 10080, 8]]);
  assert.deepEqual(a.calls(), ['--version jetons=', 'auth status jetons=', '--print --no-session-persistence --strict-mcp-config --settings reglages.json /usage jetons=']);
  await claude.limits({ roots: a.roots, settings: {} });
  for (const [body, said, calls] of [[CLAUDE('2.1.200', true, ''), /trop ancien/, 1], [CLAUDE('2.1.304', false, ''), /pas connectée/, 2], [CLAUDE('2.1.304', true, 'camille@exemple.invalid'), /aucun quota/, 3]]) {
    const b = fake('claude', body), it = await line(claude, 'claude-quota', b, on);
    assert.match(it.detail, said); assert.ok(!it.detail.includes('camille')); assert.equal(b.calls().length, calls);
    await claude.limits({ roots: b.roots, settings: {} });
  }
});

test('un relevé échoué garde le précédent et n’insiste pas', async () => {
  let n = 0;
  const q = reading(async () => (n++ ? { error: 'panne' } : { windows: [{ minutes: 300, used: 5, resetsAt: null }] })), t = Date.now();
  await q.read('x', { now: t });
  assert.equal((await q.read('x', { now: t + HALF_HOUR - 1 })).error, null);
  const late = await q.read('x', { now: t + HALF_HOUR });
  assert.deepEqual([late.error, late.windows.length, n], ['panne', 1, 2]);
  await q.read('x', { now: t + HALF_HOUR + 60_000 });
  assert.equal(n, 2);
});
test('commande absente du PATH de l’app : nvm, la version la plus récente ; npm sous Windows', unix, () => {
  const home = mkdtempSync(join(tmpdir(), 'maxxed-nvm-')), put = (p) => { mkdirSync(join(home, p, '..'), { recursive: true }); writeFileSync(join(home, p), '', { mode: 0o755 }); return join(home, p); };
  put('.nvm/versions/node/v9.9.0/bin/outil'); const newer = put('.nvm/versions/node/v22.1.0/bin/outil');
  assert.equal(findCommand('outil', { home, path: '' }), newer);
  const js = put('AppData/Roaming/npm/node_modules/@essai/outil/bin/outil.js');
  assert.equal(findCommand('outil', { home, path: '', npm: '@essai/outil/bin/outil.js', windows: true }), js);
  assert.equal(findCommand('rien', { home, path: '' }), null);
});
