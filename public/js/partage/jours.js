// Les jours : une seule chaîne, une perle par jour, qui serpente du premier au dernier. L'histoire est la régularité, pas l'argent.
import * as f from '../format.js';
import { PIC, TAILLES, bell, mix, out, seg, spring, tally } from './toile.js';
import { sourceClass } from '../sources.js';
import { note, spaced } from './son.js';

/** La grille où la chaîne serpente : la plus grande perle possible, avec le moins de places vides au bout. by : colonnes par multiples de sept quand on compte en semaines. */
export function grid(n, w, h, by = 1) {
  let best = null;
  for (let cols = by; cols < n + by; cols += by) {
    const rows = Math.ceil(n / cols), size = Math.min(w / cols, h / rows), score = size * (1 - (0.6 * (cols * rows - n)) / (cols * rows));
    if (!best || score > best.score) best = { cols, rows, size, score };
  }
  return best;
}
/** Une ligne sur deux repart en sens inverse : deux jours qui se suivent se touchent toujours. */
export const place = (i, cols) => { const row = Math.floor(i / cols), at = i % cols; return [row % 2 ? cols - 1 - at : at, row]; };

/** Où la chaîne se pose dans l'image, pour le dessin comme pour le son : à droite du texte dans le format large, dessous dans les autres. Le bord des perles s'aligne sur les marges. */
function plan(beat, format) {
  const n = beat.days.length, R = { large: { x: 548, y: 128, w: 676, h: 454 }, carre: { x: 72, y: 478, w: 936, h: 416 }, haut: { x: 72, y: 1024, w: 936, h: 626 } }[format];
  const weekly = beat.unit === 'semaine', shift = weekly ? (f.parseDay(beat.days[0].date).getDay() + 6) % 7 : 0, cell = (i) => place(i + shift, cols);
  const { cols, rows, size } = grid(n + shift, R.w, R.h, weekly ? 7 : 1), most = size * 0.4, gap = (room, k) => (k > 1 ? Math.min((room - 2 * most) / (k - 1), size * 1.3) : 0), sx = gap(R.w, cols), sy = gap(R.h, rows);
  const x0 = (format === 'large' ? R.x + R.w - most - sx * (cols - 1) : R.x + most), y0 = R.y + (R.h - sy * (rows - 1)) / 2, home = (i) => { const [c, r] = cell(i); return [x0 + sx * c, y0 + sy * r]; };
  return { R, weekly, cell, cols, size, most, x0, home, heart: beat.best ? Math.round((beat.best.from + beat.best.to) / 2) : 0 };
}
/** Les instants communs au dessin et au son. Un ressort touche son but 0,252 s après son départ : c'est là que la perle, la gaine et l'étiquette se posent. */
const POSE = 0.252, GAINE = 2.3, SERRE = GAINE + POSE, ONDE = 1.3, PILULE = 2.6;
const born = (i, n) => 0.18 + (1.85 * i) / Math.max(1, n - 1), pouls = (i, n) => 4.675 + (1.2 * i) / n;

const WORDS = f.english ? { heure: ['hour', 'hours'], jour: ['day', 'days'], semaine: ['week', 'weeks'] } : { heure: ['heure', 'heures'], jour: ['jour', 'jours'], semaine: ['semaine', 'semaines'] };

export default {
  id: 'jours', theme: 'rythme', name: 'Jours', pitch: 'Ma régularité, jour après jour', length: 7.5, ready: 4,
  /** Un boulier : chaque jour actif enfile sa perle, et la plus longue série tinte quand elle s'entoure. */
  sons(F, k, format = 'large') {
    const { days, best } = F.rhythm, n = days.length, on = days.flatMap((d, i) => (d.cost > 0 ? [i] : [])), { R, home, heart } = plan(F.rhythm, format), side = (x) => mix(-0.6, 0.6, x / TAILLES[format][0]), pan = (i) => side(home(i)[0]), from = pan(heart); let run = 0;
    const climb = days.map((d) => (run = d.cost > 0 ? run + 1 : 0)), top = Math.max(1, ...climb);
    // La note monte tant que la série tient, et retombe à chaque trou.
    for (const [at, j] of spaced(on.map((i) => born(i, n) + POSE), 0.058)) { const i = on[j], u = climb[i] / top; k.carreau(at, { f: note(Math.round(mix(0, 10, u))), gain: mix(0.035, 0.06, u), fall: 0.04, pan: pan(i) }); k.lame(at, { f: note(Math.round(mix(-5, 5, u))), gain: mix(0.014, 0.034, u), fall: 0.16, pan: pan(i) }); }
    k.nappe(0.3, (SERRE - 0.3) / 0.62, [-10, -5, -3].map((x) => note(x)), { gain: 0.042, env: (x) => (x < 0.62 ? (x / 0.62) ** 2 : (1 - (x - 0.62) / 0.38) ** 2) });
    k.elan(SERRE, 1, { gain: 0.06, pan: from }); k.arrivee(SERRE, [-5, -2, 0, 3, 5], { gain: 0.055 }); if (best) k.bulle(PILULE + POSE, { f: 420, gain: 0.05, pan: { large: -0.4, carre: 0.35, haut: -0.25 }[format] });
    // L'onde est forte près du record, puis s'éteint vers le bord le plus loin.
    const [l, z] = [side(R.x), side(R.x + R.w)]; k.souffle(SERRE, ONDE, { env: (x) => Math.sin(Math.PI * Math.sqrt(x)) ** 2, f: (x) => mix(2200, 500, x), gain: 0.045, pan: [from, from - l > z - from ? l : z] });
    for (const [at, j] of spaced(on.map((i) => pouls(i, n)), 0.1)) k.verre(at, { f: note(Math.round(mix(5, 14, on[j] / n))), gain: 0.012, fall: 0.15, pan: pan(on[j]) });
  },
  draw(s, F, t) {
    const { w, h, C, wide, format, g } = s, beat = F.rhythm, days = beat.days, n = days.length, [one, many] = WORDS[beat.unit];
    const { R, weekly, cell, cols, size, most, x0, home, heart } = plan(beat, format);
    const costs = days.map((d) => d.cost).filter((c) => c > 0).sort((a, b) => a - b), ref = costs[Math.floor(costs.length * 0.95)] || 1;
    const date = (d) => (n > 300 ? f.dayYear(d.date) : F.when(d));
    const when = (i) => born(i, n);

    s.head(F.period, t);
    // Une onde part du record et pousse les perles ; les liens les suivent.
    const top = beat.best, ring = seg(t, SERRE, SERRE + ONDE), reach = Math.hypot(R.w, R.h) * 1.1, from = home(heart);
    const swell = (i) => bell(t, pouls(i, n) - 0.175, pouls(i, n) + 0.175);
    const beads = days.map((d, i) => {
      let [x, y] = home(i);
      // La perle sort de celle d'avant et file à sa place : le fil s'étire avec elle, il ne surgit pas d'un coup.
      if (i && d.cost > 0 && days[i - 1].cost > 0) { const go = out(seg(t, when(i), when(i) + POSE)), [a, b] = home(i - 1); x = mix(a, x, go); y = mix(b, y, go); }
      if (ring > 0 && ring < 1) { const dx = x - from[0], dy = y - from[1], far = Math.hypot(dx, dy) || 1, band = Math.max(0, 1 - Math.abs(far - ring * reach) / (most * 2.6)) * (1 - ring); x += (dx / far) * band * most * 0.4; y += (dy / far) * band * most * 0.4; }
      const parts = Object.entries(d.by).filter(([, v]) => v.cost > d.cost * 0.08).sort(([, a], [, z]) => z.cost - a.cost).map(([key, v]) => [s.ink[sourceClass(key)], v.cost / d.cost]);
      // Puis un pouls suit la chaîne, du premier jour au dernier.
      const pulse = 1 + 0.26 * swell(i);
      return { x, y, parts, r: d.cost > 0 ? pulse * most * mix(0.34, 1, Math.min(1, Math.sqrt(d.cost / ref))) * Math.max(0, spring(t - when(i))) : 0, on: d.cost > 0, color: parts[0]?.[0] };
    });

    // Le record : une gaine citron autour de son morceau de chaîne. Elle s'ouvre avec le pouls, sinon la perle la recouvre.
    if (top && t > GAINE) {
      const q = spring(t - GAINE), wrap = (e) => { g.lineWidth = 2 * e; g.beginPath(); for (let i = top.from; i <= top.to; i++) g[i > top.from ? 'lineTo' : 'moveTo'](beads[i].x, beads[i].y); if (top.from === top.to) g.lineTo(beads[top.from].x + 0.01, beads[top.from].y); g.stroke(); };
      const edge = Math.max(2.5, size * 0.045) * Math.min(1, q), e = size * (mix(0.6, 0.475, q) + 0.104 * Math.max(...days.slice(top.from, top.to + 1).map((_, j) => swell(top.from + j))));
      g.lineCap = g.lineJoin = 'round';
      g.strokeStyle = PIC; wrap(e); g.strokeStyle = C.fond; wrap(e - edge);
    }

    // Les liens : la matière d'une perle coule jusqu'à la suivante. Un jour sans usage coupe la chaîne.
    for (let i = 1; i < n; i++) {
      const a = beads[i - 1], z = beads[i]; if (!(a.r > 0.3 && z.r > 0.3)) continue;
      const dx = z.x - a.x, dy = z.y - a.y, far = Math.hypot(dx, dy), k = out(seg(t, when(i), when(i) + 0.3)), ux = dx / far, uy = dy / far; if (k <= 0) continue;
      // Le bord part dans le prolongement du disque, puis se creuse : aucune cassure entre la perle et son lien.
      const c = 0.64, d = 0.77, pull = (r) => Math.min(far * 0.42, r * mix(1.55, 1, k)), at = (b, way, up, out) => [b.x + ux * way * (b.r * c + out * d) - uy * up * (b.r * d - out * c), b.y + uy * way * (b.r * c + out * d) + ux * up * (b.r * d - out * c)];
      if (a.color === z.color) g.fillStyle = a.color; else { const blend = g.createLinearGradient(a.x + ux * a.r * c, a.y + uy * a.r * c, z.x - ux * z.r * c, z.y - uy * z.r * c); blend.addColorStop(0, a.color); blend.addColorStop(1, z.color); g.fillStyle = blend; }
      g.beginPath(); g.moveTo(...at(a, 1, 1, 0)); g.bezierCurveTo(...at(a, 1, 1, pull(a.r)), ...at(z, -1, 1, pull(z.r)), ...at(z, -1, 1, 0)); g.lineTo(...at(z, -1, -1, 0)); g.bezierCurveTo(...at(z, -1, -1, pull(z.r)), ...at(a, 1, -1, pull(a.r)), ...at(a, 1, -1, 0)); g.closePath(); g.fill();
    }
    // La perle a la couleur de son premier fournisseur ; les autres sont au cœur, à leur part de surface.
    beads.forEach((b, i) => {
      if (!b.on) { const r = Math.max(1, most * 0.14) * Math.min(1, spring(t - when(i))); if (r > 0) { g.fillStyle = C.barre; g.beginPath(); g.arc(b.x, b.y, r, 0, 7); g.fill(); } return; }
      let left = 1;
      for (const [color, share] of b.parts) { const r = b.r * Math.sqrt(left); if (r > 0.3) { g.fillStyle = color; g.beginPath(); g.arc(b.x, b.y, r, 0, 7); g.fill(); } left = Math.max(0, left - share); }
    });
    // Les deux bouts de la chaîne sont datés.
    const tag = wide ? 18 : 26, ends = n > 1 ? [[0, -1], [n - 1, 1]] : [];
    for (const [i, way] of ends) {
      const [x, y] = home(i), [c] = cell(i), align = cols === 1 ? 'center' : c === 0 ? 'left' : c === cols - 1 ? 'right' : 'center', lean = align === 'left' ? -most : align === 'right' ? most : 0;
      s.text(date(days[i]), x + lean, way < 0 ? y - most - tag * 0.8 : y + most + tag * 1.5, { size: tag, mono: true, weight: 400, color: C.sourd, align, alpha: seg(t, when(i), when(i) + 0.4) });
    }

    // Le texte se lit de haut en bas, sur une seule marge. Dans le carré, les détails passent à droite du nombre.
    const left = s.mx, split = format === 'carre', room = wide ? x0 - most - left - 40 : w - 2 * left, hero = f.int(beat.active), o = { weight: 600, tight: -0.05 };
    const big = s.fit(hero, split ? room * 0.55 : room, { ...o, size: { large: 236, carre: 236, haut: 400 }[format] }), base = { large: 124, carre: 178, haut: 268 }[format] + big * 0.72;
    // Le chiffre tourne quand sa perle se pose.
    s.count(hero, left - big * 0.04, base, t, { ...o, size: big, rise: tally(days.map((d) => +(d.cost > 0)), (i) => when(i) + 0.12, 0.1) });
    const u = { size: { large: 46, carre: 46, haut: 76 }[format], weight: 600, tight: -0.03 }, phrase = `${beat.active < 2 ? one : many}${beat.apart ? (beat.active < 2 ? ' mesuré' : ' mesurés') : ''} sur ${beat.unit === 'heure' ? 24 : f.int(beat.of)}`, y1 = base + u.size * 1.3;
    u.size = s.fit(phrase, split ? room * 0.55 : room, u); s.text(phrase, left, y1, { ...u, part: seg(t, 0.4, 0.9) });
    const lines = [`avec ${F.names || 'mes agents'}`, beat.streak > 1 && beat.streak < beat.of && `${f.int(beat.streak)} ${many} d’affilée`, `${F.hero}${F.amounts ? (F.guessed ? ' estimés' : '') + (beat.apart ? ', cloud compris' : ' au tarif API') : ' de tokens'}`].filter(Boolean);
    const free = split ? room - Math.max(s.width(phrase, u), s.width(hero, { ...o, size: big })) - 36 : room, plain = { large: 24, carre: 28, haut: 40 }[format], small = Math.min(...lines.map((x) => s.fit(x, free, { size: plain })));
    const say = (x, i, at) => s.text(x, split ? w - left : left, at, { size: small, color: C.sourd, align: split ? 'right' : 'left', part: seg(t, 0.55 + i * 0.2, 1.1 + i * 0.2) });
    const best = top && beat.of > 1 && `record${beat.apart ? ' hors cloud' : ''} : ${weekly ? 'semaine du ' : ''}${date(days[top.from])}${F.amounts ? `, ${f.cost(top.cost)}` : ''}`;
    const tab = { size: plain * 0.92, weight: 600, tight: -0.02 }; if (best) tab.size = s.fit(best, (split ? room * 0.62 : room) - plain, tab);
    if (split) {
      lines.toReversed().forEach((x, i) => say(x, lines.length - 1 - i, y1 - plain * 1.45 * i));
      if (best) s.pill(best, w - left, y1 - plain * (1.45 * lines.length + 0.35), t - PILULE, { size: tab.size, align: 'right' });
    } else {
      lines.forEach((x, i) => say(x, i, y1 + plain * (1.75 + 1.45 * i)));
      if (best) s.pill(best, left, y1 + plain * (1.95 + 1.45 * lines.length), t - PILULE, { size: tab.size, align: 'left' });
      if (wide && F.who.length > 1) s.legend(F.who.map((x) => ({ name: x.name, color: s.ink[x.cls] })), left, R.y + R.h - 2, t - 0.9, { size: 20, max: room });
    }
    s.foot(t, Math.sin(Math.PI * seg(t, 2.6, 3.2)));
  },
};
