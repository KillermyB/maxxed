// La fenêtre de partage : un dessin qui tourne, trois fichiers possibles, fabriqués sur ce Mac.
import { h, fill, $, onWidth, watched } from '../dom.js';
import { currentProfile, prepareAvatar } from '../avatar.js';
import { calm } from '../gestes.js';
import { designs, loopLength, loopTime, scene, START, THEMES } from './dessins.js';
import { ecoute } from './ecoute.js';
import { FABRIQUES, sizeOf, soundWay, videoWay } from './fabrique.js';
import { facts as gather, fileName } from './faits.js';
import { habillage } from './habillage.js';
import { copyText, phrases } from './phrases.js';
import * as api from '../api.js';
import { inApp, inWindows, mac } from '../mac.js';
import { english } from '../format.js';
import { filters, state } from '../state.js';

const KINDS = [['video', 'Vidéo'], ['gif', 'GIF'], ['image', 'Image']], FORMATS = [['large', 'Large'], ['carre', 'Carré'], ['haut', 'Vertical']], FONDS = [['clair', 'Clair'], ['sombre', 'Sombre']], LIEUX = [['partout', 'Partout'], ['promethee', 'Promethee']];
const SAVE = { video: 'Enregistrer la vidéo', gif: 'Enregistrer le GIF', image: 'Enregistrer l’image' }, READY = { video: 'Vidéo prête', gif: 'GIF prêt', image: 'Image prête' };
/** Gardé tant que la page est ouverte : masquer les montants une fois suffit. sound : la vidéo a un son. aloud : l'aperçu le joue, ce qu'il ne fait jamais sans qu'on le demande. */
const memory = { design: 'multiple', kind: 'video', format: 'large', amounts: true, place: false, sound: true, aloud: false };
let turn = -1;
const number = (v) => v.toLocaleString(english ? 'en-US' : 'fr-FR', { maximumFractionDigits: 1 }), weight = (b) => (b < 1e6 ? `${Math.round(b / 1e3)} ko` : `${number(b / 1e6)} Mo`);
const icon = (d) => h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d }));

// L'adresse du dernier fichier vit jusqu'au suivant : l'app Mac peut encore attendre qu'on choisisse où l'enregistrer.
let url = null;
const base64 = (blob) => new Promise((ok, ko) => { const f = new FileReader(); f.onload = () => ok(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = ko; f.readAsDataURL(blob); });
function deliver(blob, name) { if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); h('a', { href: url, download: name }).click(); }

/** Les heures de chaque outil : la page ne les charge que pour une journée. Sans elles, le cadran se dessine d'une seule encre. */
async function hoursOf({ main, semaine, palier }) {
  if (main.bySource.length < 2) return null;
  const { from, to } = main.range, asked = { from, to, ...(palier ? { cloud: 1 } : !semaine && { ...(state.periode === 'tout' && { cloud: 1 }), ...filters() }) };
  try { return await Promise.all(main.bySource.map(async (s) => [s.key, (await api.overview({ ...asked, source: s.key })).heatmap])); } catch { return null; }
}

export async function openShare(data) {
  const d = $('fiche'), close = h('button', { type: 'button', class: 'rond', 'aria-label': 'Fermer', onclick: () => d.close() }, icon('M6 6l12 12M18 6L6 18'));
  if (!(data.main.totals.tokens > 0)) {
    fill(d, h('div', { class: 'fiche-corps' }, close, h('h2', { id: 'fiche-titre' }, 'Rien à partager'), h('p', { class: 'note' }, 'Aucun usage sur cette période. Choisis-en une autre.')));
    return d.showModal();
  }
  const [way, voice, hours] = await Promise.all([videoWay(), soundWay(), data.hours ?? hoursOf(data), prepareAvatar(), ...['500 40px Geist', '600 40px Geist', '700 40px Geist', '500 40px "Geist Mono"', '500 40px "DM Sans"', '400 40px "DM Sans"'].map((x) => document.fonts.load(x))]);
  data = { ...data, hours };
  // Choisis exprès, l'avatar et le prénom sont proposés d'office ; ils se retirent d'un clic.
  turn++;
  const DESSINS = designs(data), profile = currentProfile(), choice = { ...memory, design: [data.design, memory.design].find((id) => DESSINS.some((x) => x.id === id)) ?? DESSINS[0].id, avatar: /^(photo|jeton|carreaux)/.test(profile?.avatar), name: profile?.name || null, light: data.light ?? !window.theme.dark };
  if (!way && choice.kind === 'video') choice.kind = 'gif';
  const options = () => ({ format: choice.format, light: choice.light, amounts: choice.amounts, avatar: choice.avatar, name: choice.name, place: choice.place && choice.kind === 'image', sound: choice.sound && choice.kind === 'video' && voice && way === 'calcul' });
  const design = () => DESSINS.find((x) => x.id === choice.design), moving = () => choice.kind !== 'image', seconds = () => (choice.kind === 'gif' ? loopLength(design()) : design().length);

  // Aperçu : at est l'avancée en secondes, ou null pour l'image finie.
  const canvas = h('canvas', { role: 'img' }), dress = habillage(), stage = h('div', { class: 'partage-scene' }, canvas, dress), g = canvas.getContext('2d');
  const heard = ecoute(); let film, at = calm() ? null : 0, playing = !calm(), frame = 0, last = 0, work = null, made = null, away = false;
  const paint = () => film.paint(g, at === null || !moving() ? film.length : choice.kind === 'gif' ? loopTime(design(), at) : START + at, canvas.width / film.w);
  /** Reprend le son là où en est l'image, ou le coupe. */
  const listen = () => { if (frame && !away && choice.aloud && options().sound) heard.start(key(), design(), film.F, choice.format, () => at ?? 0); else heard.stop(); };
  const tick = (now) => {
    frame = requestAnimationFrame(tick); const step = Math.min(0.1, (now - last) / 1000); last = now;
    if (away !== !watched()) { away = !away; listen(); } if (away) return;
    at = heard.now() ?? (at ?? 0) + step; const again = at >= seconds(); at %= seconds(); if (again) listen(); paint();
  };
  const run = () => {
    const go = playing && moving() && !work && d.open;
    if (go && !frame) { last = performance.now(); frame = requestAnimationFrame(tick); } else if (!go) { cancelAnimationFrame(frame); frame = 0; }
    listen(); speaker.hidden = !options().sound; speaker.setAttribute('aria-pressed', choice.aloud); speaker.setAttribute('aria-label', choice.aloud ? 'Couper le son de l’aperçu' : 'Écouter l’aperçu'); speaker.replaceChildren(icon(`M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z${choice.aloud ? 'M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11' : 'M16 9.5l5 5M21 9.5l-5 5'}`));
    play.hidden = !moving(); play.setAttribute('aria-label', playing ? 'Mettre l’aperçu en pause' : 'Lire l’aperçu'); play.replaceChildren(icon(playing ? 'M9 6v12M15 6v12' : 'M8 5.5l10 6.5-10 6.5z'));
  };
  const play = h('button', { type: 'button', class: 'rond partage-lire', onclick: () => { playing = !playing; run(); } });
  // L'écouter relance la carte depuis le début : le son raconte la même montée que l'image.
  const speaker = h('button', { type: 'button', class: 'rond partage-lire', onclick: () => { choice.aloud = memory.aloud = !choice.aloud; if (choice.aloud) { heard.wake(); playing = true; at = 0; } run(); } });
  const fit = () => {
    const k = Math.min(stage.clientWidth / film.w, stage.clientHeight / film.h), px = Math.min(1, k * devicePixelRatio);
    if (!(k > 0)) return;
    canvas.style.width = `${film.w * k}px`; canvas.style.height = `${film.h * k}px`; Object.assign(dress.style, { width: canvas.style.width, height: canvas.style.height, fontSize: `${(film.h * k) / 100}px` }); canvas.width = Math.round(film.w * px); canvas.height = Math.round(film.h * px); paint();
  };

  const facts = h('p', { class: 'partage-fichier' }), pitch = h('p', { class: 'note' }), note = h('p', { class: 'note avis' }), msg = h('p', { class: 'message', role: 'status' });
  const save = h('button', { type: 'button', class: 'pilule pleine', onclick: () => make() }), copy = h('button', { type: 'button', class: 'pilule', onclick: () => copyImage() }, 'Copier');
  const fillBar = h('i'), percent = h('span'), bar = h('div', { class: 'partage-avancee', role: 'progressbar', 'aria-label': 'Fabrication', 'aria-valuemin': 0, 'aria-valuemax': 100 }, fillBar, percent), stop = h('button', { type: 'button', class: 'pilule', onclick: () => work?.abort() }, 'Annuler');
  const key = () => JSON.stringify([choice.design, choice.kind, options()]);
  const describe = () => {
    const [w, hh] = sizeOf(choice.kind, options()), known = made?.key === key() ? weight(made.blob.size) : null;
    facts.replaceChildren(...[{ video: 'MP4', gif: 'GIF', image: 'PNG' }[choice.kind], `${w} × ${hh}`, moving() && `${number(seconds())} s`, choice.kind === 'video' ? (options().sound ? 'avec son' : 'sans son') : choice.kind === 'gif' && 'en boucle', known].filter(Boolean).map((x) => h('span', null, x)));
    save.textContent = SAVE[choice.kind]; copy.hidden = choice.kind !== 'image'; pitch.textContent = design().pitch;
    note.textContent = !way ? 'La vidéo demande macOS 13.3 ou plus récent. Le GIF et l’image marchent ici.' : way === 'direct' && choice.kind === 'video' ? `Ce Mac enregistre la vidéo en la jouant : compte ${number(seconds())} s, fenêtre ouverte.` : choice.kind === 'video' && !voice ? 'Le son demande macOS 26 ou plus récent : ici, la vidéo part sans lui.' : '';
    canvas.setAttribute('aria-label', `Aperçu, ${design().name} : ${design().says?.(film.F) ?? `${film.F.hero} ${film.F.unit}`}`);
  };
  const radios = (legend, name, list, value, apply, off, cls = null) => h('fieldset', null, h('legend', { class: cls }, legend), h('div', { class: 'segment' }, list.map(([k, label]) => h('label', null, h('input', { type: 'radio', name, value: k, checked: k === value, disabled: k === off, onchange: () => apply(k) }), h('span', null, label)))));
  // Une carte Promethee, ou postée là-bas, est toujours de nuit : le choix du fond ne s'y montre pas.
  const fond = radios('Fond', 'partage-fond', FONDS, choice.light ? 'clair' : 'sombre', (k) => pick({ light: k === 'clair' }, { all: true }));
  // Promethee n'habille que les images : pour elles, on dit où on poste, et la carte lui laisse la place. Un film se sert toujours de toute sa surface.
  const lieu = radios('Où je poste', 'partage-lieu', LIEUX, choice.place ? 'promethee' : 'partout', (k) => pick({ place: k === 'promethee' }, { all: true })), hint = h('p', { class: 'note' }, 'Promethee ajoute lui-même le bandeau, le pseudo et le rapport.'); lieu.append(hint);
  // La phrase suit le dessin et les réglages, tant que la personne ne l'a pas réécrite.
  const words = h('textarea', { class: 'champ zone partage-phrase', id: 'partage-phrase', rows: 5, spellcheck: 'false', oninput: () => { said.own = true; } }), said = { list: [], at: 0, own: false };
  const another = h('button', { type: 'button', class: 'pilule', onclick: () => { said.own = false; said.at = (said.at + 1) % said.list.length; words.value = said.list[said.at]; if (!calm()) words.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' }); } }, 'Une autre');
  const speak = (id) => {
    if (said.id === id) return;
    said.id = id; said.list = phrases(gather(data, { amounts: choice.amounts }), { design: choice.design, focus: data.focus, days: data.main.range.days }); another.hidden = said.list.length < 2;
    // Chaque ouverture commence par une autre phrase du même dessin.
    if (!said.own) { said.at = turn % (said.list.mine || 1); words.value = said.list[said.at] ?? ''; }
  };
  // Un thème à la fois, quatre ou cinq vignettes, sur une ligne. Changer de thème montre tout de suite un de ses dessins, le dernier choisi s'il y en a un.
  const themes = THEMES.filter(([k]) => DESSINS.some((x) => x.theme === k)), kept = {};
  const cards = DESSINS.map((x) => {
    const thumb = h('canvas', { width: 400, height: 225, 'aria-hidden': 'true' });
    return { x, thumb, label: h('label', null, h('input', { type: 'radio', name: 'partage-dessin', value: x.id, checked: x.id === choice.design, autofocus: x.id === choice.design, onchange: () => pick({ design: x.id }) }), thumb, h('span', null, x.name)) };
  });
  const rail = h('fieldset', { class: 'partage-dessins' }, h('legend', { class: 'cache-visuel' }, 'Dessin'), cards.map((c) => c.label));
  const shelf = () => {
    const { theme } = design(); rail.style.setProperty('--vignettes', Math.max(4, DESSINS.filter((x) => x.theme === theme).length));
    for (const c of cards) {
      const { x, thumb, label } = c;
      label.hidden = x.theme !== theme; label.firstChild.checked = x.id === choice.design;
      c.film = null; if (label.hidden) continue;
      const show = () => { if (c.film === own) own.paint(thumb.getContext('2d'), x.length, thumb.width / 1280); }, own = c.film = scene(x, data, { ...options(), format: 'large', later: () => show() }); show();
    }
  };
  const turnTo = (theme) => pick({ design: kept[theme] ?? DESSINS.find((x) => x.theme === theme).id }, { all: true });
  const refresh = ({ all = false } = {}) => {
    const own = film = scene(design(), data, { ...options(), later: () => { if (film === own && !frame && d.open) paint(); } }); msg.textContent = '';
    const { place } = options(); kept[design().theme] = choice.design; lieu.hidden = moving(); son.hidden = choice.kind !== 'video' || !voice || way !== 'calcul'; fond.hidden = !!design().palette || place; dress.hidden = hint.hidden = !place; if (all) shelf();
    describe(); fit(); run(); speak(choice.design + choice.amounts);
  };
  const pick = (patch, o) => { Object.assign(choice, patch); for (const k in patch) if (k in memory) memory[k] = patch[k]; if (patch.design || patch.kind) at = playing ? 0 : null; refresh(o); };

  const working = (on) => { for (const x of d.querySelectorAll('fieldset')) x.disabled = on; play.disabled = speaker.disabled = on; actions.toggleAttribute('data-fabrique', on); run(); };
  const progress = (p) => {
    const n = Math.floor(p * 100); if (bar.ariaValueNow === String(n)) return;
    bar.ariaValueNow = String(n); percent.textContent = `Fabrication ${n} %`; fillBar.style.transform = `scaleX(${p})`;
    if (moving() && !calm()) { at = p * seconds() * 0.999; paint(); }
  };
  async function make() {
    if (work) return;
    const id = key(), kind = choice.kind;
    if (made?.key !== id) {
      work = new AbortController(); msg.textContent = ''; progress(0); working(true); stop.focus({ preventScroll: true });
      try { made = { key: id, ...(await FABRIQUES[kind](design(), data, options(), { onProgress: progress, signal: work.signal })) }; }
      catch (e) { if (!work.signal.aborted) msg.textContent = `La fabrication a échoué. ${kind === 'video' ? 'Essaie le GIF.' : 'Essaie un autre format.'}`; made = null; }
      work = null; working(false); if (!d.open) return; save.focus({ preventScroll: true });
      if (!made) return;
    }
    describe(); deliver(made.blob, `${fileName(design().id, made.F, options().place)}.${made.ext}`);
    msg.textContent = made.mute ? `Vidéo prête, ${weight(made.blob.size)}, mais sans son : cette machine n’a pas réussi à l’écrire.` : `${READY[kind]}, ${weight(made.blob.size)}. Il ne reste qu’à copier la phrase.`;
    words.closest('fieldset').scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); // sur un petit écran, elle est sous le bouton
  }
  async function copyImage() {
    // Safari veut la promesse dans le geste, pas l'image après coup.
    const image = FABRIQUES.image(design(), data, options()).then((r) => r.blob);
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]); msg.textContent = 'Image copiée.'; }
    catch {
      // Un Mac très occupé peut la refuser : l'app la pose alors elle-même.
      try { if (!inApp || inWindows) throw new Error(); await mac('image', { png: await base64(await image) }); msg.textContent = 'Image copiée.'; }
      catch { msg.textContent = 'La copie est refusée ici, enregistre plutôt l’image.'; }
    }
  }

  const check = (label, on, apply) => h('label', { class: 'choix' }, h('input', { type: 'checkbox', checked: on, onchange: (e) => pick(apply(e.target.checked), { all: true }) }), h('span', null, label));
  const son = check('Le son', choice.sound, (sound) => ({ sound }));
  const actions = h('div', { class: 'actions' }, save, copy, bar, stop);
  fill(d, h('div', { class: 'fiche-corps partage' }, close, h('h2', { id: 'fiche-titre' }, 'Partager'), h('p', { class: 'note' }, 'Tes projets y sont toujours anonymes. Tout se fabrique sur ce Mac.'),
    h('div', { class: 'partage-corps' },
      h('div', { class: 'partage-vue' }, stage, h('div', { class: 'partage-legende' }, facts, h('div', { class: 'partage-boutons' }, speaker, play)),
        h('div', { class: 'partage-themes' }, themes.length > 1 && radios('Thème', 'partage-theme', themes, design().theme, turnTo, null, 'cache-visuel'), pitch),
        rail),
      h('div', { class: 'partage-reglages' },
        radios('Fichier', 'partage-fichier', KINDS, choice.kind, (kind) => pick({ kind }, { all: choice.place }), way ? null : 'video'),
        radios('Format', 'partage-format', FORMATS, choice.format, (format) => pick({ format })),
        lieu, fond,
        h('fieldset', null, h('legend', null, 'Afficher'), h('div', { class: 'choix-liste' }, check('Montants', choice.amounts, (amounts) => ({ amounts })), check('Avatar', choice.avatar, (avatar) => ({ avatar })), profile?.name && check('Prénom', true, (on) => ({ name: on ? profile.name : null })), son)),
        h('fieldset', { class: 'partage-mots' }, h('legend', null, h('label', { for: 'partage-phrase' }, 'La phrase qui va avec')), words, h('div', { class: 'actions' }, h('button', { type: 'button', class: 'pilule', onclick: async () => { msg.textContent = await copyText(words.value, words); } }, 'Copier la phrase'), another)),
        note, h('div', { class: 'partage-fin' }, actions, msg)))));
  d.classList.add('large-fiche', 'fiche-partage');
  // Une page cachée ne dessine plus : elle ne parle plus non plus.
  const seen = () => { if (document.hidden) heard.stop(); else listen(); }; document.addEventListener('visibilitychange', seen);
  d.addEventListener('close', () => {
    work?.abort(); run(); document.removeEventListener('visibilitychange', seen);
    // La fiche garde sa largeur pendant qu'elle s'efface, sauf si une autre s'ouvre entre-temps.
    Promise.allSettled(d.getAnimations().map((a) => a.finished)).then(() => { if (!d.open || !d.querySelector('.partage')) d.classList.remove('large-fiche', 'fiche-partage'); });
  }, { once: true });
  d.showModal(); d.scrollTop = 0; // le dessin choisi prend le clavier, l'aperçu reste en haut
  refresh({ all: true }); onWidth(stage, fit);
}
