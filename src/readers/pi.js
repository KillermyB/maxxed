// Lecteur des sessions Pi (~/.pi/agent/sessions). Format documenté par Pi ; voir docs/COUVERTURE-AUTRES.md.
import { homedir } from 'node:os';
import { join } from 'node:path';
import { projectOf } from './claude-code.js';
import { firstText, gaps, lastUse, listFiles, modelOf, num, oneLine, plural, providerOf, scanJournals, skippedBy } from './commun.js';

export const id = 'pi';
export const agent = { label: 'Pi', provider: 'autre', url: 'https://pi.dev/' };

// roots : { pi: '~/.pi/agent', home }, ou directement le dossier agent
function resolveRoots(roots) {
  if (typeof roots === 'string') roots = { pi: roots };
  const home = roots?.home ?? homedir();
  return { home, pi: roots?.pi ?? (process.env.PI_CODING_AGENT_DIR || join(home, '.pi/agent')) };
}

// subagent-artifacts : copies de débogage d'une extension, déjà présentes dans les vraies sessions
const listSessions = async ({ pi }, closed) => (await listFiles(join(pi, 'sessions'), /\.jsonl$/, { closed })).filter((f) => !f.rel.includes('subagent-artifacts/'));

export async function detect({ roots } = {}) {
  const list = await listSessions(resolveRoots(roots));
  return { found: list.length > 0, sessions: list.length, lastUsed: lastUse(list) };
}

export async function* scan({ files = new Map(), roots, onProgress = () => {}, onSkip = () => {} } = {}) {
  const r = resolveRoots(roots);
  const list = await listSessions(r);
  const known = new Set(list.map((f) => f.path));
  yield* scanJournals({
    files, list, onProgress, onSkip, wanted: ['"type":"session"', '"usage":', '"role":"user"', '"type":"session_info"'],
    start: () => ({ sid: null, project: projectOf(null) }),
    consume(d, c, push) {
      if (d.type === 'session') {
        c.sid = d.id;
        c.project = projectOf(d.cwd, r.home);
        // Un fork recopie les messages de sa session d'origine, qui les a déjà comptés
        c.copiedUntil = known.has(d.parentSession) ? Date.parse(d.timestamp) : null;
      }
      if (d.type === 'session_info') c.name = oneLine(d.name);
      const m = d.type === 'message' ? d.message : d;
      if (m?.role === 'user') c.first ??= firstText(m.content, /^\//);
      const u = m?.usage, written = Date.parse(d.timestamp);
      if (!u || !c.sid || !Number.isFinite(written) || written < c.copiedUntil) return;
      if (m.role === 'assistant') Object.assign(c, { model: modelOf(m.model), provider: providerOf(m.provider) });
      // Compaction et résumé de branche ne nomment pas leur modèle : c'est celui de la session. Pour un outil, il est inconnu.
      const named = m.model ? { model: modelOf(m.model), provider: providerOf(m.provider) } : m.role === 'toolResult' ? {} : c;
      const w1h = Math.min(num(u.cacheWrite1h), num(u.cacheWrite));
      const v = { input: num(u.input), cacheRead: num(u.cacheRead), cacheWrite5m: num(u.cacheWrite) - w1h, cacheWrite1h: w1h, output: num(u.output) };
      if (!Object.values(v).some(Boolean)) return;
      const model = named.model ?? 'inconnu';
      push({
        // Pas l'id de Pi : il est retiré au sort quand une vieille session est convertie, et n'est unique que dans son fichier.
        id: `pi:${written}:${model}:${Object.values(v).join('.')}`, ts: written, source: id, provider: named.provider ?? 'autre', surface: 'CLI', model,
        project: c.project.name, projectPath: c.project.path, sessionId: c.sid, kind: 'main',
        ...v, reasoning: Math.min(num(u.reasoning), v.output), webSearches: 0, speed: 'standard', quality: 'measured',
      });
    },
  });
}

export async function coverage({ roots, skipped = skippedBy(id) } = {}) {
  const closed = new Set(), sessions = (await listSessions(resolveRoots(roots), closed)).length, missing = gaps(skipped, closed);
  return sessions || missing ? [{ id: 'pi', label: 'Pi sur ce Mac', provider: 'autre', status: sessions ? 'measured' : 'uncovered', action: null,
    detail: `${plural(sessions, 'session', 'sessions')}, compactions comprises.${missing}` }] : [];
}
