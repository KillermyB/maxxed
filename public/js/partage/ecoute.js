// L'aperçu qui s'entend : la même bande-son que le film, jouée depuis l'instant où en est le dessin.
import { START } from './dessins.js';
import { bandeDouce, RATE } from './son.js';

let context = null;
export function ecoute() {
  let source = null, from = 0, wanted = null, ready = null; // ready : { key, buffer }
  const hush = () => { if (!source) return; const old = source; source = null; const now = context.currentTime; old.fade.gain.setTargetAtTime(0, now, 0.015); old.node.stop(now + 0.1); };
  const play = (at) => {
    hush(); if (at >= ready.buffer.duration) return;
    const node = context.createBufferSource(), fade = context.createGain(); node.buffer = ready.buffer; node.connect(fade).connect(context.destination);
    from = context.currentTime - at; node.start(0, at); source = { node, fade };
  };
  return {
    /** À appeler dans un clic : un navigateur ne laisse parler une page qu'à partir de là. */
    wake() { context ??= new AudioContext({ sampleRate: RATE }); if (context.state !== 'running') context.resume().catch(() => {}); },
    /** Joue la carte depuis l'instant que rend at() ; la première fois, le temps de la calculer. */
    async start(key, design, F, format, at) {
      if (!context) return; wanted = key;
      if (ready?.key !== key) {
        hush(); const parts = await bandeDouce(design, F, START, format, () => wanted === key).catch(() => null);
        if (!parts || wanted !== key) return;
        const buffer = context.createBuffer(2, parts[0].length, RATE); parts.forEach((p, i) => buffer.copyToChannel(p, i)); ready = { key, buffer };
      }
      if (wanted === key) play(at());
    },
    stop() { wanted = null; hush(); },
    /** L'instant qu'on entend, ou null quand rien ne joue : l'image suit le son, l'oreille remarque le moindre écart. */
    now: () => (source && context.state === 'running' ? Math.max(0, context.currentTime - from - (context.outputLatency || 0)) : null),
  };
}
