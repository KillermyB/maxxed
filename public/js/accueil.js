// Premier lancement en trois étapes : tes agents, tes abonnements, ton × N. Chargé seulement quand il sert.
import { h, fill, hideTip, $ } from './dom.js';
import * as f from './format.js';
import * as api from './api.js';
import { state } from './state.js';
import { cell, restart, wave } from './charts.js';
import { currencyFields, importBox, planFields, sender } from './forms.js';
import { playGain } from './gain.js';
import { calm, climb, enter, leave, letters, roll } from './gestes.js';
import { openShare } from './partage.js';
import { attachAvatar } from './portrait.js';
import { openCloud } from './nuage.js';
import { nameField, openProfile } from './profil.js';
import { SELLERS, balance, present, providerOf, sides, sourceClass } from './sources.js';
import { tile } from './views.js';

const KEY = 'maxxed:accueil';
const kept = () => { try { return Number(localStorage.getItem(KEY)); } catch { return 0; } };
const keep = (n) => { try { n ? localStorage.setItem(KEY, n) : localStorage.removeItem(KEY); } catch { /* stockage indisponible : l'adresse garde l'étape */ } };
const inUrl = () => Number(new URLSearchParams(location.search).get('accueil'));
const step = (n) => (n >= 1 && n <= 3 ? n : 0);
const button = (label, onclick, cls = '', props) => h('button', { type: 'button', class: 'pilule' + cls, onclick, ...props }, label);

/** Égaliseur de la première lecture : une colonne s'allume quand sa part des journaux est lue. */
function reading() {
  const N = 40, R = 12, dx = 18, dy = 12, shape = Array.from({ length: N }, (_, i) => Math.min(R, Math.max(2, Math.round(R * (0.3 + (0.46 * i) / N + 0.2 * Math.sin(i * 1.1) + 0.12 * Math.sin(i * 2.7 + 1))))));
  const stack = (i, from, to) => { let d = ''; for (let n = from; n < to; n++) d += cell(i * dx + 2, (R - n - 1) * dy + 1.5, dx - 4, dy - 3, 2); return d; };
  const lit = shape.map(() => h('path', { class: 'allumee' }));
  const el = h('svg', { class: 'lecture-onde', viewBox: `0 0 ${N * dx} ${R * dy}`, 'aria-hidden': 'true' }, h('path', { class: 'eteinte', d: shape.map((_, i) => stack(i, 0, R)).join('') }), lit);
  let run = null, was = -1;
  return { el, update(p) {
    if (p === was) return;
    was = p; const from = run?.levels() ?? shape.map(() => 0); run?.stop();
    run = climb({ from, to: shape.map((v, i) => Math.round(v * Math.max(0, Math.min(1, p * N - i)))), stagger: 120, paint: (i, level) => lit[i].setAttribute('d', stack(i, 0, Math.min(R, level))) });
  } };
}

const day = (ms) => { const d = f.iso(new Date(ms)), today = f.iso(new Date()); return d === today ? 'aujourd’hui' : d === f.addDays(today, -1) ? 'hier' : `le ${f.dayShort(d)}`; };

/** Ce que l'écran final a le droit de dire. Trop peu d'usage ne donne pas de multiple : il serait faux ou décourageant. */
export function verdict(main, sold = true, all = false) {
  const t = main.totals, b = balance(main.subscriptions), days = b.paying.length ? Math.max(...b.paying.map((s) => s.days)) : main.range.days;
  const span = all || main.range.days > 31 ? 'depuis le début' : days > 1 ? `sur ${days} jours` : 'sur un jour';
  if (!t.tokens) return { kind: 'rien' };
  if (!b.paying.length) return { kind: 'valeur', big: f.cost(t.cost), title: `C’est ce que vaut ton usage ${span}, au tarif API.`, text: sold ? 'Dis ce que tu paies pour voir combien de fois ton abonnement est remboursé.' : 'Avec un abonnement Claude ou ChatGPT, tu verrais ici combien de fois il est remboursé.' };
  if (f.fromUsd(b.covered) < 1 || (days < 3 && b.ratio < 1)) return { kind: 'peu', big: f.cost(t.cost), title: 'Ça commence à peine.', text: `C’est ton usage ${span}, au tarif API. Ton multiple aura un sens dans quelques jours.` };
  const sums = `${f.cost(b.covered)} d’usage au tarif API ${span}, pour ${f.cost(b.paid)} payés.`, plural = b.paying.length > 1;
  return b.ratio >= 1
    ? { kind: 'gagne', big: f.times(b.ratio), title: `${plural ? 'Tes abonnements te rendent' : 'Ton abonnement te rend'} ${f.times(b.ratio).replace(/^×./, '')}\u00a0fois ${plural ? 'leur' : 'son'} prix.`, text: sums, gain: { cost: b.covered - b.paid, by: b.paying.map((s) => [s.provider, (s.apiCost / b.covered) * (b.covered - b.paid)]) } }
    : { kind: 'perdu', big: b.ratio < 0.1 ? f.pct(b.ratio) : f.times(b.ratio), title: `${plural ? 'Tes abonnements ne sont' : 'Ton abonnement n’est'} pas encore ${plural ? 'remboursés' : 'remboursé'}.`, text: `${sums} Il manque ${f.cost(b.paid - b.covered)}.` };
}

/** again : rouvert depuis les réglages, on peut donc le fermer. onDone est appelé une seule fois. */
export function openWelcome({ ctx, host, again, onDone }) {
  const text = h('section', { class: 'accueil-texte' }), scene = h('section', { class: 'accueil-scene' }), marks = h('div', { class: 'etapes', role: 'img' });
  const close = again && h('button', { type: 'button', class: 'rond', 'aria-label': 'Fermer l’accueil', onclick: () => finish() }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M6 6l12 12M18 6L6 18' })));
  const page = h('div', { class: 'accueil' }, h('header', { class: 'accueil-tete' }, document.querySelector('.cadre .mot-maxxed').cloneNode(true), h('span', { class: 'cache-visuel' }, 'Maxxed'), marks, close), text, scene);
  let now = 0, over = false, timer, status = ctx.status, tick = () => {}, primary = null, drop = () => {}, turn = 0, arriving = false;
  const found = () => ctx.agents.filter((a) => a.found);
  const waiting = () => status.scanning && !status.lastScan;

  async function show(n, { push = false, still = false } = {}) {
    const me = ++turn, first = !now;
    now = n; keep(n); hideTip(); restart(); drop(); drop = () => {}; tick = () => {}; primary = null;
    if (push) history.pushState(null, '', `?accueil=${n}`);
    // Seule la dernière étape demandée s'affiche.
    if (!first && !still) { await leave(page); if (over || me !== turn) return; }
    page.dataset.etape = n;
    marks.setAttribute('aria-label', `Étape ${n} sur 3`);
    fill(marks, [1, 2, 3].map((c) => h('i', { class: c <= n ? 'faite' : null }, Array.from({ length: c }, () => h('b')))));
    arriving = !first && !still;
    [agents, plans, result][n - 1]();
    if (!still) scrollTo({ top: 0 });
  }
  const go = (n) => show(n, { push: true });
  const lay = (left, right) => { fill(text, left); fill(scene, right); enter(page, [...text.children, ...scene.children]); if (arriving) { arriving = false; text.querySelector('h1')?.focus({ preventScroll: true }); } };
  const title = (...t) => h('h1', { tabindex: -1 }, t);
  const main = (label, onclick, props) => (primary = button(label, onclick, ' pleine', props));
  const back = () => button('Retour', () => go(now - 1));
  const fault = (e, soft) => { let line = text.querySelector('.accueil-faute'); if (!line) text.append(line = h('p', { class: 'message accueil-faute', role: 'alert' })); if (soft) delete line.dataset.erreur; else line.dataset.erreur = ''; line.textContent = e.message; };

  async function finish() {
    if (over) return;
    if (!ctx.settings.welcomed) { try { ctx.settings = await api.saveSettings({ welcomed: true }); } catch (e) { return fault(e); } }
    over = true; clearTimeout(timer); drop(); hideTip(); restart(); keep(0);
    removeEventListener('popstate', moved); removeEventListener('keydown', typed); removeEventListener('profil', faced);
    onDone();
  }

  /* 1. Tes agents */
  function agents() {
    const none = !found().length && !status.firstEvent && !status.cloud;
    const wavy = reading(), value = h('p', { class: 'lecture-valeur' }), about = h('p'), bar = h('div', { class: 'cache-visuel', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Lecture des journaux' });
    const total = found().reduce((n, a) => n + (a.sessions || 0), 0);
    const get = (a, label) => h('a', { class: 'lien', href: a.url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Obtenir ${a.label}` }, label);
    // Un rang par agent trouvé, ou, s'il n'y en a aucun, pour ceux des grands abonnements. Les autres tiennent en une phrase.
    const shown = none ? ctx.agents.filter((a) => SELLERS.includes(a.provider)) : found(), rest = ctx.agents.filter((a) => !shown.includes(a));
    const row = (a) => h('li', { 'data-trouve': !!a.found }, h('i', { class: 'pastille ' + sourceClass(a.id) }), h('b', null, a.label), h('i', { class: 'conduite' }),
<<<<<<< HEAD
      a.found ? h('span', null, a.sessions > 0 ? f.plural(a.sessions, 'session') : 'trouvé', a.lastUsed && [', ', day(a.lastUsed)]) : get(a, 'pas sur ce Mac ↗'));
=======
      a.found ? h('span', null, a.sessions > 0 ? f.plural(a.sessions, 'session') : 'trouvé', a.lastUsed && [', ', day(a.lastUsed)]) : get(a, 'pas sur ce Mac'));
>>>>>>> a4d9fde5ae50fe607fc4fe06ee6341732ad79698
    // Les projets Claude du cloud ne laissent rien sur le Mac : ils s'ajoutent à la main, dès maintenant ou plus tard.
    const inCloud = h('span'), cloud = h('li', null, h('i', { class: 'pastille ' + sourceClass('claude-cloud') }), h('b', null, 'Projets Claude du cloud'), h('i', { class: 'conduite' }), inCloud);
    const add = (label) => h('button', { type: 'button', class: 'lien', onclick: () => openCloud({ onImported: counted, onSee: none ? () => go(2) : () => {}, seeLabel: 'Continuer' }) }, label);
    const counted = async () => {
      status = ctx.status = await api.status().catch(() => status);
      const { reports } = await api.cloud().catch(() => ({ reports: [] }));
      cloud.toggleAttribute('data-trouve', reports.length > 0);
      fill(inCloud, reports.length > 0 && `${f.plural(reports.length, 'projet')}, `, add(reports.length ? 'en ajouter' : 'les ajouter à la main'));
    };
    fill(inCloud, add('les ajouter à la main')); counted();
    tick = () => {
      const p = status.scanning ? (status.progress ?? 0) : 1;
      wavy.update(none ? 0 : p); bar.setAttribute('aria-valuenow', Math.round(p * 100));
      if (status.error && !status.scanning) { fill(value, '–'); fill(about, h('b', null, 'La lecture s’est arrêtée'), h('span', null, status.error)); }
      else if (none) { fill(value, '0'); fill(about, h('b', null, 'agent trouvé'), h('span', null, 'Maxxed a cherché dans le dossier de chacun.')); }
      else if (status.scanning) { fill(value, f.pct(p).replace('< 1', '0')); fill(about, h('b', null, 'de tes journaux lus'), h('span', null, 'Quelques minutes au plus, la première fois seulement.')); }
      else { fill(value, letters('sessions', total ? f.int(total) : '100\u00a0%')); fill(about, h('b', null, total ? (total > 1 ? 'sessions trouvées' : 'session trouvée') : 'des journaux lus'), h('span', null, status.firstEvent ? `depuis le ${f.dayYear(f.iso(new Date(status.firstEvent)))}` : 'sur ce Mac')); }
    };
    tick();
    const view = tile('large', 'Tes agents', 'Cherchés sur ce Mac', none ? null : `${found().length} sur ${ctx.agents.length}`, h('div', { class: 'lecture' }, value, about), wavy.el, bar, h('ul', { class: 'agents' }, shown.map(row), cloud),
      rest.length > 0 && h('p', { class: 'agents-lus' }, none ? 'Maxxed lit aussi ' : 'Lus aussi, s’ils arrivent sur ce Mac : ', rest.map((a, i) => [i > 0 && (i === rest.length - 1 ? ' et ' : ', '), get(a, a.label)]), '.'));
    if (!none) return lay([title('Combien valent vraiment tes abonnements ?'), h('p', null, 'Maxxed lit les journaux de tes agents de code, les chiffre au tarif API et compare avec ce que tu paies.'), h('p', null, 'Tes journaux ne quittent pas ce Mac.'), h('div', { class: 'actions' }, main('Continuer', () => go(2)))], [view]);
    const extra = h('div', { class: 'accueil-import', hidden: true }, importBox({ onImported: async () => { status = ctx.status = await api.status().catch(() => status); go(2); } }));
    const retry = main('Chercher encore', async () => {
      retry.disabled = true;
      try { await api.rescan(); ctx.agents = await api.agents(); await look(); if (found().length) show(1, { still: true }); else fault(new Error('Toujours rien. Lance une fois ton agent, puis cherche encore.'), true); }
      catch (e) { fault(e); } finally { retry.disabled = false; }
    });
    lay([title('Aucun agent de code sur ce Mac, pour l’instant.'), h('p', null, 'Maxxed lit les journaux que ces agents laissent sur l’ordinateur. Installe l’un d’eux, sers-t’en une fois, puis cherche encore.'),
      h('div', { class: 'actions' }, retry, button('Importer un export', (e) => { extra.hidden = !extra.hidden; e.currentTarget.setAttribute('aria-expanded', String(!extra.hidden)); }, '', { 'aria-expanded': 'false' }), h('button', { type: 'button', class: 'lien', onclick: finish }, 'Continuer sans')), extra], [view]);
  }

  /* 2. Tes abonnements */
  async function plans(all = false) {
    const me = turn;
    // Un export importé suffit à savoir quel fournisseur proposer.
    const known = found().length || !(status.firstEvent || status.cloud) ? [] : await api.overview({ from: f.iso(new Date()), to: f.iso(new Date()) }).then((o) => o.filters.sources.map((s) => s.key), () => []);
    if (over || me !== turn) return;
    const here = present({ agents: ctx.agents, sources: known, settings: ctx.settings }).filter((p) => SELLERS.includes(p)), providers = all ? SELLERS : SELLERS.filter((p) => here.includes(p));
    const msg = h('p', { class: 'message', role: 'status' }), note = h('p', { class: 'nota' });
    const money = currencyFields({ ctx, onLive: (c) => { f.setCurrency(c); for (const u of form.querySelectorAll('.unite')) u.textContent = f.symbol(); } });
    const fields = planFields({ ctx, id: 'accueil', providers }), only = found().filter((a) => providerOf(a.id) === 'autre').map((a) => a.label);
    const form = h('form', { class: 'formulaire', id: 'accueil-abos' }, providers.length ? fields.boxes : h('button', { type: 'button', class: 'lien', onclick: () => plans(true) }, 'J’ai quand même un abonnement'),
      h('div', { class: 'devise' }, h('span', null, 'Montants en'), money.box));
    drop = () => f.setCurrency(ctx.settings);
    sender(form, msg, async () => { ctx.settings = await api.saveSettings({ ...fields.read(), ...money.read() }); f.setCurrency(ctx.settings); go(3); });
    tick = () => { const s = waiting() ? `Lecture des journaux : ${f.pct(status.progress ?? 0)}. Elle avance pendant que tu choisis.` : ''; if (note.textContent !== s) note.textContent = s; };
    tick();
    const free = !providers.length, many = only.length > 1;
    lay([title(free ? 'Pas d’abonnement à choisir.' : 'Tu paies combien chaque mois ?'), h('p', null, free ? `${only.length ? f.list(only) : 'Ton agent'} ${many ? 'passent' : 'passe'} par tes propres clés ou par plusieurs fournisseurs. ${many ? 'Leur' : 'Son'} usage est compté au tarif API.` : 'Choisis tes formules, au prix public. Ça se change à tout moment dans les réglages.'),
      h('div', { class: 'actions' }, main(free ? 'Voir mes chiffres' : 'Voir mon × N', null, { type: 'submit', form: 'accueil-abos' }), back()), msg, note],
    [tile('large', free ? 'Devise' : 'Abonnements', free ? 'Celle de tous les montants' : 'Ce que tu paies chaque mois', free ? null : 'prix publiés en $', form)]);
  }

  /* 3. Ton × N */
  async function result() {
    const me = turn, gone = () => over || me !== turn;
    if (waiting()) {
      const wavy = reading(), big = h('p', { class: 'geant attend', vars: { '--n': 4 } });
      tick = () => { if (!waiting()) { tick = () => {}; return result(); } fill(big, f.pct(status.progress ?? 0).replace('< 1', '0')); wavy.update(status.progress ?? 0); };
      lay([big, title('Encore un instant.'), h('p', null, 'Maxxed finit de lire tes journaux. Ton résultat s’affiche ici dès que c’est prêt.'), h('div', { class: 'actions' }, back())],
        [tile('large', 'Lecture', 'Tout l’historique, une seule fois', null, wavy.el)]);
      return tick();
    }
    if (status.error && !status.lastScan) return lay([title('La lecture s’est arrêtée.'), h('p', null, status.error), h('div', { class: 'actions' }, main('Relancer la lecture', async () => { try { await api.rescan(); await look(); result(); } catch (e) { fault(e); } }), back())], []);
    let data, period = '30j';
    try {
      api.clearCache();
      const today = f.iso(new Date());
      data = await api.overview({ from: f.addDays(today, -29), to: today });
      // Rien ce mois-ci mais un passé : c'est lui qui parle.
      if (!data.totals.tokens && (status.firstEvent || status.cloud)) { period = 'tout'; data = await api.overview({ from: status.firstEvent ? f.iso(new Date(status.firstEvent)) : f.addDays(today, -29), to: today, cloud: 1 }); }
    } catch (e) { return gone() || lay([title('Impossible de lire les chiffres.'), h('p', null, e.message), h('div', { class: 'actions' }, main('Réessayer', () => result()), back())], []); }
    if (gone()) return;
    state.periode = period;
    const sold = present({ agents: ctx.agents, sources: data.filters.sources.map((s) => s.key), settings: ctx.settings }).some((p) => SELLERS.includes(p));
    const v = verdict(data, sold, period === 'tout'), open = main('Ouvrir Maxxed', finish);
    if (v.kind === 'rien') return lay([title('Rien à compter pour l’instant.'), h('p', null, 'Sers-toi de tes agents comme d’habitude. Maxxed suit tout seul, et ton × N apparaîtra dans l’app.'), h('div', { class: 'actions' }, open, back())], [profileTile()]);
    const share = button('Partager', () => openShare({ main: data, base: data }));
    roll(share);
    const plot = h('div', { class: 'onde', tabindex: 0, role: 'group', 'aria-label': `Usage par jour. Flèches pour parcourir. Total ${f.cost(data.totals.cost)}.` });
    const labels = Object.fromEntries(data.filters.sources.map((s) => [s.key, s.label])), who = sides(data.bySource).filter((s) => s.cost > 0);
    const big = h('p', { class: `geant ${v.kind}${v.big.includes(',') ? ' decimale' : ''}`, vars: { '--n': [...v.big].length } }, h('span', null, letters(Symbol('geant'), v.big)));
    lay([big, title(v.title), h('p', null, v.text), h('div', { class: 'actions' }, open, share, v.kind === 'valeur' && sold ? h('button', { type: 'button', class: 'lien', onclick: () => go(2) }, 'Ajouter un abonnement') : back())],
      [tile('large', 'Par jour', 'Au tarif API', period === 'tout' ? 'depuis le début' : '30 derniers jours', h('div', { class: 'cles' }, who.map((s) => h('span', { class: 'cle' }, h('i', { class: 'pastille ' + s.cls }), s.name, h('span', { class: 'mono' }, f.cost(s.cost))))), plot), profileTile()]);
    wave(plot, { daily: data.daily, measure: 'cout', labels, onPick: () => {} });
    if (v.gain && !calm()) { const t = setTimeout(() => playGain(big.firstElementChild, v.gain), 1500); drop = () => { clearTimeout(t); document.querySelector('.gain')?.remove(); }; }
  }
  // Une seule tuile de profil pour toute la visite : son avatar garde sa vie d'un écran à l'autre.
  let face = null, faced = () => {};
  function profileTile() {
    if (!face) {
      face = h('button', { type: 'button', class: 'portrait', 'aria-label': 'Choisir une photo ou un avatar', onclick: () => openProfile(ctx) });
      const draw = attachAvatar(face);
      faced = () => draw(ctx.settings.profile);
      addEventListener('profil', faced); faced();
    }
    return tile('large', 'Toi', 'Facultatif', 'reste sur ce Mac', h('div', { class: 'toi' }, face, nameField({ ctx, id: 'accueil-prenom' }), button('Photo ou avatar', () => openProfile(ctx))));
  }

  /* Suivi de l'analyse, clavier, retour */
  async function look() {
    clearTimeout(timer);
    if (over) return;
    try {
      const was = status, s = await api.status();
      if (over) return;
      status = ctx.status = s;
      if (was.scanning && !s.scanning) { ctx.agents = await api.agents().catch(() => ctx.agents); if (now === 1) show(1, { still: true }); }
      tick();
    } catch { /* le service redémarre : on réessaie au tour suivant */ }
    if (!over) { clearTimeout(timer); timer = setTimeout(look, status.scanning ? 700 : 5000); }
  }
  function moved() {
    const n = step(inUrl());
    if (n) show(n); else if (again) finish(); else history.replaceState(null, '', `?accueil=${now}`);
  }
  function typed(e) {
    if ($('fiche').open || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    if (e.key === 'Escape') { if (now > 1) go(now - 1); else if (again) finish(); }
    else if (e.key === 'Enter' && !e.target.closest('button, a, input, textarea, select, label, [role="group"]') && primary && !primary.disabled) { e.preventDefault(); primary.click(); }
  }
  addEventListener('popstate', moved); addEventListener('keydown', typed);
  const start = step(inUrl()) || (again ? 0 : step(kept())) || 1;
  history[inUrl() || !again ? 'replaceState' : 'pushState'](null, '', `?accueil=${start}`);
  fill(host, page);
  show(start);
  look();
}
