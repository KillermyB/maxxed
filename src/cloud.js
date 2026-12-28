// Rapports d'usage des projets Claude (réglages du projet > Usage), collés tels quels par l'utilisateur.
// Un rapport est un cumul à une date donnée : le suivant remplace le précédent. Il ne contient ni dates par fil,
// ni version exacte du modèle, ni durée du cache.
import { costOf } from './pricing.js';
import { localDay } from './store.js';

export const CLOUD = 'claude-cloud';
// La version n'est pas indiquée : on chiffre au tarif de la version actuelle de chaque famille.
const FAMILY = { opus: 'claude-opus-5-6', fable: 'claude-fable-5-2', sonnet: 'claude-sonnet-5-6', haiku: 'claude-haiku-5-5' };
const UNIT = { '': 1, K: 1e3, M: 1e6, B: 1e9 };
const NUM = String.raw`([\d.,]+)([KMB]?)`;
const USAGE = String.raw`${NUM} in / ${NUM} out / ${NUM} cache read / ${NUM} cache write`;
const count = (n, u) => Math.round(Number(n.replaceAll(',', '')) * UNIT[u]);
const KEYS = ['input', 'output', 'cacheRead', 'cacheWrite'];
const usage = (m, at) => Object.fromEntries(KEYS.map((k, i) => [k, count(m[at + 2 * i], m[at + 1 + 2 * i])]));
const bad = (message) => Object.assign(new Error(message), { status: 400 });

export const looksLikeReport = (text) => /Project usage report \(/.test(text);

export function parseReports(text) {
  const blocks = String(text).replaceAll('\r', '').split(/(?=Project usage report \()/).filter(looksLikeReport);
  if (!blocks.length) throw bad('Rapport non reconnu. Il doit commencer par « Project usage report ».');
  return blocks.map((block) => {
    const ts = Date.parse(/Project usage report \(([^)]+)\)/.exec(block)[1]);
    const project = /^\s*Project:\s*(.+?)\s*$/m.exec(block)?.[1];
    if (!project || !Number.isFinite(ts)) throw bad('Rapport incomplet : la date ou le nom du projet manque.');
    const total = new RegExp(String.raw`^\s*Tokens:.*\(${USAGE}\)`, 'm').exec(block);
    const models = [...block.matchAll(new RegExp(String.raw`^\s*[-•*] (.+?) \((\d+)\): ${USAGE}\s*$`, 'gm'))]
      .map((m) => ({ model: m[1], ...usage(m, 3) }));
    const threads = [...block.matchAll(new RegExp(String.raw`^\s*[-•*] (.+) \[([^\]]+)\](?: \([^)]*\))*: .*· ${USAGE}\s*$`, 'gm'))]
      .map((m) => ({ name: m[1], model: m[2], ...usage(m, 3) }));
    if (!threads.length && !models.length) throw bad(`Aucun fil lisible dans le rapport « ${project} ».`);
    // Rapport coupé au collage : ce qui manque par rapport aux totaux par modèle est gardé sur une ligne à part.
    for (const m of models) {
      const rest = { name: null, model: m.model };
      let missing = false;
      for (const k of KEYS) {
        const got = threads.filter((t) => t.name && t.model === m.model).reduce((s, t) => s + t[k], 0);
        rest[k] = Math.max(0, m[k] - got);
        if ((k === 'output' || k === 'cacheRead') && rest[k] > m[k] * 0.03) missing = true;
      }
      if (missing) threads.push(rest);
    }
    return { project, ts, total: total && usage(total, 1), threads };
  });
}

export function saveReports(store, reports) {
  // Collage de plusieurs rapports : le plus récent de chaque projet compte, les plus anciens sont ignorés.
  const known = new Map(store.reports().map((r) => [r.project, r.ts])), latest = new Map();
  for (const r of reports) if (r.ts >= (latest.get(r.project)?.ts ?? known.get(r.project) ?? 0)) latest.set(r.project, r);
  if (!latest.size) throw Object.assign(new Error('Des rapports plus récents de ces projets sont déjà importés.'), { status: 409 });
  for (const r of latest.values()) store.saveReport(r);
  return [...latest.keys()];
}

const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(a, b);
/** Un fil lancé sur ce Mac figure aussi dans le rapport du projet : il est déjà mesuré par les journaux.
 *  Même titre et volume proche, ou les trois compteurs identiques à l'arrondi près. */
export function localTwin(thread, locals) {
  return locals.find((l) => (thread.name && l.title?.trim() === thread.name.trim() && near(l.output, thread.output, 0.25) && near(l.cacheRead, thread.cacheRead, 0.25))
    || (thread.output > 1000 && ['output', 'cacheRead', 'cacheWrite'].every((k) => near(l[k], thread[k], 0.006)))) ?? null;
}

// Un jour, ou une heure avec son fuseau : « 2026-12-20 », « 2026-12-20T14:03:00Z ».
const MOMENT = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/, timed = (d) => d.includes('T');
/** Dates par fil, connues à part des rapports : { projet: [{ name, from, to }] }, au jour ou à l'heure près. */
export function checkDates(dates) {
  if (!dates || typeof dates !== 'object' || Array.isArray(dates)) throw bad('Dates des fils manquantes.');
  return Object.fromEntries(Object.entries(dates).map(([project, list]) => {
    if (!Array.isArray(list)) throw bad(`Dates illisibles pour « ${project} ».`);
    return [project, list.map(({ name, from, to = from }) => {
      if (typeof name !== 'string' || !MOMENT.test(from) || !MOMENT.test(to) || timed(from) !== timed(to) || !(Date.parse(from) <= Date.parse(to))) throw bad(`Dates illisibles pour « ${name} ».`);
      return { name: name.trim(), from, to };
    })];
  }));
}
/** Le jour où un projet a commencé, dit par la personne : { projet, jour }, ou un jour vide pour l'oublier. */
export function checkStart(input, reports) {
  const project = input?.project, from = input?.from || null, report = reports.find((r) => r.project === project);
  if (!report) throw bad('Projet inconnu.');
  if (from && !(typeof from === 'string' && MOMENT.test(from) && !timed(from) && from >= '2020-01-01' && localDay(new Date(`${from}T12:00:00`)) === from)) throw bad('Date illisible.');
  if (from && from > localDay(new Date(report.ts))) throw bad('Ce jour est après le relevé du projet.');
  return { project, from };
}
/** La période d'un projet, pour ses fils sans date : de son premier fil daté à sa dernière activité, sinon depuis le jour donné par la personne. */
function lifetime(known, start, ts) {
  const seen = known.filter((d) => Date.parse(d.from) <= ts), rough = seen.some((d) => !timed(d.from)), last = localDay(new Date(ts));
  if (!seen.length) return start && start <= last ? { from: start, to: last } : null;
  // Une seule date au jour, et toute la période se compte en jours.
  const cut = (d) => (rough && timed(d) ? localDay(new Date(d)) : d), edge = (k, later) => seen.map((d) => cut(d[k])).reduce((a, b) => (Date.parse(b) > Date.parse(a) === later ? b : a));
  const from = edge('from', false), to = edge('to', true);
  return { from, to: rough && to > last && from <= last ? last : to };
}
const SPREAD = ['cost', 'input', 'cacheRead', 'cacheWrite', 'output', 'pInput', 'pRead', 'pWrite', 'pOutput', 'cacheSavings', 'estimatedCost', 'unpricedTokens'];
// Un titre recopié change volontiers d'espaces : insécables, doubles, en bout de ligne.
const same = (title) => title.normalize('NFC').replace(/\s+/g, ' ').trim();
const part = (row, day, start, end, share) => ({ ...row, day, start, end, ...Object.fromEntries(SPREAD.map((k) => [k, row[k] * share])) });
/** Un fil daté est réparti à parts égales entre son premier et son dernier jour ; à la minute, entre ses deux heures, sans dépasser le rapport. `exact` : ses heures sont connues. */
function spread(row, span) {
  if (timed(span.from)) {
    const from = Date.parse(span.from), to = Math.max(from, Math.min(row.end, Date.parse(span.to))), out = [];
    for (let a = from; out.length < 3660;) {
      const d = new Date(a), b = Math.min(to, +new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
      if (b > a || to === from) out.push({ ...part(row, localDay(d), a, b, to > from ? (b - a) / (to - from) : 1), exact: true });
      if (b >= to) break;
      a = b;
    }
    return out;
  }
  const days = [];
  for (let d = new Date(`${span.from}T12:00:00`); localDay(d) <= span.to && days.length < 3660; d.setDate(d.getDate() + 1)) days.push([localDay(d), +d]);
  return days.map(([day, ts]) => part(row, day, ts, ts, 1 / days.length));
}

/** Lignes au format du résumé de queries.js. Le rapport ne donne pas de dates : un fil inconnu de `dates` est réparti sur la période de son projet (`loose`), et reste sans jour si elle est inconnue aussi. */
export function cloudRows(reports, localsAt, pricing, ttl = '1h', dates = {}, starts = {}) {
  return reports.flatMap((r) => { const locals = localsAt(r.ts), known = [...(Object.hasOwn(dates, r.project) ? dates[r.project] : [])], life = lifetime(known, Object.hasOwn(starts, r.project) ? starts[r.project] : null, r.ts); return r.threads.flatMap((t, i) => {
    // Deux fils peuvent porter le même titre : chaque date ne sert qu'une fois.
    const at = t.name ? known.findIndex((d) => same(d.name) === same(t.name) && !(timed(d.from) && Date.parse(d.from) > r.ts)) : -1, span = at < 0 ? null : known.splice(at, 1)[0];
    const twin = localTwin(t, locals);
    const family = t.model.toLowerCase().split(/[\s-]/)[0];
    const c = costOf(pricing, { aggregate: true, model: FAMILY[family] ?? t.model, ts: r.ts, input: t.input, cacheRead: t.cacheRead, output: t.output,
      cacheWrite1h: ttl === '1h' ? t.cacheWrite : 0, cacheWrite5m: ttl === '1h' ? 0 : t.cacheWrite });
    const row = {
      day: null, source: CLOUD, provider: 'anthropic', model: `cloud:${t.model}`, project: r.project, kind: 'cloud', sessionId: `${r.project}#${i}`,
      title: t.name ?? 'Fils absents du rapport collé', start: r.ts, end: r.ts, twin,
      cost: c.cost, input: t.input, cacheRead: t.cacheRead, cacheWrite: t.cacheWrite, output: t.output, reasoning: 0, calls: 0,
      pInput: c.parts.input, pRead: c.parts.cacheRead, pWrite: c.parts.cacheWrite, pOutput: c.parts.output, pOther: 0,
      cacheSavings: c.noCacheCost - c.cost, estimatedCost: c.cost, unpricedTokens: c.priced ? 0 : t.input + t.cacheRead + t.cacheWrite + t.output,
      approx: 0, priced: c.priced ? 1 : 0,
    };
    if (twin || !(span ?? life)) return [row];
    return span ? spread(row, span) : spread({ ...row, loose: true }, life);
  }); });
}
