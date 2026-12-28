// Quota ChatGPT, demandé à Codex : « codex app-server », la porte officielle de sa commande. C'est elle qui interroge OpenAI, avec sa propre connexion.
import { homedir } from 'node:os';
import { join } from 'node:path';
import { converse, findCommand, reading } from './commande.js';

/** La commande codex, ou celle que l'app ChatGPT embarque. */
export const findCodex = (home = homedir(), path) => findCommand('codex', { home, path, npm: '@openai/codex/bin/codex.js',
  extra: process.platform === 'win32' ? [join(process.env.LOCALAPPDATA ?? join(home, 'AppData/Local'), 'Programs/OpenAI/Codex/bin/codex.exe')] : ['/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'] });

/** Les fenêtres d'une réponse « account/rateLimits/read ». Certains modèles ont leur propre quota : seul celui de l'abonnement compte. */
export function windowsOf(result) {
  const one = result?.rateLimitsByLimitId?.codex ?? ((result?.rateLimits?.limitId ?? 'codex') === 'codex' ? result?.rateLimits : null);
  return [one?.primary, one?.secondary].filter((w) => Number.isFinite(w?.usedPercent) && w.windowDurationMins > 0)
    .map((w) => ({ minutes: w.windowDurationMins, used: w.usedPercent, resetsAt: w.resetsAt ? w.resetsAt * 1000 : null }));
}

async function ask(command) {
  try {
    const { result, error } = await converse(command, ['app-server'], { id: 1, method: 'initialize', params: { clientInfo: { name: 'maxxed', title: 'Maxxed', version: '1' } } },
      { method: 'initialized' }, { id: 2, method: 'account/rateLimits/read', params: { excludeResetCreditDetails: true } });
    if (error) return { error: 'Codex n’a pas donné de quota. Vérifie qu’il est connecté à ton compte ChatGPT : avec une clé API, il n’y en a pas.' };
    const windows = windowsOf(result);
    return windows.length ? { windows } : { error: 'Codex a répondu sans quota.' };
  } catch { return { error: 'Codex n’a pas répondu. S’il est ancien, mets-le à jour.' }; } // ses messages peuvent nommer le compte : ils ne sont pas répétés
}
export const quota = reading(ask);
