// Export officiel claude.ai (conversations.json) : aucun décompte de tokens dedans, tout est estimé depuis le texte.
// Le format n'est pas documenté par Anthropic ; champs relevés dans des lecteurs tiers, variantes tolérées.
import { readConversations } from './export.js';

export const id = 'claude-ai';

const CHARS_PER_TOKEN = 3.5; // approximation : le tokenizer de Claude n'est pas public
const tokens = (s) => Math.ceil(s.length / CHARS_PER_TOKEN);
const str = (v) => (typeof v === 'string' ? v : v == null ? '' : JSON.stringify(v));

function blockText(b) {
  if (typeof b === 'string') return b;
  switch (b?.type) {
    case 'text': return str(b.text);
    case 'thinking': return str(b.thinking ?? b.text);
    case 'tool_use': return str(b.name) + str(b.input);
    // Images et fichiers binaires : pas de texte, donc non comptés
    case 'tool_result': return Array.isArray(b.content) ? b.content.map(blockText).join('') : str(b.content);
    default: return str(b?.text);
  }
}

function measure(m) {
  const blocks = Array.isArray(m.content) ? m.content : [];
  const of = (keep) => tokens(blocks.filter(keep).map(blockText).join(''));
  // Le résultat d'un outil figure dans le message de l'assistant, mais il est lu par le modèle, pas écrit par lui.
  const results = of((b) => b?.type === 'tool_result');
  const reasoning = of((b) => b?.type === 'thinking');
  let written = of((b) => b?.type !== 'tool_result');
  if (!written) written = tokens(typeof m.content === 'string' ? m.content : str(m.text));
  const files = (Array.isArray(m.attachments) ? m.attachments : []).reduce((s, a) => s + tokens(str(a?.extracted_content)), 0);
  return { results, reasoning, written, files };
}

export async function* importFile(path) {
  for (const c of await readConversations(path, 'claude.ai', (x) => Array.isArray(x.chat_messages))) {
    if (!Array.isArray(c?.chat_messages) || !c.uuid) continue;
    let context = 0; // l'historique est renvoyé au modèle à chaque réponse
    for (const [i, m] of c.chat_messages.entries()) {
      const { results, reasoning, written, files } = measure(m ?? {});
      if (m?.sender !== 'assistant') { context += written + results + files; continue; }
      const ts = Date.parse(m.created_at ?? c.created_at);
      if (Number.isFinite(ts) && written) {
        yield {
          id: `claude-ai:${c.uuid}:${m.uuid ?? i}`, ts, source: id, provider: 'anthropic', surface: 'claude.ai',
          model: m.model || c.model || 'claude-ai-inconnu',
          project: c.project?.name || 'claude.ai', projectPath: null,
          sessionId: c.uuid, sessionTitle: c.name || null, kind: 'main',
          input: context + results, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0,
          output: written, reasoning, webSearches: 0, speed: 'standard', quality: 'estimated',
        };
      }
      context += written + results;
    }
  }
}
