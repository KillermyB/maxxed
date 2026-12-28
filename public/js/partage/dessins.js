// Les dessins à partager, leur déroulé, et le rendu d'une image à un instant donné.
import { facts } from './faits.js';
import { inks, toile, TAILLES } from './toile.js';
import multiple from './multiple.js';
import ticket from './ticket.js';
import egaliseur from './egaliseur.js';
import jours from './jours.js';
import resume from './resume.js';
import focus from './focus.js';
import cadran from './cadran.js';
import duel from './duel.js';
import modeles from './modeles.js';
import romans from './romans.js';
import rang from './rang.js';
import ville from './ville.js';
import carte from './carte.js';
import { PALIERS } from './palier.js';
import arcades from './arcades.js';
import balance from './balance.js';
import constellation from './constellation.js';
import sablier from './sablier.js';
import aqueduc from './aqueduc.js';

export const DESSINS = [rang, ville, carte, multiple, ticket, romans, resume, duel, modeles, egaliseur, jours, cadran, focus, ...PALIERS, arcades, balance, constellation, sablier, aqueduc];
/** Ce que chaque dessin raconte. Quatre par thème, cinq pour Promethee : la fenêtre les montre tous sans défiler. */
export const THEMES = [['records', 'Records'], ['semaine', 'Semaine'], ['total', 'Total'], ['outils', 'Outils'], ['rythme', 'Rythme'], ['promethee', 'Promethee']];
/** Ceux que ces données permettent : les paliers viennent de la rubrique Records, les trois bilans de la semaine avec celui du lundi, un duel demande deux outils, le focus un compte Promethee relié et du temps de focus sur la période. */
export const designs = (data) => { const F = facts(data); return DESSINS.filter((d) => !d.fits || d.fits(F)); };

/** Prépare un dessin : { w, h, length, F, paint(g, t, échelle) }. Le même instant donne toujours la même image.
 *  later : pour un aperçu seulement. Un décor long à calculer se fait à côté, et later est appelé quand il est prêt à être peint. */
export function scene(design, data, { format = 'large', light = true, amounts = true, avatar = false, name = null, place = false, later = null } = {}) {
  const F = facts(data, { amounts }), [w, h] = TAILLES[format];
  const classes = new Set([...F.who, ...F.subs, ...F.share].map((x) => x.cls).concat(F.models.map(([, , cls]) => cls)).concat('s-claudecloud', 's-tiers'));
  // Une carte Promethee a sa propre palette, toujours de nuit ; et sur Promethee, le pseudo et le rapport s'écrivent en blanc.
  if (design.palette || place) light = false;
  const s = toile({ format, light, ink: inks(light, classes), avatar, name, palette: design.palette, place }); s.end = design.length; s.later = later;
  return { w, h, F, length: design.length, still: design.length, paint(g, t, k = 1) {
    s.use(g, k); g.setTransform(k, 0, 0, k, 0, 0); g.globalAlpha = 1; s.box(0, 0, w, h, 0, s.C.fond); design.draw(s, F, t); g.setTransform(1, 0, 0, 1, 0, 0);
  } };
}
/** Le dessin part en plein mouvement : à zéro, la page serait vide. */
export const START = 0.2;
/** La vidéo : sa toute première image, un soixantième de seconde, est l'image finie. C'est elle que beaucoup de messageries montrent avant la lecture. */
export const filmTime = (design, t) => (t < 1 / 60 ? design.length : START + t);
/** La boucle du GIF : l'image finie d'abord (c'est elle qu'on voit quand il ne joue pas), elle se défait, se refait, puis vit jusqu'à la fin du film, qui est justement cette première image. Le raccord est exact. */
const HOLD = 1.1, BACK = 0.5, FAST = 1.25;
export const loopLength = (design) => HOLD + BACK + (design.ready - START) / FAST + design.length - design.ready;
export function loopTime(design, t) {
  if (t < HOLD) return design.length;
  const q = (t - HOLD) / BACK;
  if (q < 1) return START + (design.ready - START) * (1 - q * q * (3 - 2 * q));
  const x = t - HOLD - BACK, up = START + x * FAST;
  return up < design.ready ? up : Math.min(design.length, design.ready + x - (design.ready - START) / FAST);
}
