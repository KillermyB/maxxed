// Ce que partagent les tests d'un système à l'autre.
import { execFileSync } from 'node:child_process';
import { chmodSync, statSync } from 'node:fs';

export const WINDOWS = process.platform === 'win32';
const EVERYONE = '*S-1-1-0', rule = (path, ...args) => execFileSync('icacls', [path, ...args], { stdio: 'ignore' });

/** Ferme un fichier ou un dossier à la lecture : droits Unix, ou refus explicite sous Windows. */
export const shut = (path) => (WINDOWS ? rule(path, '/deny', `${EVERYONE}:(RX)`) : chmodSync(path, 0));
export const reopen = (path) => (WINDOWS ? rule(path, '/remove:d', EVERYONE) : chmodSync(path, statSync(path).isDirectory() ? 0o755 : 0o644));
/** Un dossier où rien ne peut être écrit. */
export const freeze = (dir) => (WINDOWS ? rule(dir, '/deny', `${EVERYONE}:(OI)(CI)(W)`) : chmodSync(dir, 0o500));
export const thaw = (dir) => (WINDOWS ? rule(dir, '/remove:d', EVERYONE) : chmodSync(dir, 0o700));

/** Un hasard qui se répète : le même numéro donne toujours le même tirage. */
export function dice(seed) {
  let a = (seed * 2654435761) | 0;
  const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  return { next, int, chance: (p) => next() < p, pick: (l) => l[int(0, l.length - 1)] };
}
