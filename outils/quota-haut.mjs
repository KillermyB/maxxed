// Un quota de semaine à 83 %, écrit comme Codex l'écrit : de quoi voir une alerte.   node outils/quota-haut.mjs <maison>
import { appendFileSync, globSync, statSync } from 'node:fs';
import { join } from 'node:path';
const list = globSync(join(process.argv[2], '.codex/sessions/**/rollout-*.jsonl')).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs), s = Math.floor(Date.now() / 1000);
appendFileSync(list[0], JSON.stringify({ timestamp: new Date().toISOString(), type: 'event_msg', payload: { type: 'token_count', info: null, rate_limits: { limit_id: 'codex', primary: { used_percent: 40, window_minutes: 300, resets_at: s + 7200 }, secondary: { used_percent: 83, window_minutes: 10080, resets_at: s + 2 * 86400 } } } }) + '\n');
console.log(list[0]);
