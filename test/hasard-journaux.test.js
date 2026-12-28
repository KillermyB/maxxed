// Des journaux tirés au hasard, lus d'un coup, puis lus pendant qu'ils s'écrivent : coupés n'importe où, au milieu d'une ligne ou d'un accent, avec des lignes abîmées.
// Les deux lectures doivent donner les mêmes appels. Plus de tirages : TMT_TIRAGES=500 node --test test/hasard-journaux.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import * as claude from '../src/readers/claude-code.js';
import * as codex from '../src/readers/codex.js';
import * as gemini from '../src/readers/gemini-cli.js';
import { openStore } from '../src/store.js';
import { dice } from './aide.js';

const RUNS = Number(process.env.TMT_TIRAGES) || 25, T0 = Date.parse('2026-10-01T10:00:00Z'), HOME = '/tmp/tmt-faux-home';
const price = () => ({ cost: 1, parts: { input: 1, cacheRead: 0, cacheWrite: 0, output: 0, other: 0 }, noCacheCost: 1, priced: true, approx: false });
const iso = (ms) => new Date(T0 + ms).toISOString();
const uuid = (ms, n) => { const h = ms.toString(16).padStart(12, '0'); return `${h.slice(0, 8)}-${h.slice(8)}-7000-8000-${String(n).padStart(12, '0')}`; };
/** Ce qu'un journal peut contenir d'inutile ou d'abîmé. */
const noise = (d) => d.pick(['', '{"type":"assistant","message":', '{}', 'null', '[]', '"é"', `{"type":"user","message":{"content":"${'é😀'.repeat(d.int(0, 400))}"}}`, '\u0000\u0000', '{"type":"assistant","message":{"usage":null}}', '{"type":"event_msg","payload":null}']);

const WORLDS = {
  claude(d) {
    const files = {}, sid = 's1';
    const write = (name, sub) => {
      const lines = [], logged = {};
      let at = 0;
      for (let i = d.int(1, 14); i > 0; i--) {
        at += d.int(1, 9e5);
        const id = `msg_${name}_${i}`, model = d.pick(['claude-a', 'claude-b']), usage = { input_tokens: d.int(0, 50), cache_read_input_tokens: d.int(0, 9000), cache_creation_input_tokens: 0, output_tokens: 0 };
        let out = d.int(1, 50);
        // Une réponse s'écrit en plusieurs lignes, sa sortie grandit.
        for (let k = d.int(1, 3); k > 0; k--) { out += d.int(0, 90); lines.push(JSON.stringify({ type: 'assistant', timestamp: iso(at), sessionId: sid, cwd: `${HOME}/Documents/Été`, entrypoint: 'cli', message: { id, model, content: [{ type: 'text', text: 'é'.repeat(d.int(0, 300)) }], usage: { ...usage, output_tokens: out } } })); if (d.chance(0.2)) lines.push(noise(d)); }
        const sum = logged[model] ??= [0, 0, 0]; sum[0] += usage.input_tokens; sum[1] += usage.cache_read_input_tokens; sum[2] += out;
        if (!sub && d.chance(0.2)) { const extra = d.int(0, 40); lines.push(JSON.stringify({ type: 'cost-state', sessionId: sid, startTime: T0, modelUsage: Object.fromEntries(Object.entries(logged).map(([m, v]) => [m, { inputTokens: v[0] + extra, cacheReadInputTokens: v[1], cacheCreationInputTokens: 0, outputTokens: v[2] }])) })); }
      }
      return lines;
    };
    files[`projects/p/${sid}.jsonl`] = write('m', false);
    return files;
  },
  codex(d) {
    const files = {};
    for (let s = d.int(1, 2); s > 0; s--) {
      const sid = uuid(T0 + s * 6e4, s), lines = [], records = d.chance(0.4);
      let total = [0, 0, 0, 0, 0], at = 2000;
      const add = (type, payload) => lines.push(JSON.stringify({ timestamp: iso(s * 6e4 + at), ordinal: lines.length, type, payload }));
      add('session_meta', { id: sid, session_id: sid, timestamp: iso(s * 6e4), cwd: '/x/Été', originator: 'codex-tui', source: 'cli' });
      add('turn_context', { turn_id: uuid(T0 + s * 6e4 + at, 9), model: 'gpt-a' });
      for (let i = d.int(1, 14); i > 0; i--) {
        at += d.int(1, 9e5);
        if (d.chance(0.2)) add('turn_context', { turn_id: uuid(T0 + s * 6e4 + at, 9), model: d.pick(['gpt-a', 'gpt-b']) });
        if (d.chance(0.2)) lines.push(noise(d));
        if (d.chance(0.3)) add('response_item', { type: 'message', content: 'é😀'.repeat(d.int(0, 700)) });
        const input = d.int(1, 9000), v = [input, d.int(0, input), 0, d.int(1, 400), 0], last = { input_tokens: v[0], cached_input_tokens: v[1], cache_write_input_tokens: 0, output_tokens: v[3], reasoning_output_tokens: 0 };
        total = total.map((x, k) => x + v[k]);
        if (records) add('token_usage_record', { response_id: `r-${s}-${i}`, usage: last });
        for (let k = d.int(1, 2); k > 0; k--) add('event_msg', { type: 'token_count', info: { total_token_usage: { input_tokens: total[0], cached_input_tokens: total[1], cache_write_input_tokens: 0, output_tokens: total[3], reasoning_output_tokens: 0 }, last_token_usage: last } });
      }
      files[`.codex/sessions/2026/10/01/rollout-2026-10-01T10-00-00-${sid}.jsonl`] = lines;
    }
    return files;
  },
  gemini(d) {
    const lines = [JSON.stringify({ sessionId: 'g1', projectHash: 'x' })];
    let at = 0;
    for (let i = d.int(1, 14); i > 0; i--) {
      at += d.int(1, 9e5);
      const m = { id: `g${i}`, type: 'gemini', timestamp: iso(at), model: 'gemini-a', content: 'é'.repeat(d.int(0, 200)), tokens: { input: d.int(1, 900), cached: d.int(0, 900), output: d.int(1, 90), thoughts: d.int(0, 9), tool: 0 } };
      for (let k = d.int(1, 2); k > 0; k--) lines.push(JSON.stringify(m));
      if (d.chance(0.2)) lines.push(noise(d));
    }
    return { '.gemini/tmp/projet/chats/session-1.jsonl': lines };
  },
};
const READ = {
  claude: (dir, files) => claude.scan({ files, roots: { projects: join(dir, 'projects'), app: join(dir, 'app'), home: HOME } }),
  codex: (dir, files) => codex.scan({ files, roots: { codex: join(dir, '.codex'), home: HOME } }),
  gemini: (dir, files) => gemini.scan({ files, roots: { gemini: join(dir, '.gemini'), home: HOME } }),
};

const seen = (store) => store.db.prepare('SELECT id, ts, source, provider, model, project, sessionId, kind, input, cacheRead, cacheWrite5m, cacheWrite1h, output, reasoning FROM events ORDER BY id').all().map((r) => ({ ...r }));
for (const [name, make] of Object.entries(WORLDS)) test(`${name} : un journal lu pendant qu’il s’écrit donne les mêmes appels que lu d’un coup`, async () => {
  for (let run = 0; run < RUNS; run++) {
    const d = dice(70_000 + run), world = make(d), dir = mkdtempSync(join(tmpdir(), 'tmt-hasard-')), once = openStore(':memory:'), often = openStore(':memory:');
    const pass = async (store) => { for await (const b of READ[name](dir, store.files(name))) store.commit(name, b, price); };
    try {
      const data = Object.entries(world).map(([rel, lines]) => [join(dir, rel), Buffer.from(lines.map((l) => l + '\n').join(''))]);
      for (const [p] of data) { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, ''); }
      const at = data.map(() => 0);
      while (data.some(([, b], i) => at[i] < b.length)) {
        data.forEach(([p, b], i) => { if (d.chance(0.25)) return; const n = d.chance(0.5) ? d.int(1, 60) : d.int(1, 6000); appendFileSync(p, b.subarray(at[i], at[i] + n)); at[i] = Math.min(b.length, at[i] + n); });
        await pass(often);
      }
      await pass(often); await pass(once);
      assert.ok(seen(once).length, `rien de lu, tirage ${run + 1}`);
      assert.deepEqual(seen(often), seen(once), `tirage ${run + 1}`);
      await pass(often);
      assert.deepEqual(seen(often), seen(once), `relu sans changement, tirage ${run + 1}`);
    } finally { once.close(); often.close(); rmSync(dir, { recursive: true, force: true }); }
  }
});
