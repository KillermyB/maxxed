// Point d'entrée du partage. La fenêtre et la fabrique ne sont chargées qu'au premier clic.
let opening = null;
/** data : { main, base, hours? }, les réponses que la page affiche déjà. */
export function openShare(data) {
  opening ??= import('./partage/fenetre.js').then((m) => m.openShare(data)).finally(() => { opening = null; });
  return opening;
}
