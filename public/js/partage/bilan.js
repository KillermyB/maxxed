// La fenêtre du bilan : la même image que celle qu'on partage, jouée une fois. Le détail de chaque jour vient au survol.
import { h, fill, $, onWidth } from '../dom.js';
import * as f from '../format.js';
import * as api from '../api.js';
import { currentProfile, prepareAvatar } from '../avatar.js';
import { calm } from '../gestes.js';
import { linked } from '../liaison.js';
import { openShare } from '../partage.js';
import { sides } from '../sources.js';
import { set } from '../state.js';
import { scene, START } from './dessins.js';
import semaine, { boxes, dayCost, rank, seal } from './semaine.js';

/** « −13 % par rapport à la semaine d’avant », si elle a compté. */
function versus({ totals, previous }) {
  if (!(previous?.cost > 0)) return '';
  const r = totals.cost / previous.cost - 1;
  return Math.abs(r) < 0.005 ? 'Comme la semaine d’avant' : `${r > 0 ? '+' : '−'}${f.pct(Math.abs(r))} par rapport à la semaine d’avant`;
}

export async function showWeek(main, ctx) {
  const { from, to } = main.range;
  const [focus] = await Promise.all([linked(ctx.promethee) ? api.focus({ from, to }).catch(() => null) : null, prepareAvatar(), ...['500 40px Geist', '600 40px Geist', '500 40px "Geist Mono"'].map((x) => document.fonts.load(x))]);
  const d = $('fiche');
  if (d.open) return false;
  const data = { main, base: main, focus, semaine: true }, profile = currentProfile(), labels = Object.fromEntries(main.bySource.map((s) => [s.key, s.label]));
  const look = { light: false, avatar: /^(photo|jeton|carreaux)/.test(profile?.avatar), name: profile?.name || null };
  const canvas = h('canvas', { role: 'img' }), stage = h('div', { class: 'hebdo-scene' }, canvas), place = h('div', { class: 'hebdo-place' }, stage), g = canvas.getContext('2d'), detail = h('p', { class: 'hebdo-detail', role: 'status' }, versus(main));
  let film, format, at = calm() ? semaine.length : START, last = 0, frame = 0;
  const paint = () => film.paint(g, at, canvas.width / film.w);
  const tick = (now) => { at = Math.min(semaine.length, at + (last ? Math.min(0.1, (now - last) / 1000) : 0)); last = now; paint(); if (at < semaine.length) frame = requestAnimationFrame(tick); };

  const tell = (...text) => detail.replaceChildren(...text), rest = () => tell(versus(main));
  const at100 = (b) => ({ left: `${(b.x / film.w) * 100}%`, top: `${(b.y / film.h) * 100}%`, width: `${(b.w / film.w) * 100}%`, height: `${(b.h / film.h) * 100}%` });
  const zones = () => {
    const W = film.F.week, list = [...W.days, ...(W.apart > 0 ? [null] : [])], B = boxes(format, list.length);
    // Le rang dit au survol ce qu'il mesure.
    const R = rank(film.F), Z = seal(format), why = !R.days && (R.to === null ? `au moins ${R.from} fois le prix de tes abonnements` : R.from === 0 ? 'moins que le prix de tes abonnements' : `de ${f.fold(R.from)} à ${f.fold(R.to)} fois le prix de tes abonnements`);
    const name = `Rang ${R.glyph}${R.plus ? '+' : ''}`, say = () => tell(h('b', null, name), ` · ${why}`);
    const badge = why && h('button', { type: 'button', 'data-vide': true, 'aria-label': `${name}, ${why}`, onpointerenter: say, onpointerleave: rest, onfocus: say, onblur: rest, vars: at100(Z) });
    return [badge, ...list.map((day, i) => {
      const name = day ? `${f.WEEKDAYS[i]} ${f.dayShort(day.date)}` : 'Claude cloud', who = day ? sides(Object.entries(day.by).map(([key, v]) => ({ key, label: labels[key] ?? key, cost: v.cost }))) : [];
      const value = !day ? `≈\u00a0${f.cost(W.apart)}` : day.cost > 0 ? dayCost(day) : 'rien', more = !day ? 'estimé, sans jour précis' : who.length > 1 ? who.map((s) => `${s.name} ${f.cost(s.cost)}`).join(', ') : who[0]?.name;
      const show = () => tell(h('b', null, value), ` · ${[name, more].filter(Boolean).join(' · ')}`), b = B.list[i];
      return h('button', { type: 'button', 'aria-label': [name, value, more].filter(Boolean).join(', '), 'data-vide': !(day?.cost > 0), onpointerenter: show, onpointerleave: rest, onfocus: show, onblur: rest,
        onclick: () => { if (day?.cost > 0) { d.close(); see(day.date, day.date); } }, vars: at100({ ...b, h: b.h + 40 }) });
    })].filter(Boolean);
  };
  const see = (du, au) => set({ vue: 'apercu', periode: 'dates', du, au, source: '', projet: '', modele: '' });
  const fit = () => {
    const room = place.clientWidth, next = room < 520 ? 'carre' : 'large';
    if (next !== format) { format = next; film = scene(semaine, data, { ...look, format }); stage.replaceChildren(canvas, ...zones()); canvas.setAttribute('aria-label', said()); }
    const k = Math.min(room / film.w, Math.max(200, innerHeight - 260) / film.h);
    if (!(k > 0)) return;
    stage.style.width = `${film.w * k}px`; stage.style.height = `${film.h * k}px`; canvas.width = Math.round(film.w * k * devicePixelRatio); canvas.height = Math.round(film.h * k * devicePixelRatio); paint();
  };
  /** L'image dite en mots, pour un lecteur d'écran. */
  const said = () => { const { F } = film, W = F.week; return [rank(F).title, `${F.hero} ${W.guess === 'tout' ? 'estimés au tarif API' : 'au tarif API'}`, W.guess === 'part' && `dont ${f.cost(W.guessed)} estimés`, F.ratio > 0 && `${f.fold(F.ratio)} fois le prix de tes abonnements`, W.best && `meilleur jour : ${f.dayFull(W.best.date)}, ${dayCost(W.best)}`].filter(Boolean).join(', '); };

  fill(d, h('div', { class: 'fiche-corps hebdo' },
    h('button', { type: 'button', class: 'rond', 'aria-label': 'Fermer', onclick: () => d.close() }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))),
    h('h2', { id: 'fiche-titre' }, 'Le bilan de ta semaine'), place, detail,
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'pilule pleine', autofocus: true, onclick: () => { d.close(); openShare({ ...data, design: 'semaine', light: false }); } }, 'Partager'),
      h('button', { type: 'button', class: 'pilule', onclick: () => { d.close(); see(from, to); } }, 'Voir le détail'))));
  d.addEventListener('close', () => cancelAnimationFrame(frame), { once: true });
  d.showModal();
  onWidth(place, fit); fit();
  if (at < semaine.length) frame = requestAnimationFrame(tick);
  return true;
}
