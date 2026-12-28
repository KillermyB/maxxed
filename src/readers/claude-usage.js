// Quota Claude, demandé à Claude Code : sa commande « /usage », sans ouvrir de conversation. C'est elle qui interroge Anthropic, avec sa propre connexion.
// Arguments et format repris de Codenotch (MIT, © 2026 Vinz) : https://github.com/vinzdg/codenotch
import { homedir } from 'node:os';
import { findCommand, output, reading } from './commande.js';

export const findClaude = (home = homedir(), path) => findCommand('claude', { home, path, npm: '@anthropic-ai/claude-code/bin/claude.exe' });
const SINCE = [2, 1, 259]; // avant cette version, la réponse n'a pas été vue
const LINE = /^\s*(?:Current\s+)?(?:(session)|week(?:ly)?\s*\(([^)]+)\)):\s*(\d+(?:\.\d+)?)%\s*used(.*)$/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** « Dec 17 at 9am (Europe/Paris) » : l'instant. L'année n'est pas écrite, la plus proche de maintenant est prise. */
export function resetOf(text, now = Date.now()) {
  const m = /resets(?:\s+at)?\s+([A-Z]{3})[a-z]*\s+(\d{1,2})\s+at\s+(\d{1,2})(?::(\d{2}))?\s*([ap])m(?:\s*\(([^)]+)\))?/i.exec(text), month = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  if (month < 0) return null;
  const hour = (Number(m[3]) % 12) + (m[5].toLowerCase() === 'p' ? 12 : 0), year = new Date(now).getUTCFullYear();
  let clock;
  try { clock = new Intl.DateTimeFormat('en-US', { timeZone: m[6], hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }); } catch { return null; } // fuseau inconnu
  const shown = (t) => { const p = Object.fromEntries(clock.formatToParts(t).map((x) => [x.type, Number(x.value)])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute); };
  return [year - 1, year, year + 1].map((y) => { const wall = Date.UTC(y, month, Number(m[2]), hour, Number(m[4] ?? 0)); let t = wall; for (let i = 0; i < 2; i++) t += wall - shown(t); return t; })
    .reduce((a, b) => (Math.abs(b - now) < Math.abs(a - now) ? b : a));
}

/** Les fenêtres écrites par « /usage ». Celle d'un modèle n'est gardée que si elle est entamée, comme ailleurs dans Maxxed. */
export function windowsOf(text, now = Date.now()) {
  const out = [];
  for (const line of text.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').split(/\r?\n/)) {
    const m = LINE.exec(line);
    if (!m) continue;
    const model = m[1] || /^all models$/i.test(m[2]) ? null : m[2].slice(0, 40), minutes = m[1] ? 300 : 10080, used = Number(m[3]);
    if ((model && !used) || out.some((w) => w.minutes === minutes && (w.model ?? null) === model)) continue;
    out.push({ minutes, used, resetsAt: resetOf(m[4], now), ...(model && { model }) });
  }
  return out;
}

async function ask(command) {
  try {
    const v = /(\d+)\.(\d+)\.(\d+)/.exec(await output(command, ['--version']))?.slice(1).map(Number), i = v?.findIndex((x, k) => x !== SINCE[k]) ?? 0;
    if (!v || (i >= 0 && v[i] < SINCE[i])) return { error: 'Claude Code est trop ancien : mets-le à jour.' };
    let signed = false;
    try { signed = JSON.parse(await output(command, ['auth', 'status'])).loggedIn === true; } catch { /* réponse illisible : comptée comme non connectée */ }
    if (!signed) return { error: 'La commande « claude » n’est pas connectée à ton compte. Lance « claude auth login » dans un terminal pour la connecter.' };
    const windows = windowsOf(await output(command, ['--print', '--no-session-persistence', '--strict-mcp-config', '--settings', 'reglages.json', '/usage']));
    return windows.length ? { windows } : { error: 'Claude Code n’a donné aucun quota. Avec une clé API, il n’y en a pas.' };
  } catch { return { error: 'Claude Code n’a pas répondu.' }; }
}
export const quota = reading(ask);
