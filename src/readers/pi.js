// Lecteurs de Pi et d'Oh My Pi, qui en vient. Format documenté par Pi ; voir docs/COUVERTURE-AUTRES.md.
import { join } from 'node:path';
import { projectOf } from './claude-code.js';
import { firstText, listFiles, modelOf, num, oneLine } from './commun.js';
import { lecteur } from './lecteur.js';

const reader = ({ id, label, url, where }) => lecteur({
  id, label, url, where, note: 'compactions comprises.',
  // subagent-artifacts : copies de débogage d'une extension, déjà présentes dans les vraies sessions
  find: async ({ dir }, closed) => (await listFiles(join(dir, 'sessions'), /\.jsonl$/, { closed })).filter((f) => !f.rel.includes('subagent-artifacts/')),
  count: (l) => l.filter((f) => !isSub(f)).length,
  wanted: ['"type":"session', '"usage":', '"role":"user"', '"type":"title'],
  start: (f) => ({ sid: null, project: projectOf(null), sub: isSub(f) }),
  consume(d, c, push, r) {
    if (d.type === 'session') {
      c.sid = d.id;
      c.project = projectOf(d.cwd, r.home);
      // Un fork recopie les messages de sa session d'origine, qui les a déjà comptés
      c.copiedUntil = r.known.has(d.parentSession) ? Date.parse(d.timestamp) : null;
    }
    if (d.type === 'session_info') c.name = oneLine(d.name);
    if (d.title && /^(session|title(_change)?)$/.test(d.type)) c.name = oneLine(d.title);
    const m = d.type === 'message' ? d.message : d;
    if (m?.role === 'user') c.first ??= firstText(m.content, /^\//);
    const u = m?.usage, written = Date.parse(d.timestamp);
    if (!u || !c.sid || !Number.isFinite(written) || written < c.copiedUntil) return;
    if (m.role === 'assistant') Object.assign(c, { model: m.model, provider: m.provider });
    // Compaction et résumé de branche ne nomment pas leur modèle : c'est celui de la session. Pour un outil, il est inconnu.
    const { model, provider } = m.model ? m : m.role === 'toolResult' ? {} : c;
    const long = Math.min(num(u.cacheWrite1h), num(u.cacheWrite));
    push({
      // Pas l'id de Pi : il est retiré au sort quand une vieille session est convertie, et n'est unique que dans son fichier.
      key: `${written}:${modelOf(model)}:${[num(u.input), num(u.cacheRead), num(u.cacheWrite) - long, long, num(u.output)].join('.')}`,
      ts: written, sid: c.sid, model, provider, project: c.project, sub: c.sub,
      input: u.input, read: u.cacheRead, write: u.cacheWrite, write1h: u.cacheWrite1h, output: u.output, reasoning: u.reasoning,
    });
  },
});
const isSub = (f) => f.rel.split('/').length > 2; // Oh My Pi range ses sous-agents dans un dossier au nom de la session

export const pi = reader({ id: 'pi', label: 'Pi', url: 'https://pi.dev/', where: (home) => process.env.PI_CODING_AGENT_DIR || join(home, '.pi/agent') });
export const ohMyPi = reader({ id: 'oh-my-pi', label: 'Oh My Pi', url: 'https://omp.sh/', where: (home) => join(home, '.omp/agent') });
