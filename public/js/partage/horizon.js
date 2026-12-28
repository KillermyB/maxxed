// L'horizon : mes heures de focus montent de la planète en lumière, mes tokens s'enfoncent dessous à la couleur de leur outil. Réservé à qui a relié Promethee.
// Comme pour « Focus », aucun titre de session n'arrive jusqu'ici.
import * as f from '../format.js';
import { cells } from '../charts.js';
import { sourceClass } from '../sources.js';
import { slices } from './focus.js';
import { mix, out, seg, spring } from './toile.js';
import { bottom, DA, FIGURE, glow, ivoire, label, labelFit, planet, since, sky, top } from './atmosphere.js';

const LAYOUT = {
  large: { y: 262, r: 1180, half: 0.46, up: 118, down: 92, rows: 9, max: 62, base: 566, size: 150, cap: 17, tag: 17, apart: 300 },
  carre: { y: 420, r: 1180, half: 0.375, up: 190, down: 150, rows: 11, max: 46, base: 806, size: 200, cap: 22, tag: 24, apart: 430 },
  haut: { y: 700, r: 1240, half: 0.325, up: 330, down: 260, rows: 15, max: 31, base: 1206, size: 270, cap: 30, tag: 32, apart: 0 },
};
/** « 42H 10M », comme dans Promethee. */
const spell = (seconds) => { const m = Math.round(seconds / 60), h = Math.floor(m / 60); return h > 99 || !(m % 60) ? `${f.int(h)}H` : h ? `${h}H ${String(m % 60).padStart(2, '0')}M` : `${m}M`; };

export default {
  id: 'horizon', theme: 'promethee', palette: DA, name: 'Horizon', pitch: 'Mon focus au-dessus, mes tokens en dessous', length: 8, ready: 3.8,
  fits: (F) => !!F.focus, says: (F) => `${spell(F.focus.seconds)}, ${F.hero} ${F.unit}`,
  draw(s, F, t) {
    const { w, h, wide, format, g } = s, L = LAYOUT[format], { focus } = F, x0 = w / 2, cy = L.y + L.r, k = slices(F, L.max), cost = (b) => Object.values(b.by).reduce((m, v) => m + v.cost, 0), list = k.spans ? k.list : since(k.list, (b) => b.seconds > 0 || cost(b) > 0), n = list.length, slot = (2 * L.half) / n, a0 = -Math.PI / 2 - L.half;
    const spot = (a, r) => [x0 + Math.cos(a) * r, cy + Math.sin(a) * r];
    /** Un bloc posé sur la courbe, entre deux angles et deux rayons. */
    const block = (a, z, r, R) => { g.moveTo(...spot(a, r)); g.lineTo(...spot(a, R)); g.lineTo(...spot(z, R)); g.lineTo(...spot(z, r)); g.closePath(); };
    sky(s, wide ? 170 : 240, t, { top: 0, bottom: L.y + 90, alpha: 0.6 });
    planet(s, { x: x0, y: L.y, r: L.r, rise: out(seg(t, -0.3, 1.6)), glowing: 1.1, ground: 0.045 });

    const born = (i) => 0.45 + (1.9 * i) / n, air = slot * 0.17, light = g.createRadialGradient(x0, cy, L.r, x0, cy, L.r + L.up); light.addColorStop(0, ivoire(1)); light.addColorStop(0.55, ivoire(0.82)); light.addColorStop(1, ivoire(0.5));
    g.fillStyle = light; g.beginPath();
    if (k.spans) { const edge = seg(t, 0.45, 2.35) * n; for (const [p, q] of k.spans) { const z = Math.min(q, edge); if (z > p) block(a0 + p * slot, a0 + z * slot, L.r + 5, L.r + 5 + L.up * 0.62); } }
    else { const most = Math.max(...list.map((b) => b.seconds)) || 1; list.forEach((b, i) => { const q = Math.max(0, spring(t - born(i))); if (b.seconds > 0 && q > 0) block(a0 + i * slot + air, a0 + (i + 1) * slot - air, L.r + 5, L.r + 5 + Math.max(4, L.up * (b.seconds / most)) * q); }); }
    g.fill();
    // Sous l'horizon, les tokens : des carreaux de Maxxed, un étage à la fois.
    const peak = Math.max(...list.map(cost)), unit = peak / L.rows || 1, pitch = L.down / L.rows, by = {};
    list.forEach((b, i) => { const level = L.rows * Math.max(0, spring(t - born(i) - 0.14)); for (const [key, from, to] of cells(b.by, 'cost', unit)) for (let c = from; c < Math.min(to, L.rows); c++) if (c < level) (by[sourceClass(key)] ??= []).push([i, c]); });
    for (const [cls, tiles] of Object.entries(by)) { g.fillStyle = s.ink[cls]; g.beginPath(); for (const [i, c] of tiles) block(a0 + i * slot + air, a0 + (i + 1) * slot - air, L.r - 9 - c * pitch - pitch * 0.76, L.r - 9 - c * pitch); g.fill(); }
    // Le jour passe : une lueur court sur la courbe et tout naît derrière elle.
    const run = seg(t, 0.45, 2.45); if (run > 0 && run < 1) { const [x, y] = spot(a0 + run * 2 * L.half, L.r); glow(g, x, y, L.up * 0.9, 0.75 * Math.min(1, 8 * run, 8 * (1 - run))); }

    top(s, F, t);
    const time = spell(focus.seconds), both = [[time, 'de focus', 0.1], [F.hero, F.amounts ? (F.guessed ? 'de tokens, estimés' : 'de tokens') : 'tokens', 0.4]], stacked = !L.apart, room = stacked ? w * 0.8 : L.apart * 1.12, size = Math.min(...both.map(([v]) => s.fit(v, room, { ...FIGURE, size: L.size })));
    both.forEach(([v, what, from], i) => {
      const x = stacked ? x0 : x0 + (i ? 1 : -1) * L.apart * (wide ? 0.62 : 0.57), y = L.base + (stacked ? i * L.size * 1.2 : 0);
      s.count(v, x, y, t - from, { ...FIGURE, size, align: 'center' });
      label(s, what, x, y + L.cap * 2.2, { size: labelFit(s, what, room, L.cap), color: i ? DA.sourd : DA.encre, part: seg(t, from + 0.35, from + 0.95) });
    });
    if (!stacked) { const q = out(seg(t, 0.3, 0.9)), high = size * 0.72 * q; g.fillStyle = ivoire(0.22 * q); g.fillRect(x0 - 0.75, L.base - size * 0.36 - high / 2, 1.5, high); }
    const items = F.who.map((x) => ({ name: x.name, color: s.ink[x.cls] }));
    if (wide) s.legend(items, w - s.mx, h - s.my + 8, t - 1.2, { size: L.tag, align: 'right', max: w * 0.32, font: 'titre' }); else s.legend(items, x0, format === 'haut' ? L.base + L.size * 1.2 + L.cap * 4.9 : L.base + L.cap * 5.6, t - 1.2, { size: L.tag, align: 'center', max: w - 2 * s.mx, font: 'titre' });
    bottom(s, F, t);
  },
};
