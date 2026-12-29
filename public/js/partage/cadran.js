// Le cadran : les 24 heures de la journée en rond, minuit en haut. Une aiguille fait un tour, chaque heure pousse vers le bord à son passage.
import * as f from '../format.js';
import { cells } from '../charts.js';
import { sourceClass } from '../sources.js';
import { PIC, TAILLES, bell, clamp, out, seg, spring, mix } from './toile.js';
import { note, when } from './son.js';

const TURN = 2 * Math.PI, sum = (list) => list.reduce((n, x) => n + x.cost, 0);
/** Ce que l'horloge raconte : l'heure de pointe, et la part de la nuit, de 22 h à 6 h. */
export function peak(clock) {
  const total = sum(clock), best = clock.reduce((a, b) => (b.cost > a.cost ? b : a));
  return { best, share: best.cost / total, night: sum(clock.filter((c) => c.hour >= 22 || c.hour < 6)) / total };
}

/** L'allure du premier tour : assez douce pour lire les heures qui passent. */
const glide = (x) => x * x * (3 - 2 * x);
/** Les deux tours de l'aiguille, [départ, durée], et l'instant où elle passe une heure. Le dessin et le son lisent les mêmes. */
const TOUR = [0.15, 2.2], RETOUR = [4.3, 1.6], hand = (t, [from, dur]) => glide(seg(t, from, from + dur)) * 24, passe = (hr, [from, dur] = TOUR) => from + dur * when((x) => glide(x) * 24, hr, 0, 1);
const [ALLER, REVIENT] = [TOUR, RETOUR].map((tour) => Array.from({ length: 24 }, (_, hr) => passe(hr + 0.5, tour)));
/** Une heure est pleine un rien après l'aiguille, quelle que soit sa taille. MONTE : le temps que le ressort met à poser n cases. */
const pleine = (hr) => ALLER[hr] + 0.1, MONTE = Array.from({ length: 12 }, (_, n) => (n ? when(spring, 1 - 0.5 / n, 0, 0.25) : 0));
/** L'arc citron part quand l'heure de pointe est pleine, et touche le bord avec l'accord. */
const touche = (hr) => ALLER[hr] + 0.35, CHUTE = 0.21;
const PLACES = {
  large: { cx: 928, cy: 352, R: 268, rows: 9, size: 250, base: 330, cap: 40, small: 24, tag: 19, room: 540 },
  carre: { cx: 706, cy: 622, R: 272, rows: 9, size: 236, base: 350, cap: 40, small: 28, tag: 24, room: 936 },
  haut: { cx: 540, cy: 1196, R: 372, rows: 11, size: 380, base: 530, cap: 62, small: 38, tag: 32, room: 936 },
};

export default {
  id: 'cadran', theme: 'rythme', name: 'Cadran', pitch: 'Les heures où mes agents travaillent', length: 7.5, ready: 3.6,
  fits: (F) => F.clock.filter((c) => c.cost > 0).length > 2,
  /** Une horloge : l'aiguille passe, chaque heure travaillée sonne à sa hauteur, et l'heure de pointe a l'accord. */
  sons(F, k, format = 'large') {
    const { best } = peak(F.clock), { cx, R } = PLACES[format], side = (hr) => 0.85 * ((2 * (cx + 0.8 * R * Math.sin((hr / 24) * TURN))) / TAILLES[format][0] - 1), top = touche(best.hour);
    for (let hr = 1; hr < 24; hr++) k.cran(passe(hr), { f: hr % 6 ? 1500 : 1150, gain: hr % 6 ? 0.05 : 0.08, pan: side(hr) });
    for (const c of F.clock) if (c.cost > 0) { const u = c.cost / best.cost; k.lame(pleine(c.hour), { f: note(Math.round(mix(-4, 7, u ** 0.7))), gain: mix(0.022, 0.055, u), fall: 0.2, pan: side(c.hour + 0.5) }); }
    k.elan(top, Math.min(0.9, top - 0.2), { gain: 0.07 }); k.arrivee(top, [-5, 0, 3, 5, 7], { gain: 0.055 }); k.verre(top + 0.02, { f: note(10), gain: 0.04, fall: 0.9, pan: side(best.hour + 0.5) });
    k.nappe(0.2, 4.2, [-10, -5, -2].map((x) => note(x)), { gain: 0.036, env: (x) => Math.sin(Math.PI * x) ** 1.3 });
    if (top < 2) k.accord(TOUR[0] + TOUR[1], [-5, -2, 0, 3].map((x) => note(x)), { gain: 0.034, fall: 0.8 });
    for (const c of F.clock) { const t = REVIENT[c.hour], u = c.cost / best.cost, pan = side(c.hour + 0.5); k.cran(t, { f: 1500, gain: 0.011, pan }); if (u > 0.1) k.verre(t, { f: note(Math.round(mix(3, 12, u ** 0.7))), gain: 0.013 * mix(0.5, 1, u), fall: 0.15, pan }); }
  },
  draw(s, F, t) {
    const { w, h, C, wide, format, g } = s, L = PLACES[format];
    const P = (F.peak ??= peak(F.clock)), inner = L.R * 0.3, pitch = (L.R - inner) / L.rows, slot = TURN / 24, angle = (hr) => hr * slot - TURN / 4, unit = P.best.cost / L.rows;
    // Sans le détail par outil, le cadran est d'une seule encre : une légende y nommerait des couleurs absentes.
    const who = F.clock.some((c) => Object.keys(c.by).some(Boolean)) ? F.who : [];
    s.head(F.period, t);

    // Une case est un morceau d'anneau. L'écart entre deux rayons reste le même du centre au bord.
    const air = Math.max(4, L.R * 0.016), ring = (hr, n, grow = 1) => {
      const a = inner + n * pitch, z = a + pitch * 0.72, half = (r) => (slot / 2 - air / 2 / r) * grow, mid = angle(hr + 0.5), { g } = s; // s.g : la couche fixe a son propre canvas
      g.moveTo(L.cx + a * Math.cos(mid - half(a)), L.cy + a * Math.sin(mid - half(a))); g.arc(L.cx, L.cy, z, mid - half(z), mid + half(z)); g.arc(L.cx, L.cy, a, mid + half(a), mid - half(a), true); g.closePath();
    };
    const paint = (color, list) => { const { g } = s; if (!list.length) return; g.fillStyle = color; g.strokeStyle = color; g.lineWidth = Math.min(4, pitch * 0.14); g.lineJoin = 'round'; g.beginPath(); for (const [hr, n] of list) ring(hr, n, 0.97); g.fill(); g.stroke(); };
    s.layer('cadran', () => paint(C.eteint, F.clock.flatMap((c) => Array.from({ length: L.rows }, (_, n) => [c.hour, n]))));

    // Après l'arrivée, une vague ; puis, au second tour, chaque heure gagne sa case quand l'aiguille est sur elle.
    const again = (hr) => bell(t, 2.7 + hr * 0.03, 3.15 + hr * 0.03) + bell(t, REVIENT[hr] - 0.08, REVIENT[hr] + 0.37);
    const by = {}; let tip = 0;
    for (const c of F.clock) {
      if (!(c.cost > 0)) continue;
      const lit = cells(c.by, 'cost', unit), goal = lit.at(-1)?.[2] ?? 0, level = Math.round(goal * Math.max(0, spring(t - pleine(c.hour) + MONTE[goal])) + (c === P.best ? 0 : again(c.hour) * Math.min(1, L.rows - goal)));
      for (let n = 0; n < Math.min(L.rows, level); n++) (by[sourceClass((lit.find(([, a, z]) => n >= a && n < z) ?? lit.at(-1))[0])] ??= []).push([c.hour, n]);
      if (c === P.best) tip = Math.min(L.rows, level);
    }
    for (const [cls, list] of Object.entries(by)) paint(s.ink[cls], list);
    // La touche citron : l'heure de pointe touche le plafond.
    const q = t - touche(P.best.hour) + CHUTE;
    if (q > 0 && tip) { const k = spring(q), r = L.R + pitch * 0.12 + 50 * (1 - k) ** 2, mid = angle(P.best.hour + 0.5), half = slot / 2 - air / 2 / r; g.strokeStyle = PIC; g.lineWidth = Math.max(6, pitch * 0.34); g.lineCap = 'butt'; g.globalAlpha = clamp(q / 0.1); g.beginPath(); g.arc(L.cx, L.cy, r, mid - half, mid + half); g.stroke(); g.globalAlpha = 1; }
    // L'aiguille fait un tour ; plus tard elle en refait un, et les heures se lèvent à son passage.
    for (const hr of [hand(t, TOUR), hand(t, RETOUR)]) if (hr > 0 && hr < 24) { const a = angle(hr); g.strokeStyle = C.encre; g.lineWidth = wide ? 4 : 6; g.lineCap = 'round'; g.globalAlpha = Math.min(1, hr * 2, (24 - hr) * 2); g.beginPath(); g.moveTo(L.cx, L.cy); g.lineTo(L.cx + (L.R + pitch * 0.5) * Math.cos(a), L.cy + (L.R + pitch * 0.5) * Math.sin(a)); g.stroke(); g.globalAlpha = 1; }
    for (const [hr, dx, dy, align] of [[0, 0, -1, 'center'], [6, 1, 0, 'left'], [12, 0, 1, 'center'], [18, -1, 0, 'right']]) { const r = L.R + L.tag * (dx ? 0.9 : dy < 0 ? 0.8 : 1.5); s.text(f.hour(hr), L.cx + dx * r, L.cy + dy * r + (dx ? L.tag * 0.35 : 0), { size: L.tag, mono: true, color: C.sourd, align, alpha: out(seg(t, 0.1, 0.5)) }); }

    const hero = f.hour(P.best.hour).replace(' ', '\u00a0'), o = { size: L.size, weight: 600, tight: -0.055 }, y1 = L.base + L.cap * 1.35;
    if (f.english) o.size = s.fit(hero, L.room, o);
    s.count(hero, s.mx - L.size * 0.05, L.base, t, { ...o, rise: (x) => clamp(hand(x, TOUR) / Math.max(1, P.best.hour + 0.5)) });
    s.text(F.oneDay ? 'l’heure de pointe' : 'mon heure de pointe', s.mx, y1, { size: L.cap, weight: 600, tight: -0.02, part: seg(t, 0.3, 0.8) });
    const lines = [`${f.pct(P.share)} de ${F.oneDay ? 'la journée' : 'mon usage'}${F.amounts ? `, ${f.cost(P.best.cost)}` : ''}`, P.night >= 0.01 && `${f.pct(P.night)} entre 22 h et 6 h`, F.cloud && 'hors cloud, sans heure'].filter(Boolean);
    if (format === 'carre') {
      // Dans le carré, le cadran prend le coin bas droit : le détail descend le long de la marge.
      const y = h - s.my - 100; lines.forEach((x, i) => x.split(', ').forEach((p, k) => s.text(p, s.mx, y1 + L.small * (2 + 1.5 * (i + (i && lines[0].includes(', ') ? 1 : 0) + k)), { size: L.small, color: C.sourd, part: seg(t, 0.7 + 0.15 * (i + k), 1.2 + 0.15 * (i + k)), max: 300 })));
      who.slice(0, 5).forEach((x, i, all) => s.legend([{ name: x.name, color: s.ink[x.cls] }], s.mx, y - (all.length - 1 - i) * L.small * 1.5, t - 1 - i * 0.09, { size: L.small }));
    } else {
      lines.forEach((x, i) => s.text(x, s.mx, y1 + L.small * (1.8 + 1.45 * i), { size: L.small, color: C.sourd, part: seg(t, 0.7 + 0.15 * i, 1.2 + 0.15 * i), max: L.room }));
      if (who.length > 1) s.legend(who.map((x) => ({ name: x.name, color: s.ink[x.cls] })), wide ? s.mx : w / 2, wide ? h - s.my - 72 : L.cy + L.R + L.tag * 3.2, t - 1, { size: wide ? 20 : 32, max: L.room, align: wide ? 'left' : 'center' });
    }
    s.foot(t, Math.sin(Math.PI * clamp((t - touche(P.best.hour)) / 0.6)));
  },
};
