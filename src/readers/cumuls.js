// Lecteurs de Droid, Mistral Vibe, Zed et Hermes : ils ne gardent que le cumul de chaque session, sans la date des appels. Voir docs/COUVERTURE-AUTRES.md.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { projectOf } from './claude-code.js';
import { listFiles, num, oneLine, openBase } from './commun.js';
import { lecteur } from './lecteur.js';

const NOTE = 'datées de leur dernière écriture : l’outil ne note qu’un total par session.';
const json = (path) => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return null; } };
const names = (dir) => { try { return readdirSync(dir); } catch { return []; } };
const time = (v) => (typeof v === 'number' ? (v < 1e11 ? v * 1000 : v) : Date.parse(v)) || NaN;
const sum = (list, k) => list.reduce((n, u) => n + num(u?.[k]), 0);

export const droid = lecteur({
  id: 'droid', label: 'Droid', url: 'https://factory.ai/', note: NOTE,
  where: (home) => join(home, '.factory/sessions'),
  find: ({ dir }, closed) => listFiles(dir, /\.settings\.json$/, { closed }),
  totals(f, { home }) {
    const d = JSON.parse(readFileSync(f.path, 'utf8')), u = d.tokenUsage;
    if (!u) return [];
    const sid = basename(f.path, '.settings.json');
    let head = null;
    try { head = JSON.parse(readFileSync(join(dirname(f.path), `${sid}.jsonl`), 'utf8').split('\n', 1)[0]); } catch { /* conversation effacée : le total reste */ }
    // « custom:Claude-Opus-4.5-[Anthropic]-0 » : un modèle ajouté à la main. En mode automatique, le dernier modèle choisi par le routeur.
    const name = (m) => m?.slice(0, 200).replace(/^custom:/, '').replace(/\[.*?\].*$/, '').replace(/-+$/, '').toLowerCase();
    const model = name(/^(auto|.*router.*)$/i.test(d.model ?? '') ? d.effectiveFactoryRouterModel?.modelId : d.model);
    return [{ key: sid, sid, ts: Math.round(f.mtimeMs), title: oneLine(head?.sessionTitle || head?.title), model, provider: d.providerLock, project: projectOf(head?.cwd, home),
      input: u.inputTokens, read: u.cacheReadTokens, write: u.cacheCreationTokens, output: u.outputTokens, reasoning: u.thinkingTokens }];
  },
});

/** Les journaux de récupération d'une session et l'état de la génération en cours, chez Mistral Vibe. */
function recovery(dir) {
  const generation = json(join(dir, 'CURRENT'))?.generation;
  return { logs: names(join(dir, 'journal')).filter((n) => n.endsWith('.jsonl')).sort().map((n) => join(dir, 'journal', n)), state: /^\d+$/.test(generation ?? '') ? join(dir, 'generations', generation, 'projection-state.json') : null };
}
export const vibe = lecteur({
  id: 'mistral-vibe', label: 'Mistral Vibe', url: 'https://mistral.ai/products/vibe', note: NOTE,
  where: (home) => join(process.env.VIBE_HOME || join(home, '.vibe'), 'logs/session'),
  find: ({ dir }, closed) => listFiles(dir, /^(unified\/)?[^/]+\/meta\.json$|^session_[^/]*\.json$/, { closed }),
  stamp(f) {
    const { logs, state } = recovery(dirname(f.path)), more = basename(f.path) === 'meta.json' ? [...logs, state].filter(Boolean).flatMap((p) => { try { return [statSync(p)]; } catch { return []; } }) : [];
    return { ...f, size: f.size + more.reduce((n, s) => n + s.size, 0), mtimeMs: Math.max(f.mtimeMs, ...more.map((s) => s.mtimeMs)) };
  },
  totals(f, { home }) {
    const root = JSON.parse(readFileSync(f.path, 'utf8')), d = root.metadata ?? root, dir = dirname(f.path), sid = d.session_id || (basename(f.path) === 'meta.json' ? basename(dir) : basename(f.path, '.json'));
    let total = d.stats && { input: num(d.stats.session_prompt_tokens), read: num(d.stats.session_cached_tokens), write: 0, output: num(d.stats.session_completion_tokens) };
    if (!total) {
      // Le journal efface ses vieux morceaux : le cumul de la session les remplace. Le plus grand des deux compte.
      const { logs, state } = recovery(dir), calls = [];
      let kept = state && json(state)?.snapshot?.session?.tokenUsage;
      for (const path of logs) for (const line of readFileSync(path, 'utf8').split('\n')) {
        let e;
        try { e = JSON.parse(line); } catch { continue; }
        const done = e.payload?.result;
        if (e.type === 'action_result' && done?.type === 'completion_succeeded') calls.push(done.result?.usage);
        if (e.type === 'projection_delta') for (const op of [e.payload?.delta ?? []].flat()) if (op?.op === 'set_envelope') kept = op.state?.session?.tokenUsage ?? kept;
      }
      const most = (call, whole) => Math.max(sum(calls, call), num(kept?.[whole]));
      total = { input: most('input_tokens', 'inputTokens'), read: most('cached_input_tokens', 'cachedInputTokens'), write: sum(calls, 'cache_write_tokens'), output: most('output_tokens', 'outputTokens'), reasoning: sum(calls, 'reasoning_tokens') };
    }
    const models = d.config?.models, aliases = Array.isArray(models) ? models.map((m) => m?.alias) : Object.keys(models ?? {});
    const model = d.config?.active_model || d.active_model || d.model || (aliases.length === 1 ? aliases[0] : 'mistral-medium-latest'); // sans choix, Vibe suit ce modèle
    return [{ ...total, key: sid, sid, ts: Math.round(f.mtimeMs), title: oneLine(d.title), model, project: projectOf(d.environment?.working_directory, home), input: total.input - total.read - total.write }];
  },
});

export const zed = lecteur({
  id: 'zed', label: 'Zed', url: 'https://zed.dev/', surface: 'Zed', one: 'base', many: 'bases', note: 'conversations de l’agent de Zed, datées de leur dernière écriture : il ne note qu’un total pour chacune.',
  where: (home) => (process.platform === 'win32' ? join(process.env.LOCALAPPDATA || join(home, 'AppData/Local'), 'Zed') : process.platform === 'darwin' ? join(home, 'Library/Application Support/Zed') : join(process.env.XDG_DATA_HOME || join(home, '.local/share'), 'zed')),
  find: ({ dir }, closed) => listFiles(join(dir, 'threads'), /^threads\.db$/, { deep: false, closed }),
  totals(f, { home }) {
    const db = openBase(f.path), out = [];
    try {
      const has = new Set(db.prepare('SELECT name FROM pragma_table_info(?)').all('threads').map((c) => c.name));
      for (const row of db.prepare(`SELECT id, updated_at, ${has.has('folder_paths') ? 'folder_paths' : 'NULL'} folders, data_type kind, data FROM threads`).iterate()) {
        let d;
        try { d = JSON.parse((row.kind === 'zstd' ? zstdDecompressSync(row.data) : Buffer.from(row.data)).toString('utf8')); } catch { continue; }
        // Un fil importé vient d'une autre personne. Le relevé par question peut ne garder que le dernier appel d'une boucle : le cumul passe avant.
        if (d.imported || !d.model?.model) continue;
        const each = Object.values(d.request_token_usage ?? {}), cumul = d.cumulative_token_usage, u = sum([cumul], 'output_tokens') ? [cumul] : each;
        out.push({ key: row.id, sid: row.id, ts: time(row.updated_at), title: oneLine(d.title), model: d.model.model, provider: d.model.provider, project: projectOf(row.folders?.split('\n')[0] || null, home),
          input: sum(u, 'input_tokens'), read: sum(u, 'cache_read_input_tokens'), write: sum(u, 'cache_creation_input_tokens'), output: sum(u, 'output_tokens') });
      }
    } finally { db.close(); }
    return out;
  },
});

export const hermes = lecteur({
  id: 'hermes', label: 'Hermes', url: 'https://hermes-agent.nousresearch.com/', one: 'base', many: 'bases', note: 'sessions datées de leur dernière écriture : l’outil ne note qu’un total pour chacune.',
  where: (home) => process.env.HERMES_HOME || (process.platform === 'win32' ? join(process.env.LOCALAPPDATA || join(home, 'AppData/Local'), 'hermes') : join(home, '.hermes')),
  find: async ({ dir }, closed) => [...await listFiles(dir, /^state\.db$/, { deep: false, closed }), ...(await Promise.all(names(join(dir, 'profiles')).map((p) => listFiles(join(dir, 'profiles', p), /^state\.db$/, { deep: false, closed })))).flat()],
  totals(f) {
    const db = openBase(f.path);
    try {
      const has = (table) => new Set(db.prepare('SELECT name FROM pragma_table_info(?)').all(table).map((c) => c.name)), s = has('sessions'), m = has('session_model_usage'), pick = (set, t, name) => (set.has(name) ? `${t}.${name}` : 'NULL');
      const fields = (t) => `${t}.input_tokens input, ${t}.output_tokens output, ${t}.cache_read_tokens "read", ${t}.cache_write_tokens "write", ${t}.reasoning_tokens reasoning, ${t}.model, ${t}.billing_provider provider`;
      const rows = db.prepare(`SELECT s.id sid, ${pick(s, 's', 'title')} title, s.started_at started, ${pick(s, 's', 'ended_at')} ended, ${m.size ? `${pick(m, 'u', 'last_seen')} seen, ${fields('u')} FROM session_model_usage u JOIN sessions s ON s.id = u.session_id` : `NULL seen, ${fields('s')} FROM sessions s`}`).all();
      const sums = new Map();
      for (const r of rows) {
        // Une session a une ligne par modèle, fournisseur et tâche
        const key = `${r.sid}:${r.model}:${r.provider ?? ''}`, ts = time(r.seen) || time(r.ended) || time(r.started), old = sums.get(key);
        if (!old) sums.set(key, { ...r, key, ts, title: oneLine(r.title), project: projectOf(null) });
        else { for (const k of ['input', 'read', 'write', 'output', 'reasoning']) old[k] = num(old[k]) + num(r[k]); old.ts = Math.max(old.ts, ts); }
      }
      return [...sums.values()];
    } finally { db.close(); }
  },
});
