import { h, fill, $, watched } from './dom.js';
import * as f from './format.js';
import * as api from './api.js';
import { cells } from './charts.js';
import { balance, learn, providerClass, providerName, sides, sourceClass } from './sources.js';
import { attachPresses, climb, enter, forget, grow, letters } from './gestes.js';
import { liveGain, takeGain, gainText, playGain } from './gain.js';

const native = window.webkit?.messageHandlers?.widget;
if (native) { document.documentElement.dataset.natif = ''; window.regarde = false; }
const say = (action) => { if (native) native.postMessage(action); else if (action === 'ouvrir') location.href = '/'; else if (action === 'analyse') location.href = '/?vue=analyse'; else if (action === 'partager') location.href = '/#partager'; };
const DAYS = f.english ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
let note = null, scanning = false, rise = null;

function drawState(s) {
  scanning = !!s.scanning; $('relancer').disabled = scanning;
  $('etat').dataset.etat = s.error ? 'erreur' : scanning ? 'analyse' : 'ajour';
  if (note && Date.now() > note.until) note = null;
  $('etat').textContent = scanning ? 'Lecture des journaux' : note?.text ?? (s.error ? 'Dernière analyse incomplète' : s.lastScan ? `À jour, ${f.clock(s.lastScan)}` : 'Pas encore analysé');
}

function drawWeek(daily) {
  const W = 280, H = 84, base = H - 20, rows = 10, pitch = base / rows, slot = W / 7, bw = 28, max = Math.max(...daily.map((d) => d.cost));
  const head = h('div', { class: 'semaine-tete' }), host = $('semaine');
  const rest = () => { delete host.dataset.lecture; fill(head, h('span', null, '7 jours, sur ce Mac'), h('span', null, f.cost(daily.reduce((n, d) => n + d.cost, 0)))); };
  const lit = daily.map((d) => cells(d.bySource, 'cost', max / rows || 1)), blocks = [];
  const columns = daily.map((d, i) => {
    const x = slot * i + (slot - bw) / 2;
    blocks[i] = Array.from({ length: rows }, (_, n) => h('rect', { class: 'eteinte', x, y: base - (n + 1) * pitch + 1, width: bw, height: pitch - 2, rx: 2 }));
    const g = h('g', { class: 'colonne' }, h('rect', { class: 'prise', x: slot * i, y: 0, width: slot, height: H }),
      blocks[i],
      h('text', { class: i === 6 ? 'ici' : null, x: x + bw / 2, y: H - 3, 'text-anchor': 'middle' }, DAYS[(f.parseDay(d.date).getDay() + 6) % 7]));
    g.addEventListener('pointerenter', () => { host.dataset.lecture = ''; columns.forEach((c) => c.classList.toggle('visee', c === g)); fill(head, h('span', null, f.dayShort(d.date)), h('b', null, f.cost(d.cost))); });
    return g;
  });
  const goal = lit.map((c) => c.at(-1)?.[2] ?? 0), from = rise?.levels() ?? goal.map(() => 0);
  rise?.stop();
  rise = climb({ from, to: goal, stagger: 160, paint: (i, level) => blocks[i].forEach((b, n) => b.setAttribute('class', n < level && lit[i].length ? sourceClassAt(lit[i], Math.min(n, goal[i] - 1)) : 'eteinte')) });
  rest(); host.onpointerleave = rest;
  fill(host, head, h('svg', { width: W, height: H, role: 'img', 'aria-label': `Sept derniers jours sur ce Mac : ${daily.map((d) => `${f.dayShort(d.date)} ${f.cost(d.cost)}`).join(', ')}` }, columns));
}
const sourceClassAt = (lit, n) => { const hit = lit.find(([, from, to]) => n >= from && n < to); return hit ? sourceClass(hit[0]) : 'eteinte'; };

async function draw() {
  api.clearCache();
  const today = f.iso(new Date()), start = today.slice(0, 8) + '01';
  const [settings, limits, agents, day, week, month, focus] = await Promise.all([api.settings(), api.limits().catch(() => []), api.agents().catch(() => []), api.overview({ from: today, to: today }), api.overview({ from: f.addDays(today, -6), to: today, cloud: 0 }), api.overview({ from: start, to: today }), api.focus({ from: today, to: today }).catch(() => null)]);
  f.setCurrency(settings); learn(agents);
  // Les fournisseurs du mois, même à zéro aujourd'hui : la ligne ne change pas de place dans la journée.
  const now = Object.fromEntries(sides(day.bySource).map((s) => [s.id, s.cost])), who = sides(month.bySource).map((s) => ({ ...s, cost: now[s.id] ?? 0 })), sum = who.reduce((n, s) => n + s.cost, 0);
  const [before, value, after] = f.parts(f.cost(day.totals.cost));
  fill($('jour'), h('span', null, before && h('small', null, before), letters('jour', value), after && h('small', null, after)));
  const bar = $('parts').querySelector('.parts-barre') ?? h('div', { class: 'parts-barre', 'aria-hidden': 'true' });
  fill(bar, who.filter((s) => s.cost > 0).map((s, i) => grow(h('i', { class: s.cls, vars: { 'flex-grow': s.cost } }), s.id, s.cost / sum, i)));
  fill($('parts'), who.length > 0 && bar, h('p', null, who.length ? who.map((s) => h('span', null, h('i', { class: 'pastille ' + s.cls }), `${s.name} `, h('b', null, f.cost(s.cost)))) : 'Rien de compté ce mois-ci'));
  drawWeek(week.daily);
  const { ratio, paying } = balance(month.subscriptions);
  const row = (k, v) => h('div', null, h('dt', null, k), h('dd', null, v)), quotas = limits.filter((l) => l.minutes === 10080 && !l.model && !(l.resetsAt && l.resetsAt <= Date.now())).sort((a, b) => b.provider.localeCompare(a.provider)), top = day.byProject[0];
  fill($('lignes'), row(month.bySource.some((s) => s.key === 'claude-cloud') ? 'Ce mois, cloud compris' : 'Ce mois', f.cost(month.totals.cost)), ratio != null && row(paying.length > 1 ? 'Tes abonnements' : 'Ton abonnement', `${f.times(ratio)} ${paying.length > 1 ? 'leur' : 'son'} prix`), quotas.length > 0 && row('Quotas de la semaine', quotas.map((l) => [h('i', { class: 'pastille ' + providerClass(l.provider) }), h('span', { class: 'cache-visuel' }, providerName(l.provider) + ' '), f.pct(l.used / 100), ' '])), focus?.linked && focus.totals.seconds > 0 && row('Focus', [f.duration(focus.totals.seconds * 1000), focus.totals.perHour != null && `, ${f.axisCost(focus.totals.perHour)}/h`]), top && row('Surtout sur', f.project(top.label) || 'Sans projet'));
  native?.postMessage({ hauteur: Math.ceil($('widget').getBoundingClientRect().height) });
}

let timer;
async function refresh(asked) {
  clearTimeout(timer);
  try {
    if (asked) await api.rescan();
    let s = await api.status(); drawState(s);
    // À l'ouverture, les chiffres déjà connus s'affichent sans attendre la fin de la lecture.
    if (!asked) await draw();
    while (s.scanning) { await new Promise((r) => setTimeout(r, 500)); s = await api.status(); if (s.scanning) drawState(s); else await draw(); }
    const g = asked ? await takeGain(api.total) : null;
    if (g) { note = { text: gainText(g), until: Date.now() + 5000 }; playGain($('jour').firstElementChild, g); native?.postMessage('chiffres'); timer = setTimeout(() => drawState(s), 5100); }
    drawState(s);
  } catch (e) { $('etat').dataset.etat = 'erreur'; $('etat').textContent = e.message; $('relancer').disabled = false; }
}

// Widget à l'écran : les chiffres suivent les journaux.
let drawn = null;
setInterval(async () => {
  if (!watched() || scanning) return;
  try {
    const s = await api.status(), before = drawn; drawn = s.version;
    if (before && before !== drawn) {
      await draw();
      const g = await liveGain(api.total);
      if (g) { note = { text: gainText(g), until: Date.now() + 5000 }; playGain($('jour').firstElementChild, g); native?.postMessage('chiffres'); }
    }
    drawState(s);
  } catch { /* le service redémarre : on réessaie au tour suivant */ }
}, 4000);

// Appelé par l'app Mac à chaque ouverture.
window.ouvre = () => { window.regarde = true; window.theme.reread(); rise?.stop(); rise = null; forget(); if (!scanning) refresh(false); enter($('widget'), [...$('widget').children]); };
$('relancer').addEventListener('click', () => refresh(true));
for (const id of ['ouvrir', 'analyse', 'partager', 'quitter']) $(id).addEventListener('click', () => say(id));
if (!native) $('quitter').remove();
attachPresses();
refresh(false);
