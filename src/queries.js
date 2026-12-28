import { createHash } from 'node:crypto';
import { localDay, TITLES } from './store.js';
import { CLOUD, cloudRows } from './cloud.js';
import { readers } from './readers/index.js';

export const SOURCES = { ...Object.fromEntries(readers.map((r) => [r.id, r.agent.label])), chatgpt: 'ChatGPT', 'claude-ai': 'claude.ai', [CLOUD]: 'Claude cloud' };
// Ce que paie l'abonnement de chaque fournisseur. Un outil à clé API ou à plusieurs fournisseurs (OpenCode…) reste dans les totaux, jamais dans le ratio.
const COVERED = { anthropic: ['claude-code', 'claude-ai', CLOUD], openai: ['codex', 'chatgpt'], google: ['gemini-cli', 'antigravity'] };
// Antigravity fait aussi tourner Claude et GPT, sur l'abonnement de Google : seul l'outil compte, pas le fabricant du modèle.
const pays = (provider, r) => COVERED[provider]?.includes(r.source) && (r.provider === provider || r.source === 'antigravity');
// Les autres abonnements dont l'outil tient un journal lisible ici.
const OTHERS = { copilot: ['copilot-cli'], kimi: ['kimi'], mistral: ['mistral-vibe'], factory: ['droid'] };
// Ces outils ne notent qu'un cumul par session : rien n'y dit la taille d'un appel.
const SUMMED = new Set(['droid', 'mistral-vibe', 'zed', 'hermes']);
const KINDS = { main: 'Conversations', subagent: 'Sous-agents', review: 'Revues automatiques', cloud: 'Fils cloud' };
export const DAYS_PER_MONTH = 365.25 / 12;

/**
 * Le résumé tenu par store.js, gardé en mémoire. Seuls les jours dont la révision a changé sont relus :
 * un appel de plus aujourd'hui ne coûte pas la relecture de deux ans d'historique.
 */
const cache = new WeakMap();
const blank = () => ({ n: -1, stamp: null, asked: null, end: null, pricing: null, words: new Map(), sessions: new Map(), days: new Map(), list: [], groups: {}, saved: null, cloud: [], reports: [], answers: new Map() });

/** Une seule copie de chaque mot : la base en rend une neuve à chaque ligne. */
const once = (e, s) => { const w = e.words.get(s); if (w !== undefined) return w; e.words.set(s, s); return s; };
function sessionOf(e, source, id) {
  let of = e.sessions.get(source);
  if (!of) e.sessions.set(source, of = new Map());
  let s = of.get(id);
  if (!s) of.set(id, s = { id, source, title: null });
  return s;
}
const filed = (e, project) => (Object.hasOwn(e.groups, project) ? e.groups[project] : project);
// folder : le projet tel qu'il est lu. project : celui où la personne l'a rangé. Même ordre que SUMMARY_COLS.
function rowOf(e, [day, hour, wd, source, provider, model, folder, kind, sessionId, start, end, cost, input, cacheRead, cacheWrite, output, reasoning, calls,
  pInput, pRead, pWrite, pOutput, pOther, cacheSavings, estimatedCost, unpricedTokens, approx, priced, guesses]) {
  const place = once(e, folder), from = once(e, source);
  return { day: once(e, day), hour, wd, source: from, provider: once(e, provider), model: once(e, model), folder: place, project: filed(e, place), kind: once(e, kind),
    session: sessionOf(e, from, sessionId), start, end, cost, input, cacheRead, cacheWrite, output, reasoning, calls,
    pInput, pRead, pWrite, pOutput, pOther, cacheSavings, estimatedCost, unpricedTokens, approx, priced, guesses };
}

/** Relit ce qui a changé dans la base. Rend { days, titles }, ou null si rien n'a bougé. */
function reread(e, store) {
  const news = store.revised(e.n), first = e.n < 0;
  if (!news.length && !first) return null;
  const days = news.map((r) => r.what).filter((w) => w !== TITLES), titles = first || days.length < news.length;
  // Lignes lues après leur numéro : si une analyse écrit entre les deux, le jour sera relu une fois de trop, jamais une fois de moins.
  if (first) for (const r of store.summaryRows()) { const row = rowOf(e, r), l = e.days.get(row.day); if (l) l.push(row); else e.days.set(row.day, [row]); }
  else for (const day of days) { const l = Array.from(store.summaryRows(day), (r) => rowOf(e, r)); if (l.length) e.days.set(day, l); else e.days.delete(day); }
  if (titles) for (const { source, id, title } of store.titles()) { const s = e.sessions.get(source)?.get(id); if (s) s.title = title; }
  else for (const day of days) for (const r of e.days.get(day) ?? []) r.session.title ??= store.titleOf(r.source, r.session.id);
  e.n = news.at(-1)?.n ?? 0;
  return { days: first ? [...e.days.keys()] : days, titles };
}

/** Les fils cloud, et ce que chaque rapport apporte. */
function readCloud(e, reports, dates, starts) {
  // Volume de chaque session de ce Mac à la date du rapport : une session continue souvent après.
  const volumes = new Map(), locals = (ts) => {
    if (volumes.has(ts)) return volumes.get(ts);
    const by = new Map();
    for (const rows of e.list) for (const r of rows) if (r.source === 'claude-code' && r.start <= ts) {
      let v = by.get(r.session);
      if (!v) by.set(r.session, v = { id: r.session.id, title: r.session.title, output: 0, cacheRead: 0, cacheWrite: 0 });
      v.output += r.output; v.cacheRead += r.cacheRead; v.cacheWrite += r.cacheWrite;
    }
    volumes.set(ts, [...by.values()]);
    return volumes.get(ts);
  };
  const cloud = cloudRows(reports, locals, e.pricing, '1h', dates, starts), low = cloudRows(reports, locals, e.pricing, '5m', dates, starts);
  e.reports = reports.map((r) => {
    const mine = (list) => list.filter((x) => x.project === r.project && !x.twin), sum = (list) => list.reduce((n, x) => n + x.cost, 0);
    return { project: r.project, ts: r.ts, threads: r.threads.filter((t) => t.name).length,
      onMac: cloud.filter((x) => x.project === r.project && x.twin).length,
      partial: r.threads.some((t) => !t.name), tokens: mine(cloud).reduce((n, x) => n + x.input + x.cacheRead + x.cacheWrite + x.output, 0),
      cost: sum(mine(cloud)), costLow: sum(mine(low)), undated: sum(mine(cloud).filter((x) => x.day === null)), start: Object.hasOwn(starts, r.project) ? starts[r.project] : null };
  });
  const threads = new Map();
  e.cloud = cloud.filter((r) => !r.twin).map(({ sessionId, title, twin, ...r }) => {
    if (!threads.has(sessionId)) threads.set(sessionId, { id: sessionId, source: r.source, title });
    return { ...r, folder: r.project, project: filed(e, r.project), session: threads.get(sessionId), guesses: 0 };
  });
}

/** Ce qui se dit de tout l'historique, quels que soient la période et les filtres. */
function digest(e) {
  let first = Infinity, last = 0, firstDay = null;
  const imported = new Map(), measured = { openai: 0, anthropic: 0, google: 0, autre: 0 }, uses = new Map(), cost = { source: new Map(), project: new Map(), model: new Map() };
  for (const rows of [...e.list, e.cloud]) for (const r of rows) {
    if (rows !== e.cloud) {
      if (r.start < first) first = r.start;
      if (r.end > last) last = r.end;
      if (r.guesses) imported.set(r.source, (imported.get(r.source) ?? 0) + r.guesses);
    }
    if (r.day >= '2020-01-01' && !(r.day >= firstDay)) firstDay = r.day;
    measured[r.provider] = (measured[r.provider] ?? 0) + r.cost - r.estimatedCost;
    for (const k of ['source', 'project', 'model']) cost[k].set(r[k], (cost[k].get(r[k]) ?? 0) + r.cost);
    const key = `${r.source} ${r.provider}`, u = uses.get(key);
    if (!u) uses.set(key, { source: r.source, provider: r.provider, day: r.day });
    else if (r.day && !(r.day >= u.day)) u.day = r.day;
  }
  return { first, last, firstDay, measured, imported: [...imported].map(([source, n]) => ({ source, n })), uses: [...uses.values()],
    choices: Object.fromEntries(Object.entries(cost).map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1]).map(([key]) => key)])) };
}

function rollup(store, pricing) {
  store.refresh();
  const groups = store.get('groups', {}), dates = store.get('cloudDates', {}), starts = store.get('cloudStarts', {}), asked = JSON.stringify([groups, dates, starts]);
  // Un jour impossible (horloge déréglée, export fautif) étirerait « Tout » sur des dizaines d'années. Il est ignoré, pas effacé : l'horloge fausse peut être celle de ce Mac.
  const end = localDay(addDays(new Date(), 1)), stamp = `${store.db.prepare('PRAGMA data_version').get().data_version}:${store.writes()}`;
  let e = cache.get(store);
  if (e?.stamp === stamp && e.asked === asked && e.pricing === pricing && e.end === end) return e;
  // Tant que la relecture n'est pas finie, rien n'est rangé : une panne au milieu fait tout relire la fois suivante.
  cache.delete(store);
  e ??= blank();
  const news = reread(e, store), reports = store.reports(), saved = JSON.stringify(reports);
  const regrouped = e.asked !== asked, repriced = e.pricing !== pricing, later = e.end !== end;
  if (regrouped) {
    e.groups = groups;
    for (const rows of [...e.days.values(), e.cloud]) for (const r of rows) r.project = filed(e, r.folder);
  }
  if (news || later) e.list = [...e.days.keys()].filter((d) => d >= '2020-01-01' && d <= end).sort().map((d) => e.days.get(d));
  Object.assign(e, { stamp, asked, pricing, end });
  const known = reports.length ? localDay(new Date(Math.max(...reports.map((r) => r.ts)))) : '';
  if (regrouped || repriced || e.saved !== saved || (known && (news?.titles || news?.days.some((d) => d <= known)))) { e.saved = saved; readCloud(e, reports, dates, starts); }
  else if (!news && !later) { cache.set(store, e); return e; } // une écriture qui ne change aucun chiffre
  Object.assign(e, digest(e), { answers: new Map(), version: createHash('sha1').update(JSON.stringify([e.n, asked, saved, pricing.checkedAt])).digest('hex').slice(0, 16) });
  cache.set(store, e);
  return e;
}
export const listGroups = (store) => Object.entries(store.get('groups', {})).map(([from, to]) => ({ from, to })).sort((a, b) => a.to.localeCompare(b.to) || a.from.localeCompare(b.from));
export function group(store, from, to) {
  if (typeof from !== 'string' || typeof to !== 'string' || !from || !to || from === to) throw Object.assign(new Error('Choisis deux projets différents.'), { status: 400 });
  const g = store.get('groups', {}), goal = Object.hasOwn(g, to) ? g[to] : to;
  if (goal === from) throw Object.assign(new Error('Ces deux projets sont déjà ensemble.'), { status: 400 });
  // Les projets déjà rangés sous « from » le suivent.
  store.set('groups', Object.fromEntries([...Object.entries(g).map(([k, v]) => [k, v === from ? goal : v]), [from, goal]]));
}
export function ungroup(store, from) {
  store.set('groups', Object.fromEntries(Object.entries(store.get('groups', {})).filter(([k]) => k !== from)));
}
/** Bornes de l'historique, et une version qui ne change que si les données changent. firstDay : le premier jour compté, fils cloud datés compris ; firstEvent : le premier appel lu. */
export function span(store, pricing) {
  const { version, first, last, firstDay, imported, reports } = rollup(store, pricing);
  return { version, firstDay, firstEvent: Number.isFinite(first) ? first : null, lastEvent: last || null, imported, cloud: reports.length };
}
export const cloudReports = (store, pricing) => rollup(store, pricing).reports;
/** Les fils cloud datés, par jour : Map(jour → lignes). Toujours la même tant que rien n'a changé. */
export function cloudDays(store, pricing) {
  const e = rollup(store, pricing);
  if (e.dated?.of !== e.cloud) e.dated = { of: e.cloud, days: Map.groupBy(e.cloud.filter((r) => r.day), (r) => r.day) };
  return e.dated.days;
}

// La boucle la plus chaude de l'app : les champs y sont écrits en toutes lettres.
function totals(rows) {
  const r = { cost: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, calls: 0,
    pInput: 0, pRead: 0, pWrite: 0, pOutput: 0, pOther: 0, cacheSavings: 0, estimatedCost: 0, unpricedTokens: 0 };
  const seen = new Set();
  for (const x of rows) {
    r.cost += x.cost; r.input += x.input; r.cacheRead += x.cacheRead; r.cacheWrite += x.cacheWrite;
    r.output += x.output; r.reasoning += x.reasoning; r.calls += x.calls;
    r.pInput += x.pInput; r.pRead += x.pRead; r.pWrite += x.pWrite; r.pOutput += x.pOutput; r.pOther += x.pOther;
    r.cacheSavings += x.cacheSavings; r.estimatedCost += x.estimatedCost; r.unpricedTokens += x.unpricedTokens;
    seen.add(x.session);
  }
  const { pInput, pRead, pWrite, pOutput, pOther, ...t } = r;
  return {
    ...t,
    sessions: seen.size,
    tokens: t.input + t.cacheRead + t.cacheWrite + t.output,
    costParts: { input: pInput, cacheRead: pRead, cacheWrite: pWrite, output: pOutput, other: pOther },
  };
}
const byCost = (a, b) => b.cost - a.cost || b.output - a.output;
const grouped = (rows, col, more = () => ({})) =>
  [...Map.groupBy(rows, (r) => r[col])].map(([key, g]) => ({ key, label: key, ...totals(g), ...more(key, g) })).sort(byCost);
const uniq = (rows, col) => [...new Set(rows.map((r) => r[col]))];

const parseDay = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return null;
  const d = new Date(`${s}T12:00:00`);
  return Number.isNaN(+d) || localDay(d) !== s ? null : d;
};
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

export function readRange(q, now = new Date()) {
  for (const k of ['from', 'to']) if (q.get(k) && !parseDay(q.get(k))) throw new RangeError('Date invalide.');
  const noon = parseDay(localDay(now));
  const to = parseDay(q.get('to')) || noon;
  const from = parseDay(q.get('from')) || addDays(to, -29);
  if (from > to) throw new RangeError('La date de début est après la date de fin.');
  const days = Math.round((to - from) / 864e5) + 1;
  if (days > 3660) throw new RangeError('Période trop longue.');
  return { from: localDay(from), to: localDay(to), days, start: from };
}

// Un fil cloud d'un projet sans aucune date n'a pas de jour : il n'entre que dans l'historique complet (cloud=1).
// Une date connue à la semaine près n'a pas de sens sous sept jours ; à l'heure près (`exact`), si. cloud=0 écarte tout le cloud.
const inDays = (r, range) => r.day >= range.from && r.day <= range.to;
const inRange = (r, range, cloud) => (r.kind === 'cloud' && (cloud === '0' || (range.days < 7 && !r.exact)) ? cloud === '1' && r.day === null : r.day === null ? cloud === '1' : inDays(r, range));
const filter = (rows, q) => {
  const f = ['source', 'project', 'model'].filter((k) => q.get(k)).map((k) => [k, q.get(k)]);
  return f.length ? rows.filter((r) => f.every(([k, v]) => r[k] === v)) : rows;
};
/** Les lignes d'une période : les jours de l'ordinateur, puis les fils cloud qui y entrent. */
function within({ list, cloud }, range, how) {
  const days = list.filter(([r]) => inDays(r, range));
  days.push(cloud.filter((r) => inRange(r, range, how)));
  return days.flat();
}

/** La même question sur les mêmes données a la même réponse : la page en repose plusieurs à chaque changement. */
export function overview(store, q, ctx) {
  const { answers } = rollup(store, ctx.pricing);
  const key = JSON.stringify([[...q].sort(), localDay(new Date()), ctx.settings.subscriptions, ctx.settings.others]);
  if (!answers.has(key)) {
    if (answers.size >= 60) answers.delete(answers.keys().next().value);
    answers.set(key, compute(store, q, ctx));
  }
  return answers.get(key);
}

/** Les heures qu'un fil cloud a traversées dans sa journée : [[jour de semaine × 24 + heure, part]]. */
function hoursOf({ start, end }) {
  const out = [];
  for (let a = start; ;) {
    const d = new Date(a), b = Math.min(end, +new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1));
    out.push([((d.getDay() + 6) % 7) * 24 + d.getHours(), end > start ? (b - a) / (end - start) : 1]);
    if (b >= end || b <= a) return out;
    a = b;
  }
}

function compute(store, q, { settings, pricing, resolveModel }) {
  const { start, ...range } = readRange(q);
  const data = rollup(store, pricing), { cloud, reports, uses } = data;
  const withCloud = q.get('cloud') === '1';
  const everything = within(data, range, q.get('cloud'));
  const rows = filter(everything, q);
  const prev = { from: localDay(addDays(start, -range.days)), to: localDay(addDays(start, -1)), days: range.days };

  const days = new Map(), heat = new Map();
  for (const r of rows) {
    if (!r.day) continue;
    let d = days.get(r.day);
    if (!d) days.set(r.day, d = { bySource: {}, cost: 0, tokens: 0 });
    const t = r.input + r.cacheRead + r.cacheWrite + r.output, s = (d.bySource[r.source] ??= { cost: 0, tokens: 0 });
    s.cost += r.cost; s.tokens += t; d.cost += r.cost; d.tokens += t;
    if (r.hour != null) { const h = r.wd * 24 + r.hour; heat.set(h, (heat.get(h) || 0) + r.cost); }
    // Étalé sur la nuit comme sur le jour, un fil cloud brouillerait les habitudes : il n'a d'heures que dans une journée seule.
    else if (r.exact && range.days === 1) for (const [h, share] of hoursOf(r)) heat.set(h, (heat.get(h) || 0) + r.cost * share);
  }
  const daily = Array.from({ length: range.days }, (_, i) => { const date = localDay(addDays(start, i)); return { date, ...(days.get(date) ?? { bySource: {}, cost: 0, tokens: 0 }) }; });

  // La rentabilité porte sur tout l'usage du fournisseur, quels que soient les filtres projet/modèle.
  const others = (settings.others ?? []).map((o) => ({ ...o, provider: 'autre', readable: uses.some((r) => OTHERS[o.id]?.includes(r.source)) }));
  const subscriptions = [...settings.subscriptions, ...others].map((s) => {
    const covered = s.provider === 'autre' ? (r) => OTHERS[s.id]?.includes(r.source) : (r) => pays(s.provider, r);
    const spent = (test) => everything.reduce((n, r) => (covered(r) && test(r) ? n + r.cost : n), 0);
    // Les rapports cloud n'ont pas de date : leur part est donnée à côté pour que l'interface le signale.
    const apiCost = spent(() => true), undatedCost = spent((r) => !r.day);
    const set = typeof s.monthlyUsd === 'number';
    // Pas d'abonnement compté avant le premier usage connu : « Tout » commence au premier appel, tous fournisseurs confondus.
    // Seulement des rapports sans dates : rien ne dit quand l'usage a commencé, la période entière compte.
    // Un abonnement dont l'usage n'est pas lisible ici suit la période, sans jamais donner de multiple.
    const blind = s.readable === false;
    const first = uses.reduce((d, r) => ((blind || covered(r)) && r.day && !(r.day >= d) ? r.day : d), undefined) ?? (undatedCost > 0 ? range.from : range.to);
    // Une période toute entière d'avant ce premier usage : zéro jour, donc rien à payer.
    const days = first > range.to ? 0 : first > range.from ? Math.round((parseDay(range.to) - parseDay(first)) / 864e5) + 1 : range.days;
    const periodUsd = set ? (s.monthlyUsd * days) / DAYS_PER_MONTH : null;
    return { ...s, days, periodUsd, apiCost, undatedCost, ratio: periodUsd && !blind ? apiCost / periodUsd : null, saved: set && !blind ? apiCost - periodUsd : null };
  });

  const sourceLabel = (k) => ({ label: SOURCES[k] || k });
  const modelLabel = (k) => ({ label: k.startsWith('cloud:') ? `Claude ${k.slice(6)} (cloud)` : resolveModel(pricing, k)?.label || k });
  const choices = (col, label = () => ({})) => data.choices[col].map((key) => ({ key, label: key, ...label(key) }));
  return {
    range,
    totals: totals(rows),
    previous: totals(filter(within(data, prev, q.get('cloud') === '0' ? '0' : null), q)),
    daily,
    bySource: grouped(rows, 'source', sourceLabel),
    byModel: grouped(rows, 'model', (k, g) => ({
      ...modelLabel(k), provider: g[0].provider, approx: g.some((r) => r.approx), unpriced: g.some((r) => !r.priced) })),
    byProject: grouped(rows, 'project', (_, g) => ({ sources: uniq(g, 'source') })),
    byKind: grouped(rows, 'kind', (k) => ({ label: KINDS[k] || k })),
    heatmap: [...heat].map(([i, cost]) => [Math.floor(i / 24), i % 24, cost]),
    subscriptions,
    cloud: { included: withCloud, projects: reports.length, cost: reports.reduce((n, r) => n + r.cost, 0), costLow: reports.reduce((n, r) => n + r.costLow, 0),
      skipped: range.days < 7 && cloud.some((r) => r.day !== null && !r.exact && inDays(r, range)),
      weekly: rows.reduce((n, r) => (r.kind === 'cloud' && r.day && !r.exact && !r.loose ? n + r.cost : n), 0), timed: rows.reduce((n, r) => (r.exact && !r.loose ? n + r.cost : n), 0), loose: rows.reduce((n, r) => (r.loose ? n + r.cost : n), 0),
      undated: cloud.reduce((n, r) => (r.day === null ? n + r.cost : n), 0) },
    filters: { sources: choices('source', sourceLabel), projects: choices('project'), models: choices('model', modelLabel) },
  };
}

/** Total mesuré depuis le début, par fournisseur : sert à dire ce qui s'est ajouté entre deux actualisations. */
export const measured = (store, pricing) => ({ ...rollup(store, pricing).measured });

/** Pour le conseil d'abonnement : ce que l'abonnement d'un fournisseur a payé entre deux heures, et si Fable a servi depuis `since`. */
export function spending(store, pricing, since) {
  const { list } = rollup(store, pricing), from = localDay(new Date(since)), rows = list.filter(([r]) => r.day >= from).flat();
  return {
    fable: rows.some((r) => pays('anthropic', r) && /fable/i.test(r.model)),
    of(provider) { const mine = rows.filter((r) => pays(provider, r)); return (a, b) => mine.reduce((n, r) => (r.start > a && r.start <= b ? n + r.cost : n), 0); },
  };
}

const fold = (s) => (s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Les sessions d'une période, avec de quoi les trier ; le détail (`item`) ne se calcule que pour celles qu'on rend. */
function gather(rows) {
  return [...Map.groupBy(rows, (r) => r.session)].map(([session, g]) => {
    let cost = 0, output = 0, end = 0;
    for (const r of g) { cost += r.cost; output += r.output; if (r.end > end) end = r.end; }
    const { id, title, source } = session;
    return { session, cost, output, end, g, item: () => ({ id, title, source, project: grouped(g, 'project')[0].key, models: uniq(g, 'model'), start: g.reduce((n, r) => Math.min(n, r.start), Infinity), end,
      ...(g[0].exact && { exact: true }), ...(g[0].loose && { loose: true }), ...totals(g) }) };
  });
}
const dearer = (a, b) => byCost(a, b) || b.end - a.end;

export function sessions(store, q, { pricing }) {
  const { start, ...range } = readRange(q);
  const term = fold(q.get('q')).trim(), known = new Map();
  // Un titre ou un projet revient sur beaucoup de lignes : il n'est comparé qu'une fois.
  const hit = (text) => known.get(text) ?? known.set(text, fold(text).includes(term)).get(text);
  let rows = filter(within(rollup(store, pricing), range, q.get('cloud')), q);
  if (term) rows = rows.filter((r) => hit(r.session.title) || hit(r.project));
  const int = (k, d, max) => { const n = Number.parseInt(q.get(k), 10); return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : d; };
  const found = gather(rows).sort(q.get('sort') === 'recent' ? (a, b) => b.end - a.end : dearer);
  const offset = int('offset', 0, 1e9);
  return { total: found.length, items: found.slice(offset, offset + int('limit', 50, 500)).map((s) => s.item()) };
}

/** Ce qu'il faut à raisons.js : les sessions d'une période, la plus chère d'abord, et une empreinte qui change quand l'une d'elles bouge. */
export function dearest(store, q, { pricing }) {
  const { start, ...range } = readRange(q), data = rollup(store, pricing), { list, answers, groups } = data;
  if (!answers.has('empreintes')) {
    const prints = new Map();
    for (const rows of list) for (const r of rows) { const p = prints.get(r.session) ?? [0, 0, 0]; p[0] += r.calls; p[1] += r.output; p[2] += r.cost; prints.set(r.session, p); }
    answers.set('empreintes', prints);
  }
  const prints = answers.get('empreintes'), found = gather(filter(within(data, range, q.get('cloud')), q)).sort(dearer);
  return { found: found.map(({ session: s, cost, g, item }) => ({ source: s.source, id: s.id, key: `${s.source}\n${s.id}`, print: prints.get(s)?.join() ?? '', cost, item, readable: !SUMMED.has(s.source) && g.some((r) => r.kind !== 'cloud' && r.guesses < r.calls) })),
    keep: (p) => inDays(p, range) && (!q.get('model') || p.model === q.get('model')) && (!q.get('project') || (Object.hasOwn(groups, p.project) ? groups[p.project] : p.project) === q.get('project')) };
}
