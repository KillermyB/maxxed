// Lecteurs de Cline, Roo Code et Kilo Code : des extensions de VS Code, un dossier par tâche, le même format. Voir docs/COUVERTURE-AUTRES.md.
import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { projectOf } from './claude-code.js';
import { firstText, listFiles, num, oneLine } from './commun.js';
import { lecteur } from './lecteur.js';

// VS Code et les éditeurs qui en viennent gardent chacun leurs extensions à part
const EDITORS = ['Code', 'Code - Insiders', 'VSCodium', 'Cursor', 'Windsurf', 'Trae', 'Kiro', 'Antigravity'];
const RESUMED = 'this is a legacy conversation'; // l'avertissement que Cline ajoute quand son nouveau moteur reprend une ancienne tâche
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

function reader({ id, label, url, extension, own = () => [], version }) {
  function classic(rows, c, push, r) {
    const calls = rows.filter((m) => m?.type === 'say' && ['api_req_started', 'subagent_usage'].includes(m.say) && num(m.ts));
    if (!calls.length) return;
    const talk = beside(c.path, 'api_conversation_history.json'), models = modelsOf(c.path, talk), sid = basename(dirname(c.path));
    const project = projectOf(parsed(`"${/Current (?:Working|Workspace) Directory \(((?:[^)"\\]|\\\\)+)\)/.exec(talk)?.[1] ?? ''}"`) || null, r.home);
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
      if (id !== 'cline' && (m.ts >= TOTAL_SINCE || u.apiProtocol === 'openai') && input >= read + write) input -= read + write;
      push({ key: `${sid}:${m.ts}`, ts: m.ts, sid, model, provider, project, input, read, write, output: u.tokensOut, sub: m.say === 'subagent_usage' });
    });
  }

  // Cline depuis son passage à son propre moteur, dans VS Code comme au terminal : ~/.cline/data/sessions
  function current(d, c, push, r) {
    const name = basename(c.path, '.messages.json'), root = basename(dirname(c.path)), alone = parsed(beside(c.path, `${name}.json`));
    // Un sous-agent n'a pas de fiche : il écrit dans le dossier de sa session de départ
    const sheet = alone ?? parsed(beside(c.path, `${root}.json`)), sid = (alone ? d.sessionId : sheet && root) || d.sessionId || sheet?.session_id || name;
    const project = projectOf(sheet?.workspace_root || sheet?.cwd || null, r.home);
    if (alone) c.name = oneLine(sheet.metadata?.title);
    // Une ancienne tâche reprise porte son cumul sur sa dernière réponse, déjà compté dans ses propres fichiers. Une session importée
    // d'un autre outil recopie les compteurs de cet outil, que Maxxed lit déjà ou ne sait pas dater.
    const resumed = d.messages.findLastIndex((m) => m?.role === 'user' && JSON.stringify(m.content ?? '').includes(RESUMED));
    const imported = sheet?.metadata?.importedFrom, since = imported ? Date.parse(imported.importedAt) || Infinity : null;
    let { model, provider } = sheet ?? {};
    d.messages.forEach((m, i) => {
      if (m?.role === 'user') c.first ??= firstText(m.content, /^[/<]/);
      if (m?.role !== 'assistant') return;
      ({ id: model = model, provider = provider } = m.modelInfo ?? {});
      if (!m.metrics || provider === 'claude-code' || i < resumed || (since && !(num(m.ts) > since))) return;
      const { inputTokens, outputTokens, cacheReadTokens: read, cacheWriteTokens: write } = m.metrics; // l'entrée contient le cache
      // Une branche, une relance ou un retour en arrière recopie les messages, avec leur id, sous une autre session
      push({ key: m.id || `${sid}:${i}`, ts: num(m.ts) || c.at, sid, model, provider, project, input: num(inputTokens) - num(read) - num(write), read, write, output: outputTokens, sub: !alone || Boolean(d.agent && d.agent !== 'lead') });
    });
  }

  return lecteur({
    id, label, url, surface: 'VS Code', one: 'tâche', many: 'tâches', version,
    count: (l) => l.filter((f) => { const [dir, file] = f.rel.split('/').slice(-2); return file === 'ui_messages.json' || !file || file === `${dir}.messages.json`; }).length,
    where(home) {
      const apps = process.platform === 'win32' ? process.env.APPDATA || join(home, 'AppData/Roaming') : join(home, process.platform === 'darwin' ? 'Library/Application Support' : '.config');
      return [...EDITORS.map((e) => join(apps, e, 'User/globalStorage', extension, 'tasks')), ...own(home)];
    },
    async find({ dir }, closed) {
      const seen = new Set(), out = [];
      for (const d of [dir].flat()) out.push(...await listFiles(d, /^[^/]+\/ui_messages\.json$|\.messages\.json$/, { closed, seen }));
      return out;
    },
    wanted: ['api_req_started', 'subagent_usage', '"metrics"'],
    start: (f) => ({ path: f.path, at: Math.round(f.mtimeMs) }),
    consume(d, c, push, r) { if (Array.isArray(d)) classic(d, c, push, r); else if (Array.isArray(d.messages)) current(d, c, push, r); },
  });
}

const clineData = (home) => process.env.CLINE_DATA_DIR || join(process.env.CLINE_DIR || join(home, '.cline'), 'data');
export const cline = reader({ id: 'cline', label: 'Cline', url: 'https://cline.bot/', extension: 'saoudrizwan.claude-dev', version: 2, own: (home) => [join(clineData(home), 'tasks'), process.env.CLINE_SESSION_DATA_DIR || join(clineData(home), 'sessions')] });
export const rooCode = reader({ id: 'roo-code', label: 'Roo Code', url: 'https://github.com/RooCodeInc/Roo-Code', extension: 'rooveterinaryinc.roo-cline' });
export const kiloCode = reader({ id: 'kilo-code', label: 'Kilo Code', url: 'https://kilo.ai/', extension: 'kilocode.kilo-code' });
