// Le son d'un film, calculé note par note, sans aucun fichier enregistré. Le même film donne toujours le même son.
// Une carte qui a un son exporte sons(F, k) : elle pose ses bruits aux instants où son dessin bouge, en secondes de dessin.
import { clamp, mix } from './nombres.js';

export const RATE = 48000;
/** La gamme où tout se joue : ré majeur pentatonique. Des notes tirées de là s'accordent toujours, quel que soit leur nombre. */
const DEGRES = [0, 2, 4, 7, 9];
export const note = (n, base = 293.66) => base * 2 ** (Math.floor(n / 5) + DEGRES[((n % 5) + 5) % 5] / 12);

/** L'instant où une montée croissante atteint une valeur, entre a et b. */
export function when(rise, goal, a, b) { for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (rise(m) < goal) a = m; else b = m; } return b; }

/** L'atelier : des instruments qui écrivent dans une piste stéréo. start : l'instant du dessin où le film commence. */
export function atelier(seconds, start = 0) {
  const n = Math.ceil(seconds * RATE), L = new Float32Array(n), R = new Float32Array(n), send = new Float32Array(n);
  let seed = 7; const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, noise = () => random() * 2 - 1;
  /** fn(secondes depuis le début du bruit) donne l'onde. wet : ce qui part dans la pièce. */
  function voice(at, dur, fn, { gain = 0.1, pan = 0, wet = 0.2 } = {}) {
    const from = Math.round((at - start) * RATE), a = (clamp(pan, -1, 1) + 1) * Math.PI / 4, l = Math.cos(a) * gain, r = Math.sin(a) * gain;
    for (let i = Math.max(0, -from), end = Math.min(Math.round(dur * RATE), n - from); i < end; i++) { const v = fn(i / RATE); L[from + i] += v * l; R[from + i] += v * r; send[from + i] += v * gain * wet; }
  }
  /** Un filtre qui se règle à chaque échantillon : rend [grave, bande]. */
  const filter = (q) => { let low = 0, band = 0; return (x, f) => { const g = Math.tan(Math.PI * Math.min(f, RATE * 0.45) / RATE), k = 1 / q, a = 1 / (1 + g * (g + k)), v1 = a * (band + g * (x - low)), v2 = low + g * v1; band = 2 * v1 - band; low = 2 * v2 - low; return [v2, v1 * k]; }; };
  const sum = (f, partials, x) => { let v = 0; for (const [ratio, amp, fall] of partials) v += amp * Math.sin(2 * Math.PI * f * ratio * x) * Math.exp(-x / fall); return v; };
  const k = {
    random, voice, filter,
    /** Une pièce qui tombe sur une autre : du métal bref, et un petit choc. */
    piece(at, { pitch = 1, gain = 0.05, ...o } = {}) {
      voice(at, 0.5, (x) => Math.min(1, x / 0.0008) * sum(2350 * pitch, [[1, 0.6, 0.11], [1.53, 0.5, 0.075], [2.32, 0.34, 0.045], [3.41, 0.16, 0.025]], x), { gain, wet: 0.3, ...o });
      voice(at, 0.14, (x) => Math.min(1, x / 0.002) * Math.sin(2 * Math.PI * 165 * x) * Math.exp(-x / 0.028), { gain: gain * 1.5, wet: 0.1, ...o });
    },
    /** Le cran du compteur : un petit bois sec. */
    cran(at, { f = 1200, gain = 0.02, ...o } = {}) { voice(at, 0.09, (x) => Math.min(1, x / 0.0007) * sum(f, [[1, 0.8, 0.014], [2.71, 0.25, 0.006]], x), { gain, wet: 0.12, ...o }); },
    /** Une lame de bois frappée doucement. */
    lame(at, { f = 587, gain = 0.05, fall = 0.32, ...o } = {}) { voice(at, fall * 6, (x) => Math.min(1, x / 0.003) * sum(f, [[1, 0.85, fall], [2, 0.08, fall * 0.6], [3.93, 0.16, fall * 0.22], [9.2, 0.04, 0.02]], x), { gain, wet: 0.4, ...o }); },
    /** Un accord qui se pose : chaque note arrive un rien après l'autre. */
    accord(at, notes, { gain = 0.05, fall = 1.2, ...o } = {}) { notes.forEach((f, i) => k.lame(at + i * 0.045, { f, gain: gain * (1 - i * 0.1), fall, pan: mix(-0.3, 0.3, i / Math.max(1, notes.length - 1)), wet: 0.6, ...o })); },
    /** Un souffle : du bruit filtré. env(0..1) donne sa force, f(0..1) sa hauteur. */
    souffle(at, dur, { env, f, q = 0.8, gain = 0.05, ...o }) { const F = filter(q); voice(at, dur, (x) => F(noise(), f(x / dur))[1] * env(x / dur), { gain, wet: 0.15, ...o }); },
    /** Le feu : un grondement bas et des crépitements au hasard. force(instant) : sa taille, de 0 à 1. */
    feu(at, dur, force, { gain = 0.05, pan = 0 } = {}) {
      const low = filter(0.7), slow = filter(0.6);
      voice(at, dur, (x) => { const wave = slow(noise(), 5)[0] * 26; return low(noise(), 190 + 160 * force(at + x))[0] * force(at + x) * (0.75 + clamp(wave, -0.5, 0.5)) * 1.7; }, { gain, pan, wet: 0.08 });
      for (let x = 0.05; x < dur;) {
        const big = random() ** 5, f = mix(1500, 5200, random()), fall = mix(0.0012, 0.006, random()), F = filter(2.4);
        voice(at + x, fall * 7, (y) => F(noise(), f)[1] * Math.exp(-y / fall), { gain: gain * mix(0.8, 6, big) * force(at + x), pan: pan + (random() - 0.5) * 0.4, wet: 0.2 });
        x += (-Math.log(1 - random() * 0.999)) / mix(7, 21, force(at + x));
      }
    },
    /** Le compteur s'entend : un cran à chaque unité, jamais plus de seize par seconde, de plus en plus hauts. */
    compte(rise, goal, from, to, { gain = 0.018, pan = 0, f = [820, 1500] } = {}) {
      const units = Math.max(1, Math.floor(goal)); let last = -1;
      for (let i = 1; i <= units; i++) { const p = i / goal, at = when(rise, Math.min(0.999, p), from, to); if (at - last < 0.062) continue; last = at; k.cran(at, { f: mix(f[0], f[1], p), gain: gain * mix(0.7, 1, p), pan }); }
    },
  };
  return { ...k, finish: () => finish(L, R, send) };
}

/** La pièce, puis la mise au propre : rien sous 40 Hz, un plafond doux, et une fin qui s'éteint. */
function finish(L, R, send) {
  const n = L.length, lines = [1423, 1753, 2089, 2503, 2801, 3167, 3547, 3911].map((d) => ({ d, b: new Float32Array(d), i: 0, low: 0 })), out = new Float32Array(8), T = 1.7;
  const g = lines.map((l) => 10 ** ((-3 * l.d) / (RATE * T)));
  for (let i = 0; i < n; i++) {
    let all = 0; for (let j = 0; j < 8; j++) { const l = lines[j]; out[j] = l.low = l.low * 0.34 + l.b[l.i] * 0.66; all += out[j]; }
    for (let j = 0; j < 8; j++) { const l = lines[j]; l.b[l.i] = send[i] + (out[j] - all / 4) * g[j]; l.i = (l.i + 1) % l.d; }
    L[i] += (out[0] + out[2] - out[4] + out[6]) * 0.42; R[i] += (out[1] - out[3] + out[5] + out[7]) * 0.42;
  }
  const cut = Math.exp((-2 * Math.PI * 40) / RATE); let peak = 0;
  for (const c of [L, R]) { let x0 = 0, y = 0; for (let i = 0; i < n; i++) { const x = c[i]; y = cut * (y + x - x0); x0 = x; c[i] = y; peak = Math.max(peak, Math.abs(y)); } }
  const level = Math.min(2.1, 0.75 / Math.max(peak, 1e-9)), tail = 0.7 * RATE, head = 0.02 * RATE;
  for (const c of [L, R]) for (let i = 0; i < n; i++) { const end = clamp((n - 1 - i) / tail); c[i] *= level * Math.min(1, i / head) * end * end * (3 - 2 * end); }
  return [L, R];
}

/** La bande-son d'un dessin, ou null s'il n'en a pas. */
export function bande(design, F, start) { if (!design.sons) return null; const k = atelier(design.length, start); design.sons(F, k); return k.finish(); }
