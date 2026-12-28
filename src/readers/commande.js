// Demander un quota à la commande officielle d'un outil, avec sa propre connexion : Maxxed n'ouvre ni jeton, ni cookie, ni trousseau.
// Rien n'est lancé sans l'accord de la personne.
import { execFile, spawn } from 'node:child_process';
import { accessSync, constants, existsSync, readdirSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { WINDOWS } from '../poste.js';
import { dataDir } from '../store.js';

export const HALF_HOUR = 30 * 60_000;
const ls = (dir) => { try { return readdirSync(dir); } catch { return []; } };

/** Où trouver une commande : là où son installeur la pose, dans le PATH, puis chez npm. L'app est ouverte par le Finder, son PATH ne suffit pas.
 *  npm : fichier à lancer dans son paquet, sous Windows, où ses raccourcis .cmd demanderaient un interpréteur. */
export function findCommand(name, { home = homedir(), path = process.env.PATH ?? '', extra = [], npm, windows = WINDOWS } = {}) {
  const onPath = path.split(delimiter).filter(Boolean);
  const files = windows
    ? [join(home, '.local/bin', `${name}.exe`), ...extra, ...onPath.map((d) => join(d, `${name}.exe`)), ...(npm ? [join(home, 'AppData/Roaming/npm'), ...onPath].map((d) => join(d, 'node_modules', npm)) : [])]
    : [...[join(home, '.local/bin'), join(home, '.bun/bin'), join(home, '.volta/bin'), join(home, '.npm-global/bin'), join(home, 'Library/pnpm'), '/opt/homebrew/bin', '/usr/local/bin', ...onPath,
      ...ls(join(home, '.nvm/versions/node')).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map((v) => join(home, '.nvm/versions/node', v, 'bin'))].map((d) => join(d, name)), ...extra];
  return files.find((f) => { try { accessSync(f, windows ? constants.F_OK : constants.X_OK); return true; } catch { return false; } }) ?? null;
}

/** L'environnement d'une commande : celui de la personne, sans les clés ni les jetons d'un autre programme. Aucune page ne peut s'ouvrir. */
function surroundings(command, guard) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDECODE$|CLAUDE_CODE_|ANTHROPIC_|OPENAI_|CODEX_(?!HOME$))/i.test(k) && k.toUpperCase() !== 'PATH'));
  const path = [guard, dirname(command), ...(process.env.PATH ?? '').split(delimiter), ...(WINDOWS ? [] : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin']), dirname(process.execPath)];
  return { ...env, PATH: [...new Set(path.filter(Boolean))].join(delimiter), BROWSER: join(guard, 'navigateur'), NO_COLOR: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' };
}
/** Un dossier à elles, toujours le même : Claude Code garde une trace de chaque dossier où il est lancé. */
async function bench() {
  const dir = join(dataDir(), 'commandes');
  if (existsSync(join(dir, 'reglages.json'))) return dir;
  await mkdir(dir, { recursive: true, mode: 0o700 });
  for (const n of WINDOWS ? [] : ['open', 'xdg-open', 'navigateur']) await writeFile(join(dir, n), '#!/bin/sh\nexit 1\n', { mode: 0o700 });
  await writeFile(join(dir, 'reglages.json'), '{"disableAllHooks":true}\n');
  return dir;
}
const launch = async (command, args) => {
  const dir = await bench(), script = command.endsWith('.js');
  return [script ? process.execPath : command, script ? [command, ...args] : args, { cwd: dir, env: surroundings(command, dir), windowsHide: true }];
};

/** Ce qu'une commande écrit, même si elle finit en erreur. Lance si elle ne part pas ou dépasse le délai. */
export async function output(command, args, timeout = 30_000) {
  const [file, list, options] = await launch(command, args);
  return new Promise((done, fail) => {
    const p = execFile(file, list, { ...options, timeout, maxBuffer: 1 << 20 }, (e, stdout) => (e && (e.killed || typeof e.code !== 'number') ? fail(e) : done(stdout)));
    p.stdin?.on('error', () => {}).end();
  });
}

/** Une question à une commande qui parle en lignes JSON : la réponse, ou une erreur. Fermer son entrée suffit à l'arrêter. */
export async function converse(command, args, hello, ready, question, timeout = 20_000) {
  const [file, list, options] = await launch(command, args), p = spawn(file, list, { ...options, stdio: ['pipe', 'pipe', 'ignore'] });
  const send = (o) => p.stdin.write(`${JSON.stringify(o)}\n`);
  let timer;
  try {
    return await new Promise((done, fail) => {
      let rest = '';
      timer = setTimeout(() => fail(new Error('délai')), timeout);
      p.on('error', fail).on('exit', () => fail(new Error('arrêt')));
      p.stdin.on('error', fail);
      p.stdout.setEncoding('utf8').on('data', (text) => {
        const lines = (rest + text).split('\n');
        rest = lines.pop();
        if (rest.length > 1 << 20) return fail(new Error('réponse trop longue'));
        for (const line of lines) {
          let m; try { m = JSON.parse(line); } catch { continue; }
          if (m.id === hello.id) { if (m.error) return fail(new Error('refus')); send(ready); send(question); }
          else if (m.id === question.id) return done(m);
        }
      });
      send(hello);
    });
  } finally {
    clearTimeout(timer);
    p.stdin.end();
    setTimeout(() => p.kill(), 2000).unref();
  }
}

/** Un relevé repris toutes les demi-heures au plus. fresh : l'heure d'un relevé déjà connu par ailleurs, qui évite la question. */
export function reading(ask) {
  const none = { at: 0, asked: 0, windows: [], error: null };
  let last = none, busy = null;
  return {
    get last() { return last; },
    forget() { last = none; },
    async read(command, { fresh = 0, now = Date.now() } = {}) {
      if (busy) return busy;
      if (now - Math.max(last.asked, fresh) < HALF_HOUR) return last;
      last = { ...last, asked: now };
      return busy = ask(command).then(({ windows, error }) => (last = windows ? { at: Date.now(), asked: now, windows, error: null } : { ...last, error })).finally(() => { busy = null; });
    },
  };
}

/** La ligne de la couverture et des réglages : d'où vient le quota, ce qui est demandé et à qui, et le bouton. known : un quota est déjà lu sur ce Mac. */
export function consent({ id, label, provider, key, settings, command, last, known, from, offer, given }) {
  const line = (status, detail, action, on) => ({ id, label, provider, status, detail, action: { label: action, kind: 'reglage', patch: { [key]: !on } } });
  if (!settings?.[key]) return command ? line(known ? 'measured' : 'uncovered', `${known ? `${from} ` : ''}${offer}`, 'Relever toutes les 30 minutes', false) : null;
  const error = command ? last.error : 'Sa commande est introuvable sur ce Mac.';
  return line(error && !known ? 'uncovered' : 'measured', error ? `${known ? `${from} ` : ''}${error}` : given, 'Arrêter', true);
}
/** L'accord vaut pour une lecture : sans lui, rien n'est lancé et le relevé est oublié. Le plus récent des deux l'emporte. */
export async function newest(quota, command, allowed, local, provider) {
  if (!allowed || !command) { quota.forget(); return local; }
  const { at, windows } = await quota.read(command, { fresh: Math.max(0, ...local.map((l) => l.at)) });
  return windows.length && !local.some((l) => l.at >= at) ? windows.map((w) => ({ provider, ...w, at })) : local;
}
/** Une réponse lente ne retient pas l'inventaire. */
export const patient = (promise, ms = 8000) => Promise.race([promise, new Promise((r) => { setTimeout(r, ms).unref(); })]);
