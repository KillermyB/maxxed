// Les calculs communs aux dessins, sans page ni canvas : ils servent aussi à côté, dans un worker.
export const clamp = (x, a = 0, z = 1) => Math.min(z, Math.max(a, x));
export const mix = (a, z, k) => a + (z - a) * k;
/** Un hasard par case, toujours le même. */
export const dice = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
/** Bruit doux, de 0 à 1. */
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return mix(mix(dice(i, j), dice(i + 1, j), a), mix(dice(i, j + 1), dice(i + 1, j + 1), a), b);
}
