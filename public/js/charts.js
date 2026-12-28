import { h, fill, onWidth, showTip, hideTip } from './dom.js';
import * as f from './format.js';
import { calm, climb, lens, whenSeen } from './gestes.js';
import { sides, sourceClass, sourceRank } from './sources.js';
import { bins, chosen, columnsFor, page, spanLabel, steer, tickLabel } from './temps.js';

export function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw)), r = raw / p;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * p;
}

export const cell = (x, y, w, hh, r) => `M${x + r} ${y}h${w - 2 * r}q${r} 0 ${r} ${r}v${hh - 2 * r}q0 ${r} ${-r} ${r}h${2 * r - w}q${-r} 0 ${-r} ${-r}v${2 * r - hh}q0 ${-r} ${r} ${-r}z`;

/** Les cellules éteintes, une colonne à la fois. Pas de motif répété : WebKit arrondit sa maille au pixel, et la grille se décale des colonnes. */
export function grid(lefts, rows, floor, pitch, gap, w, r) {
  let d = ''; for (let n = 1; n <= rows; n++) d += cell(0, floor - n * pitch + gap / 2, w, pitch - gap, r);
  return lefts.map((x) => h('path', { class: 'eteinte', d, transform: `translate(${x} 0)` }));
}

/** Répartit une colonne en cellules : [clé, première, dernière], dans l'ordre des sources. */
export function cells(by, field, unit) {
  const parts = Object.entries(by).filter(([, v]) => v[field] > 0).sort(([a], [z]) => sourceRank(a) - sourceRank(z));
  const total = parts.reduce((s, [, v]) => s + v[field], 0), n = total ? Math.max(1, Math.round(total / unit)) : 0;
  let sum = 0;
  return parts.map(([key, v]) => { const from = Math.round((sum / total) * n); sum += v[field]; return [key, from, Math.round((sum / total) * n)]; });
}

/** Ce qui n'a pas de date se montre à côté des jours, avec les mêmes cellules : une cellule vaut partout le même montant. */
export function aside(value, max, rows, slots) {
  if (!(value > 0)) return { unit: max / rows, columns: 0, count: 0 };
  const most = Math.max(2, Math.round(slots * 0.8)), unit = Math.max(max / rows, value / (rows * most)), count = Math.round(value / unit);
  // Moins d'une demi-cellule : le montant est dit à côté du total, pas grossi ici.
  return { unit, count, columns: Math.ceil(count / rows) };
}

/** D'un pas à l'autre sur la même période : les jours s'empilent dans leur semaine, une semaine se défait en ses jours. L'aire de chaque jour reste la sienne.
 *  thin, wide : { data, mid, bw, scale } ; columns : les colonnes fines à l'écran ; back : de la pile vers leur place. */
const PASS = 460;
function pile(columns, thin, wide, bottom, back) {
  const base = wide.data.map(() => 0);
  columns.forEach((el, i) => {
    const day = thin.data[i], j = wide.data.findIndex((b) => day.from >= b.from && day.from <= b.to);
    if (j < 0) return el.animate([{ opacity: back ? 0 : 1 }, { opacity: back ? 1 : 0 }], { duration: 200, fill: 'both' });
    const sx = wide.bw / thin.bw, sy = wide.scale / thin.scale, from = base[j];
    base[j] += day.total * wide.scale;
    const piled = { transform: `translate(${wide.mid(j) - sx * thin.mid(i)}px, ${bottom - from - sy * bottom}px) scale(${sx}, ${sy})` }, own = { transform: 'translate(0px, 0px) scale(1, 1)' };
    el.animate(back ? [piled, own] : [own, piled], { duration: PASS, delay: (j / wide.data.length) * 120, easing: 'cubic-bezier(.3, 0, .1, 1)', fill: 'both' });
  });
}

let lastDrawn = '', rise = null;
/** La section est quittée : ses colonnes remonteront de zéro au retour. */
export function restart() { rise?.run.stop(); rise = null; lastDrawn = ''; }
/** Égaliseur : une colonne par jour, faite de cellules allumées. Une couleur par source, empilées toujours dans le même ordre, même échelle.
 *  undated : { cost, tokens, label, note } posé à droite, hors du temps. */
export function wave(host, { daily, hours, undated, measure, labels, onPick, onSize, extra }) {
  const field = measure === 'tokens' ? 'tokens' : 'cost';
  const show = measure === 'tokens' ? f.tokens : f.cost, axis = measure === 'tokens' ? f.tokens : f.axisCost;
  // Les repères n'entrent qu'avec une nouvelle sélection. Les colonnes, elles, partent toujours de leur hauteur du moment.
  const signature = [field, !!hours, !!undated, daily[0].date, daily.at(-1).date, Object.keys(labels).join()].join();
  if (signature !== lastDrawn) { host.dataset.entree = ''; lastDrawn = signature; }
  onWidth(host, (W) => {
    const H = W < 480 ? 260 : 340, top = 36, bottom = H - 28, right = W;
    const all = hours ?? columnsFor(daily, Math.floor((right - 56) / 8.5));
    for (const b of all) b.total = Object.values(b.by).reduce((s, v) => s + v[field], 0);
    all.reduce((s, b) => (b.cumul = s + b.total), 0);
    // L'échelle et la moyenne valent pour toute la période : feuilleter ne les change pas.
    const data = hours ?? page(host, all, right - 56, 8.5), peakValue = Math.max(...all.map((b) => b.total)), sum = all.reduce((s, b) => s + b.total, 0);
    onSize?.(all);
    const rows = Math.floor((bottom - top) / 8), side = aside(undated?.[field], peakValue || 0, rows, data.length);
    const unit = side.unit || 1 / rows, max = unit * rows, gutter = side.columns ? Math.max(12, W * 0.025) : 0;
    const mean = sum / all.length, showMean = !hours && all.length > 2 && mean > 0;
    const factor = field === 'cost' ? f.fromUsd(1) : 1, step = niceStep((max * factor) / 4) / factor, steps = [];
    for (let v = 0; v <= max; v += step) steps.push(v);
    // La marge suit la plus longue graduation, sinon un montant à six chiffres passe sur les colonnes.
    const x0 = Math.max(56, 8 + 6.6 * Math.max(...[...steps, ...(showMean ? [mean] : [])].map((v) => axis(v).length)));
    const slot = (right - x0 - gutter) / (data.length + side.columns), end = x0 + slot * data.length, bw = Math.min(64, slot - Math.max(1.6, Math.min(7, slot * 0.26)));
    const pitch = (bottom - top) / rows, ch = pitch - 2.2, r = Math.min(2, ch / 2, bw / 3);
    const y = (v) => bottom - (v / max) * (bottom - top), mid = (i) => x0 + slot * (i + 0.5);

    const lit = data.map((b) => cells(b.by, field, unit)), paths = lit.map((c) => c.map(([key]) => h('path', { class: sourceClass(key) })));
    const columns = paths.map((p) => h('g', { class: 'colonne' }, p));
    const stack = (i, from, to) => { let d = ''; for (let n = from; n < to; n++) d += cell(mid(i) - bw / 2, bottom - (n + 1) * pitch + 1.1, bw, ch, r); return d; };
    // Au-delà de sa hauteur finale, une colonne prolonge sa dernière couleur : c'est le rebond, ou l'ancienne valeur qui redescend.
    const paint = (i, level) => lit[i].forEach(([, from, to], k) => paths[i][k].setAttribute('d', stack(i, from, Math.min(rows, k === lit[i].length - 1 ? level : Math.min(to, level)))));
    const place = { data, mid, bw, scale: (bottom - top) / max, step: all.step, ident: [field, W, daily[0].date, daily.at(-1).date].join() }, was = rise?.place;
    const passing = !hours && !calm() && was && was.ident === place.ident && was.step !== place.step && rise.host !== host;
    const goal = lit.map((c) => c.at(-1)?.[2] ?? 0), prior = rise?.run.levels().map((v) => (v / rise.rows) * rows);
    rise?.run.stop();
    const from0 = prior ? goal.map((_, i) => prior[Math.floor(((i + 0.5) / goal.length) * prior.length)] ?? 0) : goal.map(() => 0);
    const same = rise?.host === host || passing, ghosts = passing ? rise.columns.map((c) => c.cloneNode(true)) : null;
    if (passing) host.dataset.passe = ''; else if (!same) delete host.dataset.passe;
    rise = { host, rows, place, columns: columns.slice(), run: climb({ from: same ? goal : from0, to: goal, stagger: prior ? 140 : 300, paint }) };

    // Le bloc sans date : rempli de bas en haut, colonne après colonne.
    const block = side.columns && h('g', { class: 'colonne a-part' }, h('path', { class: sourceClass('claude-cloud'), d: Array.from({ length: side.count }, (_, n) =>
      cell(end + gutter + slot * (Math.floor(n / rows) + 0.5) - bw / 2, bottom - ((n % rows) + 1) * pitch + 1.1, bw, ch, r)).join('') }));
    if (block) columns.push(block);

    const marks = steps.filter((v) => !showMean || Math.abs(y(v) - y(mean)) > 14).map((v) => h('text', { class: 'gradue', x: 0, y: y(v) + 4 }, axis(v)));
    const average = showMean && h('g', { class: 'moyenne' }, h('line', { x1: x0, x2: end, y1: y(mean), y2: y(mean) }), h('text', { x: 0, y: y(mean) + 4 }, axis(mean)));

    const best = Math.max(...data.map((b) => b.total)), top1 = data.findIndex((b) => b.total === best), text = show(best), tw = text.length * 7 + 16;
    const px = Math.max(x0, Math.min(end - tw, mid(top1) - tw / 2));
    const peak = best > 0 && data.length > 1 && h('g', { class: 'sommet' }, h('rect', { x: px, y: y(best) - 30, width: tw, height: 22, rx: 6 }), h('text', { x: px + tw / 2, y: y(best) - 15, 'text-anchor': 'middle' }, text));

    const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor((end - x0) / 84))));
    const crowded = side.columns && slot * side.columns < 80;
    const tick = (b) => b.tick ?? tickLabel(b, data, daily.length);
    const ticks = data.map((b, i) => (data.length - 1 - i) % every || (crowded && mid(i) > end - 40) ? null : h('text', { class: 'gradue', x: Math.min(end - 3.3 * tick(b).length, mid(i)), y: H - 6, 'text-anchor': 'middle' }, tick(b)));
    const wide = slot * side.columns, sideLabel = side.columns && h('text', { class: 'gradue', x: Math.min(right - 30, right - wide / 2), y: H - 6, 'text-anchor': 'middle' }, wide > 170 ? undated.label : 'sans date');
    const svg = h('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' }, grid(data.map((_, i) => mid(i) - bw / 2), rows, bottom, pitch, 2.2, bw, r), ghosts && h('g', { class: 'passage' }, ghosts), columns, average, marks, ticks, sideLabel, peak);
    fill(host, svg);
    if (ghosts) {
      const finer = data.length > was.data.length, gone = svg.querySelector('.passage'), bye = (delay, duration) => gone.animate([{ opacity: 1 }, { opacity: 0 }], { delay, duration, fill: 'both' }).finished.then(() => gone.remove(), () => {});
      // Un aller-retour rapide : la copie part de l'état final, jamais d'une animation en cours.
      for (const g of ghosts) g.removeAttribute('style');
      if (finer) { pile(columns.slice(0, data.length), place, was, bottom, true); bye(0, 160); setTimeout(() => { for (const c of columns) for (const a of c.getAnimations()) a.cancel(); }, PASS + 160); }
      else { pile(ghosts, was, place, bottom, false); for (const c of columns.slice(0, data.length)) c.animate([{ opacity: 0 }, { opacity: 1 }], { delay: PASS - 60, duration: 160, fill: 'backwards' }); bye(PASS + 60, 160); }
    }

    let current = -1;
    // Les voisines restent un peu allumées, de moins en moins.
    const near = (on) => { if (current >= 0) for (let k = -3; k <= 3; k++) columns[current + k]?.classList.toggle(['visee', 'pres', 'proche', 'loin'][Math.abs(k)], on); };
    const pick = (i, px, py) => {
      if (i !== current) {
        near(false); current = i; host.dataset.lecture = ''; near(true);
      }
      const box = svg.getBoundingClientRect();
      if (i === data.length) return showTip(px ?? right - wide / 2 + box.left, py ?? box.top + 80, [h('strong', null, show(undated[field])), h('span', { class: 'bulle-date' }, undated.label), h('span', { class: 'bulle-ligne bulle-cumul' }, undated.note)]);
      const b = data[i], parts = Object.entries(b.by).filter(([, v]) => v[field] > 0).sort((a, z) => z[1][field] - a[1][field]);
      const less = parts.length > 7 ? parts.splice(6) : [];
      showTip(px ?? box.left + mid(i), py ?? box.top + 80, [
        h('strong', null, show(b.total)), h('span', { class: 'bulle-date' }, b.label ?? spanLabel(b)),
        ...parts.map(([key, v]) => h('span', { class: 'bulle-ligne' }, h('i', { class: 'trait ' + sourceClass(key) }), labels[key] ?? key, h('b', null, show(v[field])))),
        less.length > 0 && h('span', { class: 'bulle-ligne' }, h('i', { class: 'trait s-tiers' }), `${less.length} autres`, h('b', null, show(less.reduce((n, [, v]) => n + v[field], 0)))),
        extra?.(b),
        data.length > 1 && h('span', { class: 'bulle-ligne bulle-cumul' }, 'Cumul', h('b', null, show(b.cumul))),
      ].filter(Boolean));
    };
    const leave = () => { near(false); current = -1; delete host.dataset.lecture; hideTip(); };
    const at = (e) => { const x = e.clientX - svg.getBoundingClientRect().left; return side.columns && x > end + gutter / 2 ? data.length : Math.max(0, Math.min(data.length - 1, Math.floor((x - x0) / slot))); };
    host.onpointermove = (e) => pick(at(e), e.clientX, e.clientY);
    host.onpointerleave = leave;
    host.onblur = leave;
    const open = (i) => { const b = data[i]; if (b?.from && all.length > 1) { hideTip(); onPick(b.from, b.to); } };
    host.onclick = (e) => open(at(e));
    steer(host, { count: columns.length, current: () => current, pick, leave, open });
  });
}

/** Les mêmes nombres en lignes, au pas choisi. */
export function dayTable(daily, sources) {
  const rows = bins(daily, Infinity, chosen(daily)), active = sources.filter((s) => rows.some((d) => d.by[s.key]?.tokens)), sum = (d, k) => Object.values(d.by).reduce((n, v) => n + v[k], 0);
  return Object.assign(h('div', { class: 'tableau-defile', tabindex: 0, role: 'region', 'aria-label': 'Usage dans le temps' }, h('table', { class: 'tableau' },
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, { jour: 'Jour', semaine: 'Semaine', mois: 'Mois' }[rows.step]), active.map((s) => h('th', { scope: 'col' }, s.label)), h('th', { scope: 'col' }, 'Total'), h('th', { scope: 'col' }, 'Tokens'))),
    h('tbody', null, rows.toReversed().map((d) => h('tr', null, h('th', { scope: 'row' }, d.from === d.to ? f.dayYear(d.from) : spanLabel(d)), active.map((s) => h('td', null, f.cost(d.by[s.key]?.cost ?? 0))), h('td', null, f.cost(sum(d, 'cost'))), h('td', null, f.tokens(sum(d, 'tokens')))))))), { rows });
}

/** Un carreau centré sur son point : la loupe le déplace et le grossit d'un seul attribut. */
const tileAt = (x, y, w, hh, r, props) => h('path', { d: cell(-w / 2, -hh / 2, w, hh, r), transform: `translate(${x} ${y})`, ...props });
/** Quatre crans d'intensité, sur la racine : un jour moyen se voit à côté d'un jour record. */
const LEVELS = [0.3, 0.52, 0.76, 1];
const level = (v, ref) => LEVELS[Math.min(3, Math.floor(Math.sqrt(v / ref) * 4))];
/** Le fournisseur qui a le plus compté ce jour-là donne sa couleur au carreau. */
const lead = (by) => sides(Object.entries(by ?? {}).map(([key, v]) => ({ key, ...v }))).toSorted((x, z) => z.cost - x.cost)[0];

/** La hauteur d'un jour : 13 px, et jusqu'à 30 quand la colonne de gauche a de la place. Mesurée sans le calendrier lui-même, pour ne pas tourner en rond. */
function roomy(host) {
  const side = host.parentElement, before = host.previousElementSibling;
  if (!side || !before || getComputedStyle(side).position !== 'sticky') return 13;
  // Sous le calendrier : le pied, et le bilan de la semaine quand il attend.
  const s = getComputedStyle(side), gap = parseFloat(s.rowGap), below = [...side.children].slice([...side.children].indexOf(host) + 1).filter((x) => x.offsetHeight);
  const free = side.clientHeight - parseFloat(s.paddingBottom) - below.reduce((n, x) => n + x.offsetHeight + gap, gap) - before.offsetTop - before.offsetHeight - 26 - 17;
  return Math.max(13, Math.min(30, Math.floor(free / 7)));
}
let picked = null, greeted = false;
/** Une colonne par semaine, un carreau par jour, à la couleur de l'outil du jour. */
export function dotCalendar(host, { daily, range, onPick }) {
  const head = h('div', { class: 'points-tete' }), plot = h('div', { class: 'points-plan', tabindex: 0, role: 'group', 'aria-label': 'Activité par jour. Flèches pour parcourir, Entrée pour choisir un jour.', 'data-fk': 'points' });
  fill(host, head, plot);
  let weeks = Math.ceil(daily.length / 7), drawnRow = 0;
  // Appelé quand la colonne change de hauteur : le calendrier prend la place libre, ou la rend.
  plot.refit = () => { if (drawnRow && roomy(host) !== drawnRow) plot.again(); };
  const rest = () => fill(head, h('span', null, 'Activité par jour'), h('span', null, f.plural(weeks, 'semaine')));
  const sorted = daily.map((d) => d.cost).filter((c) => c > 0).sort((a, b) => a - b);
  const ref = sorted[Math.floor(sorted.length * 0.95)] || 1;
  onWidth(plot, (W) => {
    const row = roomy(host), offset = (f.parseDay(daily[0].date).getDay() + 6) % 7, last = Math.floor((offset + daily.length - 1) / 7), first = Math.max(0, daily.findIndex((d) => d.cost > 0));
    // Vingt semaines au moins ; au-delà, tout l'historique qui tient. Peu de semaines : des carreaux plus larges.
    const cols = Math.max(1, Math.min(Math.floor(W / 11.5), Math.max(20, last - Math.floor((offset + first) / 7) + 1))), dx = W / cols, w = dx - 2.4, hh = row - 2.4, H = 7 * row + 17;
    drawnRow = row; weeks = Math.min(cols, last - Math.floor((offset + first) / 7) + 1); rest();
    const dots = [], months = [];
    daily.forEach((d, i) => {
      const col = Math.floor((offset + i) / 7) - last + cols - 1, r = (offset + i) % 7;
      if (col < 0) return;
      const x = dx * (col + 0.5), y = row * (r + 0.5), top = d.cost > 0 && lead(d.bySource), inRange = d.date >= range.from && d.date <= range.to;
      dots.push({ d, col, row: r, x, y, el: tileAt(x, y, w, hh, 2.6, { class: 'point ' + (top ? top.cls : 'eteinte') + (inRange ? '' : ' hors'), 'fill-opacity': top ? level(d.cost, ref) : null }) });
      if (d.date.endsWith('-01') && dx * col - (months.at(-1)?.x ?? -99) > 34 && W - dx * col > 26) months.push({ x: dx * col, date: d.date });
    });
    const svg = h('svg', { width: W, height: H, 'aria-hidden': 'true' }, dots.map((p) => p.el), months.map((m) => h('text', { class: 'gradue', x: m.x, y: H - 2 }, f.monthShort(m.date))));
    plot.replaceChildren(svg);
    // Le jour choisi lance une onde dans la grille redessinée.
    const ripple = lens(svg, dots, { reach: 34, push: 1.5, grow: 0.16 }), from = picked && dots.find((p) => p.d.date === picked);
    if (from) ripple(from.x, from.y); else if (!greeted) ripple(0, H);
    greeted = true;
    picked = null;
    let cur = null;
    const pick = (p) => {
      if (!p || p === cur) return;
      cur?.el.classList.remove('choisi'); cur = p; p.el.classList.add('choisi');
      const who = sides(Object.entries(p.d.bySource ?? {}).filter(([k]) => k !== 'claude-cloud').map(([key, v]) => ({ key, ...v }))).filter((s) => s.cost > 0);
      fill(head, h('span', null, f.dayFull(p.d.date)), h('b', null, who.length > 1 && who.slice(0, 4).map((s) => h('i', { class: 'pastille ' + s.cls, title: `${s.name} ${f.cost(s.cost)}` })), f.cost(p.d.cost)));
    };
    const leave = () => { cur?.el.classList.remove('choisi'); cur = null; rest(); };
    plot.onpointermove = (e) => {
      const b = svg.getBoundingClientRect(), col = Math.floor((e.clientX - b.left) / dx), r = Math.max(0, Math.min(6, Math.floor((e.clientY - b.top) / row)));
      pick(dots.find((p) => p.col === col && p.row === r));
    };
    plot.onpointerleave = leave; plot.onblur = leave;
    const choose = () => { if (cur) { picked = cur.d.date; onPick(cur.d.date, cur.d.date); } };
    plot.onclick = choose;
    plot.onkeydown = (e) => {
      const move = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (move) { e.preventDefault(); const i = cur ? dots.indexOf(cur) + move : dots.length - 1; pick(dots[Math.max(0, Math.min(dots.length - 1, i))]); }
      else if (e.key === 'Enter') choose();
      else if (e.key === 'Escape') leave();
    };
  });
}

export function hourDots(host, cells) {
  let waved = false;
  const map = new Map(cells.map(([d, hr, c]) => [d * 24 + hr, c])), max = Math.max(...map.values(), 0) || 1;
  const peak = [...map].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0]);
  onWidth(host, (W) => {
    const x0 = W < 480 ? 30 : 76, cw = (W - x0) / 24, rh = Math.max(18, Math.min(30, cw)), H = rh * 7 + 24, w = cw - 3, hh = rh - 3;
    const name = (d) => (W < 480 ? f.WEEKDAYS[d].slice(0, f.english ? 3 : 2) : f.WEEKDAYS[d]);
    const dots = [];
    for (let d = 0; d < 7; d++) for (let hr = 0; hr < 24; hr++) {
      const c = map.get(d * 24 + hr) ?? 0;
      dots.push(tileAt(x0 + cw * (hr + 0.5), rh * (d + 0.5), w, hh, 4, { class: 'heure' + (c && c === peak[1] ? ' pic' : ''), 'fill-opacity': c ? (c === peak[1] ? 1 : Math.max(0.1, 0.9 * Math.sqrt(c / max)).toFixed(2)) : 0.04 }));
    }
    const svg = h('svg', { width: W, height: H, 'aria-hidden': 'true' },
      f.WEEKDAYS.map((_, d) => h('text', { class: 'gradue', x: 0, y: rh * (d + 0.5) + 4 }, name(d))),
      [0, 6, 12, 18, 23].map((x) => h('text', { class: 'gradue', x: x0 + cw * (x + 0.5), y: H - 4, 'text-anchor': 'middle' }, f.hour(x))), dots);
    host.replaceChildren(svg);
    const ripple = lens(svg, dots.map((el, i) => ({ el, x: x0 + cw * ((i % 24) + 0.5), y: rh * (Math.floor(i / 24) + 0.5) })), { reach: rh * 2.4, push: 3, grow: 0.1 });
    if (!waved) whenSeen(svg, () => { waved = true; ripple(x0 + cw * ((peak[0] % 24) + 0.5), rh * (Math.floor(peak[0] / 24) + 0.5)); });
    let cur = -1;
    const pick = (i, x, y) => {
      if (cur >= 0) dots[cur].classList.remove('choisi');
      cur = i; dots[i].classList.add('choisi');
      const b = dots[i].getBoundingClientRect(), d = Math.floor(i / 24), hr = i % 24;
      showTip(x ?? b.right, y ?? b.top, [h('strong', null, f.cost(map.get(i) ?? 0)), h('span', { class: 'bulle-date' }, `${f.WEEKDAYS[d]}, ${f.hourSpan(hr)}`)]);
    };
    const leave = () => { if (cur >= 0) dots[cur].classList.remove('choisi'); cur = -1; hideTip(); };
    host.onpointermove = (e) => {
      const r = svg.getBoundingClientRect(), hr = Math.floor((e.clientX - r.left - x0) / cw), d = Math.floor((e.clientY - r.top) / rh);
      if (hr < 0 || hr > 23 || d < 0 || d > 6) leave(); else pick(d * 24 + hr, e.clientX, e.clientY);
    };
    host.onpointerleave = leave; host.onblur = leave;
    host.onkeydown = (e) => {
      const m = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -24, ArrowDown: 24 }[e.key];
      if (m) { e.preventDefault(); pick(cur < 0 ? peak[0] : Math.max(0, Math.min(167, cur + m))); } else if (e.key === 'Escape') leave();
    };
  });
  return peak;
}
