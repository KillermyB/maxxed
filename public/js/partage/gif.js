// Un encodeur GIF89a écrit ici : une palette pour tout le film, un tramage léger là où elle ne suffit pas, seulement ce qui change d'une image à l'autre, et en plein mouvement des nuances voisines confondues.
const CLEAR = 255; // place gardée pour « pareil que l'image d'avant »
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

/** Écart entre deux couleurs, à peu près comme l'œil le voit. */
const apart = (a, b) => 3 * (a[0] - b[0]) ** 2 + 6 * (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
/** Écart toléré en plein mouvement, d'un pixel à son voisin puis d'une image à l'autre (un aplat reste exact, sinon une ombre qui passe y laisserait une trace), et durée (centièmes) à partir de laquelle une image doit être exacte. */
const LOOSE = 2500, SAME = 150, STILL = 20;

/** Part de l'image à partir de laquelle une couleur est un aplat. */
const FLAT = 0.0012;
/** Palette de 255 couleurs. Les aplats gardent leur couleur exacte, le reste est partagé par coupes médianes.
 *  samples : tableaux de pixels RGBA tirés de quelques images. exact : combien d'aplats, en tête de liste. */
export function palette(samples, flat = FLAT) {
  const count = new Map(); let total = 0;
  for (const px of samples) { const d = new Uint32Array(px.buffer, px.byteOffset, px.byteLength >> 2); for (let i = 0; i < d.length; i++) { const c = d[i] & 0xffffff; count.set(c, (count.get(c) ?? 0) + 1); } total += d.length; }
  const all = [...count].map(([c, n]) => [c & 255, c >> 8 & 255, c >> 16 & 255, n]).sort((a, b) => b[3] - a[3]);
  if (all.length <= CLEAR) return Object.assign(all.map(([r, g, b]) => [r, g, b]), { exact: all.filter((c) => c[3] > total * flat).length });
  let exact = 0; while (exact < 48 && all[exact][3] > total * flat) exact++;
  const out = all.slice(0, exact).map(([r, g, b]) => [r, g, b]);
  // Une couleur rare compte presque autant qu'une couleur fréquente : sinon les bords lissés perdraient leurs nuances.
  const cut = (list) => { const lo = [255, 255, 255], hi = [0, 0, 0]; let w = 0; for (const c of list) { for (let k = 0; k < 3; k++) { if (c[k] < lo[k]) lo[k] = c[k]; if (c[k] > hi[k]) hi[k] = c[k]; } w += Math.sqrt(c[3]); } const span = hi.map((h, k) => (h - lo[k]) * [0.55, 0.85, 0.45][k]), axis = span.indexOf(Math.max(...span)); return { list, axis, score: list.length > 1 ? span[axis] * Math.sqrt(w) : 0 }; };
  const boxes = [cut(all.slice(exact))];
  while (boxes.length < CLEAR - exact) {
    let at = 0; for (let i = 1; i < boxes.length; i++) if (boxes[i].score > boxes[at].score) at = i;
    const { list, axis, score } = boxes[at]; if (!score) break;
    list.sort((a, b) => a[axis] - b[axis]);
    const half = list.reduce((n, c) => n + Math.sqrt(c[3]), 0) / 2; let sum = 0, k = 0;
    while (k < list.length - 1 && (sum += Math.sqrt(list[k][3])) < half) k++;
    k = Math.max(1, Math.min(list.length - 1, k));
    boxes.splice(at, 1, cut(list.slice(0, k)), cut(list.slice(k)));
  }
  for (const { list } of boxes) { const s = [0, 0, 0]; let w = 0; for (const c of list) { const q = Math.sqrt(c[3]); w += q; for (let k = 0; k < 3; k++) s[k] += c[k] * q; } out.push(s.map((v) => Math.round(v / w))); }
  return Object.assign(out, { exact });
}

/** Compression LZW de GIF, codes de 9 à 12 bits. free[i] : ce pixel peut aussi rester transparent. near[c] : couleurs qui peuvent remplacer c.
 *  La suite déjà connue la plus longue l'emporte ; px reçoit ce qui a vraiment été écrit. */
export function lzw(px, { free = null, near = null } = {}) {
  let out = new Uint8Array(1 << 16), len = 1, start = 0, bits = 0, held = 0, size = 9, next = 258;
  const keys = new Int32Array(16384).fill(-1), codes = new Int16Array(16384), n = px.length;
  const byte = (v) => { if (len + 2 >= out.length) { const more = new Uint8Array(out.length * 2); more.set(out); out = more; } out[len++] = v; if (len - start === 256) { out[start] = 255; start = len++; } };
  const emit = (code) => { held |= code << bits; bits += size; while (bits >= 8) { byte(held & 255); held >>>= 8; bits -= 8; } };
  const slot = (key) => { let h = (key * 2654435761 >>> 18) & 16383; while (keys[h] !== -1 && keys[h] !== key) h = h + 1 & 16383; return h; };
  const child = (run, v) => { const h = slot(run << 8 | v); return keys[h] === -1 ? -1 : codes[h]; };
  // Deux essais par suite : transparent d'abord, ou couleur d'abord.
  const walk = (i, clear, path) => {
    let run = -1, k = i;
    for (; k < n; k++) {
      const v = px[k], open = free?.[k]; let pick = open && clear ? CLEAR : v, to = run < 0 ? pick : child(run, pick);
      if (to < 0 && open) { pick = clear ? v : CLEAR; to = child(run, pick); }
      if (to < 0 && near) for (const c of near[v]) if ((to = child(run, c)) >= 0) { pick = c; break; }
      if (to < 0) break;
      path[k - i] = pick; run = to;
    }
    return [run, k - i];
  };
  let before = -1;
  const one = new Uint8Array(n), two = free && new Uint8Array(n);
  emit(256);
  for (let i = 0; i < n;) {
    let [run, far] = walk(i, true, one), path = one;
    if (free) { const [r, k] = walk(i, false, two); if (k > far) { run = r; far = k; path = two; } }
    // La table du lecteur gagne la suite d'avant et le premier pixel de celle-ci : la nôtre fait de même, une fois ce pixel choisi.
    if (before >= 0) { const key = before << 8 | path[0], h = slot(key); if (keys[h] === -1) { keys[h] = key; codes[h] = next; } next++; }
    emit(run); before = run;
    for (let k = 0; k < far; k++) px[i + k] = path[k];
    i += far;
    if (next === 4096) { emit(256); keys.fill(-1); next = 258; size = 9; before = -1; } else if (next === 1 << size) size++;
  }
  emit(257);
  if (bits > 0) byte(held & 255);
  if (len - start > 1) out[start] = len - start - 1; else len = start;
  out[len++] = 0;
  return out.slice(0, len);
}

/** Encodeur image par image. add(pixels RGBA, durée en centièmes) ; end() renvoie les morceaux du fichier. */
export function gif({ width, height, colors }) {
  const parts = [], w16 = (v) => [v & 255, v >> 8 & 255], table = new Uint8Array(768); colors.forEach((c, i) => table.set(c, i * 3));
  parts.push(Uint8Array.from([...'GIF89a'].map((c) => c.charCodeAt(0)).concat(w16(width), w16(height), 0xf7, CLEAR, 0)), table, Uint8Array.from([0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0]));
  // Chaque couleur rencontrée n'est cherchée qu'une fois ; une couleur éloignée de la palette l'est pour chacune des 16 cases de la trame.
  const seen = new Map();
  // En mouvement, une nuance à peine différente fait aussi bien l'affaire, et les suites connues s'allongent.
  const near = colors.map((a, i) => colors.map((b, k) => [k, apart(a, b)]).filter(([k, d]) => i >= (colors.exact ?? 0) && k !== i && d < LOOSE).sort((x, y) => x[1] - y[1]).slice(0, 12)), alike = new Uint8Array(65536);
  near.forEach((list, i) => { alike[i << 8 | i] = 1; for (const [k, d] of list) if (d < SAME) alike[i << 8 | k] = 1; near[i] = list.map(([k]) => k); });
  const nearest = (r, g, b) => { let best = 0, far = Infinity; for (let i = 0; i < colors.length; i++) { const [x, y, z] = colors[i], d = apart([r, g, b], [x, y, z]); if (d < far) { far = d; best = i; } } return [best, far]; };
  const lookup = (c) => {
    const r = c & 255, g = c >> 8 & 255, b = c >> 16 & 255, [best, far] = nearest(r, g, b);
    const v = far < 90 ? best : Int32Array.from(BAYER, (k) => { const q = k * Math.min(26, Math.sqrt(far / 10) * 2.2); return nearest(r + q, g + q, b + q)[0]; });
    seen.set(c, v); return v;
  };
  let before = null, waiting = null, last = null;
  const flush = () => { if (!waiting) return; const { x, y, w, h, data, delay, first } = waiting; parts.push(Uint8Array.from([0x21, 0xf9, 4, first ? 4 : 5, ...w16(delay), CLEAR, 0, 0x2c, ...w16(x), ...w16(y), ...w16(w), ...w16(h), 0, 8]), data); waiting = null; };
  return {
    add(rgba, delay) {
      const src = new Uint32Array(rgba.buffer, rgba.byteOffset, width * height), now = new Uint8Array(width * height), moving = before && delay < STILL;
      let color = -1, hit = 0, x0 = width, y0 = height, x1 = -1, y1 = -1;
      for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) {
        // Un pixel source inchangé garde son code : la trame ne scintille pas.
        if (moving && src[i] === last[i]) { now[i] = before[i]; continue; }
        const c = src[i] & 0xffffff; if (c !== color) { color = c; hit = seen.get(c) ?? lookup(c); }
        const v = typeof hit === 'number' ? hit : hit[(y & 3) << 2 | x & 3];
        if (moving && alike[v << 8 | before[i]]) { now[i] = before[i]; continue; }
        now[i] = v;
        if (!before || v !== before[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      last = src;
      // Rien n'a bougé : l'image d'avant reste plus longtemps, sans un octet de plus.
      if (x1 < 0) { waiting.delay += delay; return; }
      flush();
      const w = x1 - x0 + 1, h = y1 - y0 + 1, cut = new Uint8Array(w * h), free = before && new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y + y0) * width + x + x0; cut[y * w + x] = now[i]; if (before && now[i] === before[i]) free[y * w + x] = 1; }
      waiting = { x: x0, y: y0, w, h, data: lzw(cut, { free, near: moving ? near : null }), delay, first: !before };
      // Ce qui a vraiment été écrit sert de départ à l'image suivante.
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = cut[y * w + x]; if (v !== CLEAR) now[(y + y0) * width + x + x0] = v; }
      before = now;
    },
    end() { flush(); parts.push(Uint8Array.of(0x3b)); return parts; },
  };
}
