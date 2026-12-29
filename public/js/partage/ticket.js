// Le ticket : ce que l'usage aurait coûté au tarif API, imprimé ligne après ligne, puis ce que coûtent les abonnements.
import * as f from '../format.js';
import { clamp, mix, out, seg, spring, inout, PIC, bell } from './toile.js';
import { note } from './son.js';

const WIDTH = 440, PAD = 30, NOIR = '#171714', GRIS = '#77756c', PAPIER = '#f6f4ee';
/** Lignes du ticket : { h, print(s, y), muet }, dans un papier de 440 de large. muet : le papier glisse, sans note. */
function lines(F) {
  const L = [], row = (h, print, muet = false) => L.push({ h, print, muet }), size = 19, mono = { size, mono: true, color: NOIR };
  const pair = (a, b, o = {}) => row(o.h ?? 31, (s, y) => {
    const base = y + (o.h ?? 31) * 0.68, m = { ...mono, ...o }, right = s.width(b, m), room = WIDTH - 2 * PAD - right - 14;
    const left = Math.min(room, s.text(a, PAD, base, { ...m, max: room })), dots = Math.floor((room - left - 8) / (size * 0.6));
    if (dots > 1 && !o.solid) s.text('.'.repeat(dots), WIDTH - PAD - right - 14 - dots * size * 0.6, base, { ...mono, color: '#c4c1b5' });
    s.text(b, WIDTH - PAD, base, { ...m, align: 'right' });
  }, o.muet);
  const rule = (h = 22) => row(h, (s, y) => s.cells('#c4c1b5', Array.from({ length: 24 }, (_, i) => [PAD + (i * (WIDTH - 2 * PAD)) / 24 + 2, y + h / 2 - 1, (WIDTH - 2 * PAD) / 24 - 6, 2]), 1), true);
  row(72, (s, y) => s.word(WIDTH / 2, y + 62, 40, 9, { color: NOIR, align: 'center' }));
  row(38, (s, y) => s.text(F.dates, WIDTH / 2, y + 26, { size: 16, mono: true, color: GRIS, align: 'center', max: WIDTH - 2 * PAD }));
  rule();
  const top = F.models.filter(([, c]) => c > 0), shown = top.slice(0, top.length > 5 ? 4 : 5), rest = top.slice(shown.length).reduce((n, [, c]) => n + c, 0);
  for (const [name, c] of shown) pair(name, F.money(c));
  if (rest > 0) pair(`${top.length - shown.length} autres modèles`, F.money(rest));
  rule();
  pair(F.amounts ? 'Total tarif API' : 'Total tokens', F.hero, { h: 42, size: 25, weight: 700, solid: true, mono: false, tight: -0.02 });
  pair(F.amounts ? 'Tokens' : 'Appels au modèle', F.amounts ? F.tokens : f.int(F.calls), { color: GRIS, muet: true });
  const total = L.length;
  if (F.ratio > 0 && F.amounts) {
    if (F.guessed) pair('Dont estimé', f.cost(F.guessed), { color: GRIS });
    if (F.outside > 0.5) pair('Hors abonnement', f.cost(F.outside), { color: GRIS });
    pair('Mes abonnements', f.cost(F.paid), { color: GRIS });
    row(50, (s, y) => {
      s.box(PAD - 10, y + 6, WIDTH - 2 * PAD + 20, 40, 7, NOIR);
      const o = { size: 22, weight: 600, color: PAPIER, tight: -0.01 };
      s.text(F.saved >= 0 ? 'Économisé' : 'Reste à rentabiliser', PAD + 4, y + 34, o); s.text(f.cost(Math.abs(F.saved)), WIDTH - PAD - 4, y + 34, { ...o, align: 'right' });
    });
  }
  // Le code-barres est l'usage de la période : plus la journée a coûté, plus la barre est large.
  row(70, (s, y) => {
    const once = F.bars(46).map((b) => Object.values(b.by).reduce((n, v) => n + v.cost, 0)), data = Array.from({ length: Math.ceil(30 / once.length) }, () => once).flat(), most = Math.max(...data, 1e-9), fat = data.map((v) => 1.2 + 5.2 * Math.sqrt(v / most)), all = fat.reduce((n, v) => n + v, 0), room = WIDTH - 2 * PAD - 20, air = Math.min(4, Math.max(1.4, (room - all) / Math.max(1, data.length - 1))), k = Math.min(1, room / (all + air * (data.length - 1)));
    let x = WIDTH / 2 - ((all + air * (data.length - 1)) * k) / 2;
    s.cells(NOIR, fat.map((v) => { const r = [x, y + 14, v * k, 44]; x += (v + air) * k; return r; }), 0.5);
  });
  row(44, (s, y) => s.text('Ceci n’est pas une facture.', WIDTH / 2, y + 18, { size: 16, mono: true, color: GRIS, align: 'center' }));
  let y = 0; for (const l of L) { l.y = y; y += l.h; }
  return { L, total, high: y };
}

/** L'instant où sort la ligne i : le papier file jusqu'au total, qui se détache, puis attend le grand nombre avant les abonnements. */
const printed = (T, i) => (i < T.total - 2 ? 0.04 + (1.18 * i) / (T.total - 1.6) : i < T.total ? 1.22 + 0.2 * (i - T.total + 2) : 1.97 + 0.14 * (i - T.total));
/** Le temps d'un cran de papier, et son avance : elle part vite sans à-coup et s'arrête en douceur, posée aux trois quarts. */
const slide = (T, i) => (i < T.total - 2 ? 0.12 : 0.14), glide = (x) => { const v = 1 - (1 - x) ** 2; return v * v * (3 - 2 * v); }, POSE = 0.76;
/** La déchirure, puis ce qui la suit : le tampon touche le papier, l'étiquette atteint sa taille. */
const torn = (T) => 2.05 + 0.17 * (T.L.length - T.total), FALL = 0.09, STAMP = 0.75, HIT = STAMP + FALL, PILL = 0.95, FULL = PILL + 0.252;
/** Le grand nombre : sa montée, et l'instant où son dernier chiffre se pose. */
const OVER = 1.65, LANDED = 0.04 + 0.15 + OVER + 0.04;
/** Le courant d'air : de combien il penche le papier. */
const breeze = (t) => (t > 4.9 && t < 6.9 ? 0.024 * Math.sin((t - 4.9) * 4.7) * Math.sin((Math.PI * (t - 4.9)) / 2) : 0);

export default {
  id: 'ticket', theme: 'total', name: 'Ticket', pitch: 'La note, ligne par ligne', length: 8, ready: 4.4, gifFps: 20,
  /** Le papier qui glisse, ligne après ligne, puis qu'on déchire, et le tampon de ce qu'on a gagné. */
  sons(F, k, format) {
    const T = lines(F), cut = torn(T), won = F.amounts && F.saved > 0, stamped = F.ratio >= 1, side = { large: 0.35, carre: 0.28, haut: 0 }[format] ?? 0.35, left = format === 'large' ? -0.4 : -0.2;
    // Chaque ligne : le papier glisse le temps de son avance, une lame feutrée tombe quand il s'arrête. Les filets n'ont que le papier : la phrase respire.
    let up = 5 - T.L.slice(0, T.total).filter((l) => !l.muet).length;
    T.L.forEach((l, i) => {
      const at = printed(T, i), long = slide(T, i), big = clamp((l.h - 20) / 50), sum = i === T.total - 2; k.papier(at, long, { f: 1900 + 90 * (i % 3), gain: mix(0.07, 0.12, big), pan: side });
      if (l.muet) return; const pose = at + POSE * long, n = i < T.total ? up++ : i - T.total;
      if (sum) k.accord(pose, [0, 5].map((x) => note(x)), { gain: 0.042, fall: 0.42, step: 0.012 }); else k.lame(pose, { f: note(n), fall: i < T.total ? 0.15 : 0.2, gain: mix(0.036, 0.05, big), pan: side - 0.05 });
    });
    k.nappe(0.2, cut + 0.5, [-10, -5].map((x) => note(x)), { gain: 0.05, env: (x) => x ** 1.5 * Math.min(1, (1 - x) * 9) });
    k.nombre(0.04, OVER, { gain: 0.032, pan: left }); k.accord(LANDED, [-5, 0, 3].map((x) => note(x)), { gain: 0.042, fall: 0.6 });
    // La déchirure : un froissement qui s'ouvre le temps que le papier se détache, puis le papier libre.
    k.creux(cut, 0.4); k.souffle(cut, 0.26, { env: (x) => Math.min(1, x * 40) * (0.5 + 0.5 * Math.abs(Math.sin(x * 44))) * (1 - x) ** 0.6, f: (x) => mix(2000, 5200, x), q: 0.7, gain: 0.13, pan: [side - 0.25, side + 0.25] }); k.souffle(cut + 0.12, 0.6, { f: (x) => mix(900, 400, x), gain: 0.06, pan: side });
    // Le tampon : l'élan finit quand il touche le papier.
    k.elan(cut + HIT, 0.55, { gain: 0.05 }); if (stamped) k.bloc(cut + HIT, { f: 92, gain: 0.26, pan: side + 0.1 }); k.arrivee(cut + HIT + 0.01, won ? [-5, -2, 0, 3, 5] : [-5, -2, 0], { gain: 0.05, sol: stamped ? 0.9 : 0.4, eclat: won ? 1 : 0.3 });
    if (won) { const pan = { large: -0.25, carre: -0.4, haut: 0.35 }[format] ?? -0.25; k.piece(cut + FULL, { gain: 0.05, pan }); k.piece(cut + FULL + 0.09, { pitch: 1.26, gain: 0.06, pan }); }
    // Le courant d'air souffle quand le papier va vite, et se tait quand il se retourne.
    k.souffle(4.9, 2, { env: (x) => bell(x, 0, 1) * (0.35 + 0.65 * Math.min(1, Math.abs(breeze(4.92 + 2 * x) - breeze(4.88 + 2 * x)) / 0.0043)), f: (x) => 500 + 300 * Math.sin(x * 9.4), gain: 0.035, pan: side });
  },
  draw(s, F, t) {
    const { w, h, C, wide, format, g, light } = s, T = (F.ticket ??= lines(F));
    s.box(0, 0, w, h, 0, light ? '#ecebe6' : C.fond);
    const P = { large: s.place ? { x: 742, slot: 660, k: Math.min(1.06, 584 / T.high) } : { x: 742, slot: 654, k: Math.min(1.06, 600 / T.high) }, carre: { x: 536, slot: 950, k: Math.min(1.12, 606 / T.high) }, haut: { x: 0, slot: 1660, k: Math.min(1.7, 980 / T.high) } }[format];
    const pw = WIDTH * P.k, aside = format !== 'haut', px = aside ? P.x + (w - s.mx - P.x - pw) / 2 : (w - pw) / 2;
    const cut = torn(T);
    let done = 0; T.L.forEach((l, i) => { const at = printed(T, i); done += l.h * glide(seg(t, at, at + slide(T, i))); });
    const free = spring(t - cut), sway = t > cut ? Math.exp(-1.6 * (t - cut)) * Math.sin(5.2 * (t - cut)) : 0, stamp = t - cut - STAMP, press = stamp - FALL, hit = press > 0 ? Math.min(1, press / 0.02) * Math.exp(-14 * press) : 0;
    // Plus tard, un courant d'air le balance par le haut.
    const turn = -0.022 * free + 0.012 * sway + breeze(t), y0 = P.slot - done * P.k - (14 * free) * P.k + (F.ratio >= 1 ? 5 * hit : 0);

    g.save(); if (free <= 0) { g.beginPath(); g.rect(0, 0, w, P.slot); g.clip(); }
    g.translate(px + pw / 2, y0); g.rotate(turn); g.scale(P.k, P.k); g.translate(-WIDTH / 2, 0);
    // Bords déchirés en haut et en bas.
    const teeth = 22, step = WIDTH / teeth, low = T.high;
    g.beginPath(); g.moveTo(0, 7); for (let i = 0; i < teeth; i++) { g.lineTo((i + 0.5) * step, 0); g.lineTo((i + 1) * step, 7); }
    g.lineTo(WIDTH, low - 7); for (let i = teeth; i > 0; i--) { g.lineTo((i - 0.5) * step, low); g.lineTo((i - 1) * step, low - 7); } g.closePath();
    // Dans la fente, le papier est à plat : l'ombre vient quand il se détache.
    if (light && free > 0) { g.shadowColor = `rgba(23,23,20,${0.16 * clamp(free)})`; g.shadowBlur = 34; g.shadowOffsetY = 12; }
    g.fillStyle = PAPIER; g.fill(); g.shadowColor = 'transparent';
    for (const l of T.L) if (l.y * P.k < P.slot - y0 + 60) l.print(s, l.y);
    if (F.ratio >= 1 && stamp > 0) this.stamp(s, f.times(F.ratio), WIDTH - 72, 44, stamp);
    g.restore();
    // La fente : le papier en sort, l'encre la referme.
    const lip = { large: 8, carre: 12, haut: 14 }[format], over = 26 * P.k, open = out(seg(t, 0, 0.25)) * (1 - inout(seg(t, cut + 0.1, cut + 0.6)));
    s.box(px - over * open + (pw / 2) * (1 - open), P.slot - lip / 2, (pw + 2 * over) * open, lip, lip / 2, light ? C.encre : '#3c3c3c');

    s.head(F.period, t, { side: wide ? 'left' : 'right' });
    const big = { large: 178, carre: 190, haut: 240 }[format], o = { size: big, weight: 600, tight: -0.055 }, room = wide ? P.x - s.mx - 20 : w - 2 * s.mx, size = s.fit(F.hero, room, o), dip = s.dip(F.hero, size), cap = { large: 34, carre: 38, haut: 48 }[format], base = { large: 316, carre: 302, haut: 440 }[format];
    s.count(F.hero, s.mx - size * 0.05, base, t - 0.04, { ...o, size, over: OVER });
    s.text(F.unit === 'tokens' ? 'tokens utilisés' : 'au tarif API', s.mx, base + dip + cap * 1.5, { size: cap, weight: 600, tight: -0.02, part: seg(t, 0.3, 0.75) });
    if (F.ratio > 0) {
      const q = t - 1.6, won = F.ratio >= 1, paid = F.amounts ? f.cost(F.paid) : won ? f.times(F.ratio) : f.pct(F.ratio), y = base + dip + cap * { large: 4.6, carre: 6.4, haut: 3.1 }[format], big2 = { large: 92, carre: 116, haut: cap }[format];
      if (aside) { const o2 = { size: big2, weight: 600, tight: -0.05 }; s.count(paid, s.mx - 4, y, q, { ...o2, color: C.sourd, over: 1.3 }); const under = F.amounts ? ['pour mes', 'abonnements'] : [`${won ? 'le' : 'du'} prix de mes`, 'abonnements']; (wide ? [under.join(' ')] : under).forEach((x, i) => s.text(x, s.mx, y + cap * (1.4 + 1.15 * i), { size: cap * 0.82, color: C.sourd, part: seg(q, 0.2 + i * 0.1, 0.7 + i * 0.1) })); }
      else s.text(F.amounts ? `payé ${paid} d’abonnements` : `${paid} ${won ? 'le' : 'du'} prix de mes abonnements`, s.mx, y, { size: cap, color: C.sourd, part: seg(q, 0, 0.6) });
      if (F.amounts && F.saved > 0) { const z = { large: 26, carre: 34, haut: 46 }[format]; if (aside) s.pill(`+${f.cost(F.saved)}`, wide ? s.mx + s.width(paid, { size: big2, weight: 600, tight: -0.05 }) + 22 : s.mx, wide ? y - 30 : y + cap * 4.1, t - cut - PILL, { size: z, align: 'left', turn: wide ? -0.05 : 0 }); else s.pill(`+${f.cost(F.saved)}`, s.mx + s.width(`payé ${paid} d’abonnements`, { size: cap }) + 24, y - cap * 0.34, t - cut - PILL, { size: z, align: 'left', turn: -0.05 }); }
    }
    s.foot(t, Math.max(0, hit));
  },
  /** Le tampon tombe de haut, s'écrase et reste. */
  stamp(s, text, x, y, q) {
    const { g } = s, k = q < FALL ? mix(2.4, 0.94, q / FALL) : 1 - 0.06 * Math.exp(-18 * (q - FALL)), size = s.fit(text, 92, { size: 34, weight: 700, tight: -0.03 }), w = s.width(text, { size, weight: 700, tight: -0.03 }) + 30;
    g.save(); g.translate(x - Math.max(0, w - 130) / 2, y); g.rotate(-0.2); g.scale(k, k); g.globalAlpha = clamp(q / 0.07);
    g.fillStyle = NOIR; g.beginPath(); g.roundRect(-w / 2, -28, w, 56, 11); g.roundRect(-w / 2 + 4.5, -23.5, w - 9, 47, 7); g.fill('evenodd');
    g.restore();
    g.save(); g.translate(x - Math.max(0, w - 130) / 2, y); g.rotate(-0.2); g.scale(k, k); s.text(text, 0, size * 0.35, { size, weight: 700, tight: -0.03, color: NOIR, align: 'center', alpha: clamp(q / 0.07) }); g.restore();
  },
};
