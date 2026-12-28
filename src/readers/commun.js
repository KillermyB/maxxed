// Ce que partagent les lecteurs. Voir docs/COUVERTURE-*.md.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { open, readFile, readdir, realpath, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { BroadcastChannel, isMainThread } from 'node:worker_threads';
import { gunzipSync, zstdDecompressSync } from 'node:zlib';

// Aucun appel n'approche ces mille milliards de tokens : au-delà, le journal est abîmé, et SQLite ne saurait plus rendre la somme.
export const MOST = 1e12;
export const num = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
export const plural = (n, one, many) => `${n.toLocaleString('fr-FR')} ${n > 1 ? many : one}`;
export const oneLine = (s) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > 120 ? `${t.slice(0, 119)}…` : t || null;
};
export const lastUse = (files) => files.reduce((m, f) => Math.max(m ?? 0, Math.round(f.mtimeMs)), null);

// --- Fichiers ---------------------------------------------------------------

const absent = (e) => ['ENOENT', 'ENOTDIR', 'ELOOP'].includes(e.code);

export const folders = (dir, closed) => readdir(dir, { withFileTypes: true })
  .then((l) => l.filter((d) => d.isDirectory()).map((d) => d.name), (e) => { if (!absent(e)) closed?.add(dir); return []; });

// L'analyse a son propre fil et n'y fait attendre personne : elle regarde les fichiers directement, moins cher que par des promesses.
const LOOK = isMainThread ? { realpath, readdir, stat }
  : { realpath: async (p) => realpathSync.native(p), readdir: async (p, o) => readdirSync(p, o), stat: async (p) => statSync(p) };

/**
 * Fichiers sous dir dont le chemin relatif répond à wanted, dans l'ordre des noms. Le parcours va dossier par dossier :
 * celui qui refuse la lecture est noté dans closed, les autres sont lus. seen : dossiers déjà parcourus, liens compris.
 */
export async function listFiles(dir, wanted, { deep = true, closed = new Set(), seen = new Set() } = {}) {
  const out = [];
  // real : le vrai chemin, déjà connu pour un dossier ordinaire ; seuls le départ et les liens sont à résoudre
  const visit = async (folder, rel, real) => {
    const refused = (e) => { if (!absent(e)) closed.add(folder); return null; };
    real ??= await LOOK.realpath(folder).catch(refused);
    if (!real || seen.has(real)) return;
    seen.add(real);
    for (const d of await LOOK.readdir(folder, { withFileTypes: true }).catch(refused) ?? []) {
      const path = join(folder, d.name), name = rel + d.name;
      if (d.isFile() && !wanted.test(name)) continue;
      const s = d.isDirectory() ? d : await LOOK.stat(path).catch(refused);
      if (s?.isDirectory()) { if (deep) await visit(path, `${name}/`, s === d ? join(real, d.name) : null); }
      else if (s?.isFile() && wanted.test(name)) out.push({ path, rel: name, size: s.size, mtimeMs: s.mtimeMs });
    }
  };
  await visit(dir, '');
  return out.sort((a, b) => (a.rel < b.rel ? -1 : 1));
}

/** Empreinte des octets qui précèdent la reprise : détecte un journal réécrit sur place. */
export async function tailHash(path, offset, size = 256) {
  const len = Math.min(size, offset);
  if (!len) return '';
  const fh = await open(path);
  try {
    const { buffer, bytesRead } = await fh.read(Buffer.alloc(len), 0, len, offset - len);
    return createHash('sha1').update(buffer.subarray(0, bytesRead)).digest('hex').slice(0, 16);
  } finally { await fh.close(); }
}

const HEAVY = 1 << 28; // 256 Mo : aucune ligne ni aucun document d'un agent n'en approche, et au-delà la mémoire du Mac y passerait
export const tooHeavy = (f) => f.size > HEAVY;

/** Une ligne plus longue que `most` est passée sans être gardée en mémoire. */
export async function* completeLines(path, start, end, onBytes, most = HEAVY) {
  if (start >= end) return;
  let rest = [];
  let pos = start, held = 0, lost = 0;
  for await (const chunk of createReadStream(path, { start, end: end - 1, highWaterMark: 1 << 20 })) {
    let from = 0;
    for (let nl = chunk.indexOf(10); nl !== -1; nl = chunk.indexOf(10, from)) {
      const part = chunk.subarray(from, nl);
      const line = rest.length ? Buffer.concat([...rest, part]) : part;
      rest = [];
      pos += lost + line.length + 1;
      from = nl + 1;
      const cut = lost > 0;
      held = lost = 0;
      if (!cut) yield { line, end: pos };
    }
    if (from < chunk.length) { rest.push(chunk.subarray(from)); held += chunk.length - from; }
    if (held > most) { lost += held; held = 0; rest = []; }
    onBytes(chunk.length);
  }
}

/**
 * Ouvre la base d'un autre outil sans rien laisser à côté : fermée, elle est lue comme un fichier figé, sinon SQLite
 * créerait un -wal et un -shm. Des écritures en attente ne se lisent que si l'outil tourne, donc si son -shm est là.
 * Par le réseau, \\wsl$ compris, toujours figée : ouverte pour de bon, SQLite la dit verrouillée et n'en lit rien.
 */
export function openBase(path) {
  const far = /^[\\/]{2}/.test(path), live = !far && statSync(`${path}-wal`, { throwIfNoEntry: false })?.size > 0 && existsSync(`${path}-shm`);
  // SQLite refuse file://serveur/… : le serveur passe dans le chemin
  const url = far ? `file://${encodeURI(path.replaceAll('\\', '/')).replace(/[?#]/g, encodeURIComponent)}` : pathToFileURL(path);
  return new DatabaseSync(live ? path : `${url}?immutable=1`, { readOnly: true });
}

// --- Ce qui n'a pas pu être lu ------------------------------------------------

// L'analyse a son propre fil, la couverture est faite dans celui du service : ce canal dit à l'une ce que l'autre a sauté.
const channel = new BroadcastChannel('maxxed-journaux-sautes');
const skips = new Map();
channel.onmessage = ({ data: [reader, n] }) => skips.set(reader, n);
channel.unref();
export const tellSkipped = (reader, n) => channel.postMessage([reader, n]);
export const skippedBy = (reader) => skips.get(reader) ?? 0;

/** En une phrase, ce qu'une source n'a pas pu lire. */
export function gaps(skipped, closed) {
  const list = [skipped && plural(skipped, 'journal illisible', 'journaux illisibles'),
    closed.size && plural(closed.size, 'dossier illisible', 'dossiers illisibles')].filter(Boolean);
  return list.length ? ` Il manque ${list.join(' et ')}.` : '';
}

// --- Journaux des autres agents -----------------------------------------------

// Un journal archivé et compressé ne grandit plus : il est lu d'un bloc
const unpack = { gz: gunzipSync, zst: zstdDecompressSync };
function* packedLines(bytes, open, size) {
  const text = open(bytes, { maxOutputLength: 1 << 29 });
  for (let from = 0, nl; from < text.length; from = nl + 1) {
    nl = text.indexOf(10, from);
    if (nl === -1) nl = text.length;
    yield { line: text.subarray(from, nl), end: size };
  }
}

/** Un journal lu par une version corrigée d'un lecteur doit l'être de nouveau en entier. */
export const outdated = (old, version) => Boolean(old) && old.carry?.v !== version;

/**
 * Lit un journal par session, en reprenant là où la dernière lecture s'est arrêtée. Un .json est un document entier.
 * wanted : une ligne sans aucun de ces textes est écartée sans être analysée ; start(f) : état neuf d'un journal ;
 * consume(d, c, push) : une ligne analysée ; push.forget() oublie ce que cette lecture a trouvé jusque-là.
 * version : à changer quand une correction doit s'appliquer aux journaux déjà lus. Ils sont alors relus en entier et remplacés.
 * Sinon, jamais de reset : ces agents réécrivent parfois un journal sans tous ses messages, alors que les appels ont eu lieu.
 * Leurs identifiants stables suffisent à ne rien compter deux fois.
 */
export async function* scanJournals({ files, list, onProgress, onSkip, wanted, start, consume, version }) {
  const marks = wanted.map((w) => Buffer.from(w));
  const todo = list.filter((f) => { const p = files.get(f.path); return !p || p.size !== f.size || p.mtimeMs !== f.mtimeMs || outdated(p, version); });
  const total = todo.reduce((s, f) => s + f.size, 0);
  let done = 0;
  onProgress({ done, total });
  for (const f of todo) {
    const old = files.get(f.path), again = outdated(old, version), packed = unpack[f.path.split('.').pop()], whole = f.path.endsWith('.json') || Boolean(packed);
    const events = new Map(), push = (e) => events.set(e.id, e);
    push.forget = () => events.clear();
    let c, offset = 0;
    try {
      if (whole && tooHeavy(f)) throw new Error('journal trop lourd');
      if (!whole && !again && old?.carry && f.size >= old.offset && await tailHash(f.path, old.offset) === old.carry.tail) {
        c = structuredClone(old.carry);
        offset = old.offset;
      } else c = start(f);
      for await (const { line, end } of packed ? packedLines(await readFile(f.path), packed, f.size) : whole ? [{ line: await readFile(f.path), end: f.size }] : completeLines(f.path, offset, f.size, () => {})) {
        offset = end;
        if (!marks.some((w) => line.includes(w))) continue;
        let d;
        try { d = JSON.parse(line.toString('utf8')); } catch { continue; }
        if (d && typeof d === 'object') consume(d, c, push);
      }
      if (version) c.v = version;
      if (!whole) c.tail = await tailHash(f.path, offset);
    } catch (e) {
      if (!absent(e)) onSkip(); // illisible ou anormal : réessayé au prochain passage, sans arrêter les autres
      continue;
    }
    onProgress({ done: done += f.size, total });
    const sessionTitle = c.name ?? c.first ?? null;
    yield { file: { path: f.path, size: f.size, mtimeMs: f.mtimeMs, offset, carry: c }, reset: again, events: [...events.values()].map((e) => ({ ...e, sessionTitle })) };
  }
}

/** Premier message de la personne, à défaut de titre. content : texte, bloc ou liste de blocs. */
export function firstText(content, ignored = /^$/) {
  for (const part of [content].flat()) {
    const text = (typeof part === 'string' ? part : part?.text)?.trim?.();
    if (text && !ignored.test(text)) return oneLine(text);
  }
  return null;
}

export const providerOf = (name) => /^(anthropic|openai|google)/.exec(name ?? '')?.[1] ?? 'autre';

/** Les passerelles (OpenRouter, Bedrock, Vertex) renomment les modèles : on rend le nom du fabricant, sinon aucun tarif ne répond. */
export function modelOf(raw) {
  const m = String(raw || 'inconnu').slice(0, 200).replace(/^.*\//, '').replace(/^(?:[a-z-]+\.)?anthropic\./, '');
  if (!m.startsWith('claude-')) return m;
  return m.replace(/-v\d+(?::\d+)?$/, '').replace(/@default$/, '').replace(/@(?=\d{8}$)/, '-').replace(/(\d)\.(\d)/g, '$1-$2');
}
