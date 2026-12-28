// La fenêtre du bilan : la même image que celle qu'on partage, jouée une fois. Le détail de chaque jour vient au survol.
import { h, fill, $, onWidth, watched } from '../dom.js';
import * as f from '../format.js';
import * as api from '../api.js';
import { currentProfile, prepareAvatar } from '../avatar.js';
import { calm } from '../gestes.js';
import { linked } from '../liaison.js';
import { openShare } from '../partage.js';
import { sides } from '../sources.js';
import { set } from '../state.js';
import { DESSINS, scene } from './dessins.js';
import { dayCost, ofWeek, rank } from './semaine.js';

/** « −13 % par rapport à la semaine d’avant », si elle a compté. */
function versus({ totals, previous }) {
  if (!(previous?.cost > 0)) return '';
  const r = totals.cost / previous.cost - 1;
  return Math.abs(r) < 0.005 ? 'Comme la semaine d’avant' : `${r > 0 ? '+' : '−'}${f.pct(Math.abs(r))} par rapport à la semaine d’avant`;
}

const icon = (d) => h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d }));
/** Le film avance de step secondes. back, de 1 à 0 : pour le revoir, l'image se défait d'abord en une demi-seconde, comme dans le GIF. Les derniers instants ralentissent : il se pose, il ne se fige pas. */
export function pace({ length, ready }, { at, back }, step) {
  if (back > 0) { const k = Math.max(0, back - step / 0.5); return { at: ready * k * k * (3 - 2 * k), back: k }; }
  return { at: Math.min(length, at + step * Math.min(1, 0.1 + (length - at) / 0.5)), back: 0 };
}

/** may : redemandé juste avant d'ouvrir, quand la fenêtre vient seule. */
export async function showWeek(main, ctx, may) {
  const { from, to } = main.range;
  const [focus] = await Promise.all([linked(ctx.promethee) ? api.focus({ from, to }).catch(() => null) : null, prepareAvatar(), ...['500 40px Geist', '600 40px Geist', '500 40px "Geist Mono"'].map((x) => document.fonts.load(x))]);
  const d = $('fiche');
  if (d.open || (may && !may())) return false;
  const id = ofWeek(from, ctx.status?.firstEvent), design = DESSINS.find((x) => x.id === id);
  const data = { main, base: main, focus, semaine: true }, profile = currentProfile(), labels = Object.fromEntries(main.bySource.map((s) => [s.key, s.label]));
  const look = { light: false, avatar: /^(photo|jeton|carreaux)/.test(profile?.avatar), name: profile?.name || null };
  const canvas = h('canvas', { role: 'img' }), stage = h('div', { class: 'hebdo-scene' }, canvas), place = h('div', { class: 'hebdo-place' }, stage), g = canvas.getContext('2d'), usual = versus(main), detail = h('p', { class: 'hebdo-detail' }, usual);
  const still = calm(), end = design.length, gone = new AbortController(), { signal } = gone;
  let film, format, lines = [], at = still ? end : 0, back = 0, playing = !still, last = 0, frame = 0, later = 0, dense = 0, wide = 0;
  const paint = () => film.paint(g, at, canvas.width / film.w);
  const tick = (now) => {
    // Une image en retard ralentit le film, elle ne le fait pas sauter ; personne devant l'écran, il attend.
    const step = last && watched() ? Math.min(0.05, (now - last) / 1000) : 0; last = now; frame = 0;
    ({ at, back } = calm() ? { at: end, back: 0 } : pace(design, { at, back }, step));
    if (step || at === end) paint();
    if (back > 0 || at < end) frame = requestAnimationFrame(tick); else run(false);
  };
  const run = (on) => { playing = on; last = 0; cancelAnimationFrame(frame); frame = on ? requestAnimationFrame(tick) : 0; button(); };
  const toggle = () => { if (still) return; if (!playing && at >= end) back = 1; run(!playing); };
  const lire = h('button', { type: 'button', class: 'rond partage-lire', hidden: still, onclick: toggle });
  const button = () => { lire.setAttribute('aria-label', playing ? 'Mettre le film en pause' : at < end ? 'Reprendre le film' : 'Revoir le film'); lire.replaceChildren(icon(playing ? 'M9 6v12M15 6v12' : 'M8 5.5l10 6.5-10 6.5z')); };
  canvas.addEventListener('click', toggle);

  // Entre deux jours, la souris passe par un vide : la ligne ne revient au repos que si elle y reste.
  const tell = (...text) => { clearTimeout(later); detail.replaceChildren(...text); }, rest = () => { clearTimeout(later); later = setTimeout(tell, 160, usual); };
  const at100 = (b) => ({ left: `${(b.x / film.w) * 100}%`, top: `${(b.y / film.h) * 100}%`, width: `${(b.w / film.w) * 100}%`, height: `${(b.h / film.h) * 100}%` });
  const zones = () => {
    const { F } = film, W = F.week, R = rank(F);
    /** Ce que dit chaque endroit : [valeur, précisions, jour à ouvrir]. */
    const about = (what) => {
      if (what === 'rang') return R.days ? null : [`Rang ${R.glyph}${R.plus ? '+' : ''}`, [R.to === null ? `au moins ${R.from} fois le prix de tes abonnements` : R.from === 0 ? 'moins que le prix de tes abonnements' : `de ${f.fold(R.from)} à ${f.fold(R.to)} fois le prix de tes abonnements`]];
      if (what === 'cloud') return [`≈\u00a0${f.cost(W.apart)}`, ['Claude cloud', 'estimé, sans jour précis']];
      const day = W.days[what], who = sides(Object.entries(day.by).map(([key, v]) => ({ key, label: labels[key] ?? key, cost: v.cost })));
      return [day.cost > 0 ? dayCost(day) : 'rien', [`${f.WEEKDAYS[what]} ${f.dayShort(day.date)}`, who.length > 1 ? who.map((s) => `${s.name} ${f.cost(s.cost)}`).join(', ') : who[0]?.name].filter(Boolean), day.cost > 0 && day.date];
    };
    lines = [[usual]];
    return design.zones(format, F).map(([what, box]) => {
      const said = about(what); if (!said) return null;
      const [value, more, date] = said, line = [h('b', null, value), ` · ${more.join(' · ')}`], show = () => tell(...line);
      lines.push(line);
      return h('button', { type: 'button', 'aria-label': [value, ...more].join(', '), 'data-vide': !date, onpointerenter: show, onpointerleave: rest, onfocus: show, onblur: rest, onclick: () => { if (date) { d.close(); see(date, date); } else toggle(); }, vars: at100(box) });
    }).filter(Boolean);
  };
  const see = (du, au) => set({ vue: 'apercu', periode: 'dates', du, au, source: '', projet: '', modele: '' });
  /** La ligne garde la place du plus long de ses textes : au survol, rien ne bouge dessous. */
  const hold = () => { const now = [...detail.childNodes]; detail.style.minHeight = ''; const most = Math.max(...lines.map((line) => { detail.replaceChildren(...line); return detail.offsetHeight; })); detail.style.minHeight = `${most}px`; detail.replaceChildren(...now); };
  const fit = () => {
    const room = place.clientWidth, next = room < 520 ? 'carre' : 'large', px = devicePixelRatio;
    if (!room) return;
    if (next !== format) { format = next; film = scene(design, data, { ...look, format }); stage.replaceChildren(canvas, ...zones()); canvas.setAttribute('aria-label', said()); wide = 0; }
    if (room !== wide) { wide = room; hold(); }
    if (px !== dense) { dense = px; matchMedia(`(resolution: ${px}dppx)`).addEventListener('change', fit, { signal, once: true }); } // la fenêtre passe sur un autre écran
    // Un point de l'image pour un point de l'écran, bords compris : c'est ce qui la rend nette. 74 : la marge de la fiche et son filet.
    const high = Math.max(200, innerHeight - 74 - (body.offsetHeight - place.offsetHeight)); let w = Math.floor(Math.min(room, (high * film.w) / film.h) * px);
    w -= (Math.round(room * px) - w) % 2; const hh = Math.floor((w * film.h) / film.w);
    if (canvas.width === w && canvas.height === hh && stage.style.width === `${w / px}px`) return;
    stage.style.width = `${w / px}px`; stage.style.height = `${hh / px}px`; canvas.width = w; canvas.height = hh; paint();
  };
  /** L'image dite en mots, pour un lecteur d'écran. */
  const said = () => { const { F } = film, W = F.week; return [rank(F).title, `${F.hero} ${W.guess === 'tout' ? 'estimés au tarif API' : 'au tarif API'}`, W.guess === 'part' && `dont ${f.cost(W.guessed)} estimés`, F.ratio > 0 && `${f.fold(F.ratio)} fois le prix de tes abonnements`, W.best && `meilleur jour : ${f.dayFull(W.best.date)}, ${dayCost(W.best)}`].filter(Boolean).join(', '); };

  const body = h('div', { class: 'fiche-corps hebdo' },
    h('button', { type: 'button', class: 'rond', 'aria-label': 'Fermer', onclick: () => d.close() }, icon('M6 6l12 12M18 6L6 18')),
    h('h2', { id: 'fiche-titre', tabindex: -1, autofocus: true }, 'Le bilan de ta semaine'), place, h('div', { class: 'hebdo-pied' }, detail, lire),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'pilule pleine', onclick: () => { d.close(); openShare({ ...data, design: id, light: false }); } }, 'Partager'),
      h('button', { type: 'button', class: 'pilule', onclick: () => { d.close(); see(from, to); } }, 'Voir le détail')));
  // Le titre prend le focus : une fenêtre venue seule ne doit rien lancer sur un Entrée déjà parti.
  button(); fill(d, body);
  d.addEventListener('close', () => { gone.abort(); clearTimeout(later); cancelAnimationFrame(frame); }, { once: true });
  d.showModal(); fit(); onWidth(place, fit); addEventListener('resize', fit, { signal });
  // La fenêtre d'abord, le film ensuite : les premiers chiffres ne roulent pas dans le flou.
  Promise.allSettled(d.getAnimations().map((a) => a.finished)).then(() => { if (playing && !frame && !signal.aborted) run(true); });
  return true;
}
