// Les huit avatars « jeton » : le disque du logo, une coiffure en colonnes d'égaliseur et deux yeux.
// Rien ne tourne au repos : les colonnes ne bougent que sur un geste, à l'endormissement et au réveil.
import { h } from './dom.js';
import { climb, calm } from './gestes.js';
import { CELLS } from './logo.js';

const slot = 612 / 7, pitch = 612 / 13;
const cell = (c, r, w = 1, n = 1) => ({ x: c * slot + 7, y: 612 - (r + n) * pitch + 5.5, width: w * slot - 14, height: n * pitch - 11 });
const two = [cell(2, 5, 1, 2), cell(4, 5, 1, 2)];
/** cols : hauteur de chaque colonne ; top : cellules colorées en haut de chacune ; pic : colonne citron ; eyes : yeux. */
export const JETONS = [
  { name: 'Courbe', cols: [6, 7, 9, 8, 12, 9, 7], top: [0, 0, 2, 1, 0, 2, 1], tone: 's-claude', pic: 4, eyes: two },
  { name: 'Crête', cols: [7, 8, 9, 13, 9, 8, 7], top: [0, 0, 0, 5, 0, 0, 0], tone: 's-claude', eyes: [cell(1.7, 5, 1, 2), cell(4.3, 5, 1, 2)] },
  { name: 'Oreilles', cols: [8, 12, 9, 8, 9, 12, 8], top: [0, 3, 0, 0, 0, 3, 0], tone: 's-codex', eyes: two },
  { name: 'Mèche', cols: [12, 11, 10, 9, 8, 8, 7], top: [4, 3, 2, 1, 0, 0, 0], tone: 's-codex', eyes: [cell(2.3, 5, 1, 2), cell(4.3, 5, 1, 2)] },
  { name: 'Visière', cols: [9, 11, 12, 12, 12, 11, 9], top: [0, 0, 0, 0, 0, 0, 0], tone: 's-claude', eyes: [cell(1, 6, 5, 2)] },
  { name: 'Cyclope', cols: [7, 9, 11, 11, 11, 9, 7], top: [0, 0, 1, 1, 1, 0, 0], tone: 's-codex', eyes: [cell(2.5, 5, 2, 3)] },
  { name: 'Braise', cols: [8, 10, 9, 12, 10, 11, 8], top: [13, 13, 13, 13, 13, 13, 13], tone: 's-claude', eyes: two },
  { name: 'Maxxé', cols: [13, 13, 13, 13, 13, 13, 13], top: [13, 13, 13, 13, 13, 13, 13], tone: 's-codex', pic: 3, eyes: [cell(2, 6, 1, 1), cell(4, 6, 1, 1)] },
];
/** Les yeux au choix d'un avatar composé, le dernier sans yeux. */
export const EYES = [two, JETONS[1].eyes, JETONS[4].eyes, JETONS[5].eyes, JETONS[7].eyes, []];
/** Un avatar composé s'écrit « carreaux:… » : une couleur par case, colonne après colonne et de bas en haut, puis ses yeux. */
export const COLORS = ['eteinte', 'encre', 's-codex', 's-claude', 'pic'], ROWS = 13, COLS = 7;
export const painted = (paint, eyes) => ({ name: 'Le tien', paint, eyes: EYES[eyes], cols: Array.from({ length: COLS }, (_, c) => { let n = ROWS; while (n && paint[c * ROWS + n - 1] === '0') n--; return n; }) });
export const jetonOf = (avatar) => { const own = /^carreaux:([0-4]{91}):([0-5])$/.exec(avatar ?? ''); return own ? painted(own[1], +own[2]) : JETONS[/^jeton:([0-7])$/.exec(avatar ?? '')?.[1] ?? 0]; };
/** Classe d'une cellule quand sa colonne monte à level. */
export const tint = (j, k, level) => (k.r >= level ? 'eteinte' : j.paint ? COLORS[j.paint[k.c * ROWS + k.r]] : j.pic === k.c && k.r === j.cols[k.c] - 1 ? 'pic' : k.r >= j.cols[k.c] - j.top[k.c] ? j.tone : 'encre');

let count = 0;
/** Un jeton vivant : danse, dors, debout. */
export function jeton(avatar) {
  const j = jetonOf(avatar), id = `disque-${++count}`;
  const cells = Array.from({ length: 7 }, () => []);
  for (const k of CELLS) { const el = h('rect', { x: k.x, y: k.y, width: k.w, height: k.h, rx: 9 }); cells[k.c].push({ k, el }); }
  const paint = (c, level) => { for (const { k, el } of cells[c]) el.setAttribute('class', tint(j, k, level)); };
  const eyes = h('g', { class: 'yeux' }, j.eyes.map((e) => h('rect', { ...e, rx: 12, vars: { '--ferme': 20 / e.height } })));
  const el = h('svg', { class: 'jeton-dessin', viewBox: '0 0 612 612', 'aria-hidden': 'true' }, h('clipPath', { id }, h('circle', { cx: 306, cy: 306, r: 306 })),
    h('g', { 'clip-path': `url(#${id})` }, cells.flat().map((x) => x.el)), eyes);
  const low = j.cols.map((v, c) => Math.min(v, Math.max(1, Math.round(v * 0.28) + (c % 2))));
  let run = null;
  const to = (goal, from = run?.levels() ?? goal, stagger = 160) => { run?.stop(); run = climb({ from, to: goal, stagger, paint }); };
  to(j.cols, j.cols, 0);
  const blink = () => { if (!calm()) for (const e of eyes.children) e.animate([{ transform: 'none' }, { transform: 'scaleY(.12)', offset: 0.4 }, { transform: 'none' }], { duration: 190, easing: 'ease-out' }); };
  return { el, blink,
    /** Les colonnes retombent et rebondissent. */
    danse() { if (calm()) return; to(j.cols, j.cols.map((v, c) => Math.max(0, v - 3 - (c % 3)))); blink(); },
    pousse() { to(j.cols, j.cols.map(() => 0), 260); },
    dors() { el.dataset.dort = ''; to(low); },
    debout() { if (!('dort' in el.dataset)) return; delete el.dataset.dort; to(j.cols); setTimeout(blink, 420); } };
}
