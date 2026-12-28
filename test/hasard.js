// Du hasard qui se rejoue : la même graine abîme les mêmes journaux de la même façon.
import { createHash } from 'node:crypto';

export function dice(seed) {
  let a = createHash('sha1').update(String(seed)).digest().readUInt32LE(0);
  const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  const int = (n) => Math.floor(next() * n);
  return { next, int, pick: (list) => list[int(list.length)] };
}

const LONG = 'a'.repeat(70_000), DEEP = JSON.parse('['.repeat(3000) + ']'.repeat(3000));
export const NASTY = [
  0, -0, -1, 1.5, -1e9, 1e10, 1e12, 2 ** 31, 2 ** 53 - 1, 2 ** 53, 1e16, 5e18, 2 ** 63, 1e19, 1e300, 1.7976931348623157e308, -1.7976931348623157e308,
  '', ' ', '0', '-1', '1e999', 'NaN', 'null', '\0', 'a\0b', '\n', '\r\n', '\u202e', '\ud800', '\u2028', '🧵', LONG, '__proto__', 'constructor', 'toString', 'hasOwnProperty',
  '<img src=x onerror=alert(1)>', '"><script>alert(1)</script>', '${1+1}', "'; DROP TABLE events; --", '%s%n', '../../../../etc/passwd', '/', '//', '\\\\serveur\\partage\\x', '//serveur/partage/x', 'file://serveur/partage', 'C:\\', '~', '.', '..',
  '/a'.repeat(3000), '9999-12-31T23:59:59Z', '+275760-09-13T00:00:00.000Z', '-271821-04-20T00:00:00.000Z', '0000-00-00', '2019-12-31T23:59:59Z', 'claude-opus-5-6', 'anthropic/claude-opus-5-6', 'cloud:opus',
  null, true, false, [], {}, [null], [[]], [1, 2], { length: 1e9 }, { toString: 1 }, { valueOf: null }, { toJSON: 1 }, JSON.parse('{"__proto__":{"pollue":1}}'), JSON.parse('{"constructor":{"prototype":{"pollue":1}}}'), DEEP,
];

export const nasty = (d) => { const v = d.pick(NASTY); return v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v; };

/** Une copie de ce document, un objet ou une liste, où quelques valeurs, prises au hasard, sont remplacées, effacées, doublées ou échangées. */
export function twist(doc, d, times = 1 + d.int(3)) {
  const root = { doc: structuredClone(doc) };
  for (let n = 0; n < times; n++) {
    const spots = [];
    const walk = (o, depth) => { for (const k of Object.keys(o)) { spots.push([o, k]); if (o[k] && typeof o[k] === 'object' && !Buffer.isBuffer(o[k]) && depth < 20) walk(o[k], depth + 1); } };
    walk(root, 0);
    if (spots.length < 2) break;
    const [o, k] = d.pick(spots.slice(1)), [p, q] = d.pick(spots), act = d.int(10);
    if (act < 7) o[k] = nasty(d); else if (act === 7) delete o[k]; else if (act === 8) { const v = o[k]; try { o[k] = structuredClone(p[q]); } catch { o[k] = v; } } else if (!Array.isArray(o)) Object.defineProperty(o, d.pick(['__proto__', 'constructor', 'length', 'x']), { value: o[k], enumerable: true, configurable: true, writable: true });
  }
  return root.doc;
}

/** Des octets abîmés : inversés, coupés, doublés, remplacés. */
export function chew(bytes, d) {
  let b = Buffer.from(bytes);
  for (let n = d.int(4); n >= 0 && b.length; n--) {
    const at = d.int(b.length), len = 1 + d.int(Math.min(40, b.length)), act = d.int(6);
    if (act === 0) b[at] ^= 1 << d.int(8);
    else if (act === 1) b = b.subarray(0, at);
    else if (act === 2) b = Buffer.concat([b.subarray(0, at), b.subarray(at + len)]);
    else if (act === 3) b = Buffer.concat([b.subarray(0, at), b.subarray(at, at + len), b.subarray(at)]);
    else if (act === 4) b = Buffer.concat([b.subarray(0, at), Buffer.from(d.pick(['\0', '\n', '"', '\\', '{', '}', '\xff', '9'.repeat(30), '1e400', '\\u0000', '\\ud800'])), b.subarray(at)]);
    else b.fill(d.int(256), at, Math.min(b.length, at + len));
  }
  return b;
}
