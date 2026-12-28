// Lecteurs de Cline, Roo Code et Kilo Code : des extensions de VS Code, un dossier par tâche, le même format. Voir docs/COUVERTURE-AUTRES.md.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { projectOf } from './claude-code.js';
import { firstText, gaps, lastUse, listFiles, modelOf, num, oneLine, plural, providerOf, scanJournals, skippedBy } from './commun.js';

// VS Code et les éditeurs qui en viennent gardent chacun leurs extensions à part
const EDITORS = ['Code', 'Code - Insiders', 'VSCodium', 'Cursor', 'Windsurf', 'Trae', 'Kiro', 'Antigravity'];
const TOTAL_SINCE = Date.UTC(2025, 10, 2); // depuis Roo Code 3.29.5, tokensIn contient aussi le cache

const beside = (path, name) => { try { return readFileSync(join(dirname(path), name), 'utf8'); } catch { return ''; } };
const parsed = (text) => { try { return JSON.parse(text); } catch { return null; } };

/** Les modèles d'une tâche dans l'ordre : task_metadata.json chez Cline, une balise dans la conversation chez Roo Code et Kilo Code. */
function modelsOf(path, talk) {
  const noted = parsed(beside(path, 'task_metadata.json'))?.model_usage;
  const list = Array.isArray(noted) ? noted.map((m) => ({ ts: num(m?.ts), model: m?.model_id, provider: m?.model_provider_id })) : [];
  for (const m of list.length ? [] : [parsed(talk)].flat()) {
    const model = /<model>([^<]+)<\/model>/.exec(JSON.stringify(m?.content ?? ''))?.[1].trim();
    if (model) list.push({ ts: num(m.ts), model });
  }
  return list.filter((m) => m.model);
}

function reader({ id, label, url, extension, own = [] }) {
  const cline = id === 'cline';
  // roots : { taches: [dossiers], home }
  function rootsOf(roots) {
    const home = roots?.home ?? homedir();
    const apps = process.platform === 'win32' ? process.env.APPDATA || join(home, 'AppData/Roaming') : join(home, process.platform === 'darwin' ? 'Library/Application Support' : '.config');
    return { home, dirs: roots?.taches ?? [...EDITORS.map((e) => join(apps, e, 'User/globalStorage', extension, 'tasks')), ...own.map((p) => join(home, p))] };
  }
  async function list(roots, closed) {
    const seen = new Set(), out = [];
    for (const dir of rootsOf(roots).dirs) out.push(...await listFiles(dir, /^[^/]+\/ui_messages\.json$|\.messages\.json$/, { closed, seen }));
    return out;
  }

  function classic(rows, c, push, home) {
    const calls = rows.filter((m) => m?.type === 'say' && ['api_req_started', 'subagent_usage'].includes(m.say) && num(m.ts));
    if (!calls.length) return;
    const talk = beside(c.path, 'api_conversation_history.json'), models = modelsOf(c.path, talk), task = basename(dirname(c.path));
    const project = projectOf(/Current (?:Working|Workspace) Directory \(((?:[^)"\\]|\\\\)+)\)/.exec(talk)?.[1].replaceAll('\\\\', '\\') ?? null, home);
    c.first = firstText(rows.find((m) => m?.type === 'say' && (m.say === 'text' || m.say === 'task'))?.text);
    calls.forEach((m, i) => {
      const u = parsed(m.text);
      if (!u) return;
      // Le modèle est noté juste après le départ de l'appel : c'est le dernier avant l'appel suivant
      const next = calls[i + 1]?.ts ?? Infinity, near = models.findLast((x) => x.ts < next) ?? models[0];
      const model = m.modelInfo?.modelId || near?.model, provider = m.modelInfo?.providerId || near?.provider;
      if (provider === 'claude-code') return; // fait tourner Claude Code, qui tient déjà ses propres journaux
      const read = num(u.cacheReads), write = num(u.cacheWrites);
      let input = num(u.tokensIn);
      // Cline compte toujours le cache à part. Les deux autres le comptent dans l'entrée depuis fin 2025, et avant pour les API d'OpenAI.
      if (!cline && (m.ts >= TOTAL_SINCE || u.apiProtocol === 'openai') && input >= read + write) input -= read + write;
      push(eventOf({ key: `${task}:${m.ts}`, ts: m.ts, sid: task, model, provider, project, input, read, write, output: num(u.tokensOut), sub: m.say === 'subagent_usage' }));
    });
  }

  // Cline depuis son passage à son propre moteur, dans VS Code comme au terminal : ~/.cline/data/sessions
  function current(d, c, push, home) {
    const file = basename(c.path, '.messages.json'), sheet = parsed(beside(c.path, `${file}.json`)), sid = d.sessionId || sheet?.session_id || file;
    const project = projectOf(sheet?.workspace_root || sheet?.cwd || null, home);
    c.name = oneLine(sheet?.metadata?.title);
    let model = sheet?.model, provider = sheet?.provider;
    d.messages.forEach((m, i) => {
      if (m?.role === 'user') c.first ??= firstText(m.content, /^[/<]/);
      if (m?.role !== 'assistant') return;
      ({ id: model = model, provider = provider } = m.modelInfo ?? {});
      if (!m.metrics || provider === 'claude-code') return;
      const total = num(m.metrics.inputTokens), read = num(m.metrics.cacheReadTokens), write = num(m.metrics.cacheWriteTokens);
      push(eventOf({ key: `${sid}:${m.id || i}`, ts: num(m.ts) || c.at, sid, model, provider, project, input: Math.max(0, total - read - write), read, write, output: num(m.metrics.outputTokens), sub: Boolean(d.agent && d.agent !== 'lead') }));
    });
  }

  const eventOf = ({ key, ts, sid, model, provider, project, input, read, write, output, sub }) => ({
    id: `${id}:${key}`, ts, source: id, provider: providerOf(provider), surface: 'VS Code', model: modelOf(model),
    project: project.name, projectPath: project.path, sessionId: sid, kind: sub ? 'subagent' : 'main',
    input, cacheRead: read, cacheWrite5m: write, cacheWrite1h: 0, output, reasoning: 0, webSearches: 0, speed: 'standard', quality: 'measured',
  });

  return {
    id, agent: { label, provider: 'autre', url },
    async detect({ roots } = {}) { const l = await list(roots); return { found: l.length > 0, sessions: l.length, lastUsed: lastUse(l) }; },
    async* scan({ files = new Map(), roots, onProgress = () => {}, onSkip = () => {} } = {}) {
      const { home } = rootsOf(roots);
      yield* scanJournals({
        files, list: await list(roots), onProgress, onSkip, wanted: ['api_req_started', 'subagent_usage', '"metrics"'],
        start: (f) => ({ path: f.path, at: Math.round(f.mtimeMs) }),
        consume(d, c, push) {
          const some = (e) => { if (e.input || e.cacheRead || e.cacheWrite5m || e.output) push(e); };
          if (Array.isArray(d)) classic(d, c, some, home); else if (Array.isArray(d.messages)) current(d, c, some, home);
        },
      });
    },
    async coverage({ roots, skipped = skippedBy(id) } = {}) {
      const closed = new Set(), { length } = await list(roots, closed), missing = gaps(skipped, closed);
      return length || missing ? [{ id, label: `${label} sur ce Mac`, provider: 'autre', status: length ? 'measured' : 'uncovered', action: null,
        detail: `${plural(length, 'tâche', 'tâches')}, tous fournisseurs confondus.${missing}` }] : [];
    },
  };
}

export const cline = reader({ id: 'cline', label: 'Cline', url: 'https://cline.bot/', extension: 'saoudrizwan.claude-dev', own: ['.cline/data/tasks', '.cline/data/sessions'] });
export const rooCode = reader({ id: 'roo-code', label: 'Roo Code', url: 'https://roocode.com/', extension: 'rooveterinaryinc.roo-cline' });
export const kiloCode = reader({ id: 'kilo-code', label: 'Kilo Code', url: 'https://kilo.ai/', extension: 'kilocode.kilo-code' });
