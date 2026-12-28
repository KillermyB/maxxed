// Les dossiers personnels de WSL, lus depuis Windows par \\wsl$. Voir docs/COUVERTURE-CLAUDE.md.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { WINDOWS } from './poste.js';
import { folders } from './readers/commun.js';

const KEEP = 5000, PAUSE = 10 * 60_000; // la liste sert aux lecteurs d'un même passage ; une commande qui ne répond pas n'est pas relancée aussitôt
const TURN = 55_000; // WSL s'endort après 15 s sans activité, et une lecture en est une : toutes les 10 s, fenêtre ouverte, il ne dormirait jamais
const turns = new Map();
const TOOLS = /^(docker-desktop|rancher-desktop|podman-)/; // des distributions sans personne dedans
let last = { until: 0, homes: Promise.resolve([]) };

/** La commande de WSL, par son chemin complet. Windows a un wsl.exe même sans WSL, qui proposerait de l'installer : celui-là n'est jamais lancé. */
export function wslCommand({ SystemRoot = 'C:\\Windows', ProgramW6432, ProgramFiles = 'C:\\Program Files' } = process.env, there = existsSync) {
  const own = join(ProgramW6432 ?? ProgramFiles, 'WSL', 'wsl.exe'), old = join(SystemRoot, 'System32', 'wsl.exe');
  if (there(own)) return own;
  return there(join(SystemRoot, 'System32', 'lxss', 'LxssManager.dll')) && there(old) ? old : null;
}

// Ouvrir \\wsl$\<nom> démarre la distribution : seules celles qui tournent déjà sont lues.
const running = (command) => new Promise((done, fail) => {
  const p = execFile(command, ['--list', '--running', '--quiet'], { timeout: 5000, windowsHide: true }, (e, stdout) => {
    if (e) return e.killed ? fail(e) : done([]); // rien ne tourne : une phrase et un code d'erreur
    done(stdout.replaceAll('\0', '').split(/\r?\n/).map((n) => n.trim()).filter((n) => /^[\w.-]+$/.test(n) && !TOOLS.test(n))); // UTF-16, sauf avec WSL_UTF8
  });
  p.stdin?.on('error', () => {}).end();
});

// Le dossier d'une autre personne, ou /root, refuse la lecture : il n'est pas à nous, donc pas « illisible » dans la couverture.
const open = (dir) => readdir(dir).then(() => true, () => false);
async function find(base, names) {
  const out = [];
  for (const name of names) {
    const root = join(base, name);
    for (const home of [...(await folders(join(root, 'home'))).map((u) => join(root, 'home', u)), join(root, 'root')]) if (await open(home)) out.push(home);
  }
  return out;
}
async function look() {
  const command = wslCommand();
  if (!command) return [];
  try { return await find('\\\\wsl$', await running(command)); } catch { last.until = Date.now() + PAUSE; return []; }
}

/** Dossiers personnels des distributions WSL en marche. TMT_WSL : un dossier qui remplace \\wsl$ (tests), ou vide pour ne rien lire.
 *  who : le lecteur qui analyse, servi une fois par minute au plus ; entre deux, il ne voit pas WSL et la base garde ses chiffres. */
export async function wslHomes(who) {
  const base = process.env.TMT_WSL;
  if (base) return find(base, await folders(base));
  if (!WINDOWS || base === '') return [];
  if (who) { if (Date.now() - (turns.get(who) ?? 0) < TURN) return []; turns.set(who, Date.now()); }
  if (Date.now() > last.until) { last = { until: Date.now() + KEEP, homes: null }; last.homes = look(); }
  return last.homes;
}

/** D'où vient un journal : les chemins qu'il contient sont ceux de Linux, à chercher sous `mount`. null : pas de WSL. */
export function wslPlace(path) {
  const base = process.env.TMT_WSL?.replaceAll('\\', '/').replace(/\/$/, ''), p = path.replaceAll('\\', '/');
  const start = base && p.startsWith(`${base}/`) ? base : /^\/\/wsl(\$|\.localhost)(?=\/)/i.exec(p)?.[0];
  const m = start && /^(\/[^/]+)(\/home\/[^/]+|\/root)(\/|$)/.exec(p.slice(start.length));
  return m ? { mount: start + m[1], home: m[2] } : null;
}
