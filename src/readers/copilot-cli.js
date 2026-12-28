// Lecteur de GitHub Copilot CLI (~/.copilot/session-state/<session>/events.jsonl). Voir docs/COUVERTURE-AUTRES.md.
import { join } from 'node:path';
import { projectOf } from './claude-code.js';
import { firstText, listFiles, num } from './commun.js';
import { lecteur } from './lecteur.js';

const FIELDS = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens'];

export const copilotCli = lecteur({
  id: 'copilot-cli', label: 'Copilot CLI', url: 'https://github.com/features/copilot/cli', note: 'usage compris dans ton abonnement GitHub.',
  where: (home) => process.env.COPILOT_HOME || join(home, '.copilot'),
  find: ({ dir }, closed) => listFiles(join(dir, 'session-state'), /^[^/]+\/events\.jsonl$/, { closed }),
  wanted: ['"type":"session.', '"type":"user.message"'],
  start: (f) => ({ sid: f.rel.split('/')[0], project: projectOf(null), peaks: {} }),
  consume(d, c, push, r) {
    const data = d.data ?? {}, ts = Date.parse(d.timestamp);
    const call = (key, model, u) => push({
      key: `${c.sid}:${key}`, ts, sid: c.sid, model, project: c.project, // l'entrée contient le cache
      input: num(u.inputTokens) - num(u.cacheReadTokens) - num(u.cacheWriteTokens), read: u.cacheReadTokens, write: u.cacheWriteTokens, output: u.outputTokens, reasoning: u.reasoningTokens,
    });
    if (d.type === 'session.start') {
      c.sid = data.sessionId || c.sid;
      c.project = projectOf(data.context?.gitRoot || data.context?.cwd || null, r.home);
      c.whole = true;
    } else if (d.type === 'user.message') c.first ??= firstText(data.content, /^[/<]/);
    else if (d.type === 'session.model_change') { if (data.newModel && data.newModel !== 'auto') c.model = data.newModel; }
    else if (d.type === 'session.usage_record') {
      c.each = true;
      const u = data.usage ?? data;
      call(d.id ?? ts, u.model || c.model, u);
    } else if (d.type === 'session.shutdown' && !c.each) {
      // Les anciennes versions ne notent qu'un cumul, à chaque fermeture : seule sa hausse compte
      for (const [name, { usage } = {}] of Object.entries(data.modelMetrics ?? {})) {
        if (!usage) continue;
        const peak = c.peaks[name] ?? (c.whole ? {} : null), now = Object.fromEntries(FIELDS.map((k) => [k, Math.max(num(usage[k]), num(peak?.[k]))]));
        c.peaks[name] = now;
        if (!peak) continue; // début de session perdu : ce premier cumul sert de point de départ
        const more = Object.fromEntries(FIELDS.map((k) => [k, now[k] - num(peak[k])]));
        more.cacheReadTokens = Math.min(more.cacheReadTokens, more.inputTokens);
        more.cacheWriteTokens = Math.min(more.cacheWriteTokens, more.inputTokens - more.cacheReadTokens);
        call(`${d.id ?? ts}:${name}`, name === 'auto' || !name ? data.currentModel || c.model : name, more);
      }
    }
  },
});
