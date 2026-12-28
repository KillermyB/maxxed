// Un PNG à palette, écrit ici : les dessins sont faits d'aplats, 256 couleurs suffisent presque toujours et le fichier pèse moitié moins.
import { BAYER, palette } from './gif.js';

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };
function chunk(type, body) {
  const out = new Uint8Array(12 + body.length), v = new DataView(out.buffer);
  v.setUint32(0, body.length); for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8); v.setUint32(8 + body.length, crc(out.subarray(4, 8 + body.length)));
  return out;
}
const deflate = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());

/** Écarts admis, sur 255 : en moyenne sur les pixels qui ne sont pas exacts, et au plus pour presque tous (un sur dix mille y échappe). */
const USUAL = 3, WORST = 12;
/** Pixels à partir desquels une nuance appartient à un dégradé, et force de la trame. */
const WIDE = 60, SPREAD = 14;
/** Les morceaux du fichier, ou null si la palette se verrait (une photo, un long dégradé) ou si le navigateur ne sait pas compresser. */
export async function png(rgba, width, height) {
  if (typeof CompressionStream === 'undefined') return null;
  const src = new Uint32Array(rgba.buffer, rgba.byteOffset, width * height), colors = palette([rgba], 0.0002), seen = new Map(), raw = new Uint8Array((width + 1) * height);
  let off = 0, near = 0, bad = 0;
  const often = new Map(); for (let i = 0; i < src.length; i++) { const c = src[i] & 0xffffff; often.set(c, (often.get(c) ?? 0) + 1); }
  const nearest = (r, g, b) => { let best = 0, far = Infinity; for (let i = 0; i < colors.length; i++) { const q = colors[i], d = (r - q[0]) ** 2 + (g - q[1]) ** 2 + (b - q[2]) ** 2; if (d < far) { far = d; best = i; } } return [best, Math.sqrt(far / 3)]; };
  // Un dégradé se verrait en bandes : ses nuances sont tramées. Le bord lissé d'une lettre, lui, prend la couleur la plus proche.
  const find = (c) => {
    const r = c & 255, g = c >> 8 & 255, b = c >> 16 & 255, [best, far] = nearest(r, g, b);
    const v = [far > 0.8 && often.get(c) > WIDE ? BAYER.map((k) => { const q = k * SPREAD; return nearest(r + q, g - q, b + q)[0]; }) : best, far]; seen.set(c, v); return v;
  };
  let last = -1, hit = null;
  for (let y = 0, i = 0; y < height; y++) for (let x = 0, at = y * (width + 1) + 1; x < width; x++, i++) {
    const c = src[i] & 0xffffff; if (c !== last) { last = c; hit = seen.get(c) ?? find(c); }
    raw[at + x] = typeof hit[0] === 'number' ? hit[0] : hit[0][(y & 3) << 2 | x & 3]; if (hit[1]) { off += hit[1]; near++; if (hit[1] > WORST) bad++; }
  }
  if (bad > src.length / 1e4 || (near && off / near > USUAL)) return null;
  const head = new Uint8Array(13), v = new DataView(head.buffer); v.setUint32(0, width); v.setUint32(4, height); head[8] = 8; head[9] = 3;
  return [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', head), chunk('sRGB', Uint8Array.of(0)), chunk('PLTE', Uint8Array.from(colors.flat())), chunk('IDAT', await deflate(raw)), chunk('IEND', new Uint8Array(0))];
}
