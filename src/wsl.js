// Les dossiers personnels de WSL, lus depuis Windows par \\wsl$. Voir docs/COUVERTURE-CLAUDE.md.
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { WINDOWS } from './poste.js';
import { folders } from './readers/commun.js';

const run = promisify(execFile), KEEP = 30_000;
const TOOLS = /^(docker-desktop|rancher-desktop|podman-)/; // des distributions sans personne dedans
let last = { at: -Infinity, homes: Promise.resolve([]) };

// Ouvrir \\wsl$\<nom> démarre la distribution : seules celles qui tournent déjà sont lues.
async function running() {
  try {
    const { stdout } = await run('wsl.exe', ['--list', '--running', '--quiet'], { timeout: 5000, windowsHide: true });
    return stdout.replaceAll('\0', '').split(/\r?\n/).map((n) => n.trim()).filter((n) => /^[\w.-]+$/.test(n) && !TOOLS.test(n)); // UTF-16, sauf avec WSL_UTF8
  } catch { return []; } // WSL absent, ou rien ne tourne
}

async function find(base) {
  const out = [];
  for (const name of base ? await folders(base) : await running()) {
    const root = join(base ?? '\\\\wsl$', name);
    out.push(...(await folders(join(root, 'home'))).map((u) => join(root, 'home', u)), join(root, 'root'));
  }
  return out;
}

/** Dossiers personnels des distributions WSL en marche. TMT_WSL : un dossier qui remplace \\wsl$ (tests), ou vide pour ne rien lire. */
export function wslHomes() {
  const base = process.env.TMT_WSL;
  if (base) return find(base);
  if (!WINDOWS || base === '') return Promise.resolve([]);
  if (Date.now() - last.at > KEEP) last = { at: Date.now(), homes: find() };
  return last.homes;
}

/** D'où vient un journal : les chemins qu'il contient sont ceux de Linux, à chercher sous `mount`. null : pas de WSL. */
export function wslPlace(path) {
  const base = process.env.TMT_WSL?.replaceAll('\\', '/').replace(/\/$/, ''), p = path.replaceAll('\\', '/');
  const start = base && p.startsWith(`${base}/`) ? base : /^\/\/wsl(\$|\.localhost)(?=\/)/i.exec(p)?.[0];
  const m = start && /^(\/[^/]+)(\/home\/[^/]+|\/root)(\/|$)/.exec(p.slice(start.length));
  return m ? { mount: start + m[1], home: m[2] } : null;
}
