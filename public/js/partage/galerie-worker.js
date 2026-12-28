// Le décor des arcades prend une à trois secondes de calcul : fait ici, il laisse la fenêtre répondre.
import { decor } from './galerie.js';
onmessage = ({ data: { id, name, format, q, small } }) => { const d = decor(name, format, q, small); postMessage({ id, ...d }, [d.data.buffer]); };
