// Quota d'Antigravity, demandé à la commande de Google : « agy usage --json ». C'est elle qui interroge Google, avec sa propre connexion.
// Maxxed n'ouvre ni jeton ni cookie, et ne lance la commande que si la personne l'a accepté dans la couverture.
import { execFile } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile), EVERY = 10 * 60_000, SINCE = [1, 5, 22]; // avant cette version, « usage » partirait comme une demande au modèle
const MINUTES = { '5h': 300, weekly: 10080 };

/** La commande agy, là où l'installeur de Google la pose, ou dans le PATH. null si elle n'y est pas. */
export function findAgy(home = homedir(), path = process.env.PATH ?? '') {
  for (const p of [join(home, '.local/bin/agy'), '/opt/homebrew/bin/agy', '/usr/local/bin/agy', ...path.split(delimiter).filter(Boolean).map((d) => join(d, 'agy'))]) {
    try { accessSync(p, constants.X_OK); return p; } catch { /* pas ici */ }
  }
  return null;
}

/** Les fenêtres d'une réponse de « agy usage --json ». Un groupe par famille de modèles, chacun avec ses cinq heures et sa semaine. */
export function windowsOf(report) {
  if (report?.status !== 'SUCCESS' || report.command?.name !== 'usage') return [];
  return (Array.isArray(report.command.data?.groups) ? report.command.data.groups : []).flatMap((g) => {
    const name = String(g?.name ?? '').replace(/ models$/i, '').replace(' and ', ' et ').slice(0, 40), main = /^gemini$/i.test(name);
    return (Array.isArray(g?.buckets) ? g.buckets : []).filter((b) => b && !b.disabled && MINUTES[b.window] && Number.isFinite(b.remaining_fraction))
      .map((b) => ({ minutes: MINUTES[b.window], used: Math.round((1 - Math.min(1, Math.max(0, b.remaining_fraction))) * 1000) / 10, resetsAt: Date.parse(b.reset_time) || null, label: main || !name ? 'Antigravity' : `Antigravity, ${name}`, ...(!main && name && { model: name }) }));
  });
}

let last = { at: 0, windows: [], error: null }, busy = null;
async function ask(agy) {
  // Déconnectée, la commande pourrait vouloir ouvrir une page de connexion : ici, elle ne trouve aucun navigateur à lancer.
  const dir = await mkdtemp(join(tmpdir(), 'maxxed-agy-'));
  try {
    for (const n of ['open', 'xdg-open', 'navigateur']) { await writeFile(join(dir, n), '#!/bin/sh\nexit 1\n'); await chmod(join(dir, n), 0o700); }
    const options = { timeout: 30_000, maxBuffer: 1 << 20, cwd: dir, env: { ...process.env, PATH: [dir, '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(delimiter), BROWSER: join(dir, 'navigateur'), AGY_CLI_DISABLE_AUTO_UPDATE: 'true', NO_COLOR: '1' } };
    const go = async (...args) => { const p = run(agy, args, options); p.child.stdin?.end(); return (await p).stdout; };
    const v = /(\d+)\.(\d+)\.(\d+)/.exec(await go('--version'))?.slice(1).map(Number), i = v?.findIndex((x, k) => x !== SINCE[k]) ?? 0;
    if (!v || (i >= 0 && v[i] < SINCE[i])) return { error: 'La commande « agy » est trop ancienne : mets-la à jour.' };
    const windows = windowsOf(JSON.parse(await go('usage', '--json')));
    return windows.length ? { windows } : { error: '« agy usage » n’a donné aucun quota. Avec une clé API, il n’y en a pas.' };
  } catch { return { error: '« agy usage » n’a pas répondu. Ouvre « agy » une fois pour vérifier que tu es connecté.' }; } // sa sortie peut nommer le compte : elle n'est pas répétée
  finally { await rm(dir, { recursive: true, force: true }); }
}
/** Le dernier relevé, repris toutes les dix minutes au plus : { at, windows, error }. */
export async function usage(agy, now = Date.now()) {
  if (now - (last.asked ?? 0) < EVERY && last.agy === agy) return busy ?? last;
  last = { ...last, asked: now, agy };
  return busy = ask(agy).then(({ windows, error }) => { last = windows ? { at: now, windows, error: null, asked: now, agy } : { ...last, error }; return last; }).finally(() => { busy = null; });
}
