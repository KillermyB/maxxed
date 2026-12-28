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
let last = { until: 0, names: null, homes: Promise.resolve([]) }; // names : les distributions en marche, null si WSL ne répond pas

/** La commande de WSL, par son chemin complet. Windows a un wsl.exe même sans WSL, qui proposerait de l'installer : celui-là n'est jamais lancé. */
export function wslCommand({ SystemRoot = 'C:\\Windows', ProgramW6432, ProgramFiles = 'C:\\Program Files' } = process.env, there = existsSync) {
  const own = join(ProgramW6432 ?? ProgramFiles, 'WSL', 'wsl.exe'), old = join(SystemRoot, 'System32', 'wsl.exe');
  if (there(own)) return own;
  return there(join(SystemRoot, 'System32', 'lxss', 'LxssManager.dll')) && there(old) ? old : null;
}

// Ouvrir \\wsl$\<nom> démarre la distribution : seules celles qui tournent déjà sont lues.
const list = (command, ...more) => new Promise((done, fail) => {
  const p = execFile(command, ['--list', '--quiet', ...more], { timeout: 5000, windowsHide: true }, (e, stdout) => {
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
function look() {
  if (Date.now() <= last.until) return last;
  const command = wslCommand(), now = last = { until: Date.now() + KEEP };
  now.names = command ? list(command, '--running').catch(() => { now.until = Date.now() + PAUSE; return null; }) : Promise.resolve([]);
  now.homes = now.names.then((names) => find('\\\\wsl$', names ?? []));
  return now;
}

/** Dossiers personnels des distributions WSL en marche. TMT_WSL : un dossier qui remplace \\wsl$ (tests), ou vide pour ne rien lire.
 *  who : le lecteur qui analyse, servi une fois par minute au plus ; entre deux, il ne voit pas WSL et la base garde ses chiffres. */
export async function wslHomes(who) {
  const base = process.env.TMT_WSL;
  if (base) return find(base, await folders(base));
  if (!WINDOWS || base === '') return [];
  if (who) { if (Date.now() - (turns.get(who) ?? 0) < TURN) return []; turns.set(who, Date.now()); }
  return look().homes;
}

/** Une distribution de ces journaux est installée mais arrêtée. Supprimée, elle ne compte plus. */
export const missing = (paths, on, all) => [...new Set(paths.map((p) => wslPlace(p)?.mount.split('/').at(-1)))].some((n) => n && !on.includes(n) && all.includes(n));
/** WSL dort-il, pour ces journaux déjà lus ? Demander la liste ne le réveille pas. Sans réponse, on ne sait pas : c'est oui. */
export async function wslAsleep(paths) {
  const now = look(), on = await now.names, command = wslCommand();
  if (!on) return true;
  if (!command || !missing(paths, on, paths.map((p) => wslPlace(p)?.mount.split('/').at(-1)))) return false;
  const all = await (now.all ??= list(command).catch(() => null)); // une seule demande pour tous les lecteurs du moment
  return !all || missing(paths, on, all);
}

const JOURNALS = new Set(['claude-code-local', 'claude-code-subagents', 'claude-code-cloud', 'codex-sessions', 'codex-archived', 'codex-reviews']); // les lignes de la couverture tirées des journaux
/** WSL dort : ce que ses journaux disaient à la dernière lecture (was) complète ce qu'on trouve sans eux (now). */
export const whileAsleep = {
  detect: (was, now) => (was.found ? { found: true, sessions: Math.max(was.sessions, now.sessions ?? 0), lastUsed: Math.max(was.lastUsed, now.lastUsed ?? 0) || null } : now),
  limits: (was, now) => { const key = (l) => `${l.provider} ${l.minutes} ${l.model ?? ''}`, of = new Map(was.map((l) => [key(l), l])); for (const l of now) if (!(of.get(key(l))?.at > l.at)) of.set(key(l), l); return [...of.values()]; },
  coverage: (was, now) => {
    const kept = was.filter((i) => JOURNALS.has(i.id)), out = now.map((i) => kept.find((k) => k.id === i.id) ?? i);
    out.splice(1, 0, ...kept.filter((k) => !now.some((i) => i.id === k.id)));
    return out;
  },
};

/** D'où vient un journal : les chemins qu'il contient sont ceux de Linux, à chercher sous `mount`. null : pas de WSL. */
export function wslPlace(path) {
  const base = process.env.TMT_WSL?.replaceAll('\\', '/').replace(/\/$/, ''), p = path.replaceAll('\\', '/');
  const start = base && p.startsWith(`${base}/`) ? base : /^\/\/wsl(\$|\.localhost)(?=\/)/i.exec(p)?.[0];
  const m = start && /^(\/[^/]+)(\/home\/[^/]+|\/root)(\/|$)/.exec(p.slice(start.length));
  return m ? { mount: start + m[1], home: m[2] } : null;
}
