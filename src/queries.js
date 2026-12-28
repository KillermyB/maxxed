import { createHash } from 'node:crypto';
import { localDay } from './store.js';
import { CLOUD, cloudRows } from './cloud.js';
import { readers } from './readers/index.js';

export const SOURCES = { ...Object.fromEntries(readers.map((r) => [r.id, r.agent.label])), chatgpt: 'ChatGPT', 'claude-ai': 'claude.ai', [CLOUD]: 'Claude cloud' };
// Ce que paie l'abonnement de chaque fournisseur. Un outil à clé API ou à plusieurs fournisseurs (OpenCode…) reste dans les totaux, jamais dans le ratio.
const COVERED = { anthropic: ['claude-code', 'claude-ai', CLOUD], openai: ['codex', 'chatgpt'], google: ['gemini-cli', 'antigravity'] };
// Antigravity fait aussi tourner Claude et GPT, sur l'abonnement de Google : seul l'outil compte, pas le fabricant du modèle.
const pays = (provider, r) => COVERED[provider]?.includes(r.source) && (r.provider === provider || r.source === 'antigravity');
<<<<<<< HEAD
=======
// Les autres abonnements dont l'outil tient un journal lisible ici.
const OTHERS = { copilot: ['copilot-cli'], kimi: ['kimi'], mistral: ['mistral-vibe'], factory: ['droid'] };
>>>>>>> a4d9fde5ae50fe607fc4fe06ee6341732ad79698
const KINDS = { main: 'Conversations', subagent: 'Sous-agents', review: 'Revues automatiques', cloud: 'Fils cloud' };
export const DAYS_PER_MONTH = 365.25 / 12;

// Le résumé tenu par store.js est gardé en mémoire : on ne le relit que si la base a changé.
const cache = new WeakMap();
function rollup(store, pricing) {
  store.refresh();
  const groups = store.get('groups', {}), dates = store.get('cloudDates', {});
  const version = createHash('sha1').update(`${store.db.prepare('PRAGMA data_version').get().data_version}:${store.writes()}:${JSON.stringify([groups, dates])}`).digest('hex').slice(0, 16);
  const hit = cache.get(store);
  if (hit?.version === version && hit.pricing === pricing) return hit;
  // Un jour impossible (horloge déréglée, export fautif) étirerait « Tout » sur des dizaines d'années. Il est ignoré, pas effacé : l'horloge fausse peut être celle de ce Mac.
  const end = localDay(addDays(new Date(), 1)), rows = store.summary().filter((r) => r.day >= '2020-01-01' && r.day <= end);
  // Volume de chaque session de ce Mac à la date du rapport : une session continue souvent après.
  const mine = rows.filter((r) => r.source === 'claude-code');
  const locals = (ts) => [...Map.groupBy(mine.filter((r) => r.start <= ts), (r) => r.sessionId).values()].map((g) => ({
    id: g[0].sessionId, title: g[0].title, ...Object.fromEntries(['output', 'cacheRead', 'cacheWrite'].map((k) => [k, g.reduce((n, r) => n + r[k], 0)])) }));
  const reports = store.reports();
  const cloud = cloudRows(reports, locals, pricing, '1h', dates), low = cloudRows(reports, locals, pricing, '5m', dates);
  // Regroupements choisis dans les réglages : un dossier du Mac et son projet cloud peuvent ne faire qu'un.
  const entry = {
    version, pricing,
    first: rows.reduce((n, r) => Math.min(n, r.start), Infinity), last: rows.reduce((n, r) => Math.max(n, r.end), 0),
    imported: [...Map.groupBy(rows.filter((r) => r.guesses), (r) => r.source)].map(([source, g]) => ({ source, n: g.reduce((n, r) => n + r.guesses, 0) })),
    rows: [...rows, ...cloud.filter((r) => !r.twin)].map((r) => (Object.hasOwn(groups, r.project) ? { ...r, project: groups[r.project] } : r)).map((r) => ({ ...r, session: `${r.source}:${r.sessionId}` })),
    answers: new Map(),
    reports: reports.map((r) => {
      const mine = (list) => list.filter((x) => x.project === r.project && !x.twin), sum = (list) => list.reduce((n, x) => n + x.cost, 0);
      return { project: r.project, ts: r.ts, threads: r.threads.filter((t) => t.name).length,
        onMac: cloud.filter((x) => x.project === r.project && x.twin).length,
        partial: r.threads.some((t) => !t.name), tokens: mine(cloud).reduce((n, x) => n + x.input + x.cacheRead + x.cacheWrite + x.output, 0),
        cost: sum(mine(cloud)), costLow: sum(mine(low)) };
    }),
  };
  cache.set(store, entry);
  return entry;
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
/** Bornes de l'historique, et une version qui ne change que si les données changent. */
export function span(store, pricing) {
  const { version, first, last, imported, reports } = rollup(store, pricing);
  return { version, firstEvent: Number.isFinite(first) ? first : null, lastEvent: last || null, imported, cloud: reports.length };
}
export const cloudReports = (store, pricing) => rollup(store, pricing).reports;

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

// Un fil cloud sans date connue n'a pas de jour : il n'entre que dans l'historique complet (cloud=1).
// Les dates connues le sont à la semaine près : sous sept jours elles n'auraient pas de sens. cloud=0 écarte tout le cloud.
const inDays = (r, range) => r.day >= range.from && r.day <= range.to;
const inRange = (r, range, cloud) => (r.kind === 'cloud' && (cloud === '0' || range.days < 7) ? cloud === '1' && r.day === null : r.day === null ? cloud === '1' : inDays(r, range));
const matches = (q) => {
  const f = ['source', 'project', 'model'].filter((k) => q.get(k)).map((k) => [k, q.get(k)]);
  return (r) => f.every(([k, v]) => r[k] === v);
};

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

function compute(store, q, { settings, pricing, resolveModel }) {
  const { start, ...range } = readRange(q);
  const { rows: all, reports } = rollup(store, pricing);
  const withCloud = q.get('cloud') === '1';
  const everything = all.filter((r) => inRange(r, range, q.get('cloud')));
  const rows = everything.filter(matches(q));
  const prev = { from: localDay(addDays(start, -range.days)), to: localDay(addDays(start, -1)), days: range.days };

  const days = Map.groupBy(rows, (r) => r.day);
  const daily = Array.from({ length: range.days }, (_, i) => {
    const date = localDay(addDays(start, i));
    const bySource = {};
    let cost = 0, tokens = 0;
    for (const r of days.get(date) || []) {
      const t = r.input + r.cacheRead + r.cacheWrite + r.output;
      const s = (bySource[r.source] ??= { cost: 0, tokens: 0 });
      s.cost += r.cost; s.tokens += t; cost += r.cost; tokens += t;
    }
    return { date, bySource, cost, tokens };
  });

  const heat = new Map();
  for (const r of rows) if (r.day && r.hour != null) heat.set(r.wd * 24 + r.hour, (heat.get(r.wd * 24 + r.hour) || 0) + r.cost);

  // La rentabilité porte sur tout l'usage du fournisseur, quels que soient les filtres projet/modèle.
<<<<<<< HEAD
  const subscriptions = settings.subscriptions.map((s) => {
    const covered = (r) => pays(s.provider, r);
=======
  const others = (settings.others ?? []).map((o) => ({ ...o, provider: 'autre', readable: all.some((r) => OTHERS[o.id]?.includes(r.source)) }));
  const subscriptions = [...settings.subscriptions, ...others].map((s) => {
    const covered = s.provider === 'autre' ? (r) => OTHERS[s.id]?.includes(r.source) : (r) => pays(s.provider, r);
>>>>>>> a4d9fde5ae50fe607fc4fe06ee6341732ad79698
    const spent = (test) => everything.reduce((n, r) => (covered(r) && test(r) ? n + r.cost : n), 0);
    // Les rapports cloud n'ont pas de date : leur part est donnée à côté pour que l'interface le signale.
    const apiCost = spent(() => true), undatedCost = spent((r) => !r.day);
    const set = typeof s.monthlyUsd === 'number';
    // Pas d'abonnement compté avant le premier usage connu : « Tout » commence au premier appel, tous fournisseurs confondus.
    // Seulement des rapports sans dates : rien ne dit quand l'usage a commencé, la période entière compte.
    // Un abonnement dont l'usage n'est pas lisible ici suit la période, sans jamais donner de multiple.
    const blind = s.readable === false;
    const first = all.reduce((d, r) => ((blind || covered(r)) && r.day && !(r.day >= d) ? r.day : d), undefined) ?? (undatedCost > 0 ? range.from : range.to);
    const days = first > range.from ? Math.round((parseDay(range.to) - parseDay(first)) / 864e5) + 1 : range.days;
    const periodUsd = set ? (s.monthlyUsd * days) / DAYS_PER_MONTH : null;
    return { ...s, days, periodUsd, apiCost, undatedCost, ratio: periodUsd && !blind ? apiCost / periodUsd : null, saved: set && !blind ? apiCost - periodUsd : null };
  });

  const sourceLabel = (k) => ({ label: SOURCES[k] || k });
  const modelLabel = (k) => ({ label: k.startsWith('cloud:') ? `Claude ${k.slice(6)} (cloud)` : resolveModel(pricing, k)?.label || k });
  const choices = (col, label = () => ({})) => {
    const cost = new Map();
    for (const r of all) cost.set(r[col], (cost.get(r[col]) || 0) + r.cost);
    return [...cost].sort((a, b) => b[1] - a[1]).map(([key]) => ({ key, label: key, ...label(key) }));
  };
  return {
    range,
    totals: totals(rows),
    previous: totals(all.filter((r) => inRange(r, prev, q.get('cloud') === '0' ? '0' : null) && matches(q)(r))),
    daily,
    bySource: grouped(rows, 'source', sourceLabel),
    byModel: grouped(rows, 'model', (k, g) => ({
      ...modelLabel(k), provider: g[0].provider, approx: g.some((r) => r.approx), unpriced: g.some((r) => !r.priced) })),
    byProject: grouped(rows, 'project', (_, g) => ({ sources: uniq(g, 'source') })),
    byKind: grouped(rows, 'kind', (k) => ({ label: KINDS[k] || k })),
    heatmap: [...heat].map(([i, cost]) => [Math.floor(i / 24), i % 24, cost]),
    subscriptions,
    cloud: { included: withCloud, projects: reports.length, cost: reports.reduce((n, r) => n + r.cost, 0), costLow: reports.reduce((n, r) => n + r.costLow, 0),
      skipped: range.days < 7 && all.some((r) => r.kind === 'cloud' && r.day !== null && inDays(r, range)),
      undated: all.reduce((n, r) => (r.day === null ? n + r.cost : n), 0) },
    filters: { sources: choices('source', sourceLabel), projects: choices('project'), models: choices('model', modelLabel) },
  };
}

/** Total mesuré depuis le début, par fournisseur : sert à dire ce qui s'est ajouté entre deux actualisations. */
export function measured(store, pricing) {
  const sum = { openai: 0, anthropic: 0, google: 0, autre: 0 };
  for (const r of rollup(store, pricing).rows) sum[r.provider] = (sum[r.provider] ?? 0) + r.cost - r.estimatedCost;
  return sum;
}

const fold = (s) => (s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function sessions(store, q, { pricing }) {
  const { start, ...range } = readRange(q);
  const term = fold(q.get('q')).trim();
  const match = matches(q);
  const rows = rollup(store, pricing).rows.filter((r) => inRange(r, range, q.get('cloud')) && match(r)
    && (!term || fold(r.title).includes(term) || fold(r.project).includes(term)));
  const int = (k, d, max) => { const n = Number.parseInt(q.get(k), 10); return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : d; };
  const list = [...Map.groupBy(rows, (r) => r.session).values()].map((g) => ({
    id: g[0].sessionId, title: g[0].title, source: g[0].source, project: grouped(g, 'project')[0].key, models: uniq(g, 'model'),
    start: Math.min(...g.map((r) => r.start)), end: Math.max(...g.map((r) => r.end)), ...totals(g),
  })).sort(q.get('sort') === 'recent' ? (a, b) => b.end - a.end : (a, b) => byCost(a, b) || b.end - a.end);
  const offset = int('offset', 0, 1e9);
  return { total: list.length, items: list.slice(offset, offset + int('limit', 50, 500)) };
}
