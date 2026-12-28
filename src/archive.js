// Lit une archive zip sans programme extérieur : la table des fichiers à la fin, puis chaque fichier décompressé au fil de l'eau.
// Format : APPNOTE de PKWARE, sections 4.3 à 4.5, ZIP64 compris.
import { createReadStream, createWriteStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { createInflateRaw } from 'node:zlib';

const FULL = 0xffffffff, MAX_TABLE = 64e6;
const mark = (n) => Buffer.from(`PK${n}`, 'latin1');
const broken = () => Object.assign(new Error('Archive illisible.'), { zip: 'abimee' });

async function part(fh, start, length) {
  if (start < 0 || length < 0 || length > MAX_TABLE) throw broken();
  const { buffer, bytesRead } = await fh.read(Buffer.alloc(length), 0, length, start);
  if (bytesRead < length) throw broken();
  return buffer;
}

/** Les fichiers de l'archive : { name, method, locked, packed, at }. */
export async function entries(path) {
  const fh = await open(path);
  try {
    const { size } = await fh.stat(), from = Math.max(0, size - 65_557), tail = await part(fh, from, size - from), end = tail.lastIndexOf(mark('\x05\x06'));
    if (end < 0 || end + 22 > tail.length) throw broken();
    let length = tail.readUInt32LE(end + 12), start = tail.readUInt32LE(end + 16);
    if (end >= 20 && tail.indexOf(mark('\x06\x07'), end - 20) === end - 20) {
      const big = await part(fh, Number(tail.readBigUInt64LE(end - 12)), 56);
      length = Number(big.readBigUInt64LE(40)); start = Number(big.readBigUInt64LE(48));
    }
    const table = await part(fh, start, length), out = [];
    for (let p = 0; p + 46 <= table.length && table.readUInt32LE(p) === 0x02014b50;) {
      const flags = table.readUInt16LE(p + 8), names = p + 46, extra = names + table.readUInt16LE(p + 28), note = extra + table.readUInt16LE(p + 30);
      let packed = table.readUInt32LE(p + 20), at = table.readUInt32LE(p + 42);
      for (let x = extra; x + 4 <= note; x += 4 + table.readUInt16LE(x + 2)) {
        if (table.readUInt16LE(x) !== 1) continue;
        let v = x + 4 + (table.readUInt32LE(p + 24) === FULL ? 8 : 0);
        if (packed === FULL) { packed = Number(table.readBigUInt64LE(v)); v += 8; }
        if (at === FULL) at = Number(table.readBigUInt64LE(v));
      }
      out.push({ name: table.toString(flags & 0x800 ? 'utf8' : 'latin1', names, extra), method: table.readUInt16LE(p + 10), locked: Boolean(flags & 1), packed, at });
      p = note + table.readUInt16LE(p + 32);
    }
    if (length && !out.length) throw broken();
    return out;
  } catch (e) { throw e instanceof RangeError ? broken() : e; } finally { await fh.close(); }
}

/** Écrit un fichier de l'archive dans `to`. */
export async function extract(path, entry, to) {
  if (entry.locked) throw Object.assign(new Error('Archive protégée.'), { zip: 'protegee' });
  if (entry.method !== 0 && entry.method !== 8) throw broken();
  const fh = await open(path);
  let start;
  try {
    const head = await part(fh, entry.at, 30);
    if (head.readUInt32LE(0) !== 0x04034b50) throw broken();
    start = entry.at + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
  } finally { await fh.close(); }
  if (!entry.packed) throw broken();
  const from = createReadStream(path, { start, end: start + entry.packed - 1 });
  try { await pipeline(...(entry.method ? [from, createInflateRaw()] : [from]), createWriteStream(to)); } catch (e) { throw String(e.code).startsWith('Z_') ? broken() : e; }
}
