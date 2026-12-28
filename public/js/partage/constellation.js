// La constellation : une étoile par jour, d'autant plus haute qu'il a compté, reliée à la suivante quand les deux se suivent. Un observatoire les regarde.
import * as f from '../format.js';
import { clamp, mix, out, seg, spring } from './toile.js';
import { arc, bottom, BRAISE, country, croquis, DA, halo, noise, reading, since, sky, soil, title, top, trace } from './craie.js';

const LAYOUT = {
  large: { x: 96, a: 138, z: 352, land: 520, dome: [640, 62], y: 646, size: 84, small: 21, r: 5, tag: 17, max: 62 },
  carre: { x: 96, a: 226, z: 560, land: 780, dome: [540, 96], y: 946, size: 124, small: 30, r: 7, tag: 25, max: 46 },
  haut: { x: 108, a: 380, z: 980, land: 1330, dome: [540, 158], y: 1600, size: 200, small: 44, r: 9.5, tag: 34, max: 32 },
};
const CIEL = [[0, 9, 11, 28], [0.45, 20, 25, 62], [0.75, 44, 44, 88], [1, 104, 78, 96]];
const many = { jour: 'jours avec mes agents', semaine: 'semaines avec mes agents', heure: 'heures avec mes agents' }, one = { jour: 'jour avec mes agents', semaine: 'semaine avec mes agents', heure: 'heure avec mes agents' };

/** L'observatoire : une coupole fendue, posée sur son tambour. */
const observatory = (s, [x, r], land) => croquis(`observatoire ${s.format}`, ({ line, tick, mass }) => {
  const e = s.wide ? 1 : 1.45, drum = r * 0.62, y = land + 4 - drum, base = land + 4;
  mass([[x - r * 0.96, y], [x + r * 0.96, y], [x + r * 0.96, base], [x - r * 0.96, base]]); mass(arc(x, y, r, r, Math.PI, 2 * Math.PI, 40));
  // La lunette sort de la fente, vers le ciel.
  const a = -1.02, c = Math.cos(a), z = Math.sin(a), n = r * 0.1, tube = [[x + c * r * 0.5 - z * n, y + z * r * 0.5 + c * n], [x + c * r * 1.5 - z * n, y + z * r * 1.5 + c * n], [x + c * r * 1.5 + z * n, y + z * r * 1.5 - c * n], [x + c * r * 0.5 + z * n, y + z * r * 0.5 - c * n]];
  line(arc(x, y, r, r, Math.PI, 2 * Math.PI, 40), 2.7 * e);
  for (const u of [0.28, 0.62]) for (const side of [-1, 1]) line(arc(x, y, r * u * side, r, 1.5 * Math.PI, 2 * Math.PI, 18), 1.3 * e, { a: side > 0 ? 0.75 : 0.45 });
  for (let i = 0; i < 22; i++) { const u = mix(0.66, 0.97, (i % 11) / 10), top0 = Math.sqrt(1 - u * u) * r; for (let q = 0; q < 2; q++) if ((i + q) % 3) tick(x + u * r, y - top0 * mix(0.9, 0.1, (q + (i > 10 ? 0.5 : 0)) / 2), 0, Math.max(3, top0 * 0.26), 1.3 * e, { a: 0.85 }); }
  mass(tube); line([...tube, tube[0]], 2.3 * e); for (const u of [0.95, 1.32]) line([[x + c * r * u - z * n, y + z * r * u + c * n], [x + c * r * u + z * n, y + z * r * u - c * n]], 1.7 * e);
  line([[x - r * 1.08, y], [x + r * 1.08, y]], 3 * e); line([[x - r * 0.96, y], [x - r * 0.96, base]], 2.5 * e); line([[x + r * 0.96, y], [x + r * 0.96, base]], 2.5 * e);
  for (let u = 0.42; u < 0.92; u += 0.075) tick(x + u * r, y + 6 * e, 0, drum * mix(0.55, 0.8, (u * 37) % 1), 1.3 * e, { a: 0.85 });
  for (const u of [-0.78, -0.44, 0.24]) { const door = [[x + u * r, base - 2], [x + u * r, y + drum * 0.5], ...arc(x + (u + 0.09) * r, y + drum * 0.5, r * 0.09, r * 0.12, Math.PI, 2 * Math.PI, 8), [x + (u + 0.18) * r, base - 2]]; mass(door, '#dd8a60'); line(door, 1.6 * e); }
});

export default {
  id: 'constellation', theme: 'promethee', palette: DA, name: 'Constellation', pitch: 'Mes journées, reliées comme des étoiles', length: 8, ready: 3.8,
  says: (F) => `${f.int(F.rhythm.active)} ${many[F.rhythm.unit]}`,
  draw(s, F, t) {
    const { w, h, wide, format, g } = s, L = s.place && wide ? { ...LAYOUT.large, y: 632, size: 80 } : LAYOUT[format], e = wide ? 1 : 1.45, beat = F.rhythm, k = seg(t, -0.15, 1.6);
    sky(s, 'constellation', CIEL.map(([p, ...c]) => [p * (L.land / h), ...c]).concat([[1, 4, 5, 10]]));
    trace(g, country(s, 'constellation', { land: L.land, far: wide ? 90 : 150, clouds: wide ? 5 : 4, stars: 130, seed: 90, ridge: '#12121f', free: [[0, L.a - L.tag * 2, w, L.z - L.a + L.tag * 4]] }), k);
    trace(g, soil(s, 'constellation', { top: L.land + 14, bottom: h, n: wide ? 60 : 72, seed: 61, free: [[w / 2 - 330 * e, L.y - L.size * 1.5, 660 * e, h]] }), k);
    trace(g, observatory(s, L.dome, L.land), k);

    const sum = (b) => Object.values(b.by).reduce((m, v) => m + v.cost, 0), list = F.oneDay ? F.bars(L.max) : since(F.bars(L.max), (b) => sum(b) > 0), n = list.length, cost = list.map(sum), most = Math.max(...cost) || 1, best = cost.indexOf(most), step = n > 1 ? (w - 2 * L.x) / (n - 1) : 0;
    const born = (i) => 0.35 + (1.9 * i) / Math.max(1, n - 1), place = (i) => [n > 1 ? L.x + step * i : w / 2, mix(L.z, L.a + L.tag * 2.4, (cost[i] / most) ** 0.7) + (cost[i] > 0 ? (noise(i * 1.7, 2.2) - 0.5) * (L.z - L.a) * 0.1 : 0)];
    // La craie va d'une étoile à la suivante, à la vitesse du temps qui passe.
    const links = croquis(`liens ${format} ${cost.map((c) => Math.round((c / most) * 99)).join()}`, ({ line }) => { for (let i = 1; i < n; i++) if (cost[i] > 0 && cost[i - 1] > 0) { const [x, y] = place(i - 1), [X, Y] = place(i), d = Math.hypot(X - x, Y - y), m = Math.min(0.3, (L.r * 2.1) / d); line([[mix(x, X, m), mix(y, Y, m)], [mix(X, x, m), mix(Y, y, m)]], 1.7 * e, { a: 0.8 }); } });
    trace(g, links, seg(t, 0.55, 3.2));
    const small = Math.min(1, Math.max(0.5, step / (L.r * 4.4) || 1)), dots = new Path2D(), rays = new Path2D();
    list.forEach((b, i) => {
      const q = Math.min(1.25, spring(t - born(i))); if (q <= 0) return;
      const [x, y] = place(i), part = Math.sqrt(cost[i] / most);
      if (!(cost[i] > 0)) { g.strokeStyle = DA.encre; g.globalAlpha = 0.45 * clamp(q); g.lineWidth = 1.3 * e; g.beginPath(); g.arc(x, y, L.r * 0.62 * small, 0, 7); g.stroke(); g.globalAlpha = 1; return; }
      const r = L.r * small * mix(0.62, 1.2, part) * q, reach = r * (i === best ? 4.6 : 2.5) * (1 + 0.08 * Math.sin(t * 2.2 + i * 1.9));
      halo(g, x, y, r * 6, 0.3 + 0.35 * part); dots.moveTo(x + r, y); dots.arc(x, y, r, 0, 7);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { rays.moveTo(x + dx * r * 1.5, y + dy * r * 1.5); rays.lineTo(x + dx * reach, y + dy * reach); }
    });
    g.fillStyle = BRAISE; g.fill(dots); g.strokeStyle = '#f5c9ae'; g.lineWidth = 1.3 * e; g.lineCap = 'round'; g.stroke(rays); g.lineCap = 'butt';
    // La plus belle étoile dit son jour.
    const q = out(seg(t, 2.4, 3));
    if (q > 0 && cost[best] > 0 && n > 1) {
      const [x, y] = place(best), b = list[best], day = b.from ? (b.to !== b.from ? `${f.dayShort(b.from)} au ${f.dayShort(b.to)}` : f.dayShort(b.from)) : f.hour(best), said = F.amounts ? `${day}\u2002${f.cost(most)}` : day, half = s.width(said, { font: 'titre', weight: 500, tight: -0.01, size: L.tag }) / 2;
      title(s, said, clamp(x, s.mx + half, w - s.mx - half), y - L.r * 6.4 - L.tag * 0.3 + (1 - q) * 8, { size: L.tag, tight: -0.01, align: 'center', alpha: q, color: BRAISE });
    }

    top(s, F, t);
    const of = beat.unit === 'heure' ? 24 : beat.of, figure = beat.active < of ? `${f.int(beat.active)} sur ${f.int(of)}` : f.int(beat.active);
    const what = beat.apart ? 'jours mesurés, hors cloud' : (figure === '1' ? one : many)[beat.unit];
    reading(s, what[0].toUpperCase() + what.slice(1), figure, w / 2, L.y, t - 0.1, { size: L.size, small: L.small });
    bottom(s, F, t);
  },
};
