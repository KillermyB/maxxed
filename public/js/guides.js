// Les dessins des deux guides : ajouter un projet Claude du cloud, relier Promethee.
import { h, link } from './dom.js';
import * as f from './format.js';
import { box, button, g, guide, line, pane, ring, word } from './guide.js';
import { FORME } from './flamme.js';

const key = (t) => h('b', { class: 'touche' }, t);
/** La flamme de Promethee, sur sa pastille. */
const badge = (x, y, side) => g(box(x, y, side, side, 'g-pastille', side * 0.27), h('path', { class: 'g-flamme', transform: `translate(${x + side * 0.19} ${y + side * 0.2}) scale(${(side * 0.62) / 16})`, d: FORME }));
const gear = (cx, cy) => h('path', { class: 'g-trait g-centre', d: `M${cx - 5.5} ${cy}a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0${Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4, [c, s] = [Math.cos(a), Math.sin(a)]; return `M${(cx + c * 7).toFixed(2)} ${(cy + s * 7).toFixed(2)}L${(cx + c * 10).toFixed(2)} ${(cy + s * 10).toFixed(2)}`; }).join('')}` });
/** La fenêtre de Claude : ses onglets, son menu de gauche, et ce qu'on met à droite. */
const claude = (projects, ...kids) => pane(20, 14, 360, 236, h('path', { class: 'g-filet', d: 'M132 14V250' }), projects, kids);
const menu = (chosen) => [line(34, 52, 20), chosen, word(66, 59, 'Code'), line(104, 52, 16), line(34, 84, 62), word(34, 113, 'Projects'), line(34, 130, 70), line(34, 152, 54), line(34, 174, 66), line(34, 196, 48)];

/* Claude, dans le cloud */
const PROJECTS = 'https://claude.ai/code/projects/browse';
function openProject(r) {
  const tab = box(59, 44, 38, 22, 'g-vise', 6), row = box(26, 98, 100, 23, 'g-vise', 6);
  const card = (x, y, ...kids) => g(box(x, y, 104, 74, 'g-carte', 8), kids);
  const cards = [card(148, 58, word(160, 82, 'Mon projet', 'g-fort'), line(160, 96, 62), line(160, 109, 44)), card(262, 58, line(274, 76, 52, 'g-ligne'), line(274, 96, 70), line(274, 109, 40)), card(148, 144, line(160, 162, 46), line(160, 182, 72), line(160, 195, 52)), card(262, 144, line(274, 162, 58), line(274, 182, 54), line(274, 195, 66))];
  const pick = ring(148, 58, 104, 74, 8);
  r.show(tab, 1040, { y: 0, ms: 160 }); r.show(row, 2140, { y: 0, ms: 160 }); cards.forEach((c, i) => r.show(c, 2260 + i * 80)); r.show(pick, 3540, { y: 0, ms: 160 });
  return [claude([tab, row, menu()], cards, pick), r.mouse([300, 226, 0], [80, 60, 960, 1], [70, 112, 2060, 1], [206, 104, 3460, 1])];
}
function openSettings(r) {
  const wheel = gear(350, 62), rows = [0, 1, 2, 3].map((i) => g(line(150, 98 + i * 30, 70 + ((i * 37) % 60)), line(150, 110 + i * 30, 40 + ((i * 23) % 40), 'g-pale')));
  const items = [line(256, 102, 60), line(256, 126, 78), word(256, 157, 'Usage', 'g-fort'), line(256, 174, 52), line(256, 198, 70)];
  const drawer = g(box(240, 82, 128, 142, 'g-tiroir', 8), items);
  r.add(wheel, [{ transform: 'none' }, { transform: 'rotate(90deg)' }], 1000, 620); r.show(drawer, 1240, { x: 40, y: 0, ms: 520 });
  return [claude([box(26, 98, 100, 23, 'g-vise', 6), menu()], word(150, 68, 'Mon projet', 'g-fort'), rows, wheel), g(drawer), r.mouse([206, 104, 0], [350, 63, 960, 1])];
}
const REPORT = ['Project usage report (…)', 'Project: Mon projet', 'Threads: 12'];
function copyReport(r) {
  const row = box(28, 88, 84, 24, 'g-vise', 6), text = [...REPORT.map((t, i) => word(138, 76 + i * 21, t, 'g-code')), ...[150, 190, 120, 172, 96].map((w, i) => line(138, 131 + i * 19, w))];
  const wide = [160, 134, 76, 150, 190, 120, 172, 96], chosen = wide.map((w, i) => box(134, (i < 3 ? 63 + i * 21 : 126 + (i - 3) * 19), w + 8, i < 3 ? 18 : 16, 'g-surligne', 3)), told = g(box(150, 222, 96, 24, 'g-bouton', 12), word(198, 238, 'Rapport copié', 'g-inverse g-petit', 'middle'));
  text.forEach((el, i) => r.show(el, 1160 + i * 60)); r.show(row, 1000, { y: 0, ms: 160 }); chosen.forEach((el, i) => r.wipe(el, 2220 + i * 90, 160)); r.show(told, 3300, { scale: 0.96 });
  return [pane(20, 14, 360, 240, h('path', { class: 'g-filet', d: 'M120 14V254' }), row, line(36, 58, 52), word(36, 104, 'Usage', 'g-fort'), line(36, 126, 60), line(36, 150, 44), line(36, 174, 56), chosen, text), told, r.mouse([250, 210, 0], [66, 100, 920, 1], [134, 64, 2160], [352, 206, 3000])];
}
function pasteReport(r) {
  const lines = [word(52, 88, REPORT[0], 'g-code'), ...[168, 210, 130].map((w, i) => line(52, 100 + i * 15, w))], known = word(40, 172, '1 rapport reconnu', 'g-doux'), go = button(40, 184, 84, 'Importer');
  const caps = [['⌘', 326], ['V', 358]].map(([t, right]) => { const w = 20 + t.length * 6; return g(box(right - w, 116, w, 26, 'g-touche', 7), word(right - w / 2, 133, t, 'g-fort', 'middle')); });
  const won = g(h('circle', { cx: 158, cy: 197, r: 4, class: 'g-claude' }), word(170, 201, 'Mon projet', 'g-fort'), word(360, 201, `+ ${f.cost(212)}`, 'g-fort', 'end'), box(152, 214, 208, 6, 'g-pale', 3), r.wipe(box(152, 214, 150, 6, 'g-claude', 3), 2700, 700));
  caps.forEach((c) => r.press(c, 420)); lines.forEach((el, i) => r.show(el, 640 + i * 70)); r.show(known, 1080); r.press(go, 2120); r.show(won, 2380);
  return [pane(20, 14, 360, 236, word(200, 31, 'Maxxed', 'g-fort', 'middle'), box(40, 50, 320, 100, 'g-creux', 10), lines, caps, known, go, won), r.mouse([250, 226, 0], [96, 200, 2040, 1])];
}
export const cloudGuide = () => guide([
  { title: 'Ouvre ton projet', scene: openProject, text: ['Dans l’app Claude, onglet ', key('Code'), ', ou sur claude.ai/code\u00a0: clique sur ', key('Projects'), ' à gauche, puis sur le projet. Il peut être rangé dans le menu ', key('More'), '. ', link(PROJECTS, 'Voir mes projets', 'lien')] },
  { title: 'Ouvre ses réglages', scene: openSettings, text: 'Clique sur la roue dentée, en haut du projet.' },
  { title: 'Copie son rapport', scene: copyReport, text: ['Va dans ', key('Usage'), ' et copie le rapport en entier. C’est un texte en anglais qui commence par « Project usage report ».'] },
  { title: 'Colle-le dans Maxxed', scene: pasteReport, hold: 1600, text: 'Dans le cadre juste en dessous, puis « Importer ». Tu peux en coller plusieurs à la suite, un par projet.' },
], { label: 'Schéma animé : du projet Claude jusqu’au rapport collé dans Maxxed' });

/* Promethee */
const site = (x, y, width, height, ...kids) => g(pane(x, y, width, height), box(x + 48, y + 7, width - 62, 13, 'g-creux', 6.5), kids);
const login = (r, at) => {
  const mark = badge(182, 58, 36), name = word(200, 113, 'Promethee', 'g-fort', 'middle'), fields = [box(130, 128, 140, 24, 'g-creux', 7), box(130, 160, 140, 24, 'g-creux', 7)];
  if (at != null) [mark, name, ...fields].forEach((el, i) => r.show(el, at + i * 70));
  return [mark, name, fields];
};
function clickLink(r) {
  const go = g(box(40, 172, 164, 32, 'g-bouton', 16), h('path', { class: 'g-flamme', transform: 'translate(54 181) scale(.9)', d: FORME }), word(76, 192, 'Relier mon compte', 'g-inverse'));
  const front = g(site(96, 34, 284, 216, login(r, 1560), box(130, 194, 140, 26, 'g-bouton', 13)));
  r.press(go, 1020); r.show(front, 1300, { x: 26, y: 18, scale: 0.97, ms: 560 });
  return [pane(20, 14, 320, 220, badge(40, 50, 44), word(98, 70, 'Promethee', 'g-fort'), line(98, 80, 110), line(40, 116, 210), line(40, 132, 170), line(40, 148, 190), go), front, r.mouse([300, 226, 0], [150, 190, 940, 1])];
}
function accept(r) {
  const typed = [6, 8].map((n, row) => g(Array.from({ length: n }, (_, i) => r.show(h('circle', { cx: 144 + i * 11, cy: 140 + row * 32, r: 3, class: 'g-encre' }), 340 + row * 620 + i * 55, { y: 0, ms: 120 }))));
  const go = g(box(130, 194, 140, 28, 'g-bouton', 14), h('path', { class: 'g-coche', d: 'M192 208l6 6l11 -12' })), done = g(box(130, 194, 140, 28, 'g-pic', 14), h('path', { class: 'g-coche g-sombre', d: 'M192 208l6 6l11 -12' }));
  r.press(go, 2140); r.show(done, 2300, { y: 0, ms: 200 });
  return [site(20, 14, 360, 236, login(r), typed, go, done), r.mouse([320, 226, 0], [216, 212, 2060, 1])];
}
function comeBack(r) {
  const goal = [2, 4, 3, 0, 5, 6, 3, 4, 0, 5, 7, 4, 6, 5], rows = 7, off = [], on = [];
  goal.forEach((n, c) => { for (let y = 0; y < rows; y++) { const at = [40 + c * 23, 216 - y * 14, 18, 10]; off.push(box(...at, 'g-pale', 2.5)); if (y < n) on.push(r.show(box(...at, 'g-encre', 2.5), 760 + c * 70 + y * 45, { y: 5, ms: 240 })); } });
  const price = g(word(360, 72, `${f.axisCost(45)}/h`, 'g-gros', 'end')); r.show(price, 1900);
  const back = pane(20, 14, 360, 236, badge(40, 46, 36), word(88, 69, 'Promethee', 'g-fort'), off, on, price); r.show(back, 0, { scale: 0.97, ms: 480 });
  return back;
}
export const prometheeGuide = () => guide([
  { title: 'Clique sur « Relier mon compte »', scene: clickLink, text: 'La page de connexion de Promethee s’ouvre dans ton navigateur.' },
  { title: 'Connecte-toi et accepte', scene: accept, text: 'Avec ton compte Promethee habituel. Maxxed ne voit jamais ton mot de passe.' },
  { title: 'Reviens dans Maxxed', scene: comeBack, hold: 1600, text: 'Tes sessions arrivent toutes seules, les anciennes aussi.' },
], { label: 'Schéma animé : du bouton « Relier mon compte » jusqu’à l’arrivée des sessions' });
