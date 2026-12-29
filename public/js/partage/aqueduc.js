// L'aqueduc, la nuit, et sur son tablier un feu par journée, d'autant plus haut qu'elle a dépensé.
import * as f from '../format.js';
import { clamp, mix, out, pace, seg, spring, tally, bell } from './toile.js';
import { arc, bottom, BRAISE, camera, country, croquis, DA, fire, gust, halo, reading, since, sky, soil, title, top, trace } from './craie.js';
import { note, spaced } from './son.js';

/** deck : le dessus du tablier ; land : le sol ; up : le plus grand feu ; max : le plus d'arches. */
const LAYOUT = {
  large: { deck: 474, land: 628, up: 150, max: 31, y: 236, size: 104, small: 24, tag: 17 },
  carre: { deck: 700, land: 930, up: 210, max: 24, y: 344, size: 146, small: 32, tag: 25 },
  haut: { deck: 1150, land: 1570, up: 400, max: 16, y: 510, size: 196, small: 42, tag: 34 },
};
const CIEL = [[0, 12, 14, 32], [0.34, 24, 28, 66], [0.62, 66, 52, 84], [0.86, 150, 92, 78], [1, 190, 112, 78]];
/** Les instants que le dessin et le son partagent. L'étincelle part à DEPART et traverse en COURSE secondes ; à POSE le total est en place ; à VENT la rafale entre par la gauche. */
const DEPART = 0.42, COURSE = 1.6, POSE = 2.58, VENT = 4.7;
/** Un feu couve 0,03 s dans sa vasque et en sort quand l'étincelle passe dessus. */
const prend = (i, n) => DEPART + (COURSE * (i + 0.5)) / n - 0.03;
/** La rafale vue de loin, de 0 à 1 : ce qu'elle couche de feux à gauche, au milieu et à droite. */
const rafale = (t) => (gust(t, 0, VENT) + gust(t, 0.5, VENT) + gust(t, 1, VENT)) / 2.4;

/** L'aqueduc : n arches égales. Le ciel passe dans les ouvertures. */
function bridge(s, L, n) {
  const { w, wide, format } = s, e = wide ? 1 : 1.45, slot = w / n, r = Math.min(slot * 0.36, (L.land - L.deck) * 0.4), band = Math.max(17 * e, Math.min(30 * e, r * 0.6)), crown = L.deck + band * 1.5, spring0 = crown + r;
  return croquis(`aqueduc ${format} ${n}`, ({ line, tick, mass }) => {
    const holes = Array.from({ length: n }, (_, i) => { const x = (i + 0.5) * slot; return [[x - r, L.land + 6], ...arc(x, spring0, r, r, Math.PI, 2 * Math.PI), [x + r, L.land + 6]]; });
    mass([[-6, L.deck], [w + 6, L.deck], [w + 6, L.land + 6], [-6, L.land + 6]], DA.fond, holes);
    line([[-6, L.deck], [w + 6, L.deck]], 3.2 * e); line([[-6, L.deck + band * 0.62], [w + 6, L.deck + band * 0.62]], 2 * e);
    for (let x = 5, i = 0; x < w; x += 9 * e, i++) if (i % 5) tick(x, L.deck + 5 * e, 0, band * 0.42 * (0.5 + 0.5 * ((i * 7) % 5) / 4), 1.4 * e, { a: 0.7 });
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * slot, pier = slot - 2 * r, high = L.land - spring0;
      line([[x - r, L.land], [x - r, spring0], ...arc(x, spring0, r, r, Math.PI, 2 * Math.PI, 18), [x + r, L.land]], 2.4 * e);
      // Les claveaux, puis l'ombre à droite de chaque pile et deux ou trois joints.
      if (r > 20) for (let a = 1; a < 8; a++) { const at = Math.PI * (1 + a / 8), c = Math.cos(at), z = Math.sin(at); tick(x + c * (r + 3), spring0 + z * (r + 3), c * band * 0.42, z * band * 0.42, 1.5 * e, { a: 0.8 }); }
      const left = x + r, rows = Math.max(3, Math.round(high / (13 * e)));
      for (let j = 0; j < rows; j++) { const y = spring0 + ((j + 0.5) / rows) * high * 0.96; if (j % 2) tick(left + pier * 0.12, y, pier * 0.34, 0, 1.3 * e, { a: 0.6 }); }
      for (let j = 1, m = Math.max(2, Math.min(9, Math.floor(pier / (5 * e)))); j <= m; j++) for (let y = spring0 + (j % 3) * 7; y < L.land - 8; y += 27 * e) tick(left + pier * mix(0.55, 0.94, j / m), y, 0, 18 * e, 1.3 * e, { a: 0.8 });
    }
  });
}
/** Une vasque pour chaque feu. */
const bowl = (r, e) => croquis(`vasque ${r.toFixed(1)}`, ({ line, mass }) => { const cup = [[-r, -r * 0.62], ...arc(0, -r * 0.62, r, r * 0.62, Math.PI, 0, 14)]; mass(cup); line(cup, 2 * e); line([[-r * 1.12, -r * 0.62], [r * 1.12, -r * 0.62]], 2.4 * e); });

export default {
  id: 'aqueduc', theme: 'promethee', palette: DA, name: 'Aqueduc', pitch: 'Mes journées, en feux sur l’aqueduc', length: 8, ready: 3.6,
  /** L'étincelle court de gauche à droite, chaque feu prend sur sa note, et tous grondent ensemble quand le total se pose. */
  sons(F, k, format) {
    const sum = (b) => Object.values(b.by).reduce((n, v) => n + v.cost, 0), bars = F.bars(LAYOUT[format].max), cost = (F.oneDay ? bars : since(bars, (b) => sum(b) > 0)).map(sum), n = cost.length, most = Math.max(...cost) || 1, lit = cost.flatMap((c, i) => (c > 0 ? [i] : []));
    k.souffle(0.2, 7.8, { env: () => 0.25, f: () => 300, gain: 0.032 });
    k.souffle(VENT, 2.4, { env: (x) => rafale(VENT + 2.4 * x), f: (x) => 300 + 280 * rafale(VENT + 2.4 * x), gain: 0.032, pan: [-0.6, 0.6] });
    k.souffle(DEPART, COURSE, { env: (x) => bell(x, 0, 1) ** 0.5, f: (x) => 3200 + 500 * Math.sin(x * 90), q: 1.8, gain: 0.05, pan: [-0.85, 0.85] });
    for (const [at, j] of spaced(lit.map((i) => prend(i, n) + 0.02), 0.05)) {
      const i = lit[j], big = cost[i] / most, pan = mix(-0.75, 0.75, (i + 0.5) / n);
      k.souffle(at, 0.42, { env: (x) => Math.sin(Math.PI * x ** 0.4) ** 2, f: (x) => mix(420, 1500, x) * mix(1.3, 0.8, big), gain: mix(0.022, 0.06, big), pan }); k.lame(at + 0.02, { f: note(Math.round(mix(-5, 6, i / n))), gain: mix(0.025, 0.055, big), fall: 0.2, pan });
    }
    k.feu(0.6, 7.4, (t) => 0.75 * seg(t, 0.6, 2.4) * (1 + 0.6 * rafale(t)), { gain: 0.013, rate: [6, 17] });
    k.nappe(0.5, 3.6, [-10, -5, -3].map((x) => note(x)), { gain: 0.05, env: (x) => (x < 0.6 ? (x / 0.6) ** 1.8 : (1 - (x - 0.6) / 0.4) ** 2) });
    k.elan(POSE, 1, { gain: 0.05 }); k.arrivee(POSE, [-5, -2, 0, 3, 5], { gain: 0.055 });
  },
  draw(s, F, t) {
    const { w, h, wide, format, g } = s, L = LAYOUT[format], e = wide ? 1 : 1.45, sum = (b) => Object.values(b.by).reduce((n, v) => n + v.cost, 0), bars = F.bars(L.max), list = F.oneDay ? bars : since(bars, (b) => sum(b) > 0), n = list.length, cost = list.map(sum), most = Math.max(...cost) || 1, best = cost.indexOf(most), slot = w / n, k = seg(t, -0.15, 1.9);
    sky(s, 'aqueduc', CIEL.map(([p, ...c]) => [p * (L.land / h), ...c]).concat([[1, 4, 5, 10]]));
    camera(s, t, L.land, 0.02, () => { trace(g, country(s, 'aqueduc', { land: L.land, far: (L.land - L.deck) * 0.62, clouds: wide ? 6 : 5, stars: 90, seed: 3, free: [[w / 2 - L.size * 2.6, L.y - L.size * 1.5, L.size * 5.2, L.size * 1.75], [0, L.deck - L.up * 1.45, w, L.up * 1.5]] }), k);
    trace(g, soil(s, 'aqueduc', { top: L.land + 12, bottom: h, n: wide ? 46 : 60, seed: 5 }), k); });
    camera(s, t, L.land, 0.055, () => {
    trace(g, bridge(s, L, n), k);
    const r = Math.min(slot * 0.27, 26 * e), cup = bowl(r, Math.min(e, r / 9)), wideFire = clamp((slot * 0.86) / (L.up * 0.5), 0.2, 0.62);
    list.forEach((b, i) => {
      if (!(cost[i] > 0)) return;
      const x = (i + 0.5) * slot, q = Math.max(0, spring(t - prend(i, n))), high = Math.max(slot * 0.34, L.up * (cost[i] / most) ** 0.8) * q;
      fire(g, x, L.deck - r * 0.5, high, t, i * 1.7, { width: Math.min(0.62, (slot * 0.92) / Math.max(1, high), Math.max(wideFire, 0.46)), sparks: slot > 60 && i !== best, slim: slot < 90, wind: 0.34 * gust(t, i / n, VENT) });
      g.save(); g.translate(x, L.deck); trace(g, cup); g.restore();
    });
    // Une étincelle court sur le tablier et les allume l'un après l'autre.
    const run = (t - DEPART) / COURSE, lit = Math.sin(Math.PI * clamp(run)) ** 0.4;
    if (run > 0 && run < 1) {
      const x = run * w, y = L.deck - r * 0.9 - 5 * e * Math.abs(Math.sin(run * 40)); halo(g, x, y, 46 * e, 0.9 * lit);
      for (let i = 0; i < 9; i++) { g.globalAlpha = lit * (1 - i / 9); g.fillStyle = i < 2 ? '#fbe4d3' : BRAISE; const z = 4.4 * e * (1 - i / 11); g.beginPath(); g.arc(x - i * 6.5 * e, y + Math.sin(i * 1.9 + t * 30) * i * 0.7 * e, z, 0, 7); g.fill(); } g.globalAlpha = 1;
    }
    });
    // La plus grosse journée dit son nom.
    const q = out(seg(t, 2.3, 2.9)), b = list[best];
    if (q > 0 && n > 1 && cost[best] > 0) {
      const day = b.from ? (b.to !== b.from ? `${f.dayShort(b.from)} au ${f.dayShort(b.to)}` : f.dayShort(b.from)) : f.hour(best), said = F.amounts ? `${day}\u2002${f.cost(most)}` : day, half = s.width(said, { font: 'titre', weight: 500, tight: -0.01, size: L.tag }) / 2;
      title(s, said, clamp((best + 0.5) * slot, s.mx + half, w - s.mx - half), L.deck - L.up * 1.12 - L.tag * 0.9 + (1 - q) * 8, { size: L.tag, tight: -0.01, align: 'center', alpha: q, color: BRAISE });
    }
    top(s, F, t);
    // Le total monte avec les feux : chaque journée allumée s'y ajoute. Le dernier chiffre finit de rouler à POSE.
    const each = tally(cost, (i) => prend(i, n), 0.5), rise = (x) => 0.45 * pace(x - 0.2, POSE - 0.25) + 0.55 * each(x);
    reading(s, F.amounts ? `Mes tokens au tarif API${F.guessed ? ', estimés' : ''}` : 'Mes tokens', F.hero, w / 2, L.y, t, { size: L.size, small: L.small, rise });
    bottom(s, F, t);
  },
};
