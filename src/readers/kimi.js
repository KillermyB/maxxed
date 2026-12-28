// Lecteur de Kimi CLI (~/.kimi) et de Kimi Code (~/.kimi-code), son successeur. Voir docs/COUVERTURE-AUTRES.md.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { projectOf } from './claude-code.js';
import { firstText, listFiles, num } from './commun.js';
import { lecteur } from './lecteur.js';

const json = (path) => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return null; } };
const real = (model) => { const m = model?.replace(/^kimi-code\//, ''); return m && !/^__.*__$/.test(m) ? m : null; }; // « __kimi_env_model__ » n'est pas un modèle

export const kimi = lecteur({
  id: 'kimi', label: 'Kimi', url: 'https://www.kimi.com/code', note: 'compactions de Kimi CLI non comprises.', version: 2,
  where: (home) => [process.env.KIMI_SHARE_DIR || join(home, '.kimi'), process.env.KIMI_CODE_HOME || join(home, '.kimi-code')],
  async find({ dir }, closed) {
    const seen = new Set(), out = [];
    for (const root of [dir].flat()) for (const f of await listFiles(join(root, 'sessions'), /\/wire\.jsonl$/, { closed, seen })) out.push({ ...f, root });
    return out;
  },
  count: (l) => new Set(l.map((f) => f.rel.split('/').slice(0, 2).join('/'))).size,
  wanted: ['"StatusUpdate"', '"usage.record"', '"llm.request"', '"TurnBegin"'],
  start(f, r) {
    const [group, sid, , agent] = f.rel.split('/');
    // Kimi CLI nomme le dossier d'après l'empreinte du projet ; Kimi Code tient une table
    const path = json(join(f.root, 'workspaces.json'))?.workspaces?.[group]?.root ?? json(join(f.root, 'kimi.json'))?.work_dirs?.find((w) => createHash('md5').update(w.path ?? '').digest('hex') === group)?.path;
    return { sid, sub: Boolean(agent) && agent !== 'main' && basename(f.path) !== agent, project: projectOf(path ?? null, r.home) };
  },
  consume(d, c, push) {
    const { sid, sub, project } = c;
    if (d.type === 'llm.request') { c.model = real(d.model) ?? c.model; return; }
    if (d.type === 'usage.record') {
      // Sans identifiant : l'heure à la milliseconde et les compteurs en tiennent lieu, et un fork les recopie tels quels
      const u = d.usage ?? {}, key = `${d.time}:${[u.inputOther, u.inputCacheRead, u.inputCacheCreation, u.output].map(num).join('.')}`;
      // Une ligne par appel, quel que soit usageScope : d'un tour, de la session (une compaction, un titre) ou d'une suggestion
      push({ key, ts: d.time, sid, sub, project, model: real(d.model) ?? c.model, input: u.inputOther, read: u.inputCacheRead, write: u.inputCacheCreation, output: u.output });
      return;
    }
    const m = d.message;
    if (m?.type === 'TurnBegin') c.first ??= firstText(m.payload?.user_input, /^\//);
    const u = m?.type === 'StatusUpdate' ? m.payload?.token_usage : null;
    // Un relevé grossit pendant la réponse, sous le même message_id. Certains fournisseurs n'en donnent pas : l'heure et les compteurs en tiennent lieu.
    if (u) push({ key: m.payload.message_id || `${d.timestamp}:${[u.input_other, u.input_cache_read, u.input_cache_creation, u.output].map(num).join('.')}`, ts: Math.round(d.timestamp * 1000), sid, sub, project, input: u.input_other, read: u.input_cache_read, write: u.input_cache_creation, output: u.output });
  },
});
