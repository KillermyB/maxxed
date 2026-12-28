// Lecteur de Goose : sessions.db, table usage_ledger, une ligne par appel. Voir docs/COUVERTURE-AUTRES.md.
import { join } from 'node:path';
import { projectOf } from './claude-code.js';
import { listFiles, num, oneLine } from './commun.js';
import { lecteur } from './lecteur.js';

// Ces fournisseurs font tourner un autre agent, qui tient déjà ses propres journaux
const AGENTS = /^(claude[-_]code|codex|gemini[-_]cli|cursor[-_]agent)$|[-_]acp$/;
const columns = (db, table) => new Set(db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().map((c) => c.name));

export const goose = lecteur({
  id: 'goose', label: 'Goose', url: 'https://goose-docs.ai/', one: 'base', many: 'bases', note: 'tous fournisseurs confondus. Les sessions d’avant le relevé par appel manquent.',
  where: (home) => (process.env.GOOSE_PATH_ROOT ? [join(process.env.GOOSE_PATH_ROOT, 'data')] : process.platform === 'win32' ? [join(process.env.APPDATA || join(home, 'AppData/Roaming'), 'Block/goose/data')]
    : [join(process.env.XDG_DATA_HOME || join(home, '.local/share'), 'goose'), join(home, 'Library/Application Support/goose'), join(home, 'Library/Application Support/Block/goose')]),
  async find({ dir }, closed) {
    const seen = new Set(), out = [];
    for (const d of [dir].flat()) out.push(...await listFiles(join(d, 'sessions'), /^sessions\.db$/, { deep: false, closed, seen }));
    return out;
  },
  base(db, carry, r, push) {
    const ledger = columns(db, 'usage_ledger'), sessions = columns(db, 'sessions');
    if (!ledger.size) return {};
    const top = db.prepare('SELECT max(id) n FROM usage_ledger').get().n ?? 0, from = carry?.n <= top ? carry.n : 0;
    const cache = (name) => (ledger.has(name) ? `l.${name}` : '0');
    // carried_forward : total d'une session d'avant ce relevé, sans date ni part de cache
    const rows = db.prepare(`SELECT l.id, l.session_id sid, l.created_timestamp ts, l.model, l.input_tokens input, l.output_tokens output, ${cache('cache_read_tokens')} read, ${cache('cache_write_tokens')} write,
      s.name, s.working_dir dir, s.provider_name provider, s.model_config_json config, ${sessions.has('parent_session_id') ? 's.parent_session_id' : 'NULL'} parent
      FROM usage_ledger l LEFT JOIN sessions s ON s.id = l.session_id WHERE l.id > ? AND coalesce(l.cost_source, '') <> 'carried_forward'`).all(from);
    for (const l of rows) {
      if (AGENTS.test(l.provider ?? '')) continue;
      let model = l.model;
      try { model ||= JSON.parse(l.config).model_name; } catch { /* sans modèle */ }
      push({
        key: `${l.sid}:${l.id}`, ts: l.ts * 1000, sid: l.sid, title: oneLine(l.name), model, provider: l.provider, project: projectOf(l.dir ?? null, r.home), sub: Boolean(l.parent),
        input: num(l.input) - num(l.read) - num(l.write), read: l.read, write: l.write, output: l.output,
      });
    }
    return { n: top };
  },
});
