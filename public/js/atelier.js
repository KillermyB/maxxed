// L'atelier : cadrer sa photo et lui donner un rendu, ou peindre son avatar case par case.
import { h, fill } from './dom.js';
import { calm } from './gestes.js';
import { COLORS, COLS, EYES, ROWS, jetonOf, tint } from './jeton.js';
import { CELLS } from './logo.js';

const SIDE = 512, MOSAIC = 16;
const icon = (...paths) => h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, paths.map((d) => h('path', { d })));
const canvasOf = (w, hh) => h('canvas', { width: w, height: hh });
const pen = (c) => { const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; return g; };

/** Les rendus d'une photo carrée, dessinés dans g. */
const RENDERS = {
  naturel: { label: 'Naturel', draw: (g, src, side) => g.drawImage(src, 0, 0, side, side) },
  gris: { label: 'Noir et blanc', draw(g, src, side) {
    g.drawImage(src, 0, 0, side, side);
    const data = g.getImageData(0, 0, side, side), p = data.data;
    for (let i = 0; i < p.length; i += 4) { const y = (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114 - 128) * 1.12 + 128; p[i] = p[i + 1] = p[i + 2] = y; }
    g.putImageData(data, 0, 0);
  } },
  carreaux: { label: 'Carreaux', draw(g, src, side) {
    // Réduite en deux fois : chaque carreau prend la moyenne de sa zone, pas un point au hasard.
    const mid = canvasOf(MOSAIC * 4, MOSAIC * 4), small = canvasOf(MOSAIC, MOSAIC), step = side / MOSAIC, gap = step * 0.07;
    pen(mid).drawImage(src, 0, 0, mid.width, mid.height); pen(small).drawImage(mid, 0, 0, MOSAIC, MOSAIC);
    const p = pen(small).getImageData(0, 0, MOSAIC, MOSAIC).data;
    for (let y = 0; y < MOSAIC; y++) for (let x = 0; x < MOSAIC; x++) {
      const i = (y * MOSAIC + x) * 4;
      g.fillStyle = `rgba(${p[i]}, ${p[i + 1]}, ${p[i + 2]}, ${p[i + 3] / 255})`;
      g.beginPath(); g.roundRect(x * step + gap, y * step + gap, step - 2 * gap, step - 2 * gap, step * 0.2); g.fill();
    }
  } },
};

/** Cadrer une photo au carré : ce qui est à l'écran est exactement ce qui est gardé. onKeep(blob) l'enregistre. */
export function photoStudio(photo, { onKeep, onCancel }) {
  const raw = canvasOf(SIDE, SIDE), view = canvasOf(SIDE, SIDE), g = pen(raw), out = pen(view), msg = h('p', { class: 'message', role: 'status' });
  view.tabIndex = 0; view.setAttribute('role', 'img'); view.setAttribute('aria-label', 'Aperçu de ta photo. Glisse-la, ou utilise les touches fléchées, pour la placer. Les touches plus et moins changent le zoom.');
  let source = photo, zoom = 1, x = source.width / 2, y = source.height / 2, render = 'naturel', due = 0;
  const scale = () => (SIDE / Math.min(source.width, source.height)) * zoom;
  const thumbs = Object.entries(RENDERS).map(([key, r]) => { const c = canvasOf(112, 112); return { key, c, g: pen(c), el: h('label', null, h('input', { type: 'radio', name: 'rendu', checked: key === render, onchange: () => { render = key; draw(); } }), c, r.label) }; });
  function draw() {
    const seen = SIDE / scale(), hold = (v, max) => Math.max(seen / 2, Math.min(max - seen / 2, v));
    x = hold(x, source.width); y = hold(y, source.height);
    g.clearRect(0, 0, SIDE, SIDE); g.drawImage(source, x - seen / 2, y - seen / 2, seen, seen, 0, 0, SIDE, SIDE);
    out.clearRect(0, 0, SIDE, SIDE); RENDERS[render].draw(out, raw, SIDE);
    // Les vignettes suivent, une fois par image affichée.
    due ||= requestAnimationFrame(() => { due = 0; for (const t of thumbs) { t.g.clearRect(0, 0, 112, 112); RENDERS[t.key].draw(t.g, raw, 112); } });
  }
  const by = (dx, dy) => { const k = SIDE / view.clientWidth / scale(); x -= dx * k; y -= dy * k; draw(); };
  const range = h('input', { type: 'range', class: 'curseur', min: 1, max: 4, step: 0.01, value: 1, 'aria-label': 'Zoom', oninput: () => { zoom = +range.value; draw(); } });
  const setZoom = (z) => { zoom = Math.max(1, Math.min(4, z)); range.value = zoom; draw(); };
  const frame = h('div', { class: 'atelier-photo' }, view);
  // Un doigt déplace, deux doigts zooment.
  const fingers = new Map(), spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  view.addEventListener('pointerdown', (e) => { if (e.button) return; fingers.set(e.pointerId, [e.clientX, e.clientY]); view.setPointerCapture(e.pointerId); frame.dataset.bouge = ''; });
  view.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    const before = fingers.size === 2 && spread();
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (before) setZoom((zoom * spread()) / before); else by(e.clientX - was[0], e.clientY - was[1]);
  });
  for (const e of ['pointerup', 'pointercancel']) view.addEventListener(e, ({ pointerId }) => { fingers.delete(pointerId); if (!fingers.size) delete frame.dataset.bouge; });
  view.addEventListener('wheel', (e) => { e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY / (e.ctrlKey ? 100 : 400))); }, { passive: false });
  view.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [12, 0], ArrowRight: [-12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[e.key];
    if (d) by(...d); else if (e.key === '+' || e.key === '=') setZoom(zoom * 1.1); else if (e.key === '-') setZoom(zoom / 1.1); else return;
    e.preventDefault();
  });
  /** La photo retournée ou tournée d'un quart de tour, le même endroit restant au centre. */
  const remake = (w, hh, place, cx, cy) => { const c = canvasOf(w, hh), k = pen(c); place(k); k.drawImage(source, 0, 0); source = c; x = cx; y = cy; draw(); };
  const turn = () => { const { width: w, height: hh } = source; remake(hh, w, (k) => { k.translate(hh, 0); k.rotate(Math.PI / 2); }, hh - y, x); };
  const flip = () => { const { width: w, height: hh } = source; remake(w, hh, (k) => { k.translate(w, 0); k.scale(-1, 1); }, w - x, y); };
  const keep = h('button', { type: 'button', class: 'pilule pleine', onclick: async () => {
    keep.disabled = true;
    try { await onKeep(await new Promise((ok) => view.toBlob(ok, 'image/png')), source); } catch (e) { msg.dataset.erreur = ''; msg.textContent = e.message; } finally { keep.disabled = false; }
  } }, 'Garder cette photo');
  draw();
  return h('div', { class: 'atelier' }, frame, h('div', null,
    h('fieldset', null, h('legend', null, 'Rendu'), h('div', { class: 'rendus' }, thumbs.map((t) => t.el))),
    h('div', { class: 'reglage-photo' }, h('label', { class: 'zoom' }, h('span', null, 'Zoom'), range), h('button', { type: 'button', class: 'pilule', onclick: turn }, 'Tourner'), h('button', { type: 'button', class: 'pilule', onclick: flip }, 'Miroir')),
    h('p', { class: 'note' }, 'Glisse la photo pour la placer.'),
    h('div', { class: 'actions' }, keep, h('button', { type: 'button', class: 'pilule', onclick: onCancel }, 'Annuler')), msg));
}

const at = (c, r) => c * ROWS + r;
/** Les cases d'un avatar tout fait, pour partir de lui. */
const paintOf = (j) => j.paint ?? Array.from({ length: COLS * ROWS }, (_, i) => { const c = Math.floor(i / ROWS), r = i % ROWS; return COLORS.indexOf(tint(j, { c, r }, j.cols[c])); }).join('');
const POTS = [[1, 'Encre', 'pot-encre'], [2, 'Vert', 's-codex'], [3, 'Corail', 's-claude'], [4, 'Citron', 'pot-pic'], [0, 'Gomme', 'pot-gomme']];

/** Une tête au hasard, symétrique, dont le visage reste assez haut pour porter ses yeux. */
function surprise() {
  const pick = (a, z) => a + Math.floor(Math.random() * (z - a + 1)), hair = pick(2, 3), body = Math.random() < 0.22 ? hair : 1, side = [pick(6, 12), pick(8, 13), pick(8, 13), pick(9, 13)], deep = [pick(0, 5), pick(0, 4), pick(0, 3), pick(0, 5)];
  const cells = Array(COLS * ROWS).fill(0), spark = Math.random() < 0.6 ? pick(0, 3) : -1;
  for (let c = 0; c < COLS; c++) { const m = Math.min(c, COLS - 1 - c); for (let r = 0; r < side[m]; r++) cells[at(c, r)] = spark === m && r === side[m] - 1 ? 4 : r >= side[m] - deep[m] ? hair : body; }
  return { paint: cells.join(''), eyes: pick(0, 4) };
}

/** Peindre son avatar : 7 colonnes de 13 cases. onKeep(avatar) enregistre « carreaux:… ». */
export function tileStudio(avatar, { onKeep, onCancel }) {
  const first = jetonOf(avatar), found = EYES.findIndex((e) => e === first.eyes || JSON.stringify(e) === JSON.stringify(first.eyes));
  let paint = paintOf(first), eyes = found < 0 ? 0 : found, color = 2, mirror = true, spot = [3, 9], brush = null;
  const past = [], msg = h('p', { class: 'message', role: 'status' }), said = h('p', { class: 'cache-visuel', role: 'status' });
  const cells = CELLS.map((k) => ({ k, el: h('rect', { x: k.x, y: k.y, width: k.w, height: k.h, rx: 9 }) })), face = h('g', { class: 'yeux' }), ring = h('rect', { class: 'curseur-case', width: 612 / COLS, height: 612 / ROWS, rx: 12 });
  const svg = h('svg', { class: 'jeton-dessin toile-jeton', viewBox: '0 0 612 612', tabindex: 0, role: 'application', 'aria-label': 'Ton avatar, 7 colonnes de 13 cases. Les touches fléchées déplacent, Espace peint.' },
    h('clipPath', { id: 'atelier-disque' }, h('circle', { cx: 306, cy: 306, r: 306 })), h('g', { 'clip-path': 'url(#atelier-disque)' }, cells.map((c) => c.el)), face, ring);
  const undo = h('button', { type: 'button', class: 'pilule', onclick: () => { const last = past.pop(); if (last) { [paint, eyes] = last; draw(); } } }, 'Défaire');
  const note = () => { past.push([paint, eyes]); if (past.length > 60) past.shift(); };
  function draw() {
    for (const { k, el } of cells) el.setAttribute('class', COLORS[paint[at(k.c, k.r)]]);
    fill(face, EYES[eyes].map((e) => h('rect', { ...e, rx: 12 })));
    ring.setAttribute('x', (spot[0] * 612) / COLS); ring.setAttribute('y', 612 - ((spot[1] + 1) * 612) / ROWS);
    undo.disabled = !past.length;
    looks.forEach((l, i) => { l.checked = i === eyes; });
  }
  const put = (c, r, value) => { const p = [...paint]; p[at(c, r)] = value; if (mirror) p[at(COLS - 1 - c, r)] = value; paint = p.join(''); };
  const under = (e) => { const b = svg.getBoundingClientRect(), pad = parseFloat(getComputedStyle(svg).paddingLeft), size = b.width - 2 * pad, c = Math.floor(((e.clientX - b.left - pad) / size) * COLS), r = ROWS - 1 - Math.floor(((e.clientY - b.top - pad) / size) * ROWS); return c >= 0 && c < COLS && r >= 0 && r < ROWS ? [c, r] : null; };
  // Appuyer sur une case déjà de cette couleur l'efface ; le reste du geste fait la même chose.
  svg.addEventListener('pointerdown', (e) => { const p = !e.button && under(e); if (!p) return; e.preventDefault(); svg.focus({ focusVisible: false, preventScroll: true }); svg.setPointerCapture(e.pointerId); note(); brush = +paint[at(...p)] === color ? 0 : color; spot = p; put(...p, brush); draw(); });
  svg.addEventListener('pointermove', (e) => {
    if (brush === null) return;
    // Un geste rapide saute des cases : les positions intermédiaires sont relues.
    for (const m of e.getCoalescedEvents?.() ?? [e]) { const p = under(m); if (p) { spot = p; put(...p, brush); } }
    draw();
  });
  for (const e of ['pointerup', 'pointercancel']) svg.addEventListener(e, () => { brush = null; });
  svg.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (d) spot = [Math.max(0, Math.min(COLS - 1, spot[0] + d[0])), Math.max(0, Math.min(ROWS - 1, spot[1] + d[1]))];
    else if (e.key === ' ' || e.key === 'Enter') { note(); put(...spot, +paint[at(...spot)] === color ? 0 : color); }
    else if (e.key === 'z' && (e.metaKey || e.ctrlKey)) undo.click(); else return;
    e.preventDefault(); draw();
    said.textContent = `Colonne ${spot[0] + 1}, case ${spot[1] + 1}, ${POTS.find(([v]) => v === +paint[at(...spot)])[1].toLowerCase().replace('gomme', 'vide')}`;
  });
  const radio = (name, label, checked, onchange) => h('input', { type: 'radio', name, 'aria-label': label, checked, onchange });
  const looks = EYES.map((_, i) => radio('atelier-yeux', ['Yeux hauts', 'Yeux écartés', 'Visière', 'Cyclope', 'Petits yeux', 'Sans yeux'][i], i === eyes, () => { note(); eyes = i; draw(); }));
  const keep = h('button', { type: 'button', class: 'pilule pleine', onclick: async () => {
    keep.disabled = true;
    try { if (!/[1-4]/.test(paint)) throw new Error('Peins au moins une case.'); await onKeep(`carreaux:${paint}:${eyes}`); } catch (e) { msg.dataset.erreur = ''; msg.textContent = e.message; } finally { keep.disabled = false; }
  } }, 'Garder cet avatar');
  const random = () => { note(); ({ paint, eyes } = surprise()); draw(); if (!calm()) svg.animate([{ transform: 'scale(.95)' }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.3, 1.5, .5, 1)' }); };
  draw();
  return h('div', { class: 'atelier' }, svg, h('div', null,
    h('fieldset', null, h('legend', null, 'Couleur'), h('div', { class: 'pots' }, POTS.map(([v, label, cls]) => h('label', { title: label }, radio('atelier-couleur', label, v === color, () => { color = v; }), h('span', { class: cls }))))),
    h('fieldset', null, h('legend', null, 'Yeux'), h('div', { class: 'rendus' }, EYES.map((e, i) => h('label', null, looks[i], h('svg', { viewBox: '66 206 480 480', 'aria-hidden': 'true' }, h('rect', { class: 'encre', x: 66, y: 206, width: 480, height: 480 }), e.map((r) => h('rect', { ...r, y: r.y + 120, rx: 12, class: 'oeil' }))))))),
    h('label', { class: 'bascule' }, h('input', { type: 'checkbox', role: 'switch', checked: true, onchange: (e) => { mirror = e.target.checked; } }), 'Symétrie'),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'pilule', onclick: random }, 'Au hasard'), undo, h('button', { type: 'button', class: 'pilule', onclick: () => { note(); paint = '0'.repeat(COLS * ROWS); draw(); } }, 'Tout effacer')),
    h('p', { class: 'note' }, 'Clique ou glisse pour peindre. Repasse sur une case pour l’effacer.'),
    h('div', { class: 'actions' }, keep, h('button', { type: 'button', class: 'pilule', onclick: onCancel }, 'Annuler')), msg, said));
}
