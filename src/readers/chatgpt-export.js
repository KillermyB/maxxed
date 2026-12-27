// Export officiel ChatGPT (conversations.json, ou conversations-000.json… pour les gros comptes).
// L'export ne contient aucun décompte de tokens : tout est estimé depuis le texte.
//
// Méthode : chaque appel reçoit tout l'historique de sa branche, puis écrit sa réponse. Une réponse coupée par des
// outils vaut plusieurs appels. Tokens = caractères / 4 (moins pour les écritures non latines).
//
// Ce que l'estimation ignore :
// - les instructions système, la mémoire et les outils ajoutés par ChatGPT (sous-estime) ;
// - le raisonnement caché : seul son résumé, quand il est exporté, est compté (sous-estime, parfois de beaucoup) ;
// - les images, le son, la voix et le contenu des fichiers joints (sous-estime) ;
// - la troncature des longues conversations et la remise du cache : l'historique est compté en entier au plein tarif (surestime) ;
// - les conversations supprimées ou temporaires, absentes de l'export.
import { readConversations } from './export.js';

export const id = 'chatgpt';

// Règle usuelle d'OpenAI : 4 caractères par token en écriture latine ; environ un token par signe chinois, japonais ou coréen
function tokens(text) {
  const dense = text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)?.length ?? 0;
  return Math.ceil((text.length - dense) / 4 + dense);
}

const str = (v) => (typeof v === 'string' ? v : '');
const isObject = (v) => v !== null && typeof v === 'object';

function textOf(content) {
  if (!content) return '';
  const parts = Array.isArray(content.parts) ? content.parts.map((p) => (typeof p === 'string' ? p : str(p?.text))) : [];
  const thoughts = Array.isArray(content.thoughts) ? content.thoughts.map((t) => str(t?.content)) : [];
  return [...parts, ...thoughts, str(content.text), str(content.result), str(content.content)].join('');
}

const REASONING = new Set(['thoughts', 'reasoning_recap']);

function* conversationEvents(c) {
  const sid = c.conversation_id ?? c.id;
  if (!sid || !isObject(c.mapping)) return;
  const contexts = new Map(); // nœud -> tokens de sa branche, lui compris
  const contextOf = (key) => {
    const path = [];
    for (let k = key; k != null && c.mapping[k] && !contexts.has(k); k = c.mapping[k].parent) {
      contexts.set(k, 0); // coupe une éventuelle boucle
      path.push(k);
    }
    for (const k of path.reverse()) {
      contexts.set(k, (contexts.get(c.mapping[k].parent) ?? 0) + tokens(textOf(c.mapping[k].message?.content)));
    }
    return contexts.get(key) ?? 0;
  };

  for (const [key, node] of Object.entries(c.mapping)) {
    const m = node?.message;
    if (m?.author?.role !== 'assistant') continue;
    const output = tokens(textOf(m.content));
    const ts = Math.round((m.create_time ?? c.update_time ?? c.create_time) * 1000);
    if (!output || !Number.isFinite(ts)) continue;
    yield {
      id: `chatgpt:${sid}:${m.id ?? key}`, ts, source: id, provider: 'openai', surface: 'ChatGPT',
      model: m.metadata?.model_slug || c.default_model_slug || 'chatgpt-inconnu',
      project: 'ChatGPT', projectPath: null, sessionId: sid, sessionTitle: c.title || null, kind: 'main',
      input: Math.max(0, contextOf(key) - output), cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0,
      output, reasoning: REASONING.has(m.content?.content_type) ? output : 0,
      webSearches: 0, speed: 'standard', quality: 'estimated',
    };
  }
}

export async function* importFile(path) {
  for (const c of await readConversations(path, 'ChatGPT', (x) => isObject(x.mapping))) if (c) yield* conversationEvents(c);
}
