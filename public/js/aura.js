// L'aura d'un palier : des carreaux en couronnes autour de son chiffre. Une couronne par niveau, plus clairsemée vers le bord. L'onglet et l'image à partager ont le même dessin.
const chance = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** Le cœur, où tient le chiffre, et l'épaisseur d'une couronne ; le bord de la septième est à 1. */
export const HEART = 0.44, PITCH = (1 - HEART) / 7;

/** Une aura encore étroite est un peu agrandie : le premier palier se voit autant que le dernier, sans le dépasser. */
export const zoom = (level) => (HEART + level * PITCH) ** -0.6;

/** Les carreaux d'un niveau : { x, y, a, ring, at, z }. at : la place sur le tour, de 0 à 1 depuis midi ; z : la taille, de 0 à 1. */
export function aura(level) {
  const out = [];
  for (let ring = 0; ring < level; ring++) {
    const r = HEART + (ring + 0.5) * PITCH, n = Math.floor((2 * Math.PI * r) / PITCH / 1.02), far = level > 1 ? ring / (level - 1) : 0, keep = level < 3 ? 1 : 1 - 0.62 * far ** 1.6;
    for (let j = 0; j < n; j++) {
      if (j && chance(ring * 211 + j * 3 + level) > keep) continue;
      const at = j / n, a = at * 2 * Math.PI - Math.PI / 2;
      out.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, a, ring, at, z: 1 - 0.42 * far, top: !j && ring === level - 1 });
    }
  }
  return out;
}
/** La source d'une place sur le tour, d'après la part de chacune. */
export function partAt(parts, at) { let sum = 0; for (const [key, share] of parts) if ((sum += share) > at + 1e-9) return key; return parts.at(-1)?.[0]; }
