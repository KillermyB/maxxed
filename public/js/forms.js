import { h, fill, link } from './dom.js';
import { changeTheme } from './gestes.js';
import * as f from './format.js';
import * as api from './api.js';
import { mac } from './mac.js';
import { SELLERS, present, providerFull, providerName } from './sources.js';

const number = (s) => { const n = Number(String(s).replace(/[\s\u00a0\u202f'’]/g, '').replace(/,(?=\d{3}\b)/g, f.english ? '' : ',').replace(',', '.')); return String(s).trim() && Number.isFinite(n) && n >= 0 ? n : null; };

/** Le montant et sa devise : « 20 $ », « $ 20 ». */
const withUnit = (input) => { const unit = h('span', { class: 'unite' }, f.symbol()); return f.english ? [unit, ' ', input] : [input, ' ', unit]; };

export function sender(form, msg, run) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = [...form.elements].find((x) => x.type === 'submit');
    btn.disabled = true; msg.textContent = ''; delete msg.dataset.erreur;
    try { await run(); } catch (err) { msg.dataset.erreur = ''; msg.textContent = err.message; } finally { btn.disabled = false; }
  });
}

/** Prix des abonnements : formules publiées, aucun, ou montant libre dans la devise affichée. */
export function planFields({ ctx, id, providers }) {
  const { settings, pricing } = ctx;
  const groups = providers.map((provider) => {
    const name = providerFull(provider), now = settings.subscriptions?.find((s) => s.provider === provider);
    const plans = (pricing?.plans ?? []).filter((p) => p.provider === provider);
    // Le titre du groupe dit déjà le fournisseur : « Pro », pas « Claude Pro ».
    const short = (label) => [providerFull(provider), providerName(provider)].reduce((l, n) => l.replace(n + ' ', ''), label);
    const known = now?.monthlyUsd != null ? plans.find((p) => p.monthlyUsd === now.monthlyUsd && p.label === now.label) : null;
    const current = now?.monthlyUsd == null ? null : known ? known.id : now.monthlyUsd === 0 ? '0' : 'libre';
    const free = h('input', { class: 'champ court', type: 'text', inputmode: 'decimal', 'aria-label': `Montant mensuel pour ${name}`, placeholder: '0', value: current === 'libre' ? f.typed(+f.fromUsd(now.monthlyUsd).toFixed(2)) : '' });
    const freeBox = h('span', { class: 'libre', hidden: current !== 'libre' }, withUnit(free), ' par mois');
    const choice = (value, label, price) => h('label', { class: 'choix' },
      h('input', { type: 'radio', name: `${id}-${provider}`, value, checked: current === value, onchange: () => { freeBox.hidden = value !== 'libre'; if (value === 'libre') free.focus(); } }),
      h('span', null, label, price != null && h('small', null, f.usd(price))));
    const box = h('fieldset', null, h('legend', null, name), h('div', { class: 'choix-liste' },
      plans.map((p) => choice(p.id, short(p.label), p.monthlyUsd)), choice('0', 'Aucun'), choice('libre', 'Autre prix')), freeBox);
    const read = () => {
      const v = box.querySelector('input:checked')?.value;
      if (v === undefined) return null;
      if (v === '0') return { provider, label: 'Aucun', monthlyUsd: 0 };
      if (v === 'libre') {
        const n = number(free.value);
        if (n === null) { free.focus(); throw new Error(`Indique le montant mensuel pour ${name}.`); }
        return { provider, label: name, monthlyUsd: f.toUsd(n) };
      }
      const p = plans.find((x) => x.id === v);
      return { provider, label: p.label, monthlyUsd: p.monthlyUsd };
    };
    return { box, read };
  });
  const others = otherFields({ ctx, id });
  return { boxes: [...groups.map((g) => g.box), others.box], read() {
    const mine = groups.map((g) => g.read()).filter(Boolean), more = others.read();
    if (!mine.length && !more.length && groups.length) throw new Error('Choisis au moins une formule, ou « Aucun ».');
    // Un fournisseur sans choix garde son réglage ; un éventuel second abonnement aussi.
    const old = ctx.settings.subscriptions ?? [];
    return { subscriptions: [...mine, ...old.filter((s) => !mine.some((m) => m.provider === s.provider && old.find((o) => o.provider === s.provider) === s))], others: more };
  } };
}

/** Tout ce que la personne paie d'autre : autant de lignes qu'elle veut, un nom et un prix par mois. */
function otherFields({ ctx, id }) {
  const services = ctx.pricing?.services ?? [], saved = ctx.settings.others ?? [], rows = new Map(), list = h('ul', { class: 'autres-lignes' });
  let count = 0;
  const amount = (usd) => (usd == null ? '' : f.typed(+f.fromUsd(usd).toFixed(2)));
  function add(service, { label = service?.label ?? '', monthlyUsd = null } = {}, focus = false) {
    const key = service?.id ?? `libre-${++count}`, plans = service?.plans ?? [];
    // Un prix publié est gardé tel quel, en dollars : l'arrondi du taux de change ne le déplace pas.
    let exact = monthlyUsd;
    const name = service ? null : h('input', { class: 'champ', type: 'text', maxlength: 40, placeholder: 'Nom de l’abonnement', 'aria-label': 'Nom de l’abonnement', value: label });
    const price = h('input', { class: 'champ court', type: 'text', inputmode: 'decimal', placeholder: '0', 'aria-label': `Prix par mois${service ? ` de ${label}` : ''}`, value: amount(monthlyUsd), oninput: () => { exact = null; sync(); } });
    const picks = plans.map((p) => h('button', { type: 'button', class: 'prix-connu', onclick: () => { exact = p.monthlyUsd; price.value = amount(exact); sync(); } }, /^\d/.test(p.label) ? null : p.label, h('small', null, f.usd(p.monthlyUsd))));
    const sync = () => picks.forEach((b, i) => b.setAttribute('aria-pressed', String(exact === plans[i].monthlyUsd)));
    const row = h('li', null, name ?? h('b', null, label), h('span', { class: 'autres-prix' }, picks, h('span', { class: 'libre' }, withUnit(price), ' par mois')),
      h('button', { type: 'button', class: 'rond', 'aria-label': `Retirer ${label || 'cette ligne'}`, onclick: () => { rows.delete(key); row.remove(); draw(); toggle.focus(); } }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))));
    rows.set(key, { id: service?.id, name, price, label, usd: () => exact ?? (number(price.value) === null ? null : f.toUsd(number(price.value))) });
    list.append(row); sync(); draw();
    if (focus) (name ?? picks[0] ?? price).focus();
  }
  const chips = h('div', { class: 'choix-liste', id: `${id}-autres`, hidden: true });
  const toggle = h('button', { type: 'button', class: 'pilule', 'aria-expanded': 'false', 'aria-controls': chips.id, onclick: () => { chips.hidden = !chips.hidden; draw(); if (!chips.hidden) chips.querySelector('button')?.focus({ preventScroll: true }); } });
  const chip = (label, onclick) => h('button', { type: 'button', class: 'choix-bouton', onclick }, label);
  function draw() {
    toggle.setAttribute('aria-expanded', String(!chips.hidden));
    toggle.textContent = !chips.hidden ? 'Fermer la liste' : rows.size ? 'En ajouter un autre' : 'J’en paie d’autres';
    fill(chips, services.filter((s) => !rows.has(s.id)).map((s) => chip(s.label, () => add(s, {}, true))), chip('Un autre, à nommer', () => add(null, {}, true)));
    list.hidden = !rows.size;
  }
  const box = h('fieldset', { class: 'autres-abos' }, h('legend', null, 'Autres'), list, toggle, chips);
  for (const o of saved) add(services.find((s) => s.id === o.id), o);
  draw();
  return { box, read: () => [...rows.values()].map((r) => {
    const label = r.name ? r.name.value.trim() : r.label, monthlyUsd = r.usd();
    if (!label) { r.name.focus(); throw new Error('Donne un nom à cet abonnement.'); }
    if (monthlyUsd === null) { r.price.focus(); throw new Error(`Indique le prix de ${label}.`); }
    return { id: r.id, label, monthlyUsd };
  }) };
}
export function subscriptionForm({ ctx, onSaved, id }) {
  const msg = h('p', { class: 'message', role: 'status' }), here = present({ agents: ctx.agents, sources: ctx.sources(), settings: ctx.settings }).filter((p) => SELLERS.includes(p));
  const fields = planFields({ ctx, id, providers: here.length ? SELLERS.filter((p) => here.includes(p)) : SELLERS });
  const form = h('form', { class: 'formulaire' }, fields.boxes, h('div', { class: 'actions' }, h('button', { class: 'pilule pleine', type: 'submit' }, 'Enregistrer'), msg));
  sender(form, msg, async () => {
    const saved = await api.saveSettings(fields.read());
    msg.textContent = 'Enregistré';
    onSaved(saved);
  });
  return form;
}

/** onLive : appelé dès qu'une devise est utilisable, pour changer les montants déjà affichés. */
export function currencyFields({ ctx, onLive = () => {} }) {
  const { settings } = ctx;
  const input = h('input', { class: 'champ court', id: 'taux', type: 'text', inputmode: 'decimal', value: settings.displayCurrency === 'USD' ? '' : f.typed(settings.fxRate ?? '') });
  const unit = h('span'), row = h('label', { class: 'taux', for: 'taux' }, '1 $ =', input, unit);
  let cur = settings.displayCurrency ?? 'USD';
  const rate = () => (cur === 'USD' ? 1 : number(input.value));
  const sync = () => { row.hidden = cur === 'USD'; unit.textContent = cur; };
  const live = () => { if (rate()) onLive({ displayCurrency: cur, fxRate: rate() }); };
  input.addEventListener('input', live);
  const pick = h('div', { class: 'segment', role: 'radiogroup', 'aria-label': 'Devise d’affichage' }, ['USD', 'CHF', 'EUR'].map((c) => h('label', null, h('input', { type: 'radio', name: 'devise', value: c, checked: c === cur, onchange: () => { if (c !== cur) input.value = ''; cur = c; sync(); live(); if (c !== 'USD') input.focus(); } }), h('span', null, c))));
  sync();
  return { box: h('div', { class: 'ligne-devise' }, pick, row), read() {
    if (!rate()) { input.focus(); throw new Error(`Indique combien de ${cur} valent 1 $.`); }
    return { displayCurrency: cur, fxRate: rate() };
  } };
}
export function currencyForm({ ctx, onSaved }) {
  const msg = h('p', { class: 'message', role: 'status' }), fields = currencyFields({ ctx });
  const form = h('form', { class: 'formulaire' }, fields.box, h('div', { class: 'actions' }, h('button', { class: 'pilule pleine', type: 'submit' }, 'Enregistrer'), msg));
  sender(form, msg, async () => onSaved(await api.saveSettings(fields.read()), 'devise'));
  return form;
}

/** Paires probables : le nom de l'un est contenu dans celui de l'autre (« sitevelo » et « Site vélo - Projet »). */
export function likelyPairs(projects) {
  const bare = (s) => s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
  const list = projects.map((p, i) => ({ p, i, b: bare(p) })).filter((x) => x.b.length >= 5);
  return list.flatMap((a) => { const b = list.find((x) => x.p !== a.p && x.i < a.i && (x.b.includes(a.b) || a.b.includes(x.b))); return b ? [{ from: a.p, to: b.p }] : []; }).slice(0, 5);
}

export function themeForm() {
  const inputs = [['clair', 'Clair'], ['sombre', 'Sombre'], ['auto', 'Comme le Mac']].map(([v, l]) => [h('input', { type: 'radio', name: 'theme', value: v, onchange: () => changeTheme(v) }), l]);
  const box = h('div', { class: 'segment', role: 'radiogroup', 'aria-label': 'Apparence' }, inputs.map(([i, l]) => h('label', null, i, h('span', null, l))));
  const sync = () => { for (const [i] of inputs) i.checked = i.value === window.theme.choice; };
  // Le bouton du haut change aussi le choix ; l'écoute s'arrête quand la vue a été remplacée.
  const listen = () => { if (box.isConnected) sync(); else removeEventListener('theme', listen); };
  addEventListener('theme', listen);
  sync();
  return h('div', { class: 'actions' }, box);
}

/** Chaque langue se lit dans la sienne : on la retrouve même quand la page est dans l'autre. Le service traduit la page, elle se recharge donc. */
export function languageForm({ ctx }) {
  const msg = h('p', { class: 'message', role: 'status' }), now = ctx.settings.language ?? 'fr';
  const pick = async (language, input) => {
    delete msg.dataset.erreur; msg.textContent = '';
    try { await api.saveSettings({ language }); mac('barre').catch(() => {}); location.reload(); }
    catch (e) { box.querySelector(`[value=${now}]`).checked = true; msg.dataset.erreur = ''; msg.textContent = e.message; input.blur(); }
  };
  const box = h('div', { class: 'segment', role: 'radiogroup', 'aria-label': 'Langue de l’app' }, [['fr', 'Français'], ['en', 'English']].map(([v, l]) => h('label', { lang: v }, h('input', { type: 'radio', name: 'langue', value: v, checked: v === now, onchange: (e) => pick(v, e.target) }), h('span', null, l))));
  return h('div', { class: 'actions' }, box, msg);
}

/** Un même projet a souvent un dossier sur le Mac et un nom dans le cloud : on les additionne sous un seul nom. */
export function groupBox({ projects, suggest, onChanged }) {
  const msg = h('p', { class: 'message', role: 'status' }), body = h('div', { class: 'formulaire' });
  const run = async (action) => { try { delete msg.dataset.erreur; msg.textContent = ''; const r = await action(); await onChanged(); draw(r); } catch (e) { msg.dataset.erreur = ''; msg.textContent = e.message; } };
  const draw = ({ groups }) => {
    const names = projects().filter((p) => p && !groups.some((g) => g.from === p));
    const select = (label) => h('select', { class: 'champ', 'aria-label': label }, h('option', { value: '' }, label), names.map((n) => h('option', { value: n }, f.project(n))));
    const from = select('Ranger ce projet'), to = select('dans celui-ci'), pairs = suggest ? likelyPairs(names) : [];
    fill(body,
      groups.length > 0 && h('ul', { class: 'couverture' }, groups.map((g) => h('li', null, h('i', { class: 'temoin measured' }), h('p', null, h('b', null, f.project(g.from)), ' compté dans ', h('b', null, f.project(g.to))), h('button', { type: 'button', class: 'pilule discrete', 'aria-label': `Séparer ${f.project(g.from)}`, onclick: () => run(() => api.removeGroup(g.from)) }, 'Séparer')))),
      pairs.length > 0 && h('div', null, h('p', { class: 'note' }, 'Ces noms se ressemblent. Regroupe-les seulement si c’est le même projet.'), h('ul', { class: 'couverture propositions' }, pairs.map((g) => h('li', null, h('i', { class: 'temoin' }), h('p', null, h('b', null, f.project(g.from)), ' dans ', h('b', null, f.project(g.to))), h('button', { type: 'button', class: 'pilule discrete', onclick: () => run(() => api.addGroup(g.from, g.to)) }, 'Regrouper'))))),
      h('div', { class: 'actions' }, from, to, h('button', { type: 'button', class: 'pilule pleine', onclick: () => run(() => { if (!from.value || !to.value) throw new Error('Choisis les deux projets.'); return api.addGroup(from.value, to.value); }) }, 'Regrouper')), msg);
  };
  api.groups().then(draw, (e) => { msg.textContent = e.message; body.append(msg); });
  return body;
}

export function importBox({ onImported }) {
  const msg = h('p', { class: 'message', role: 'status' });
  const input = h('input', { type: 'file', id: 'export', accept: '.zip,.json,application/zip,application/json', class: 'cache-visuel' });
  const zone = h('div', { class: 'depot' }, h('p', null, 'Dépose ici le .zip de l’export, tel quel, ou son fichier conversations.json'), input, h('label', { for: 'export', class: 'pilule' }, 'Choisir un fichier'), msg);
  let busy = false;
  const send = async (file) => {
    if (!file || busy) return;
    delete msg.dataset.erreur;
    if (!/\.(zip|json)$/i.test(file.name)) { msg.dataset.erreur = ''; msg.textContent = 'Choisis un fichier .zip ou .json.'; return; }
    busy = true; zone.dataset.occupe = ''; msg.textContent = `Lecture de ${file.name}…`;
    try {
      const r = await api.importFile(file);
      const src = { chatgpt: 'ChatGPT', 'claude-ai': 'claude.ai' }[r.source] ?? r.source;
      msg.textContent = `${f.plural(r.imported, 'élément importé', 'éléments importés')} depuis ${src}`;
      onImported();
    } catch (e) { msg.dataset.erreur = ''; msg.textContent = e.message; }
    finally { busy = false; delete zone.dataset.occupe; input.value = ''; }
  };
  input.addEventListener('change', () => send(input.files[0]));
  let depth = 0;
  zone.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; zone.dataset.survol = ''; });
  zone.addEventListener('dragover', (e) => e.preventDefault());
  zone.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; delete zone.dataset.survol; } });
  zone.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; delete zone.dataset.survol; send(e.dataTransfer.files[0]); });
  return zone;
}

export function priceTable(pricing) {
  const cols = [['Entrée', 'input'], ['Cache lu', 'cacheRead'], ['Cache écrit 5 min', 'cacheWrite5m'], ['Cache écrit 1 h', 'cacheWrite1h'], ['Sortie', 'output']];
  const row = (label, p, cls, source) => h('tr', { class: cls }, h('th', { scope: 'row' }, label), cols.map(([, k]) => h('td', null, p[k] ? f.rate(p[k]) : '–')), h('td', null, source));
  return h('div', { class: 'tableau-defile', tabindex: 0, role: 'region', 'aria-label': 'Tarifs utilisés' }, h('table', { class: 'tableau tarifs' },
    h('thead', null, h('tr', null, h('th', null, 'Modèle'), cols.map(([l]) => h('th', null, l)), h('th', null, 'Source'))),
    h('tbody', null, pricing.models.map((m) => {
      const p = m.periods.at(-1);
      return [
        row([m.label, m.approx && h('span', { class: 'jeton', title: m.note }, 'approx.'), m.note && h('small', null, m.note), m.periods.length > 1 && h('small', null, `${m.periods.length} tarifs successifs, le dernier est affiché`)], p, '', Object.assign(link(m.source, 'Tarif'), { ariaLabel: `Tarif de ${m.label}` })),
        p.longContext && row(`au-delà de ${f.tokens(p.longContext.above)} en entrée`, p.longContext, 'variante'),
        p.fast && row('mode rapide', p.fast, 'variante'),
      ];
    }).flat().filter(Boolean))));
}
