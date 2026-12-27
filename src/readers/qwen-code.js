// Lecteur des sessions Qwen Code (~/.qwen/projects/<projet>). Voir docs/COUVERTURE-AUTRES.md.
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { projectOf } from './claude-code.js';
import { firstText, folders, gaps, lastUse, listFiles, num, oneLine, plural, scanJournals, skippedBy } from './commun.js';

export const id = 'qwen-code';
export const agent = { label: 'Qwen Code', provider: 'autre', url: 'https://qwenlm.github.io/qwen-code-docs/' };

// roots : { qwen: '~/.qwen', home }, ou directement le dossier .qwen
function resolveRoots(roots) {
  if (typeof roots === 'string') roots = { qwen: roots };
  const home = roots?.home ?? homedir();
  return { home, qwen: roots?.qwen ?? (process.env.QWEN_RUNTIME_DIR || process.env.QWEN_HOME || join(home, '.qwen')) };
}

// Sessions : chats/<id>.jsonl, puis chats/archive ; sous-agents : subagents/<session>/agent-*.jsonl
async function listChats({ qwen }, closed) {
  const list = [];
  for (const name of await folders(join(qwen, 'projects'), closed)) {
    const dir = join(qwen, 'projects', name);
    for (const f of await listFiles(join(dir, 'chats'), /^(archive\/)?[^/]+\.jsonl$/, { closed })) list.push({ ...f, sid: basename(f.path, '.jsonl'), sub: false });
    for (const f of await listFiles(join(dir, 'subagents'), /^[^/]+\/agent-[^/]+\.jsonl$/, { closed })) list.push({ ...f, sid: f.rel.split('/')[0], sub: true });
  }
  return list;
}

export async function detect({ roots } = {}) {
  const mains = (await listChats(resolveRoots(roots))).filter((f) => !f.sub);
  return { found: mains.length > 0, sessions: mains.length, lastUsed: lastUse(mains) };
}

export async function* scan({ files = new Map(), roots, onProgress = () => {}, onSkip = () => {} } = {}) {
  const r = resolveRoots(roots);
  const list = await listChats(r);
  const known = new Set(list.map((f) => f.sid));
  yield* scanJournals({
    files, list, onProgress, onSkip, wanted: ['"usageMetadata":', '"type":"user"', '"custom_title"'],
    start: (f) => ({ sid: f.sid, sub: f.sub }),
    consume(d, c, push) {
      if (d.type === 'system' && !c.sub && d.systemPayload?.customTitle) c.name = oneLine(d.systemPayload.customTitle);
      if (d.type === 'user' && !d.subtype && !c.sub) c.first ??= firstText(d.message?.parts, /^[/?]/);
      const u = d.usageMetadata, ts = Date.parse(d.timestamp);
      if (d.type !== 'assistant' || !u || !d.uuid || !Number.isFinite(ts)) return;
      // Une branche recopie les messages de sa session d'origine, avec les mêmes identifiants
      if (d.forkedFrom && known.has(d.forkedFrom.sessionId)) return;
      const prompt = num(u.promptTokenCount), total = num(u.totalTokenCount), cached = Math.min(num(u.cachedContentTokenCount), prompt);
      // Selon le fournisseur, la réflexion est comprise ou non dans candidates : le total, lui, la contient toujours.
      const output = prompt && total > prompt ? total - prompt : num(u.candidatesTokenCount);
      if (!prompt && !output) return;
      const project = projectOf(d.cwd, r.home);
      push({
        id: `qwen:${d.uuid}`, ts, source: id, provider: 'autre', surface: 'CLI', model: d.model || 'inconnu',
        project: project.name, projectPath: project.path, sessionId: c.sid, kind: c.sub ? 'subagent' : 'main',
        input: prompt - cached, cacheRead: cached, cacheWrite5m: 0, cacheWrite1h: 0,
        output, reasoning: Math.min(num(u.thoughtsTokenCount), output), webSearches: 0, speed: 'standard', quality: 'measured',
      });
    },
  });
}

export async function coverage({ roots, skipped = skippedBy(id) } = {}) {
  const closed = new Set(), sessions = (await listChats(resolveRoots(roots), closed)).filter((f) => !f.sub).length, missing = gaps(skipped, closed);
  return sessions || missing ? [{ id: 'qwen-code', label: 'Qwen Code sur ce Mac', provider: 'autre', status: sessions ? 'measured' : 'uncovered', action: null,
    detail: `${plural(sessions, 'session', 'sessions')}, archives et sous-agents compris. Les appels annexes, comme les titres, ne sont pas comptés.${missing}` }] : [];
}
