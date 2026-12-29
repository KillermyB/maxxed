// Les arcades : une galerie de pierre, la nuit, ouverte sur une planète. Chaque lumière au sol est une part égale de mes tokens, et chaque outil y a ses villes.
// La galerie est un vrai volume, calculé rayon par rayon une seule fois par format, à côté de la page (galerie.js) : l'épaisseur des arches, les ombres des colonnes et le reflet du dallage tombent juste.
import * as f from '../format.js';
import { chance, clamp, mix, out, seg, spring, TAILLES } from './toile.js';
import { split } from './multiple.js';
import { bottom, title, top } from './craie.js';
import { decor, fbm, LAYOUT, low, place, rim, smooth } from './galerie.js';
import { note } from './son.js';

const DA = { fond: '#060707', encre: '#edeae4', sourd: '#b4b4b0', eteint: '#1c1d1d', puce: '#111212', barre: '#55554f' };
const ivoire = (a) => `rgb(237 234 228 / ${clamp(a)})`, noir = (a) => `rgb(6 7 7 / ${clamp(a)})`;

const painted = new Map(), asked = new Map();
let worker = null, alone = false; // alone : pas de worker ici, tout se calcule dans la page
const keyOf = (name, format, q) => `${name} ${format} ${q.toFixed(2)}`;
function hang(id, { W, H, data }) {
  if (painted.size > 14) painted.delete(painted.keys().next().value);
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = H; const img = g.createImageData(W, H); img.data.set(data); g.putImageData(img, 0, 0); painted.set(id, c); return c;
}
/** Demande un morceau au worker ; ready est appelé quand il est là, ou quand il faut s'en passer. */
function order(name, format, q, small, ready) {
  const id = keyOf(name, format, q); if (asked.has(id)) return void asked.get(id).add(ready);
  const off = () => { worker?.terminate(); worker = null; }, call = (list) => { for (const fn of new Set(list.flatMap((s) => [...s]))) fn(); };
  if (!worker) try {
    worker = new Worker(new URL('./galerie-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: d }) => { const waiting = asked.get(d.id); asked.delete(d.id); hang(d.id, d); if (!asked.size) off(); call([waiting]); };
    worker.onerror = (e) => { e.preventDefault(); alone = true; off(); const all = [...asked.values()]; asked.clear(); call(all); };
  } catch { alone = true; return ready(); }
  asked.set(id, new Set([ready])); worker.postMessage({ id, name, format, q, small });
}
/** Un morceau du décor. later : l'aperçu n'attend pas, il montre une version déjà prête, plus petite ou plus grande, ou rien ; later le rappelle ensuite. */
function piece(name, format, q, small, later) {
  const id = keyOf(name, format, q); if (painted.has(id)) return painted.get(id);
  if (!later || alone) return hang(id, decor(name, format, q, small));
  order(name, format, q, small, later);
  return painted.get(id) ?? painted.get([...painted.keys()].findLast((k) => k.startsWith(`${name} ${format} `)));
}
/** Les trois morceaux et leur finesse, à l'échelle k. */
const parts = (k) => { const small = k < 0.4, q = small ? 0.4 : clamp(k, 1, 1.5); return { small, globe: small ? 0.4 : Math.min(q, 1.25), galerie: q, rais: small ? 0.12 : 0.25 }; };

// --- La planète ---------------------------------------------------------------

/** Une unité ronde, pour quinze cents lumières au plus : assez pour faire des villes. */
const unitFor = (tokens) => { const raw = tokens / 1500, p = 10 ** Math.floor(Math.log10(Math.max(1, raw))); return [1, 2, 5, 10].map((k) => k * p).find((v) => v >= raw * 0.9999) ?? 10 * p; };
/** Une place par lumière, toutes visibles dans les ouvertures : on peut les compter. Elles se groupent en villes, reliées par des routes. */
function lights(L, n, w) {
  const deep = L.sol - L.limb, mid = w / 2, spot = (a, z) => [mid + a * L.u, z], list = [], sees = L.arches.map(([cx, r]) => [cx * L.u, (r - 0.07) * L.u]).filter(([cx, r]) => mid + cx + r > 24 && mid + cx - r < w - 24), cities = [];
  const inside = (x, y) => x > 14 && x < w - 14 && y > rim(L, x - mid) + L.u * 0.035 && y < L.sol - L.u * 0.12 && sees.some(([cx, r]) => Math.abs(x - mid - cx) < r);
  for (let i = 0; cities.length < 46 && i < 900; i++) { const [cx, r] = sees[i % sees.length], x = mid + cx + (chance(i * 3 + 1) * 2 - 1) * r, z = 0.05 + 0.86 * chance(i * 3 + 2) ** 1.35, y = rim(L, x - mid) + z * deep; if (inside(x, y) && cities.every((c) => Math.hypot(c.x - x, (c.y - y) * 2) > L.u * (0.1 + 0.2 * z))) cities.push({ x, y, z, big: 0.25 + chance(i * 3 + 3) ** 2.4 * 2 }); }
  const all = cities.reduce((s, c) => s + c.big * (0.55 + c.z), 0), near = (c) => cities.filter((d) => d !== c).sort((a, b) => Math.hypot(a.x - c.x, (a.y - c.y) * 2) - Math.hypot(b.x - c.x, (b.y - c.y) * 2)).slice(0, 2);
  const taken = new Map(), cell = (x, y) => `${Math.round(x / 3)},${Math.round(y / 2)}`;
  for (let i = 0; list.length < n && i < n * 40; i++) {
    let pick = chance(i * 5 + 11) * all, k = 0; while (k < cities.length - 1 && pick > cities[k].big * (0.55 + cities[k].z)) pick -= cities[k].big * (0.55 + cities[k++].z);
    const c = cities[k]; if (!c) break; const kind = chance(i * 5 + 12), size = L.u * (0.03 + 0.15 * c.z) * Math.sqrt(c.big) * (1 + i / (n * 14)); let x, y;
    if (kind < 0.72) { const a = chance(i * 5 + 13) * 2 * Math.PI, r = Math.sqrt(-Math.log(1 - 0.985 * chance(i * 5 + 14))) * size; x = c.x + Math.cos(a) * r; y = c.y + Math.sin(a) * r * mix(0.24, 0.5, c.z); }
    else if (kind < 0.92) { const d = near(c)[chance(i * 5 + 15) < 0.6 ? 0 : 1]; if (!d) continue; const q = chance(i * 5 + 16), bend = Math.sin(q * Math.PI) * (d.x - c.x) * 0.06; x = mix(c.x, d.x, q); y = mix(c.y, d.y, q) + bend; }
    else { const [cx, r] = sees[i % sees.length]; x = mid + cx + (chance(i * 5 + 17) * 2 - 1) * r; y = rim(L, x - mid) + chance(i * 5 + 18) * deep; }
    if (!inside(x, y) || taken.has(cell(x, y))) continue; taken.set(cell(x, y), 1);
    const z = clamp((y - rim(L, x - mid)) / deep); list.push({ x, y, z, size: mix(0.42, 1.25, z ** 0.8) * mix(0.62, 1.3, chance(i * 5 + 19) ** 3), far: Math.hypot(x - mid, (y - L.limb) * 1.4) });
  }
  return list.sort((a, b) => a.far - b.far);
}
/** Les lumières d'une carte, dans l'ordre où elles s'allument, chacune à la couleur de son outil. Le dessin et le son lisent la même liste. */
const cities = (F, format) => ((F.arcades ??= {})[format] ??= (() => {
  const L = LAYOUT[format], list = lights(L, Math.max(1, Math.ceil(F.rawTokens / unitFor(F.rawTokens))), TAILLES[format][0]), shares = split(F.share.map((x) => ({ ...x, v: x.tokens })), list.length);
  // Chaque outil a ses régions : le même nombre de lumières, mais voisines.
  const order = list.map((b, i) => [fbm(b.x / (L.u * 0.95) + 3, b.y / (L.u * 0.5) + 5, 2) + 0.075 * chance(i + 70), b]).sort((a, b) => a[0] - b[0]);
  order.forEach(([, b], i) => { b.cls = shares.find((x) => i >= x.a && i < x.z)?.cls; }); return list;
})());

// Les instants, communs au dessin et au son. p : le rang d'une lumière, de 0 (l'horizon) à 1 (nos pieds).
/** Le compteur part à OFF et monte en OVER ; son dernier chiffre finit de rouler à POSE. */
const OFF = 0.05, OVER = 2.4, POSE = OFF + 0.15 + OVER + 0.065;
/** Une lumière s'allume à lit(p) et atteint sa taille PLEIN plus tard : la dernière arrive avec le nombre. */
const PLEIN = 0.252, lit = (p) => 0.2 + (POSE - PLEIN - 0.2) * p ** 0.85;
/** L'onde du second mouvement passe sur une lumière à crest(p). */
const crest = (p) => 4.9 + 1.2 * p;

const lamps = new Map();
/** Une lueur peinte une fois par couleur, puis recopiée. hot : le cœur blanchit, comme une vraie lampe sur une photo. */
function lamp(color) {
  if (!lamps.has(color)) {
    const c = document.createElement('canvas'), l = c.getContext('2d'); c.width = c.height = 64;
    const ray = l.createRadialGradient(32, 32, 0, 32, 32, 32), [r, g, b] = (/\d+[\s,]+\d+[\s,]+\d+/.exec(color)?.[0] ?? '237 234 228').split(/[\s,]+/).map(Number), hot = (k) => [r, g, b].map((v) => Math.round(mix(v, 255, k))).join(' ');
    for (const [at, a, k] of [[0, 1, 0.6], [0.1, 1, 0.34], [0.18, 0.72, 0.02], [0.32, 0.22, 0], [0.6, 0.05, 0], [1, 0, 0]]) ray.addColorStop(at, `rgb(${hot(k)} / ${a})`);
    l.fillStyle = ray; l.fillRect(0, 0, 64, 64); lamps.set(color, c);
  }
  return lamps.get(color);
}

export default {
  id: 'arcades', theme: 'promethee', palette: DA, name: 'Arcades', pitch: 'Mes tokens allument la planète', length: 8, ready: 3.8,
  /** Le décor à l'échelle k, calculé avant une fabrication : elle ne fige pas la page et n'a jamais d'image incomplète. */
  prepare(format, k) { const q = parts(k); return Promise.all(['globe', 'galerie', 'rais'].map((name) => new Promise((ok) => (painted.has(keyOf(name, format, q[name])) || alone ? ok() : order(name, format, q[name], q.small, ok))))); },
  /** Une nef : le jour se lève sur un accord tenu, les villes tintent en venant vers nous, puis une onde les traverse. */
  sons(F, k, format) {
    // Chaque verre a sa lumière : il tinte quand elle atteint sa taille, puis quand l'onde passe dessus, de son côté de l'image.
    const P = cities(F, format), w = TAILLES[format][0], count = Math.min(26, P.length, Math.max(6, Math.round(Math.sqrt(P.length) * 1.4))), up = (n, far) => note(Math.round(mix(12, 0, n / count)) + (far ? 3 : 0));
    const of = (i) => { const at = Math.floor((i / count) * P.length); return { p: at / P.length, pan: (P[at].x / w * 2 - 1) * 0.8 }; }, full = (POSE - 0.2) / 7.8;
    k.nappe(0.2, 7.8, [-10, -5, -3, 0, 2].map((x) => note(x)), { gain: 0.05, env: (x) => (x < full ? 0.06 + 0.94 * (x / full) ** 2 : 1 - 0.62 * ((x - full) / (1 - full))), wet: 0.8 });
    k.souffle(0.2, POSE - 0.2, { env: (x) => x ** 2 * (1 - x) * 5, f: (x) => mix(240, 2600, x), gain: 0.07, wet: 0.6, pan: [-0.3, 0.3] });
    for (let i = 0; i < count; i++) { const { p, pan } = of(i); k.verre(lit(p) + PLEIN, { f: up(i), gain: mix(0.026, 0.045, i / count), fall: 0.3, pan, wet: 1.1 }); }
    k.nombre(OFF, OVER, { gain: 0.04 }); k.arrivee(POSE, [-10, -5, -2, 0, 3, 5], { gain: 0.055, fall: 1.5, sol: 1 });
    for (let i = 0; i < count; i += 2) { const { p, pan } = of(i); k.verre(crest(p), { f: up(i, true), gain: 0.015, fall: 0.24, pan, wet: 1.2 }); }
  },
  draw(s, F, t) {
    const { w, h, wide, format, g } = s, L = LAYOUT[format], q = parts(s.k), u = unitFor(F.rawTokens), dawn = 1 - (1 - seg(t, -0.3, POSE)) ** 2.5, move = out(seg(t, -0.2, 3.8)), cut = low(L);
    const lay = (name) => { const [x, W, H] = place(name, format), c = piece(name, format, q[name], q.small, s.later); if (c) g.drawImage(c, x, 0, W, H); };
    const P = cities(F, format);
    /** Le dehors, d'un seul tenant : il sert aussi au reflet dans le dallage. */
    const outside = (dim, all) => {
      lay('globe');
      if (all) for (let i = 0; i < (wide ? 230 : 300); i++) { const x = chance(i + 40) * w, y = chance(i + 170) * L.limb; if (y > rim(L, x - w / 2) - 14) continue; g.fillStyle = ivoire((0.2 + 0.8 * chance(i + 900) ** 4) * (0.8 + 0.2 * Math.sin(t * 1.5 + i * 2.1)) * (0.4 + 0.6 * smooth(0, L.u * 0.8, rim(L, x - w / 2) - y))); const r = (0.5 + chance(i + 500) ** 5 * 0.95) * (wide ? 1 : 1.4); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
      g.globalCompositeOperation = 'lighter'; const unit = L.u * 0.062 * Math.min(1.5, Math.sqrt(900 / Math.max(200, P.length)) * 1.04);
      P.forEach((b, i) => {
        // Les villes s'allument depuis l'aube, vers nous ; plus tard, une onde les traverse dans le même sens.
        const p = i / P.length, k = spring(t - lit(p)); if (k <= 0) return;
        const wave = Math.max(0, 1 - Math.abs(t - crest(p)) / 0.264) ** 2, beat = 1 + 0.16 * Math.sin(t * (1.4 + chance(i)) + i * 2.4) + 0.5 * wave, r = unit * b.size * k * (1 + 0.3 * wave); g.globalAlpha = clamp(dim * mix(0.72, 1, b.z) * beat); g.drawImage(lamp(s.ink[b.cls] ?? DA.encre), b.x - r, b.y - r, 2 * r, 2 * r);
      });
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      // L'aube, au milieu de l'horizon.
      const flare = (x, y, r, a, flat) => { g.save(); g.translate(x, y); g.scale(1, flat); const l = g.createRadialGradient(0, 0, 0, 0, 0, r); for (const [at, k] of [[0, 1], [0.12, 0.5], [0.4, 0.12], [1, 0]]) l.addColorStop(at, `rgb(255 251 240 / ${clamp(a * k)})`); g.fillStyle = l; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore(); };
      flare(w / 2, L.limb + 2, L.u * 1.05 * mix(0.3, 1, dawn), 0.8 * dawn * dim, 0.05); flare(w / 2, L.limb, L.u * 0.62 * mix(0.4, 1, dawn), 0.62 * dawn * dim, 0.62);
    };
    // La caméra avance : la galerie grandit, la planète à peine. C'est ce décalage qui donne la profondeur.
    const step = (k, draw) => { g.save(); g.translate(w / 2, L.eye); g.scale(k, k); g.translate(-w / 2, -L.eye); draw(); g.restore(); }, far = mix(1.012, 1, move), close = mix(0.93, 1, move);
    g.save(); g.beginPath(); g.rect(0, 0, w, cut); g.clip();
    // Le reflet : le dehors retourné autour de la hauteur des yeux, un peu étiré par le poli.
    const floor = L.eye + (L.sol - L.eye) * close;
    g.save(); g.beginPath(); g.rect(0, floor - 1, w, h); g.clip(); g.translate(0, 2 * L.eye); g.scale(1, -1); outside(0.9, false); g.restore();
    g.save(); g.beginPath(); g.rect(0, 0, w, floor); g.clip(); step(far, () => outside(1, true)); g.restore();
    step(close, () => {
      lay('galerie');
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = dawn; lay('rais'); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    });
    // Quelques poussières dérivent dans la lumière.
    for (let i = 0; i < 26; i++) { const x = w / 2 + (chance(i + 610) * 2 - 1) * L.u * 2.4 + Math.sin(t * 0.5 + i) * 9, y = mix(L.y, L.sol + L.u * 0.5, (chance(i + 640) + 1 - t * 0.012 * (0.5 + chance(i + 3))) % 1); g.fillStyle = ivoire(0.34 * dawn * chance(i + 670) * (0.6 + 0.4 * Math.sin(t * 1.1 + i * 1.7))); g.beginPath(); g.arc(x, y, (0.7 + chance(i + 690)) * (wide ? 1 : 1.5), 0, 7); g.fill(); }
    g.restore();
    const dusk = g.createLinearGradient(0, cut - L.size * 1.15, 0, cut); dusk.addColorStop(0, noir(0)); dusk.addColorStop(1, noir(1)); g.fillStyle = dusk; g.fillRect(0, cut - L.size * 1.15, w, L.size * 1.15 + 1);
    const head = g.createLinearGradient(0, 0, 0, L.y * 0.62); head.addColorStop(0, noir(s.place ? 0.84 : 0.62)); head.addColorStop(1, noir(0)); g.fillStyle = head; g.fillRect(0, 0, w, L.y * 0.62);
    if (dawn < 1) { g.fillStyle = noir(0.8 * (1 - dawn)); g.fillRect(0, 0, w, h); }

    top(s, F, t);
    const o = { font: 'titre', weight: 500, tight: -0.032 }, size = s.fit(F.hero, w - 2 * s.mx, { ...o, size: L.size });
    s.count(F.hero, w / 2, L.base, t - OFF, { ...o, size, align: 'center', over: OVER });
    const say = F.amounts ? `${F.guessed ? 'estimés ' : ''}au tarif API, ${F.tokens} tokens` : `tokens avec ${F.names || 'mes agents'}`;
    title(s, say, w / 2, L.sub, { size: s.fit(say, w - 2 * s.mx, { ...o, tight: 0, weight: 400, size: L.cap }), weight: 400, tight: 0, color: DA.sourd, align: 'center', part: seg(t, 0.35, 0.9) });
    const items = F.who.map((x) => ({ name: x.name, color: s.ink[x.cls] })), key = `1 lumière = ${f.tokens(u)}${u < 1e6 ? '' : ' de'} tokens`;
    // Pour Promethee, la légende se range à gauche du rapport, au-dessus de sa clé.
    if (wide && s.place) { const y = s.line + L.note * 0.35; s.legend(items, s.mx, y - L.note * 1.6, t - 1.2, { size: L.note, max: s.Z.rapport.x - s.mx - 20, font: 'titre' }); title(s, key, s.mx, y, { weight: 400, tight: 0, size: L.note, color: '#9a9a96', part: seg(t, 1.6, 2.2) }); }
    else if (wide) { title(s, key, s.mx, h - s.my + 8, { weight: 400, tight: 0, size: L.note, color: '#9a9a96', part: seg(t, 1.6, 2.2) }); s.legend(items, w - s.mx, h - s.my + 8, t - 1.2, { size: L.note, align: 'right', max: w * 0.34, font: 'titre' }); }
    else { s.legend(items, w / 2, L.sub + L.cap * 2.2, t - 1.2, { size: L.note, align: 'center', max: w - 2 * s.mx, font: 'titre' }); if (format === 'haut') title(s, key, w / 2, L.sub + L.cap * (s.place ? 3.4 : 3.6), { weight: 400, tight: 0, size: L.note, color: '#9a9a96', align: 'center', part: seg(t, 1.6, 2.2) }); }
    bottom(s, F, t);
  },
};
