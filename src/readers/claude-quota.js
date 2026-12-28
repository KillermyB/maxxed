// Quota du compte Claude, lu dans le cache web de l'app Claude : la réponse de son propre panneau d'usage.
// Aucun jeton, aucun cookie, aucune requête. Seules les réponses « …/api/organizations/<id>/usage » sont ouvertes en entier ;
// des autres fichiers, on ne lit que l'adresse. Format : Simple Cache de Chromium, corps en zstd.
// Sous Windows, Chromium range son cache autrement : rien n'y est trouvé, et l'historique d'usage de l'app donne seul le quota.
// Méthode reprise de Codenotch (MIT, © 2026 Vinz) : https://github.com/vinzdg/codenotch
import { execFile } from 'node:child_process';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { zstdDecompressSync } from 'node:zlib';
import { WINDOWS } from '../poste.js';

const MAGIC = 0xfcfb6d1ba7725c30n, HEADER = 24, MAX_KEY = 400, MAX_ENTRY = 256 * 1024;
const USAGE = /^\S*https:\/\/claude\.ai\/api\/organizations\/([^/?#]+)\/usage(?:[?#]|$)/;
const run = promisify(execFile);

/** L'organisation d'une réponse d'usage, d'après l'adresse au début du fichier. null pour tout autre fichier. */
function orgOf(head) {
  if (head.length < HEADER || head.readBigUInt64LE(0) !== MAGIC) return null;
  const size = head.readUInt32LE(12);
  return size && size <= MAX_KEY && HEADER + size <= head.length ? USAGE.exec(head.toString('utf8', HEADER, HEADER + size))?.[1] ?? null : null;
}

async function bytes(path, max) {
  const fh = await open(path).catch(() => null);
  if (!fh) return null;
  try {
    const { buffer, bytesRead } = await fh.read(Buffer.alloc(max), 0, max, 0);
    return { data: buffer.subarray(0, bytesRead), mtimeMs: (await fh.stat()).mtimeMs };
  } catch { return null; } finally { await fh.close(); }
}

async function readEntry(path) {
  const file = await bytes(path, MAX_ENTRY), org = file && orgOf(file.data);
  if (!org) return null;
  try {
    const body = JSON.parse(zstdDecompressSync(file.data.subarray(HEADER + file.data.readUInt32LE(12)), { maxOutputLength: 1 << 20 }).toString());
    // L'heure de la réponse suit le corps, parmi les en-têtes séparés par des octets nuls.
    const date = Date.parse(/\0date:([^\0]+)/i.exec(file.data.toString('latin1'))?.[1]);
    const windows = windowsOf(body);
    return windows.length ? { org, at: date || Math.round(file.mtimeMs), windows } : null;
  } catch { return null; } // réécrit pendant la lecture, ou format changé
}

/** Les fenêtres d'une réponse d'usage : 5 heures, semaine, et semaine d'un modèle dès qu'elle est entamée. */
export function windowsOf(body) {
  const out = [], add = (minutes, used, resets, model) => {
    if (Number.isFinite(used) && !out.some((w) => w.minutes === minutes && w.model === model)) out.push({ minutes, used, resetsAt: Date.parse(resets) || null, ...(model && { model }) });
  };
  for (const l of Array.isArray(body?.limits) ? body.limits : []) {
    if (l?.kind === 'session') add(300, l.percent, l.resets_at);
    else if (l?.kind === 'weekly_all') add(10080, l.percent, l.resets_at);
    else if (l?.kind === 'weekly_scoped' && l.percent > 0 && l.scope?.model?.display_name) add(10080, l.percent, l.resets_at, String(l.scope.model.display_name));
  }
  add(300, body?.five_hour?.utilization, body?.five_hour?.resets_at);
  add(10080, body?.seven_day?.utilization, body?.seven_day?.resets_at);
  return out;
}

// L'app Claude alterne entre plusieurs adresses d'usage, donc plusieurs fichiers : tous sont relus, le plus récent compte.
const known = new Map(); // dossier → { files, looked }
async function find(dir) {
  if (WINDOWS) return [];
  const seen = known.get(dir) ?? { files: new Set(), looked: 0 }, now = Date.now();
  known.set(dir, seen);
  if (seen.files.size && now - seen.looked < 5 * 60_000) return seen.files;
  // D'abord un jour, puis une semaine si rien n'est trouvé ; ensuite, seulement ce qui a changé depuis.
  for (const minutes of seen.looked ? [Math.ceil((now - seen.looked) / 60_000) + 1] : [1440, 10080]) {
    const { stdout } = await run('/usr/bin/find', ['-L', dir, '-maxdepth', '1', '-name', '*_0', '-mmin', `-${minutes}`, '-size', `-${MAX_ENTRY / 512}`], { maxBuffer: 1 << 26 }).catch(() => ({ stdout: '' }));
    const paths = stdout.split('\n').filter(Boolean);
    let i = 0;
    await Promise.all(Array.from({ length: 8 }, async () => {
      while (i < paths.length) { const path = paths[i++], head = await bytes(path, HEADER + MAX_KEY); if (head && orgOf(head.data)) seen.files.add(path); }
    }));
    if (seen.files.size) break;
  }
  seen.looked = now;
  return seen.files;
}

/** Le dernier relevé d'usage gardé par l'app Claude : { org, at, windows }, ou null. */
export async function cachedUsage(app) {
  const all = await Promise.all([...await find(join(app, 'Cache/Cache_Data'))].map(readEntry));
  return all.reduce((a, b) => (b && !(a?.at >= b.at) ? b : a), null);
}
