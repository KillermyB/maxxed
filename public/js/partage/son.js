// Le son d'un film, calculé note par note, sans aucun fichier enregistré. Le même film donne toujours le même son.
// Chaque carte a sa partition, sons(F, k, format) : elle pose ses bruits aux instants où son dessin bouge, en secondes de dessin.
import { clamp, mix } from './nombres.js';
import { pace } from './toile.js';

export const RATE = 48000;
/** La gamme où tout se joue : ré majeur pentatonique. Des notes tirées de là s'accordent toujours, quel que soit leur nombre. */
const DEGRES = [0, 2, 4, 7, 9];
export const note = (n, base = 293.66) => base * 2 ** (Math.floor(n / 5) + DEGRES[((n % 5) + 5) % 5] / 12);

/** L'instant où une montée croissante atteint une valeur, entre a et b. */
export function when(rise, goal, a, b) { for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (rise(m) < goal) a = m; else b = m; } return b; }
/** Une suite d'instants où l'on n'en garde qu'un tous les `least` : au-delà, l'oreille n'entend plus qu'un grésillement. */
export function spaced(times, least = 0.066) { let last = -9; return times.map((at, i) => [at, i]).sort((a, b) => a[0] - b[0]).filter(([at]) => at - last >= least && ((last = at), true)); }

const sine = (x) => Math.sin(2 * Math.PI * x);
/** Un son pur qui tourne tout seul, échantillon après échantillon : bien moins cher qu'un sinus à chaque fois. fall : sa durée, sans fin par défaut. */
const spin = (f, fall = Infinity) => { const d = Math.exp(-1 / (RATE * fall)), c = Math.cos((2 * Math.PI * f) / RATE) * d, i = Math.sin((2 * Math.PI * f) / RATE) * d; return { x: 1, y: 0, turn() { const x = this.x * c - this.y * i; this.y = this.x * i + this.y * c; this.x = x; return this.y; } }; };
/** Les corps qui sonnent : [rapport à la note, force, durée]. */
const CORPS = {
  lame: [[1, 0.85, 1], [2, 0.08, 0.6], [3.93, 0.16, 0.22], [9.2, 0.04, 0.05]],
  verre: [[1, 0.7, 1], [2.003, 0.26, 0.7], [2.76, 0.2, 0.42], [5.4, 0.12, 0.2], [8.93, 0.05, 0.1]],
  carreau: [[1, 0.8, 1], [2.76, 0.3, 0.5], [5.42, 0.14, 0.28]],
  metal: [[1, 0.6, 1], [1.53, 0.5, 0.68], [2.32, 0.34, 0.41], [3.41, 0.16, 0.23]],
};

/** L'atelier : des instruments qui écrivent dans une piste stéréo. start : l'instant du dessin où le film commence. */
export function atelier(seconds, start = 0) {
  const n = Math.ceil(seconds * RATE), L = new Float32Array(n), R = new Float32Array(n), send = new Float32Array(n), tasks = [], dips = [];
  const dice = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, random = dice(7), hiss = dice(11), noise = () => hiss() * 2 - 1;
  /** fn(secondes depuis le début du bruit) donne l'onde. wet : ce qui part dans la pièce. */
  const voice = (at, dur, fn, { gain = 0.1, pan = 0, wet = 0.2 } = {}) => { tasks.push({ from: Math.round((at - start) * RATE), size: Math.round(dur * RATE), fn, gain, wet, a: ((clamp(pan, -1, 1) + 1) * Math.PI) / 4 }); };
  /** Un filtre qui se règle à chaque échantillon : rend [grave, bande]. */
  const filter = (q) => { let low = 0, band = 0; const o = [0, 0]; return (x, f) => { const g = Math.tan((Math.PI * Math.min(f, RATE * 0.45)) / RATE), k = 1 / q, a = 1 / (1 + g * (g + k)), v1 = a * (band + g * (x - low)), v2 = low + g * v1; band = 2 * v1 - band; low = 2 * v2 - low; o[0] = v2; o[1] = v1 * k; return o; }; };
  /** Un corps frappé : l'attaque, puis chaque partiel qui s'éteint à son rythme. */
  const struck = (body, at, { f, fall, gain, attack = 0.002, ...o }) => { const p = CORPS[body].filter(([r]) => f * r < 16000).map(([r, amp, long]) => [spin(f * r, fall * long), amp]); voice(at, fall * 6.5, (x) => { let v = 0; for (let j = 0; j < p.length; j++) v += p[j][1] * p[j][0].turn(); return x < attack ? v * (x / attack) : v; }, { gain, ...o }); };
  const k = {
    random, voice, filter,
    /** Une pièce qui tombe sur une autre : du métal bref, et un petit choc. */
    piece(at, { pitch = 1, gain = 0.05, ...o } = {}) {
      struck('metal', at, { f: 2350 * pitch, fall: 0.11, attack: 0.0008, gain, wet: 0.3, ...o }); struck('metal', at + 0.037, { f: 2510 * pitch, fall: 0.05, attack: 0.0008, gain: gain * 0.35, wet: 0.3, ...o });
      voice(at, 0.14, (x) => Math.min(1, x / 0.002) * sine(165 * x) * Math.exp(-x / 0.028), { gain: gain * 1.5, wet: 0.1, ...o });
    },
    /** Le cran du compteur : un petit bois sec. */
    cran(at, { f = 1200, gain = 0.02, ...o } = {}) { struck('carreau', at, { f, fall: 0.014, attack: 0.0007, gain, wet: 0.12, ...o }); },
    /** Une lame de bois frappée doucement. */
    lame(at, { f = 587, gain = 0.05, fall = 0.32, ...o } = {}) { struck('lame', at, { f, fall, attack: 0.003, gain, wet: 0.4, ...o }); },
    /** Un verre ou une étoile : clair, long, loin. */
    verre(at, { f = 1175, gain = 0.03, fall = 0.5, ...o } = {}) { struck('verre', at, { f, fall, attack: 0.0025, gain, wet: 0.8, ...o }); },
    /** Un carreau qui se pose. */
    carreau(at, { f = 700, gain = 0.04, fall = 0.045, ...o } = {}) { struck('carreau', at, { f, fall, attack: 0.001, gain, wet: 0.25, ...o }); },
    /** Un objet lourd et mat qu'on pose : un livre, un bloc, un tampon. */
    bloc(at, { f = 130, gain = 0.1, dull = 900, ...o } = {}) {
      const F = filter(0.7); voice(at, 0.3, (x) => sine(f * (x + 0.012 * (1 - Math.exp(-x / 0.012)))) * Math.exp(-x / 0.05) * Math.min(1, x / 0.0015) + F(noise(), dull)[0] * 1.1 * Math.exp(-x / 0.018), { gain, wet: 0.18, ...o });
    },
    /** Le coup du sol, qu'un téléphone rend aussi : la note plonge, et ses harmoniques la portent. */
    grave(at, { f = 55, gain = 0.2, fall = 0.26, ...o } = {}) { voice(at, fall * 5, (x) => Math.tanh(2.2 * sine(f * (x + 0.035 * (1 - Math.exp(-x / 0.02)))) * Math.exp(-x / fall)) * Math.min(1, x / 0.003) * Math.exp(-x / (fall * 1.4)), { gain, wet: 0.12, ...o }); },
    /** Une étiquette qui saute en place. */
    bulle(at, { f = 420, gain = 0.06, ...o } = {}) { voice(at, 0.22, (x) => { const u = Math.min(x, 0.07); return sine(f * (x + 7 * u * u + (x - u) * 0.98)) * Math.min(1, x / 0.003) * Math.exp(-x / 0.045); }, { gain, wet: 0.3, ...o }); },
    /** Un accord qui se pose : chaque note arrive un rien après l'autre. */
    accord(at, notes, { gain = 0.05, fall = 1.2, body = 'lame', step = 0.045, ...o } = {}) { notes.forEach((f, i) => k[body](at + i * step, { f, gain: gain * (1 - i * 0.1), fall, pan: mix(-0.35, 0.35, i / Math.max(1, notes.length - 1)), wet: 0.6, ...o })); },
    /** Une nappe : l'accord tenu qui porte le reste. env(0..1) donne sa force, et sa clarté la suit. */
    nappe(at, dur, notes, { gain = 0.02, env = (x) => Math.sin(Math.PI * x), ...o } = {}) {
      notes.forEach((f, i) => { for (const side of [-1, 1]) {
        const p = spin(f * (1 + side * 0.0016)), slow = spin(0.21 + 0.05 * i); let e = 0, step = 0, n = 0;
        voice(at, dur, (x) => {
          // Sa force n'est relue que tous les 64 échantillons, et rejointe en douceur.
          if (n++ % 64 === 0) step = (env(Math.min(1, x / dur + 64 / (RATE * dur))) - e) / 64;
          e += step; const y = p.turn(), c = p.x, two = 2 * y * c, three = y * (4 * c * c - 1);
          return e * (y + e * (0.36 * two + 0.2 * e * three)) * (0.86 + 0.14 * slow.turn());
        }, { gain: (gain * 0.6) / (1 + i * 0.12), pan: side * 0.6, wet: 0.35, ...o });
      } });
    },
    /** Un souffle : du bruit filtré. env(0..1) donne sa force, f(0..1) sa hauteur ; pan peut être [départ, arrivée]. */
    souffle(at, dur, { env = (x) => Math.sin(Math.PI * x) ** 2, f, q = 0.8, gain = 0.05, pan = 0, ...o }) {
      const seed = Math.floor(random() * 4294967296), half = (pan, side) => { const F = filter(q), roll = dice(seed); voice(at, dur, (x) => F(roll() * 2 - 1, f(x / dur))[1] * env(x / dur) * (side ? Math.sin : Math.cos)((x / dur) * Math.PI / 2), { gain: gain * 1.7, wet: 0.15, ...o, pan }); };
      if (Array.isArray(pan)) { half(pan[0], 0); half(pan[1], 1); } else { const F = filter(q); voice(at, dur, (x) => F(noise(), f(x / dur))[1] * env(x / dur), { gain: gain * 1.7, wet: 0.15, ...o, pan }); }
    },
    /** L'élan : un souffle qui enfle et s'ouvre jusqu'à l'instant où tout se pose. */
    elan(to, dur, { gain = 0.08, f = [260, 3600], ...o } = {}) { k.souffle(to - dur, dur, { env: (x) => x ** 2.4 * Math.min(1, (1 - x) * 24), f: (x) => f[0] * (f[1] / f[0]) ** x, q: 1.1, gain, ...o }); },
    /** Le feu : un grondement bas et des crépitements au hasard. force(instant) : sa taille, de 0 à 1. */
    feu(at, dur, force, { gain = 0.05, pan = 0, rate = [7, 21] } = {}) {
      const low = filter(0.7), slow = filter(0.6);
      voice(at, dur, (x) => { const wave = slow(noise(), 5)[0] * 26, now = force(at + x); return low(noise(), 190 + 160 * now)[0] * now * (0.75 + clamp(wave, -0.5, 0.5)) * 1.7; }, { gain, pan, wet: 0.08 });
      for (let x = 0.05; x < dur;) {
        const big = random() ** 5, f = mix(1500, 5200, random()), fall = mix(0.0012, 0.006, random()), F = filter(2.4), now = force(at + x);
        if (now > 0.02) voice(at + x, fall * 7, (y) => F(noise(), f)[1] * Math.exp(-y / fall), { gain: gain * mix(0.8, 6, big) * now, pan: pan + (random() - 0.5) * 0.5, wet: 0.2 });
        x += -Math.log(1 - random() * 0.999) / mix(...rate, now);
      }
    },
    /** Le sable : une pluie de grains, jamais un souffle continu. */
    sable(at, dur, force, { gain = 0.03, pan = 0 } = {}) {
      const F = filter(0.9), G = filter(1.6); let grain = 0;
      voice(at, dur, (x) => { const now = force(at + x); if (hiss() < 0.011 * now) grain = 1; grain *= 0.965; const v = noise(); return now * F(v, 5200)[1] * 0.16 + G(v * grain, 3800 + 1500 * now)[1] * 1.5; }, { gain, pan, wet: 0.1 });
    },
    /** Du papier qui glisse : une caresse un peu rêche, qui part et s'arrête en douceur. */
    papier(at, dur, { gain = 0.05, f = 2300, ...o } = {}) {
      const F = filter(0.75), G = filter(1.1), slow = filter(0.6);
      voice(at, dur, (x) => { const u = x / dur, e = Math.sin(Math.PI * u ** 0.62) ** 1.3, rough = 0.7 + clamp(slow(noise(), 55)[0] * 5, -0.45, 0.6), v = noise(); return e * rough * (F(v, f * (0.8 + 0.5 * u))[1] + G(v, 620)[1] * 0.35); }, { gain: gain * 1.7, wet: 0.16, ...o });
    },
    /** Le compteur s'entend : un cran à chaque unité, jamais plus de seize par seconde, de plus en plus hauts. */
    compte(rise, goal, from, to, { gain = 0.018, pan = 0, f = [820, 1500] } = {}) {
      const units = Math.min(400, Math.max(1, Math.floor(goal))), times = Array.from({ length: units }, (_, i) => when(rise, Math.min(0.999, (i + 1) / Math.max(units, Math.min(400, goal))), from, to));
      for (const [at, i] of spaced(times, 0.062)) { const p = (i + 1) / units; k.cran(at, { f: mix(f[0], f[1], p), gain: gain * mix(0.6, 1, p), pan }); }
    },
    /** Le grand nombre d'une carte, qui monte en `over` secondes à partir de `off`, comme count le dessine. Rend l'instant où il se pose. */
    nombre(off, over, { steps = 26, ...o } = {}) { const rise = (t) => pace(t - off - 0.15, over); k.compte(rise, steps, off, off + 0.15 + over, { gain: 0.03, ...o }); return when(rise, 0.985, off, off + 0.15 + over); },
    /** L'arrivée : tout se retient un instant, puis le sol, l'accord et un éclat tombent ensemble. */
    arrivee(at, notes, { gain = 0.06, sol = 1, eclat = 1, fall = 0.9, creux = 0.35, body = 'lame' } = {}) {
      dips.push([at, creux]); if (sol) k.grave(at, { gain: gain * 3 * sol }); k.accord(at, notes.map((x) => note(x)), { gain, fall, body });
      if (eclat) { k.verre(at + 0.02, { f: note(notes.at(-1) + 5), gain: gain * 0.34 * eclat, fall: 0.7, pan: 0.3 }); k.souffle(at, 0.7, { env: (x) => (1 - x) ** 3 * Math.min(1, x * 60), f: (x) => mix(7500, 3200, x), gain: gain * 0.5 * eclat, wet: 0.5 }); }
    },
    /** Tout baisse juste avant un instant, pour qu'il se détache. */
    creux(at, depth = 0.4) { dips.push([at, depth]); },
  };
  /** Le rendu, par petits morceaux : la page peut respirer entre deux. */
  function* render() {
    for (const { from, size, fn, gain, wet, a } of tasks) {
      const l = Math.cos(a) * gain, r = Math.sin(a) * gain, end = Math.min(size, n - from);
      // Un bruit commencé avant le film garde sa place : on ne joue que la suite.
      for (let i = Math.max(0, -from); i < end; i++) { const v = fn(i / RATE); L[from + i] += v * l; R[from + i] += v * r; send[from + i] += v * gain * wet; if (i % 9600 === 9599) yield; }
      yield;
    }
    for (const [at, depth] of dips) for (let i = Math.max(0, Math.round((at - 0.17 - start) * RATE)), z = Math.min(n, Math.round((at - start) * RATE)); i < z; i++) { const left = at - start - i / RATE, g = mix(depth, 1, left > 0.03 ? clamp((left - 0.03) / 0.14) ** 0.8 : clamp(1 - left / 0.004)); L[i] *= g; R[i] *= g; send[i] *= g; }
    return yield* finish(L, R, send);
  }
  return { ...k, tasks, render };
}

/** À cette force, les cartes s'écoutent toutes au même volume ; un film posté reste sous la voix d'une vidéo voisine. */
const FORCE = -20, PLAFOND = 0.7, SERRE = 0.32;
/** La force perçue, en LUFS, mesurée comme les plateformes le font (ITU BS.1770). */
export function loudness([L, R]) {
  const step = RATE / 10, power = new Float64Array(Math.ceil(L.length / step));
  for (const c of [L, R]) { let a1 = 0, a2 = 0, b1 = 0, b2 = 0; for (let i = 0; i < c.length; i++) { const w = c[i] + 1.69065929318241 * a1 - 0.73248077421585 * a2, x = 1.53512485958697 * w - 2.69169618940638 * a1 + 1.19839281085285 * a2; a2 = a1; a1 = w; const v = x + 1.99004745483398 * b1 - 0.99007225036621 * b2, y = v - 2 * b1 + b2; b2 = b1; b1 = v; power[Math.floor(i / step)] += (y * y) / step; } }
  const blocks = Array.from({ length: Math.max(1, power.length - 3) }, (_, i) => (power[i] + (power[i + 1] ?? 0) + (power[i + 2] ?? 0) + (power[i + 3] ?? 0)) / 4), db = (v) => -0.691 + 10 * Math.log10(v + 1e-12), mean = (list) => list.reduce((m, v) => m + v, 0) / Math.max(1, list.length);
  const loud = blocks.filter((v) => db(v) > -70), floor = db(mean(loud)) - 10; return db(mean(loud.filter((v) => db(v) > floor)));
}
/** La pièce, puis la mise au propre : rien sous 40 Hz, le même volume pour tous, un plafond qui retient les pointes, et une fin qui s'éteint. */
function* finish(L, R, send) {
  const n = L.length, lines = [1423, 1753, 2089, 2503, 2801, 3167, 3547, 3911].map((d) => ({ d, b: new Float32Array(d), i: 0, low: 0 })), out = new Float32Array(8), T = 1.7;
  const g = lines.map((l) => 10 ** ((-3 * l.d) / (RATE * T)));
  for (let i = 0; i < n; i++) {
    let all = 0; for (let j = 0; j < 8; j++) { const l = lines[j]; out[j] = l.low = l.low * 0.34 + l.b[l.i] * 0.66; all += out[j]; }
    for (let j = 0; j < 8; j++) { const l = lines[j]; l.b[l.i] = send[i] + (out[j] - all / 4) * g[j]; l.i = (l.i + 1) % l.d; }
    L[i] += (out[0] + out[2] - out[4] + out[6]) * 0.42; R[i] += (out[1] - out[3] + out[5] + out[7]) * 0.42; if (i % 9600 === 9599) yield;
  }
  const cut = Math.exp((-2 * Math.PI * 40) / RATE), tail = 0.7 * RATE, head = 0.02 * RATE; let peak = 1e-9;
  for (const c of [L, R]) { let x0 = 0, y = 0; for (let i = 0; i < n; i++) { const x = c[i]; y = cut * (y + x - x0); x0 = x; c[i] = y; peak = Math.max(peak, Math.abs(y)); } yield; }
  // La main sur le curseur : ce qui est fort descend un peu, ce qui est doux remonte, et la partition garde ses contrastes.
  const win = 480, m = Math.ceil(n / win) + 1, power = new Float64Array(m); for (let i = 0; i < n; i++) power[Math.floor(i / win)] += (L[i] * L[i] + R[i] * R[i]) / win;
  const mean = Math.sqrt(power.reduce((a, v) => a + v, 0) / m) || 1, hand = new Float64Array(m + 1); let follow = mean * 0.1;
  for (let j = 0; j < m; j++) { const v = Math.sqrt(power[j]); follow += (v - follow) * (v > follow ? 0.35 : 0.035); hand[j] = clamp((mean / Math.max(follow, 1e-9)) ** SERRE, 0.6, 2); } hand[m] = hand[m - 1];
  peak = 1e-9; for (let i = 0; i < n; i++) { const j = Math.floor(i / win), v = mix(hand[j], hand[j + 1], (i % win) / win); L[i] *= v; R[i] *= v; peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); } yield;
  const level = Math.min(10 ** ((FORCE - loudness([L, R])) / 20), (PLAFOND * 2) / peak); yield;
  // Le plafond voit venir les pointes 3 ms à l'avance : il baisse sans claquer, puis relâche.
  const ahead = 144, hold = new Float32Array(n + ahead + 1).fill(1); for (let i = 0; i < n; i++) hold[i] = Math.min(1, PLAFOND / Math.max(1e-9, Math.max(Math.abs(L[i]), Math.abs(R[i])) * level));
  for (let i = n - 1; i >= 0; i--) hold[i] = Math.min(hold[i], hold[i + 1] + 1 / ahead);
  let now = 1; const free = 1 - Math.exp(-1 / (0.09 * RATE));
  for (let i = 0; i < n; i++) { now = Math.min(hold[i], now + (1 - now) * free); const end = clamp((n - 1 - i) / tail), v = level * now * Math.min(1, i / head) * end * end * (3 - 2 * end); L[i] *= v; R[i] *= v; }
  return [L, R];
}

/** Le rendu de la bande-son d'un dessin, morceau par morceau. */
function score(design, F, start, format) { const k = atelier(design.length, start); design.sons(F, k, format); return k.render(); }
/** La bande-son d'un dessin, [gauche, droite], ou null s'il n'en a pas. */
export function bande(design, F, start, format = 'large') { if (!design.sons) return null; const r = score(design, F, start, format); for (;;) { const { done, value } = r.next(); if (done) return value; } }
/** La même, sans jamais figer la page. alive() dit si quelqu'un l'attend encore. */
export async function bandeDouce(design, F, start, format = 'large', alive = () => true) {
  if (!design.sons) return null; const r = score(design, F, start, format);
  for (;;) { const until = performance.now() + 9; do { const { done, value } = r.next(); if (done) return value; } while (performance.now() < until); await new Promise((ok) => { setTimeout(ok); }); if (!alive()) return null; }
}
