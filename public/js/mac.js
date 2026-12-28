/** Ce que la page demande à l'app Mac. Dans un navigateur il n'y a personne au bout : la réponse est null. */
const door = window.webkit?.messageHandlers?.mac;
export const inApp = Boolean(door);
export const mac = (action = 'etat', more = {}) => (door ? door.postMessage({ action, ...more }) : Promise.resolve(null));
