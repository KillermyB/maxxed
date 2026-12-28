// La fabrique : image, vidéo ou GIF, calculés dans la page, image par image et sans attendre l'horloge.
import { filmTime, scene, loopLength, loopTime, START } from './dessins.js';
import { mp4, undate } from './mp4.js';
import { png } from './png.js';
import { bandeDouce, RATE as HERTZ } from './son.js';
import { TAILLES } from './toile.js';

/** GIF : 25 images par seconde, ou ce que demande un dessin dont tout bouge à la fois. */
const FPS = 60, GIF_FPS = 25;
/** Une image complète toutes les quatre secondes : à chaque seconde, elles pesaient un quart du fichier pour redire la même chose. */
const KEY = 4 * FPS;
const RATE = { large: 2e6, hd: 4.5e6, carre: 2.8e6, haut: 4.4e6 }, LEVEL = { large: '20', hd: '2a', carre: '2a', haut: '2a' }, GIF_SCALE = { large: 0.625, carre: 5 / 9, haut: 0.45 };
const sizes = (k) => Object.fromEntries(Object.entries(TAILLES).map(([f, [w, h]]) => [f, [Math.round(w * k(f)), Math.round(h * k(f))]]));
/** Dimensions de chaque fichier, par format. */
export const SIZES = { video: TAILLES, gif: sizes((f) => GIF_SCALE[f]), image: sizes(() => 2) };
/** La vidéo large sort en 1080p. */
const HD = 1.5, fine = (o) => o.format === 'large';
/** La taille du fichier avec ces réglages. */
export const sizeOf = (kind, o) => (kind === 'video' && fine(o) ? SIZES.video.large.map((v) => v * HD) : SIZES[kind][o.format]);
/** Laisse la page respirer sans subir le ralentissement des minuteries d'une fenêtre en arrière-plan. */
const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const stopped = (signal) => { if (signal?.aborted) throw signal.reason; };

const config = (format, w, h, profile) => ({ codec: `avc1.${profile}00${LEVEL[format]}`, width: w, height: h, bitrate: RATE[format], bitrateMode: 'variable', framerate: FPS, latencyMode: 'quality', avc: { format: 'avc' } });
/** Le réglage que ce Mac accepte, ou null : WebCodecs n'existe que depuis Safari 16.4 (macOS 13.3). */
async function codec(format, w, h) {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const profile of ['64', '4d', '42']) { const c = config(format, w, h, profile); if ((await VideoEncoder.isConfigSupported(c).catch(() => null))?.supported) return c; }
  return null;
}
/** Un enregistreur n'est retenu que s'il écrit du H.264 : c'est ce que les réseaux relisent partout. */
const recordable = () => (typeof MediaRecorder !== 'undefined' && HTMLCanvasElement.prototype.captureStream ? ['avc1.640020', 'avc1.42E01E', 'avc1'].map((c) => `video/mp4;codecs=${c}`).find((x) => MediaRecorder.isTypeSupported(x)) : null) ?? null;
/** Comment ce Mac fait une vidéo : 'calcul', 'direct' (enregistrée pendant qu'elle joue) ou null. */
export const videoWay = async () => ((await codec('large', 1280, 720)) ? 'calcul' : recordable() ? 'direct' : null);

/** Un PNG sans autre chose que ses pixels et son espace de couleur : WebKit y ajoute un bloc Exif. */
export function bare(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset), parts = [bytes.subarray(0, 8)];
  for (let at = 8; at < bytes.length;) { const end = at + 12 + view.getUint32(at); if (['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'sRGB'].includes(String.fromCharCode(...bytes.subarray(at + 4, at + 8)))) parts.push(bytes.subarray(at, end)); at = end; }
  return new Blob(parts, { type: 'image/png' });
}
export async function image(design, data, o) {
  const s = scene(design, data, o), c = canvasOf(...SIZES.image[o.format]);
  const g = c.getContext('2d', { willReadFrequently: true }), about = { ext: 'png', width: c.width, height: c.height, F: s.F };
  await design.prepare?.(o.format, 2);
  s.paint(g, s.length, 2);
  const light = await png(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
  if (light) return { ...about, blob: new Blob(light, { type: 'image/png' }) };
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  return { ...about, blob: bare(new Uint8Array(await blob.arrayBuffer())) };
}

/** L'amorce que l'encodeur AAC du Mac met devant le son : 2112 échantillons. */
const EARLY = 2112;
const AAC = { codec: 'mp4a.40.2', sampleRate: HERTZ, numberOfChannels: 2, bitrate: 128000 };
/** Cette machine sait-elle écrire le son d'une vidéo ? Sur un Mac, depuis macOS 26. */
export const soundWay = async () => typeof AudioEncoder !== 'undefined' && !!(await AudioEncoder.isConfigSupported(AAC).catch(() => null))?.supported;
/** Le son d'un film en paquets AAC, ou null : la machine ne sait pas l'écrire, et le film part sans lui. */
async function sound(design, F, format, signal) {
  if (!(await soundWay())) return null;
  const packets = [], parts = await bandeDouce(design, F, START, format, () => !signal?.aborted); stopped(signal); if (!parts) return null;
  const [L, R] = parts; let encoder;
  try {
    let failed = null; encoder = new AudioEncoder({ output(chunk) { const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); packets.push(b); }, error(e) { failed = e; } });
    encoder.configure(AAC);
    for (let at = 0; at < L.length; at += 4800) { const n = Math.min(4800, L.length - at), data = new Float32Array(2 * n); data.set(L.subarray(at, at + n)); data.set(R.subarray(at, at + n), n); const a = new AudioData({ format: 'f32-planar', sampleRate: HERTZ, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((at * 1e6) / HERTZ), data }); encoder.encode(a); a.close(); }
    await Promise.race([encoder.flush(), new Promise((_, no) => { setTimeout(no, 5000); })]);
    return failed || !packets.length ? null : { rate: HERTZ, length: L.length, early: EARLY, packets };
  } catch { return null; } finally { if (encoder && encoder.state !== 'closed') encoder.close(); }
}

/** Un encodeur qui ne rend plus rien pendant ce temps-là est tenu pour bloqué : vu sur un Mac sans carte graphique, où la fabrication restait à 2 %. */
const STALLED = 12000;
class Stalled extends Error {}

/** Tout le film dans un encodeur. Lance Stalled s'il se bloque. */
async function encode(c, g, s, k, design, settings, onProgress, signal, sounds) {
  const n = Math.round(s.length * FPS), samples = []; let head = null, failed = null, alive = performance.now(), wake = () => {};
  const encoder = new VideoEncoder({
    output(chunk, meta) { alive = performance.now(); if (meta?.decoderConfig?.description) head ??= meta.decoderConfig; const bytes = new Uint8Array(chunk.byteLength); chunk.copyTo(bytes); samples.push({ data: bytes, key: chunk.type === 'key', frame: Math.round((chunk.timestamp * FPS) / 1e6) }); wake(); },
    error(e) { failed = e; wake(); },
  });
  const check = () => { stopped(signal); if (failed) throw failed; if (performance.now() - alive > STALLED) throw new Stalled(); };
  /** Attend la prochaine image rendue, sans dépasser une demi-seconde pour rester annulable. */
  const next = () => new Promise((r) => { const t = setTimeout(r, 500); wake = () => { clearTimeout(t); r(); }; });
  try {
    encoder.configure(settings);
    let slice = performance.now();
    for (let i = 0; i < n; i++) {
      s.paint(g, filmTime(design, i / FPS), k);
      const frame = new VideoFrame(c, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS), alpha: 'discard' });
      encoder.encode(frame, { keyFrame: i % KEY === 0 }); frame.close();
      if (encoder.encodeQueueSize > 8 || performance.now() - slice > 14) { await breathe(); while (encoder.encodeQueueSize > 8) { await next(); check(); } slice = performance.now(); onProgress((i + 1) / n); }
      check();
    }
    let flushed = false; const end = encoder.flush().then(() => { flushed = true; wake(); }, (e) => { failed ??= e; wake(); });
    while (!flushed) { await Promise.race([end, next()]); check(); }
    if (!head) throw new Stalled();
  } finally { if (encoder.state !== 'closed') encoder.close(); }
  const view = head.description, avcC = ArrayBuffer.isView(view) ? new Uint8Array(view.buffer, view.byteOffset, view.byteLength) : new Uint8Array(view);
  return new Blob(mp4({ width: c.width, height: c.height, fps: FPS, avcC, color: head.colorSpace, samples, sound: sounds }), { type: 'video/mp4' });
}

export async function video(design, data, o, { onProgress = () => {}, signal } = {}) {
  const s = scene(design, data, o); let k = 1, settings = null;
  if (fine(o)) { settings = await codec('hd', ...sizeOf('video', o)); if (settings) k = HD; }
  settings ??= await codec(o.format, s.w, s.h);
  await design.prepare?.(o.format, k);
  let c = canvasOf(s.w * k, s.h * k), g = c.getContext('2d'); const about = () => ({ ext: 'mp4', width: c.width, height: c.height, seconds: s.length, F: s.F });
  const sounds = settings && o.sound !== false ? await sound(design, s.F, o.format, signal) : null;
  // Trois chemins : l'encodeur du Mac, le même sans la carte graphique, puis l'enregistrement pendant que le dessin joue.
  for (const extra of settings ? [{}, { hardwareAcceleration: 'prefer-software' }] : []) {
    try { return { ...about(), blob: await encode(c, g, s, k, design, { ...settings, ...extra }, onProgress, signal, sounds) }; }
    catch (e) { if (signal?.aborted) throw e; if (!(e instanceof Stalled) && extra.hardwareAcceleration) break; onProgress(0); }
  }
  if (!recordable()) throw new Error('Ce Mac ne sait pas fabriquer de vidéo MP4. Le GIF et l’image marchent quand même.');
  // Enregistré en vrai temps, le dessin doit suivre : il reste en 720p.
  if (k > 1) { await design.prepare?.(o.format, 1); c = canvasOf(s.w, s.h); g = c.getContext('2d'); }
  return { ...about(), blob: await record(c, g, s, design, o.format, onProgress, signal) };
}

/** Sans WebCodecs : le dessin joue une fois, en vrai temps, et le navigateur l'enregistre. */
async function record(canvas, g, s, design, format, onProgress, signal) {
  s.paint(g, filmTime(design, 0));
  const stream = canvas.captureStream(FPS), recorder = new MediaRecorder(stream, { mimeType: recordable(), videoBitsPerSecond: RATE[format] }), parts = [];
  recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const done = new Promise((ok, no) => { recorder.onstop = ok; recorder.onerror = (e) => no(e.error ?? new Error('L’enregistrement a échoué.')); });
  try {
    recorder.start(); const start = performance.now();
    await new Promise((ok, no) => { const tick = () => { const t = (performance.now() - start) / 1000; if (signal?.aborted) return no(signal.reason); s.paint(g, filmTime(design, Math.min(t, s.length))); onProgress(Math.min(1, t / s.length)); if (t < s.length) requestAnimationFrame(tick); else ok(); }; tick(); });
  } finally { if (recorder.state !== 'inactive') recorder.stop(); await done; for (const t of stream.getTracks()) t.stop(); }
  return new Blob([undate(new Uint8Array(await new Blob(parts).arrayBuffer()))], { type: 'video/mp4' });
}

/** Le calcul du GIF, dans un worker ; à défaut, dans la page. */
async function studio() {
  let worker;
  try { worker = new Worker(new URL('./gif-worker.js', import.meta.url), { type: 'module' }); } catch { worker = null; }
  const ask = (m, move = []) => new Promise((ok, no) => { worker.onmessage = (e) => ok(e.data); worker.onerror = (e) => { e.preventDefault(); no(new Error(e.message || 'worker')); }; worker.postMessage(m, move); });
  let film = null;
  return {
    async open(m) {
      if (worker) try { await ask(m); return; } catch { worker.terminate(); worker = null; }
      const { gif, palette } = await import('./gif.js'); film = gif({ width: m.width, height: m.height, colors: palette(m.samples) });
    },
    async add(frame, delay) { if (worker) await ask({ frame, delay }, [frame.buffer]); else { film.add(frame, delay); await breathe(); } },
    async end() { return worker ? (await ask({ end: true })).parts : film.end(); },
    close() { worker?.terminate(); },
  };
}
export async function gifFilm(design, data, o, { onProgress = () => {}, signal } = {}) {
  const s = scene(design, data, o), k = GIF_SCALE[o.format], [w, h] = SIZES.gif[o.format], c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true }), fps = design.gifFps ?? GIF_FPS, n = Math.round(loopLength(design) * fps);
  const shot = (t) => { s.paint(g, t, k); return g.getImageData(0, 0, w, h).data; };
  // Les images qui se répètent sont regroupées : une seule, plus longue.
  const plan = []; for (let i = 0; i < n; i++) { const t = loopTime(design, i / fps); if (plan.at(-1)?.t === t) plan.at(-1).delay += 100 / fps; else plan.push({ t, delay: 100 / fps }); }
  await design.prepare?.(o.format, k); stopped(signal);
  const work = await studio();
  try {
    await work.open({ samples: [s.length, START, 0.6, 1, design.ready * 0.5, design.ready * 0.75].map(shot), width: w, height: h });
    let sent = Promise.resolve();
    for (const [i, p] of plan.entries()) { const px = shot(p.t); await sent; stopped(signal); sent = work.add(px, p.delay); sent.catch(() => {}); onProgress((i + 1) / plan.length); await breathe(); }
    await sent; stopped(signal);
    return { blob: new Blob(await work.end(), { type: 'image/gif' }), ext: 'gif', width: w, height: h, seconds: n / fps, F: s.F };
  } finally { work.close(); }
}
export const FABRIQUES = { video, gif: gifFilm, image };
