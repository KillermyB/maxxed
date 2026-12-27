// Un fichier MP4 à une seule piste H.264, écrit à la main : l'index d'abord, puis les images. Ni date, ni logiciel, ni appareil.
// Boîtes : ISO/IEC 14496-12 (moov, trak, stbl…) et 14496-15 (avc1, avcC).
const text = new TextEncoder();
const u8 = (...v) => new Uint8Array(v), u16 = (...v) => new Uint8Array(v.flatMap((x) => [x >> 8 & 255, x & 255])), u32 = (...v) => new Uint8Array(v.flatMap((x) => [x >>> 24, x >>> 16 & 255, x >>> 8 & 255, x & 255]));
const list32 = (values) => { const b = new Uint8Array(values.length * 4), v = new DataView(b.buffer); values.forEach((x, i) => v.setUint32(i * 4, x)); return b; };
function box(type, ...parts) {
  const size = parts.reduce((n, p) => n + p.length, 8), b = new Uint8Array(size);
  b.set(u32(size)); b.set(text.encode(type), 4);
  let at = 8; for (const p of parts) { b.set(p, at); at += p.length; }
  return b;
}
const full = (type, version, flags, ...parts) => box(type, u32((version << 24 | flags) >>> 0), ...parts);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
/** Suites de valeurs égales : [combien, valeur]. */
const runs = (values) => values.reduce((r, v) => { if (r.at(-1)?.[1] === v) r.at(-1)[0]++; else r.push([1, v]); return r; }, []);
// Codes de couleur de H.273, tels que WebCodecs les nomme.
const PRIMARIES = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 }, TRANSFER = { bt709: 1, smpte170m: 6, linear: 8, 'iec61966-2-1': 13 }, SPACE = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 };

/** samples : [{ data: Uint8Array, key, frame }], dans l'ordre de décodage ; frame : rang à l'affichage. Renvoie les morceaux du fichier. */
export function mp4({ width, height, fps, avcC, color, samples }) {
  const scale = fps * 512, step = 512, total = samples.length * step;
  // Si l'encodeur réordonne ses images, chacune dit quand elle s'affiche.
  const late = Math.max(0, ...samples.map((s, i) => i - s.frame)), shifts = samples.map((s, i) => (s.frame - i + late) * step), moved = shifts.some((x) => x);
  // WebKit annonce une plage complète alors que ses images sont en plage vidéo (mesuré) : les noirs seraient gris. On écrit ce qui est.
  const colr = color && box('colr', text.encode('nclx'), u16(PRIMARIES[color.primaries] ?? 2, TRANSFER[color.transfer] ?? 2, SPACE[color.matrix] ?? 2), u8(0));
  const avc1 = box('avc1', u32(0), u16(0, 1), u32(0, 0, 0, 0), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff), box('avcC', avcC), ...(colr ? [colr] : []), box('pasp', u32(1, 1)));
  const table = (offset) => box('stbl', full('stsd', 0, 0, u32(1), avc1), full('stts', 0, 0, u32(1, samples.length, step)),
    ...(moved ? [full('ctts', 0, 0, u32(runs(shifts).length), list32(runs(shifts).flat()))] : []),
    full('stss', 0, 0, u32(samples.filter((s) => s.key).length), list32(samples.flatMap((s, i) => (s.key ? [i + 1] : [])))),
    full('stsc', 0, 0, u32(1, 1, samples.length, 1)), full('stsz', 0, 0, u32(0, samples.length), list32(samples.map((s) => s.data.length))), full('stco', 0, 0, u32(1, offset)));
  const moov = (offset) => box('moov', full('mvhd', 0, 0, u32(0, 0, scale, total, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, new Uint8Array(24), u32(2)),
    box('trak', full('tkhd', 0, 3, u32(0, 0, 1, 0, total, 0, 0, 0, 0), MATRIX, u32(width * 65536, height * 65536)),
      ...(moved ? [box('edts', full('elst', 0, 0, u32(1, total, late * step), u16(1, 0)))] : []),
      box('mdia', full('mdhd', 0, 0, u32(0, 0, scale, total), u16(0x55c4, 0)), full('hdlr', 0, 0, u32(0), text.encode('vide'), new Uint8Array(13)),
        box('minf', full('vmhd', 0, 1, u16(0, 0, 0, 0)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), table(offset)))));
  const ftyp = box('ftyp', text.encode('isom'), u32(0x200), text.encode('isomiso2avc1mp41')), head = ftyp.length + moov(0).length + 8, size = samples.reduce((n, s) => n + s.data.length, 8);
  return [ftyp, moov(head), u32(size), text.encode('mdat'), ...samples.map((s) => s.data)];
}

/** Efface les dates qu'un enregistreur a écrites dans son MP4 : le fichier ne dit pas quand il a été fait. */
export function undate(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), name = (at) => String.fromCharCode(...bytes.subarray(at + 4, at + 8));
  const walk = (from, end) => {
    for (let at = from; at + 8 <= end;) {
      const small = view.getUint32(at), head = small === 1 ? 16 : 8, size = small === 1 ? Number(view.getBigUint64(at + 8)) : small || end - at, type = name(at);
      if (size < head) return;
      if (['moov', 'trak', 'mdia'].includes(type)) walk(at + head, at + size);
      else if (['mvhd', 'tkhd', 'mdhd'].includes(type)) bytes.fill(0, at + head + 4, at + head + 4 + (bytes[at + head] ? 16 : 8));
      at += size;
    }
  };
  walk(0, bytes.length);
  return bytes;
}
