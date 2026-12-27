import { h, fill, link } from './dom.js';
import { changeTheme } from './gestes.js';
import * as f from './format.js';
import * as api from './api.js';
import { SELLERS, present, providerFull, providerName } from './sources.js';

const number = (s) => { const n = Number(String(s).replace(/[\s\u00a0\u202f'’]/g, '').replace(',', '.')); return String(s).trim() && Number.isFinite(n) && n >= 0 ? n : null; };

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
    const free = h('input', { class: 'champ court', type: 'text', inputmode: 'decimal', 'aria-label': `Montant mensuel pour ${name}`, placeholder: '0', value: current === 'libre' ? String(+f.fromUsd(now.monthlyUsd).toFixed(2)).replace('.', ',') : '' });
    const freeBox = h('span', { class: 'libre', hidden: current !== 'libre' }, free, ' ', h('span', { class: 'unite' }, f.symbol()), ' par mois');
    const choice = (value, label, price) => h('label', { class: 'choix' },
      h('input', { type: 'radio', name: `${id}-${provider}`, value, checked: current === value, onchange: () => { freeBox.hidden = value !== 'libre'; if (value === 'libre') free.focus(); } }),
      h('span', null, label, price != null && h('small', null, f.usd(price))));
    const box = h('fieldset', null, h('legend', null, name), h('div', { class: 'choix-liste' },
      plans.map((p) => choice(p.id, short(p.label), p.monthlyUsd)), choice('0', 'Aucun'), choice('libre', 'Autre montant')), freeBox);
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
  return { boxes: groups.map((g) => g.box), read() {
    const mine = groups.map((g) => g.read()).filter(Boolean);
    if (!mine.length && groups.length) throw new Error('Choisis au moins une formule, ou « Aucun ».');
    // Un fournisseur sans choix garde son réglage ; un éventuel second abonnement aussi.
    const old = ctx.settings.subscriptions ?? [];
    return [...mine, ...old.filter((s) => !mine.some((m) => m.provider === s.provider && old.find((o) => o.provider === s.provider) === s))];
  } };
}
export function subscriptionForm({ ctx, onSaved, id }) {
  const msg = h('p', { class: 'message', role: 'status' }), here = present({ agents: ctx.agents, sources: ctx.sources(), settings: ctx.settings }).filter((p) => SELLERS.includes(p));
  const fields = planFields({ ctx, id, providers: here.length ? SELLERS.filter((p) => here.includes(p)) : SELLERS });
  const form = h('form', { class: 'formulaire' }, fields.boxes, h('div', { class: 'actions' }, h('button', { class: 'pilule pleine', type: 'submit' }, 'Enregistrer'), msg));
  sender(form, msg, async () => {
    const saved = await api.saveSettings({ subscriptions: fields.read() });
    msg.textContent = 'Enregistré';
    onSaved(saved);
  });
  return form;
}

/** onLive : appelé dès qu'une devise est utilisable, pour changer les montants déjà affichés. */
export function currencyFields({ ctx, onLive = () => {} }) {
  const { settings } = ctx;
  const input = h('input', { class: 'champ court', id: 'taux', type: 'text', inputmode: 'decimal', value: settings.displayCurrency === 'USD' ? '' : String(settings.fxRate ?? '').replace('.', ',') });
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

/** Rapports d'usage des projets cloud : un ou plusieurs à la fois, collés tels quels. */
export function cloudBox({ onImported }) {
  const msg = h('p', { class: 'message', role: 'status' }), list = h('ul', { class: 'couverture rapports' });
  const area = h('textarea', { class: 'champ zone', id: 'rapport', rows: 5, spellcheck: 'false', placeholder: 'Project usage report (…)' });
  const draw = ({ reports }) => fill(list, reports.toSorted((a, b) => b.cost - a.cost).map((r) => h('li', null, h('i', { class: 'temoin estimated' }),
    h('div', null, h('b', null, r.project), h('p', null, [f.plural(r.threads, 'fil'), f.tokens(r.tokens) + ' tokens', `relevé du ${f.stamp(r.ts)}`, r.onMac > 0 && `${r.onMac} déjà mesuré${r.onMac > 1 ? 's' : ''} sur ce Mac`, r.partial && 'rapport coupé, complété par ses totaux'].filter(Boolean).join(' · '))),
    h('div', { class: 'rapport-fin' }, h('b', null, f.cost(r.cost)), h('button', { type: 'button', class: 'pilule discrete', 'aria-label': `Retirer ${r.project}`, onclick: async () => {
      if (!confirm(`Retirer « ${r.project} » ? Pour le retrouver, il faudra recoller son rapport.`)) return;
      try { draw(await api.deleteCloud(r.project)); onImported(); } catch (e) { msg.dataset.erreur = ''; msg.textContent = e.message; }
    } }, 'Retirer')))));
  const form = h('form', { class: 'formulaire' },
    h('label', { for: 'rapport', class: 'phrase' }, 'Dans Claude, ouvre un projet, va dans ses réglages, onglet Usage, et copie le rapport. Colle ici un ou plusieurs rapports à la suite. Un nouveau rapport remplace l’ancien du même projet.'),
    area, h('div', { class: 'actions' }, h('button', { class: 'pilule pleine', type: 'submit' }, 'Importer'), msg), list);
  sender(form, msg, async () => {
    if (!area.value.trim()) { area.focus(); throw new Error('Colle d’abord un rapport.'); }
    const { imported } = await api.importCloud(area.value);
    area.value = '';
    msg.textContent = `${f.plural(imported.length, 'projet importé', 'projets importés')}, ${f.cost(imported.reduce((s, r) => s + r.cost, 0))} au tarif API`;
    draw(await api.cloud()); onImported();
  });
  api.cloud().then(draw, (e) => { msg.dataset.erreur = ''; msg.textContent = e.message; });
  return form;
}

/** Paires probables : le nom de l'un est contenu dans celui de l'autre (« sitevelo » et « Site vélo - Projet »). */
export function likelyPairs(projects) {
  const bare = (s) => s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
  const list = projects.map((p, i) => ({ p, i, b: bare(p) })).filter((x) => x.b.length >= 5);
  return list.flatMap((a) => { const b = list.find((x) => x.p !== a.p && x.i < a.i && (x.b.includes(a.b) || a.b.includes(x.b))); return b ? [{ from: a.p, to: b.p }] : []; }).slice(0, 5);
}

export function themeForm() {
  const inputs = [['clair', 'Clair'], ['sombre', 'Sombre'], ['auto', 'Comme le Mac']].map(([v, l]) => [h('input', { type: 'radio', name: 'theme', value: v, onchange: (e) => changeTheme(v, e.target.parentElement) }), l]);
  const box = h('div', { class: 'segment', role: 'radiogroup', 'aria-label': 'Apparence' }, inputs.map(([i, l]) => h('label', null, i, h('span', null, l))));
  const sync = () => { for (const [i] of inputs) i.checked = i.value === window.theme.choice; };
  // Le bouton du haut change aussi le choix ; l'écoute s'arrête quand la vue a été remplacée.
  const listen = () => { if (box.isConnected) sync(); else removeEventListener('theme', listen); };
  addEventListener('theme', listen);
  sync();
  return h('div', { class: 'actions' }, box);
}

/** Un même projet a souvent un dossier sur le Mac et un nom dans le cloud : on les additionne sous un seul nom. */
export function groupBox({ projects, suggest, onChanged }) {
  const msg = h('p', { class: 'message', role: 'status' }), body = h('div', { class: 'formulaire' });
  const run = async (action) => { try { delete msg.dataset.erreur; msg.textContent = ''; const r = await action(); await onChanged(); draw(r); } catch (e) { msg.dataset.erreur = ''; msg.textContent = e.message; } };
  const draw = ({ groups }) => {
    const names = projects().filter((p) => p && !groups.some((g) => g.from === p));
    const select = (label) => h('select', { class: 'champ', 'aria-label': label }, h('option', { value: '' }, label), names.map((n) => h('option', { value: n }, n)));
    const from = select('Ranger ce projet'), to = select('dans celui-ci'), pairs = suggest ? likelyPairs(names) : [];
    fill(body,
      groups.length > 0 && h('ul', { class: 'couverture' }, groups.map((g) => h('li', null, h('i', { class: 'temoin measured' }), h('p', null, h('b', null, g.from), ' compté dans ', h('b', null, g.to)), h('button', { type: 'button', class: 'pilule discrete', 'aria-label': `Séparer ${g.from}`, onclick: () => run(() => api.removeGroup(g.from)) }, 'Séparer')))),
      pairs.length > 0 && h('div', null, h('p', { class: 'note' }, 'Ces noms se ressemblent. Regroupe-les seulement si c’est le même projet.'), h('ul', { class: 'couverture propositions' }, pairs.map((g) => h('li', null, h('i', { class: 'temoin' }), h('p', null, h('b', null, g.from), ' dans ', h('b', null, g.to)), h('button', { type: 'button', class: 'pilule discrete', onclick: () => run(() => api.addGroup(g.from, g.to)) }, 'Regrouper'))))),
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
        row([m.label, m.approx && h('span', { class: 'jeton', title: m.note }, 'approx.'), m.note && h('small', null, m.note), m.periods.length > 1 && h('small', null, `${m.periods.length} tarifs successifs, le dernier est affiché`)], p, '', link(m.source, 'Tarif')),
        p.longContext && row(`au-delà de ${f.tokens(p.longContext.above)} en entrée`, p.longContext, 'variante'),
        p.fast && row('mode rapide', p.fast, 'variante'),
      ];
    }).flat().filter(Boolean))));
}

/** Mises à jour. Ce que l'app lit sur Internet est dit en toutes lettres. */
export function updateBox({ ctx }) {
  const host = h('div', { class: 'formulaire' }), msg = h('p', { class: 'message', role: 'status' });
  const attempt = async (action, done) => { delete msg.dataset.erreur; msg.textContent = ''; try { draw(await action()); if (done) msg.textContent = done(ctx.updates); } catch (e) { msg.dataset.erreur = ''; msg.textContent = e.message; } };
  const draw = (u) => {
    ctx.onUpdates(u);
    const code = h('code', { tabindex: 0 }, u.command), line = (k, v) => h('div', null, h('dt', null, k), h('dd', null, v));
    const copy = async () => {
      try { await navigator.clipboard.writeText(u.command); msg.textContent = 'Copiée. Colle-la dans le Terminal, puis Entrée.'; }
      catch { getSelection().selectAllChildren(code); msg.textContent = 'La ligne est sélectionnée : copie-la avec ⌘C.'; }
    };
    fill(host,
      u.newer && h('div', { class: 'nouveaute' }, h('p', null, h('b', null, `Maxxed ${u.latest} est sorti.`), ' Colle cette ligne dans le Terminal : l’app est remplacée, tes données restent.'), u.command && h('div', { class: 'commande' }, code, h('button', { type: 'button', class: 'pilule pleine', 'data-fk': 'copier', onclick: copy }, 'Copier la ligne')), u.url && link(u.url, 'Voir les nouveautés')),
      h('label', { class: 'bascule' }, h('input', { type: 'checkbox', role: 'switch', checked: u.enabled, 'data-fk': 'maj', onchange: (e) => attempt(async () => { ctx.settings = await api.saveSettings({ updates: e.target.checked }); return api.updates(); }) }), h('span', null, 'Suivre les tarifs et les nouvelles versions')),
      h('dl', { class: 'faits' }, line('Version de Maxxed', u.version), line('Tarifs relevés le', f.dayYear(u.pricing.checkedAt)), u.repo && line('Dernière vérification', u.pricing.lastCheck ? f.stamp(u.pricing.lastCheck) : 'jamais')),
      h('p', { class: 'note' }, u.repo ? 'Pour ça, Maxxed lit sur GitHub un fichier public de tarifs et le numéro de la dernière version. Ces deux lectures n’envoient rien sur toi.' : 'Cette copie n’est liée à aucun dépôt : elle garde les tarifs livrés avec elle et ne vérifie rien en ligne.'),
      u.repo && u.enabled && u.pricing.error && h('p', { class: 'note' }, `${u.pricing.error} Maxxed garde les tarifs qu’il a et réessaiera tout seul.`),
      u.repo ? h('div', { class: 'actions' }, h('button', { type: 'button', class: 'pilule', 'data-fk': 'verifier', disabled: !u.enabled, onclick: (e) => { e.currentTarget.disabled = true; attempt(api.checkUpdates, (x) => (x.pricing.error || x.newer ? '' : 'Tout est à jour')); } }, 'Vérifier maintenant'), msg) : msg);
  };
  api.updates().then(draw, (e) => { msg.dataset.erreur = ''; msg.textContent = e.message; host.append(msg); });
  return host;
}
