/** Ce que la page demande à l'app Mac. Dans un navigateur il n'y a personne au bout : la réponse est null. */
const door = window.webkit?.messageHandlers?.mac;
export const inApp = Boolean(door);
/** macOS a refusé le remplacement de l'app : le réglage à ouvrir pour l'autoriser. */
export const needsConsent = (reason) => /Gestion des apps/.test(reason ?? '');
export const openConsent = () => mac('reglages', { page: 'apps' });
export const mac = (action = 'etat', more = {}) => (door ? door.postMessage({ action, ...more }) : Promise.resolve(null));
