// Le GIF se calcule à côté : la page reste fluide et l'annulation est immédiate.
import { gif, palette } from './gif.js';
let film = null;
onmessage = ({ data: m }) => {
  if (m.samples) film = gif({ width: m.width, height: m.height, colors: palette(m.samples) });
  else if (m.frame) film.add(m.frame, m.delay);
  else return postMessage({ parts: film.end() });
  postMessage({ ok: true });
};
