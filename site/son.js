/* Le son du site, fabriqué dans le navigateur : aucun fichier audio. Chargé seulement quand on l'allume.
   Trois matières, une seule gamme (ré pentatonique) :
   - la cellule, une lame de bois courte : tout ce qui se compte ou se choisit ;
   - la pièce, un petit métal : tout ce qui vaut de l'argent ou réussit ;
   - l'air, un souffle filtré : tout ce qui change d'ambiance. */
const SCALE = [0, 2, 4, 7, 9], ROOT = 146.83, LEVEL = 1.15;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Hauteur du degré n de la gamme, 0 étant le ré grave. */
const pitch = (n) => { const d = Math.round(n); return ROOT * 2 ** ((SCALE[((d % 5) + 5) % 5] + 12 * Math.floor(d / 5)) / 12); };

export function kit(ctx) {
  const node = (type, set = {}) => { const n = ctx[`create${type}`](); for (const k in set) { if (n[k] instanceof AudioParam) n[k].value = set[k]; else n[k] = set[k]; } return n; };
  const chain = (...nodes) => { nodes.reduce((a, b) => (a.connect(b), b)); return nodes[0]; };

  /* Sortie : direct + petite pièce, puis un limiteur qui ne travaille que si beaucoup de sons se croisent. */
  const bus = node("Gain"), send = node("Gain", { gain: 0.2 }), room = node("Convolver"), master = node("Gain", { gain: LEVEL });
  const limit = node("DynamicsCompressor", { threshold: -10, knee: 6, ratio: 14, attack: 0.002, release: 0.14 });
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), hiss = noise.getChannelData(0);
  for (let i = 0; i < hiss.length; i++) hiss[i] = Math.random() * 2 - 1;
  const tail = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 0.7), ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = tail.getChannelData(c);
    let soft = 0;
    for (let i = 0; i < data.length; i++) { const p = i / data.length; soft += (Math.random() * 2 - 1 - soft) * (0.5 - p * 0.4); data[i] = soft * (1 - p) ** 3.2; }
  }
  room.buffer = tail;
  chain(bus, limit, master, ctx.destination); chain(bus, send, room, limit);

  /* Garde-fous : un même geste ne se répète pas plus vite que l'oreille, et jamais plus de 48 voix à la fois. */
  let voices = 0;
  const seen = {};
  const calm = (on) => bus.gain.setTargetAtTime(on ? 0.3 : 1, ctx.currentTime, 0.12);
  const free = (name, gap) => { if (ctx.currentTime - (seen[name] ?? -1) < gap) return false; seen[name] = ctx.currentTime; return true; };
  const out = (pan = 0) => { const p = node("StereoPanner", { pan: clamp(pan, -0.7, 0.7) }); p.connect(bus); return p; };
  const play = (src, at, end, into) => { voices++; src.start(at); src.stop(end); src.onended = () => { voices--; src.disconnect(); into?.disconnect(); }; };
  const decay = (at, peak, attack, time) => { const g = node("Gain", { gain: 0 }); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + attack + time); return g; };

  function sine(freq, at, peak, time, to, attack = 0.002) {
    const o = node("Oscillator", { frequency: freq });
    chain(o, decay(at, peak, attack, time), to); play(o, at, at + attack + time + 0.02);
    return o;
  }
  /** La cellule. `n` degré, `v` force, `wait` retard en secondes, `dull` lame étouffée. */
  function cell(n, { v = 1, pan = 0, wait = 0, dull = 0 } = {}) {
    if (voices > 48) return;
    const at = ctx.currentTime + 0.004 + wait, f = pitch(n), to = out(pan), long = 0.34 * (220 / f) ** 0.35;
    /* Les lames aiguës semblent plus fortes : on les retient. */
    const peak = 0.2 * v * clamp((440 / f) ** 0.4, 0.45, 1.25);
    sine(f, at, peak, long * (1 - dull * 0.45), to);
    if (dull < 1) sine(f * 3.93, at, peak * 0.3 * (1 - dull), 0.07, to);
    const tap = node("BufferSource", { buffer: noise, loop: true });
    chain(tap, node("BiquadFilter", { type: "bandpass", frequency: dull ? 700 : 2400, Q: 0.9 }), decay(at, peak * 0.5, 0.001, 0.016), to);
    play(tap, at, at + 0.03);
    setTimeout(() => to.disconnect(), (wait + long + 0.2) * 1000);
  }
  /** La pièce : trois partiels de métal, l'aigu s'éteint le premier. */
  function coin(n, { v = 1, pan = 0, wait = 0, long = 0.5 } = {}) {
    if (voices > 48) return;
    const at = ctx.currentTime + 0.004 + wait, f = pitch(n), to = out(pan), peak = 0.085 * v;
    sine(f, at, peak, long, to); sine(f * 2.76, at, peak * 0.42, long * 0.45, to); sine(f * 5.4, at, peak * 0.16, long * 0.18, to);
    setTimeout(() => to.disconnect(), (wait + long + 0.2) * 1000);
  }
  /** L'air : un souffle dont la couleur glisse de `from` à `next`. */
  function air(from, next, time, { v = 1, pan = 0, wait = 0, q = 0.8 } = {}) {
    if (voices > 48) return;
    const at = ctx.currentTime + 0.004 + wait, src = node("BufferSource", { buffer: noise, loop: true }), band = node("BiquadFilter", { type: "bandpass", Q: q }), g = node("Gain", { gain: 0 }), to = out(pan);
    band.frequency.setValueAtTime(from, at); band.frequency.exponentialRampToValueAtTime(next, at + time);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.09 * v, at + time * 0.35); g.gain.linearRampToValueAtTime(0, at + time);
    chain(src, band, g, to); play(src, at, at + time + 0.02, to);
  }
  /** Le poids : un coup sourd et court, sous les boutons qu'on enfonce. */
  function thud(v = 1, pan = 0, wait = 0) {
    const at = ctx.currentTime + 0.004 + wait, to = out(pan), o = sine(170, at, 0.26 * v, 0.13, to, 0.003);
    o.frequency.setValueAtTime(170, at); o.frequency.exponentialRampToValueAtTime(68, at + 0.09);
    setTimeout(() => to.disconnect(), (wait + 0.4) * 1000);
  }

  let rubber = null, notch = 0, queue = 0;
  return {
    /* Allumer, éteindre : les quatre barres du bouton. */
    on() { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(LEVEL, ctx.currentTime, 0.01); [5, 7, 9, 12].forEach((n, i) => cell(n, { wait: i * 0.07, v: 0.8, pan: 0.45 })); coin(15, { wait: 0.28, v: 0.7, pan: 0.45 }); },
    off() { cell(7, { pan: 0.45, v: 0.8 }); cell(2, { pan: 0.45, wait: 0.08, v: 0.8 }); master.gain.setTargetAtTime(0, ctx.currentTime + 0.22, 0.07); },
    wake() { master.gain.value = LEVEL; },
    /* La vidéo a sa musique : les gestes passent derrière elle. */
    calm,

    /* Choisir dans un groupe : plus à droite, plus haut. */
    pick(i, pan) { if (!free("pick", 0.03)) return; thud(0.4, pan); cell(5 + i * 2, { pan, v: 0.75 }); },
    /* Une valeur sous le doigt, entre 0 et 1 : graphique et multiple. */
    value(p, pan, v = 0.6) { if (free("value", 0.035)) cell(2 + clamp(p) * 14, { pan, v }); },
    /* Le graphique se construit en jouant sa propre courbe. */
    chart(levels) {
      if (!free("chart", 0.25)) return;
      const n = Math.min(13, levels.length);
      for (let i = 0; i < n; i++) { const p = levels[Math.round((i / (n - 1)) * (levels.length - 1))]; cell(2 + p * 13, { wait: 0.09 + i * 0.036, pan: (i / (n - 1)) * 1.2 - 0.6, v: 0.32 + p * 0.3 }); }
    },
    /* Lire : des lignes qui défilent. Chiffrer : des piles qui montent. Comparer : un prix, puis bien plus haut. */
    method(i, v = 1) {
      if (!free("method", 0.09)) return;
      const pan = 0.3;
      if (i === 0) [6, 6, 7, 6, 6, 7].forEach((n, k) => cell(n, { wait: k * 0.055, v: v * (k % 3 === 2 ? 0.55 : 0.35), dull: 0.7, pan }));
      if (i === 1) [3, 5, 6, 8, 10].forEach((n, k) => cell(n, { wait: k * 0.05, v: v * (0.4 + k * 0.06), pan }));
      if (i === 2) { cell(2, { v: v * 0.7, pan: 0.05 }); [7, 9, 12].forEach((n, k) => cell(n, { wait: 0.16 + k * 0.012, v: v * 0.45, pan: 0.5 })); }
    },
    /* Le multiple obtenu avec ces abonnements : un grave pour le prix, un aigu pour le résultat. */
    result(p) { coin(6 + clamp(p) * 9, { wait: 0.13, v: 0.8 }); },
    /* Des dollars arrivent : deux pièces, puis la poignée qui retombe. */
    coins(gain, kind, v = 1) {
      if (!free("coins", 0.12)) return;
      const n = kind === "g" ? 12 : 10;
      coin(n, { v, pan: 0.2 }); coin(n + 3, { v, wait: 0.085, pan: 0.2, long: 0.75 });
      for (let i = 0; i < Math.round(3 + gain * 3); i++) coin(15 + ((i * 3) % 5), { v: v * 0.22, wait: 0.2 + i * 0.045, pan: 0.2 + Math.sin(i * 2.1) * 0.4, long: 0.16 });
    },
    /* Les jauges se remplissent, chacune jusqu'à sa hauteur. */
    fill(parts) { parts.forEach((p, k) => { const n = Math.max(2, Math.round(p * 9)); for (let i = 0; i < n; i++) cell(3 + i + k * 2, { wait: k * 0.16 + i * 0.06, v: 0.22 + i * 0.03, pan: k ? 0.3 : -0.3 }); }); },
    /* Mode anonyme : un voile tombe, puis se lève. */
    veil(hidden) { if (hidden) { air(2600, 260, 0.38, { v: 1.3 }); cell(4, { wait: 0.2, v: 0.8, dull: 1 }); } else { air(300, 2600, 0.34, { v: 1.1 }); cell(9, { wait: 0.2, v: 0.7 }); } },
    row(i, hidden) { if (free("row", 0.04)) cell(11 - i, { v: 0.5, pan: 0.1, dull: hidden ? 1 : 0 }); },
    copied() { thud(0.5); coin(10, { wait: 0.03, v: 0.8 }); coin(14, { wait: 0.12, v: 0.9, long: 0.8 }); },
    /* Le message s'envole : les barres quittent la page l'une après l'autre. */
    sent() { air(500, 4200, 0.6, { v: 1 }); for (let i = 0; i < 8; i++) cell(4 + i, { wait: 0.05 + i * 0.05, v: 0.42, pan: i * 0.12 - 0.42 }); coin(12, { wait: 0.62, v: 0.8 }); coin(15, { wait: 0.72, v: 0.8, long: 0.9 }); },
    fold(open) { if (!free("fold", 0.05)) return; const steps = open ? [5, 8] : [7, 4]; steps.forEach((n, i) => cell(n, { wait: i * 0.065, v: open ? 0.65 : 0.5, dull: open ? 0.1 : 0.5 })); },
    dot(level, row, pan) { if (free("dot", 0.03)) cell(15 - row, { v: 0.2 + level * 0.09, pan }); },
    photo() { thud(0.4); air(900, 3200, 0.16, { v: 0.8 }); [7, 10, 12].forEach((n, i) => cell(n, { wait: 0.1 + i * 0.05, v: 0.55 })); },

    /* Le jour se lève, la nuit tombe : le temps de la vague qui traverse la page. */
    theme(dark) { if (dark) { air(2400, 180, 0.6, { v: 1.5, pan: 0.2 }); [5, 2, 0].forEach((n, i) => cell(n, { wait: 0.1 + i * 0.1, v: 0.7, pan: 0.4 - i * 0.35, dull: 0.4 })); } else { air(260, 4200, 0.55, { v: 1.1, pan: 0.2 }); [5, 7, 10].forEach((n, i) => cell(n, { wait: 0.08 + i * 0.09, v: 0.65, pan: 0.4 - i * 0.35 })); coin(15, { wait: 0.36, v: 0.6, pan: -0.3 }); } },
    lang(en) { (en ? [6, 9] : [9, 6]).forEach((n, i) => cell(n, { wait: i * 0.075, v: 0.7, pan: 0.4 })); },
    breath(pan) { if (free("breath", 0.12)) air(700, 2200, 0.22, { v: 1, pan }); },
    press(pan) { if (free("press", 0.06)) { thud(0.9, pan); cell(5, { v: 0.5, pan, wait: 0.012 }); } },
    section(i) { if (free("section", 0.08)) cell(4 + i, { v: 0.32, dull: 0.5, pan: -0.4 }); },
    /* L'icône ronde : ses colonnes dansent. */
    dance(pan) { if (free("dance", 0.35)) [5, 8, 10, 7, 9, 12].forEach((n, i) => cell(n, { wait: i * 0.05, v: 0.45, pan: pan + (i - 2.5) * 0.06 })); },

    /* Le mot est un xylophone : m a x x e d. Les notes trop proches se suivent au lieu de s'empiler. */
    letter(i, pan, v = 0.6) { const now = ctx.currentTime, wait = Math.max(0, queue - now); if (wait > 0.4) return; queue = now + wait + 0.055; cell([3, 5, 6, 8, 10, 12][i], { wait, pan, v }); },
    /* Le mot du bas fond : une goutte touche la tablette, une bulle qui monte. */
    drip(n, pan, v) { if (!free("drip", 0.05)) return; const at = ctx.currentTime + 0.004, to = out(pan), f = pitch(5 + (n % 6)), o = sine(f, at, 0.07 * (0.6 + v * 0.5), 0.13, to, 0.004); o.frequency.setValueAtTime(f * 0.72, at); o.frequency.exponentialRampToValueAtTime(f * 1.5, at + 0.08); setTimeout(() => to.disconnect(), 400); },
    /* Le d s'étire : un élastique qui ne sonne que pendant le geste, avec un cran par degré de la gamme. */
    pull(p, pan) {
      const now = ctx.currentTime;
      if (!rubber) {
        const a = node("Oscillator", { type: "triangle" }), b = node("Oscillator", { type: "sine" }), low = node("BiquadFilter", { type: "lowpass", frequency: 500, Q: 5 }), g = node("Gain", { gain: 0 }), to = out(pan);
        chain(a, low, g, to); b.connect(low); a.start(); b.start(); rubber = { a, b, low, g, to }; notch = 0;
      }
      const f = pitch(2) * 2 ** (p * 2.6);
      rubber.a.frequency.setTargetAtTime(f, now, 0.025); rubber.b.frequency.setTargetAtTime(f * 1.5, now, 0.025);
      rubber.low.frequency.setTargetAtTime(380 + Math.max(0, p) * 3200, now, 0.03);
      rubber.g.gain.cancelScheduledValues(now); rubber.g.gain.setTargetAtTime(0.035 + Math.abs(p) * 0.09, now, 0.02); rubber.g.gain.setTargetAtTime(0, now + 0.09, 0.09);
      const step = Math.round(p * 16);
      if (step !== notch && free("notch", 0.03)) { notch = step; cell(7 + step, { v: 0.4, pan }); }
    },
    release(p, pan) {
      const now = ctx.currentTime;
      if (rubber) { const { a, b, low, g, to } = rubber; rubber = null; a.frequency.setTargetAtTime(pitch(2), now, 0.04); g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(0, now, 0.03); a.stop(now + 0.3); b.stop(now + 0.3); a.onended = () => { low.disconnect(); to.disconnect(); }; }
      if (Math.abs(p) < 0.03) return;
      thud(0.5 + Math.min(0.5, Math.abs(p)), pan);
      if (p > 0.08) { air(1200, 5200, 0.3, { v: 0.9, pan }); [10, 12, 14, 17].forEach((n, i) => coin(n, { wait: 0.03 + i * 0.055, v: 0.75 - i * 0.08, pan: pan - i * 0.12 })); for (let i = 0; i < 7; i++) coin(15 + ((i * 2) % 5), { wait: 0.34 + i * 0.06, v: 0.2 - i * 0.02, pan: pan - Math.random() * 0.8, long: 0.14 }); }
      else [7, 5, 6].forEach((n, i) => cell(n, { wait: 0.03 + i * 0.09, v: 0.55 - i * 0.14, pan }));
    },

    /* Signature Myrak : les lettres montent, le point retombe, puis fait son tour. */
    rise() { [3, 5, 6, 8, 10].forEach((n, i) => cell(n, { wait: 0.12 + i * 0.09, v: 0.3, pan: 0.2 + i * 0.05 })); coin(12, { wait: 0.86, v: 0.45, pan: 0.45 }); },
    wave() { if (free("wave", 0.3)) [3, 5, 6, 8, 10].forEach((n, i) => cell(n, { wait: i * 0.07, v: 0.24, dull: 0.5, pan: 0.2 + i * 0.05 })); },
    hop(i, home) { if (home) { coin(10, { v: 0.6, pan: 0.45 }); thud(0.3, 0.45); } else cell(12 - i * 2 + (i % 2) * 3, { v: 0.42, pan: 0.42 - i * 0.05 }); },
  };
}
