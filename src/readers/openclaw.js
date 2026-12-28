// Lecteur d'OpenClaw : une base SQLite par agent, journaux .jsonl des versions d'avant. Voir docs/COUVERTURE-AUTRES.md.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { projectOf } from './claude-code.js';
import { firstText, folders, listFiles, num } from './commun.js';
import { lecteur } from './lecteur.js';

const OLD = ['sessions', 'session-sqlite-import-archive'];

/** Fils Codex déjà lus par le lecteur de Codex : OpenClaw peut le piloter, et recopie alors ses réponses. */
function alreadyRead(r, thread) {
  if (!r.threads) try { r.threads = readdirSync(join(process.env.CODEX_HOME || join(r.home, '.codex'), 'sessions'), { recursive: true }).join(' '); } catch { r.threads = ' '; }
  return r.threads.includes(thread);
}

function call(d, r, { sid, at, model, provider, title }, push) {
  const m = d.message, u = m?.usage;
  if (d.type !== 'message' || m?.role !== 'assistant' || !u || m.api === 'openclaw-transcript' || m.provider === 'openclaw') return;
  const thread = /^codex-app-server:([^:]+)/.exec(m.idempotencyKey ?? '')?.[1];
  if (thread && alreadyRead(r, thread)) return;
  // Un fork, ou le passage à la base, recopie l'appel avec son id, son heure et ses compteurs
  const own = Number(m.timestamp) || Date.parse(d.timestamp), key = [d.id, own || '', num(u.input), num(u.output)].join(':');
  push({ key, ts: own || at, sid, title, model: m.model || model, provider: m.provider || provider, project: projectOf(null), input: u.input, read: u.cacheRead, write: u.cacheWrite, output: u.output, reasoning: u.reasoningTokens });
}

export const openclaw = lecteur({
  id: 'openclaw', label: 'OpenClaw', url: 'https://openclaw.ai/', surface: 'OpenClaw', one: 'journal', many: 'journaux',
  where: (home) => join(process.env.OPENCLAW_STATE_DIR || join(home, '.openclaw'), 'agents'),
  async find({ dir }, closed) {
    const out = [];
    for (const agent of await folders(dir, closed)) {
      out.push(...await listFiles(join(dir, agent, 'agent'), /^openclaw-agent\.sqlite$/, { deep: false, closed }));
      for (const old of OLD) out.push(...await listFiles(join(dir, agent, old), /\.jsonl(\.(deleted|reset)\.[^/]+)?$/, { closed }));
    }
    return out;
  },
  wanted: ['"usage"', '"model_change"', '"type":"session"', '"role":"user"'],
  start: (f) => ({ sid: f.rel.split('/').pop().split('.jsonl')[0], at: Math.round(f.mtimeMs) }),
  consume(d, c, push, r) {
    if (d.type === 'session') c.sid = d.id || c.sid;
    if (d.type === 'model_change') Object.assign(c, { model: d.modelId, provider: d.provider });
    if (d.message?.role === 'user') c.first ??= firstText(d.message.content, /^[/<[]/);
    call(d, r, c, push);
  },
  base(db, carry, r, push) {
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name)), about = new Map();
    for (const t of ['sessions', 'session_windows']) if (tables.has(t)) for (const s of db.prepare(`SELECT * FROM ${t}`).iterate()) about.set(s.session_id, { model: s.model, provider: s.model_provider, title: s.display_name });
    if (!tables.has('transcript_events')) return {};
    const packed = db.prepare("SELECT count(*) n FROM pragma_table_info('transcript_events') WHERE name = 'event_zstd'").get().n;
    const top = db.prepare('SELECT max(rowid) n FROM transcript_events').get().n ?? 0, from = carry?.n <= top ? carry.n : 0;
    const rows = db.prepare(`SELECT session_id sid, event_json text, created_at at, ${packed ? 'event_zstd' : 'NULL'} packed FROM transcript_events WHERE rowid > ? AND (event_json IS NULL OR instr(event_json, '"usage"'))`);
    for (const e of rows.iterate(from)) {
      try {
        const text = e.text ?? zstdDecompressSync(e.packed, { maxOutputLength: 1 << 26 }).toString();
        call(JSON.parse(text), r, { ...about.get(e.sid), sid: e.sid, at: e.at < 1e11 ? e.at * 1000 : e.at }, push);
      } catch { /* ligne illisible */ }
    }
    return { n: top };
  },
});
