// La constellation : une étoile par jour, d'autant plus haute qu'il a compté, reliée à la suivante quand les deux se suivent. Un observatoire les regarde.
import * as f from '../format.js';
import { clamp, mix, out, seg, spring, tally, bell } from './toile.js';
import { arc, bottom, BRAISE, camera, country, croquis, DA, halo, noise, reading, since, sky, soil, title, top, trace } from './craie.js';
import { note, spaced } from './son.js';

const LAYOUT = {
  large: { x: 96, a: 138, z: 352, land: 520, dome: [640, 62], y: 646, size: 84, small: 21, r: 5, tag: 17, max: 62 },
  carre: { x: 96, a: 226, z: 560, land: 780, dome: [540, 96], y: 946, size: 124, small: 30, r: 7, tag: 25, max: 46 },
  haut: { x: 108, a: 380, z: 980, land: 1330, dome: [540, 158], y: 1600, size: 200, small: 44, r: 9.5, tag: 34, max: 32 },
};
const CIEL = [[0, 9, 11, 28], [0.45, 20, 25, 62], [0.75, 44, 44, 88], [1, 104, 78, 96]];
const many = { jour: 'jours avec mes agents', semaine: 'semaines avec mes agents', heure: 'heures avec mes agents' }, one = { jour: 'jour avec mes agents', semaine: 'semaine avec mes agents', heure: 'heure avec mes agents' };
/** Les journées du ciel, pour le dessin comme pour la partition. lit : celles qui ont compté ; best : la plus grande. */
const days = (F, max) => { const sum = (b) => Object.values(b.by).reduce((m, v) => m + v.cost, 0), bars = F.bars(max), list = F.oneDay ? bars : since(bars, (b) => sum(b) > 0), cost = list.map(sum), most = Math.max(...cost) || 1; return { list, cost, most, n: cost.length, best: cost.indexOf(most), lit: cost.flatMap((c, i) => (c > 0 ? [i] : [])) }; };
/** L'instant où une étoile atteint sa taille : sa note, son cercle, son cran au compteur, la craie qui l'atteint et la lunette tombent là. Elle gonfle depuis GONFLE secondes. */
const PREMIERE = 0.47, COURSE = 1.9, GONFLE = 0.25, born = (i, n) => PREMIERE + (COURSE * i) / Math.max(1, n - 1);
/** Le chiffre finit de rouler juste après la dernière étoile qui compte ; la lunette revient, et la plus belle répond quand elle y arrive. */
const settled = ({ lit, n }) => born(lit.at(-1) ?? n - 1, n) + 0.09, RETOUR = [PREMIERE + COURSE, 2.95], BELLE = 2.9, FILE = [4.7, 5.5];
/** La tête de l'étoile filante, en part de la largeur. */
const flown = (t) => mix(0.97, 0.6, out(seg(t, ...FILE)));

const DRUM = 0.62;
/** L'observatoire : une coupole fendue, posée sur son tambour. */
const observatory = (s, [x, r], land) => croquis(`observatoire ${s.format}`, ({ line, tick, mass }) => {
  const e = s.wide ? 1 : 1.45, drum = r * DRUM, y = land + 4 - drum, base = land + 4;
  mass([[x - r * 0.96, y], [x + r * 0.96, y], [x + r * 0.96, base], [x - r * 0.96, base]]); mass(arc(x, y, r, r, Math.PI, 2 * Math.PI, 40));
  line(arc(x, y, r, r, Math.PI, 2 * Math.PI, 40), 2.7 * e);
  for (const u of [0.28, 0.62]) for (const side of [-1, 1]) line(arc(x, y, r * u * side, r, 1.5 * Math.PI, 2 * Math.PI, 18), 1.3 * e, { a: side > 0 ? 0.75 : 0.45 });
  for (let i = 0; i < 22; i++) { const u = mix(0.66, 0.97, (i % 11) / 10), top0 = Math.sqrt(1 - u * u) * r; for (let q = 0; q < 2; q++) if ((i + q) % 3) tick(x + u * r, y - top0 * mix(0.9, 0.1, (q + (i > 10 ? 0.5 : 0)) / 2), 0, Math.max(3, top0 * 0.26), 1.3 * e, { a: 0.85 }); }
  line([[x - r * 1.08, y], [x + r * 1.08, y]], 3 * e); line([[x - r * 0.96, y], [x - r * 0.96, base]], 2.5 * e); line([[x + r * 0.96, y], [x + r * 0.96, base]], 2.5 * e);
  for (let u = 0.42; u < 0.92; u += 0.075) tick(x + u * r, y + 6 * e, 0, drum * mix(0.55, 0.8, (u * 37) % 1), 1.3 * e, { a: 0.85 });
  for (const u of [-0.78, -0.44, 0.24]) { const door = [[x + u * r, base - 2], [x + u * r, y + drum * 0.5], ...arc(x + (u + 0.09) * r, y + drum * 0.5, r * 0.09, r * 0.12, Math.PI, 2 * Math.PI, 8), [x + (u + 0.18) * r, base - 2]]; mass(door, '#dd8a60'); line(door, 1.6 * e); }
});
/** La lunette, couchée vers la droite depuis le centre de la coupole : le dessin la tourne vers l'étoile qui naît. */
const scope = (s, r) => croquis(`lunette ${s.format}`, ({ line, mass }) => { const e = s.wide ? 1 : 1.45, n = r * 0.1, tube = [[r * 0.5, -n], [r * 1.5, -n], [r * 1.5, n], [r * 0.5, n]]; mass(tube); line([...tube, tube[0]], 2.3 * e); for (const u of [0.95, 1.32]) line([[r * u, -n], [r * u, n]], 1.7 * e); });

export default {
  id: 'constellation', theme: 'promethee', palette: DA, name: 'Constellation', pitch: 'Mes journées, reliées comme des étoiles', length: 8, ready: 3.8,
  says: (F) => `${f.int(F.rhythm.active)} ${many[F.rhythm.unit]}`,
  /** Chaque étoile naît sur sa note : plus la journée est grande, plus elle est haute dans le ciel, et plus elle chante haut. */
  sons(F, k, format) {
    const D = days(F, LAYOUT[format].max), { cost, most, n, best, lit } = D, side = (i) => (n > 1 ? mix(-0.8, 0.8, i / (n - 1)) : 0);
    k.souffle(0.2, 7.8, { env: (x) => 0.6 + 0.4 * Math.sin(x * 9), f: () => 420, gain: 0.014, pan: [-0.4, 0.4] });
    k.nappe(0.2, 7.8, [-10, -5, -3, 0].map((x) => note(x)), { gain: 0.03, env: (x) => (x < 0.36 ? (x / 0.36) ** 1.4 : 1 - 0.75 * ((x - 0.36) / 0.64)) });
    // Trop serrées, une étoile sur deux chante ; la plus belle, toujours.
    const sung = lit.filter((i) => i === best || Math.abs(born(i, n) - born(best, n)) >= 0.075);
    for (const [at, j] of spaced(sung.map((i) => born(i, n)), 0.075)) { const i = sung[j], high = (cost[i] / most) ** 0.7; k.verre(at, { f: note(Math.round(mix(0, 12, high))), gain: mix(0.024, 0.05, high), fall: 0.34, pan: side(i) }); }
    k.arrivee(settled(D), [-5, 0, 3, 7], { gain: 0.045, sol: 0.7, eclat: 0.6, fall: 1.3 });
    k.souffle(RETOUR[0], RETOUR[1] - RETOUR[0], { f: (x) => mix(300, 700, x), gain: 0.03 }); // la lunette revient
    if (lit.length) k.verre(BELLE + 0.01, { f: note(12), gain: 0.05, fall: 0.8, pan: side(best) });
    // L'étoile filante.
    k.souffle(FILE[0], FILE[1] - FILE[0], { env: (x) => bell(x, 0, 1) ** 0.6 * (1 - x), f: (x) => mix(7000, 1800, x), q: 1.5, gain: 0.07, pan: [0.9, 0.2] }); for (let i = 0; i < 9; i++) { const at = FILE[0] + 0.02 + i * 0.07; k.verre(at, { f: note(17 - i), gain: 0.016 * (1 - i / 12), fall: 0.2, pan: 2 * flown(at) - 1 }); }
  },
  draw(s, F, t) {
    const { w, h, wide, format, g } = s, L = s.place && wide ? { ...LAYOUT.large, y: 632, size: 80 } : LAYOUT[format], e = wide ? 1 : 1.45, beat = F.rhythm, k = seg(t, -0.15, 1.6);
    sky(s, 'constellation', CIEL.map(([p, ...c]) => [p * (L.land / h), ...c]).concat([[1, 4, 5, 10]]));
    camera(s, t, L.land, 0.02, () => { trace(g, country(s, 'constellation', { land: L.land, far: wide ? 90 : 150, clouds: wide ? 5 : 4, stars: 130, seed: 90, ridge: '#12121f', free: [[0, L.a - L.tag * 2, w, L.z - L.a + L.tag * 4]] }), k);
    trace(g, soil(s, 'constellation', { top: L.land + 14, bottom: h, n: wide ? 60 : 72, seed: 61, free: [[w / 2 - 330 * e, L.y - L.size * 1.5, 660 * e, h]] }), k); });

    const { list, cost, most, n, best, lit } = days(F, L.max), step = n > 1 ? (w - 2 * L.x) / (n - 1) : 0;
    const place = (i) => [n > 1 ? L.x + step * i : w / 2, mix(L.z, L.a + L.tag * 2.4, (cost[i] / most) ** 0.7) + (cost[i] > 0 ? (noise(i * 1.7, 2.2) - 0.5) * (L.z - L.a) * 0.1 : 0)];
    // La lunette suit l'étoile qui naît, avec son poids : elle saute les jours éteints et arrondit ses virages. Puis elle revient à la plus belle.
    const [dx, dr] = L.dome, dy = L.land + 4 - dr * DRUM, aim = (i) => { const [x, y] = place(clamp(i, 0, n - 1)); return clamp(Math.atan2(y - dy, x - dx), -2.62, -0.52); }, now = ((t - PREMIERE) / COURSE) * (n - 1);
    const toward = (u) => { const a = lit.findLast((i) => i <= u) ?? lit[0] ?? 0, b = lit.find((i) => i > u) ?? a; return b > a ? mix(aim(a), aim(b), clamp((u - a) / (b - a))) : aim(a); };
    let track = 0; for (let o = -4; o <= 4; o++) track += (toward(now + (o * 0.045 * (n - 1)) / COURSE) * (5 - Math.abs(o))) / 25;
    const back = seg(t, ...RETOUR), look = mix(track, aim(best), back * back * (3 - 2 * back));
    camera(s, t, L.land, 0.05, () => { trace(g, observatory(s, L.dome, L.land), k); g.save(); g.translate(dx, dy); g.rotate(look); trace(g, scope(s, dr), k); g.restore(); });
    // Une étoile filante, une fois le ciel posé.
    const fly = seg(t, ...FILE);
    if (fly > 0 && fly < 1) { const a = [w * 0.97, L.a * 0.74], b = [w * 0.6, mix(L.a, L.z, 0.16)], at = (u) => [mix(a[0], b[0], u), mix(a[1], b[1], u ** 1.15)], head = out(fly); g.lineCap = 'round'; for (let i = 0; i < 16; i++) { const p = at(Math.max(0, head - i * 0.028 * (1 - fly * 0.5))), q = at(Math.max(0, head - (i + 1) * 0.028 * (1 - fly * 0.5))); g.globalAlpha = Math.sin(Math.PI * fly) ** 0.6 * (1 - i / 16); g.strokeStyle = i < 3 ? '#fff6ee' : '#f5c9ae'; g.lineWidth = 3.6 * e * (1 - i / 18); g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); } g.globalAlpha = 1; g.lineCap = 'butt'; }
    // La craie va d'une étoile à la suivante, à la vitesse du temps qui passe : elle touche chacune quand elle éclot.
    const links = croquis(`liens ${format} ${cost.map((c) => Math.round((c / most) * 99)).join()}`, ({ line }) => { for (let i = 1; i < n; i++) if (cost[i] > 0 && cost[i - 1] > 0) { const [x, y] = place(i - 1), [X, Y] = place(i), d = Math.hypot(X - x, Y - y), m = Math.min(0.3, (L.r * 2.1) / d); line([[mix(x, X, m), mix(y, Y, m)], [mix(X, x, m), mix(Y, y, m)]], 1.7 * e, { a: 0.8 }); } });
    if (now >= n - 1) trace(g, links); else if (now > 0) { g.save(); g.beginPath(); g.rect(0, 0, L.x + step * now, h); g.clip(); trace(g, links); g.restore(); }
    const small = Math.min(1, Math.max(0.5, step / (L.r * 4.4) || 1)), dots = new Path2D(), rays = new Path2D();
    list.forEach((b, i) => {
      const q = Math.min(1.25, spring(t - born(i, n) + GONFLE)); if (q <= 0) return;
      const [x, y] = place(i), part = Math.sqrt(cost[i] / most);
      if (!(cost[i] > 0)) { g.strokeStyle = DA.encre; g.globalAlpha = 0.45 * clamp(q); g.lineWidth = 1.3 * e; g.beginPath(); g.arc(x, y, L.r * 0.62 * small, 0, 7); g.stroke(); g.globalAlpha = 1; return; }
      const r = L.r * small * mix(0.62, 1.2, part) * q, reach = r * (i === best ? 4.6 : 2.5) * (1 + 0.08 * Math.sin(t * 2.2 + i * 1.9));
      const from = i === best && t >= BELLE ? BELLE : born(i, n), ping = seg(t, from, from + 0.5); if (ping > 0 && ping < 1) { g.strokeStyle = BRAISE; g.globalAlpha = 0.7 * (1 - ping); g.lineWidth = 1.3 * e; g.beginPath(); g.arc(x, y, L.r * (1 + 5 * out(ping)) * small, 0, 7); g.stroke(); g.globalAlpha = 1; }
      halo(g, x, y, r * 6, 0.3 + 0.35 * part); dots.moveTo(x + r, y); dots.arc(x, y, r, 0, 7);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { rays.moveTo(x + dx * r * 1.5, y + dy * r * 1.5); rays.lineTo(x + dx * reach, y + dy * reach); }
    });
    g.fillStyle = BRAISE; g.fill(dots); g.strokeStyle = '#f5c9ae'; g.lineWidth = 1.3 * e; g.lineCap = 'round'; g.stroke(rays); g.lineCap = 'butt';
    // La plus belle étoile dit son jour.
    const q = out(seg(t, BELLE, BELLE + 0.6));
    if (q > 0 && cost[best] > 0 && n > 1) {
      const [x, y] = place(best), b = list[best], day = b.from ? (b.to !== b.from ? `${f.dayShort(b.from)} au ${f.dayShort(b.to)}` : f.dayShort(b.from)) : f.hour(best), said = F.amounts ? `${day}\u2002${f.cost(most)}` : day, half = s.width(said, { font: 'titre', weight: 500, tight: -0.01, size: L.tag }) / 2;
      title(s, said, clamp(x, s.mx + half, w - s.mx - half), y - L.r * 6.4 - L.tag * 0.3 + (1 - q) * 8, { size: L.tag, tight: -0.01, align: 'center', alpha: q, color: BRAISE });
    }

    top(s, F, t);
    const of = beat.unit === 'heure' ? 24 : beat.of, figure = beat.active < of ? `${f.int(beat.active)} sur ${f.int(of)}` : f.int(beat.active);
    const what = beat.apart ? 'jours mesurés, hors cloud' : (figure === '1' ? one : many)[beat.unit];
    reading(s, what[0].toUpperCase() + what.slice(1), figure, w / 2, L.y, t, { size: L.size, small: L.small, rise: tally(cost.map((c) => +(c > 0)), (i) => born(i, n) - 0.12, 0.12) });
    bottom(s, F, t);
  },
};
