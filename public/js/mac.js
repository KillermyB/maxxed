/** Ce que la page demande à l'app Mac. Dans un navigateur il n'y a personne au bout : la réponse est null. */
const door = window.webkit?.messageHandlers?.mac;
export const inApp = Boolean(door);
/** L'app Windows : son icône près de l'horloge ne montre pas de texte, les chiffres sont dans son infobulle. */
export const inWindows = Boolean(door && window.chrome?.webview);
/** macOS a refusé le remplacement de l'app : le réglage à ouvrir pour l'autoriser. */
export const needsConsent = (reason) => /Gestion des apps|App Management/.test(reason ?? '');
export const openConsent = () => mac('reglages', { page: 'apps' });
export const mac = (action = 'etat', more = {}) => (door ? door.postMessage({ action, ...more }) : Promise.resolve(null));
