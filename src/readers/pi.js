// Lecteurs de Pi et d'Oh My Pi, qui en vient. Format documenté par Pi ; voir docs/COUVERTURE-AUTRES.md.
import { basename, join } from 'node:path';
import { projectOf } from './claude-code.js';
import { firstText, folders, listFiles, modelOf, num, oneLine } from './commun.js';
import { lecteur } from './lecteur.js';

const reader = ({ id, label, url, where, version }) => lecteur({
  id, label, url, where, version, note: 'compactions comprises.',
  // subagent-artifacts : copies de débogage d'une extension, déjà présentes dans les vraies sessions
  // local, node_modules : fichiers de travail d'une session d'Oh My Pi. Ses vieilles sessions sont compressées sur place par « omp gc ».
  async find({ dir }, closed) {
    const seen = new Set(), out = [];
    for (const root of [dir].flat()) {
      const homes = basename(root) === 'profiles' ? (await folders(root, closed)).map((p) => join(root, p, 'agent')) : [root];
      for (const h of homes) out.push(...await listFiles(join(h, 'sessions'), /\.jsonl(\.gz)?$/, { closed, seen }));
    }
    return out.filter((f) => !/(^|\/)(subagent-artifacts|local|node_modules)\/|\.omp-gc-/.test(f.rel));
  },
  count: (l) => l.filter((f) => !isSub(f)).length,
  wanted: ['"type":"session', '"usage":', '"role":"user"', '"type":"title', '"foreign_session_import"'],
  start: (f) => ({ sid: null, project: projectOf(null), sub: isSub(f) }),
  consume(d, c, push, r) {
    if (d.type === 'session') {
      c.sid = d.id;
      c.project = projectOf(d.cwd, r.home);
      // Un fork recopie les messages de sa session d'origine, qui les a déjà comptés
      c.copiedUntil = (r.known.has(d.parentSession) || r.known.has(`${d.parentSession}.gz`)) ? Date.parse(d.timestamp) : null;
    }
    if (d.type === 'session_info') c.name = oneLine(d.name);
    if (d.title && /^(session|title(_change)?)$/.test(d.type)) c.name = oneLine(d.title);
    // Tout ce qui précède vient d'un autre outil (Claude Code, Antigravity), qui l'a déjà compté
    if (d.customType === 'foreign_session_import') push.forget();
    const m = d.type === 'message' ? d.message : d;
    if (m?.role === 'user') c.first ??= firstText(m.content, /^\//);
    const u = m?.usage, written = Date.parse(d.timestamp);
    if (!u || !c.sid || !Number.isFinite(written) || written < c.copiedUntil) return;
    if (m.role === 'assistant') Object.assign(c, { model: m.model, provider: m.provider });
    // Compaction et résumé de branche ne nomment pas leur modèle : c'est celui de la session. Pour un outil, il est inconnu.
    const { model, provider } = m.model ? m : m.role === 'toolResult' ? {} : c;
    if (provider === 'antigravity-cli') return; // lance « agy », qui garde ses propres conversations
    const long = Math.min(num(u.cacheWrite1h ?? u.cttl?.ephemeral1h), num(u.cacheWrite));
    // Ce qu'OpenAI facture pour ses agents internes est noté à part des autres compteurs
    const own = u.orchestration ?? {}, input = num(u.input) + num(own.input), read = num(u.cacheRead) + num(own.cacheRead), output = num(u.output) + num(own.output);
    push({
      // Pas l'id de Pi : il est retiré au sort quand une vieille session est convertie, et n'est unique que dans son fichier.
      key: `${written}:${modelOf(model)}:${[input, read, num(u.cacheWrite) - long, long, output].join('.')}`,
      ts: written, sid: c.sid, model, provider, project: c.project, sub: c.sub,
      input, read, write: u.cacheWrite, write1h: long, output, reasoning: u.reasoning ?? u.reasoningTokens,
    });
  },
});
const isSub = (f) => f.rel.split('/').length > 2; // Oh My Pi range ses sous-agents dans un dossier au nom de la session

export const pi = reader({ id: 'pi', label: 'Pi', url: 'https://pi.dev/', where: (home) => process.env.PI_CODING_AGENT_DIR || join(home, '.pi/agent') });
export const ohMyPi = reader({ id: 'oh-my-pi', label: 'Oh My Pi', url: 'https://omp.sh/', version: 2, where: (home) => [join(home, '.omp/agent'), join(home, '.omp/profiles')] });
