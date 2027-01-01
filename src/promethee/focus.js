// Le focus croisé avec les tokens : mesurés sur ce Mac, à l'appel près ; estimés pour les fils cloud datés, dont les rapports ne donnent pas l'heure. Ni import, ni autre estimation.
// Un instant n'appartient qu'à une session. Quand deux se chevauchent, il va à celle commencée en dernier : ni l'appel ni le temps ne comptent deux fois.
import { createHash } from 'node:crypto';
import { localDay } from '../store.js';
import { SOURCES, addDays, cloudDays, readRange } from '../queries.js';

const SHORT = 300; // secondes : en dessous, un coût par heure ne veut rien dire
const LIST = 200;

/** Découpe le temps en morceaux disjoints { s, from, to }, dans l'ordre. `list` : sessions par début, la plus longue d'abord à début égal. */
export function segments(list) {
  const out = [], open = [];
  let at = -Infinity;
  const until = (t) => {
    while (open.length && at < t) {
      const s = open.at(-1), to = Math.min(s.end, t);
      if (to > at) { out.push({ s, from: at, to }); at = to; }
      if (s.end <= at) open.pop();
    }
    at = Math.max(at, t);
  };
  for (const s of list) { until(s.start); open.push(s); }
  until(Infinity);
  return out;
}

/**
 * Le temps de focus de chaque jour local : Map(jour → Map(session → secondes)), et `spans`, ses intervalles : Map(jour → [[début, fin]]).
 * Les pauses, dont l'heure est inconnue, sont étalées dans les secondes et comprises dans les intervalles.
 */
function spread(cuts) {
  const days = new Map(), spans = new Map();
  for (const { s, from, to } of cuts) {
    for (let a = from; a < to;) {
      const d = new Date(a), next = Math.min(to, +new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)), key = localDay(d);
      const day = days.get(key) ?? days.set(key, new Map()).get(key);
      day.set(s, (day.get(s) ?? 0) + ((next - a) / (s.end - s.start)) * s.seconds);
      (spans.get(key) ?? spans.set(key, []).get(key)).push([a, next]);
      a = next;
    }
  }
  return { focus: days, spans };
}
/** La part d'un intervalle passée en focus. */
function overlap(spans, start, end) {
  if (end <= start) return spans.some(([a, b]) => start >= a && start < b) ? 1 : 0;
  return spans.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, end) - Math.max(a, start)), 0) / (end - start);
}

export function openFocus(store, pricing, busy) {
  const { db } = store;
  db.exec(`CREATE TABLE IF NOT EXISTS focus_sessions (id TEXT PRIMARY KEY, task TEXT, start INTEGER, "end" INTEGER, seconds INTEGER) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS focus_days (day TEXT PRIMARY KEY, sig TEXT, uses TEXT) WITHOUT ROWID`);
  const st = {
    sessions: db.prepare('SELECT * FROM focus_sessions ORDER BY start, "end" DESC, id'),
    costs: db.prepare(`SELECT day, source, project, model, SUM(cost-estimatedCost) cost, SUM(calls) calls, SUM(input+cacheRead+cacheWrite+output) tokens, MIN(start) first, MAX("end") last
      FROM summary WHERE guesses=0 GROUP BY day, source, project, model`),
    calls: db.prepare(`SELECT ts, source, project, model, cost, input+cacheRead+cacheWrite5m+cacheWrite1h+output tokens
      FROM events WHERE day=? AND ts>=? AND ts<? AND quality<>'estimated' ORDER BY ts`),
    known: db.prepare('SELECT sig, uses FROM focus_days WHERE day=?'),
    keep: db.prepare('INSERT OR REPLACE INTO focus_days VALUES (?,?,?)'),
    version: db.prepare('PRAGMA data_version'),
  };

  let memo = null;
  function load() {
    if (!busy()) store.refresh(); // pendant une analyse, résumer des jours à moitié lus ferait attendre toutes les réponses
    const version = `${st.version.get().data_version}:${store.writes()}`;
    if (memo?.version === version) return memo;
    const cuts = segments(st.sessions.all());
    return memo = { version, cuts, ...spread(cuts), costs: Map.groupBy(st.costs.all(), (r) => r.day), uses: new Map() };
  }

  /**
   * Ce qui a été dépensé pendant le focus un jour donné : [[session, source, projet, modèle, coût, tokens]].
   * Relire les appels d'un jour prend quelques ms : le résultat est gardé tant que ni l'usage du jour ni ses sessions n'ont changé.
   */
  function uses({ cuts, costs, uses: seen }, day) {
    if (seen.has(day)) return seen.get(day);
    const rows = costs.get(day) ?? [], first = Math.min(...rows.map((r) => r.first)), last = Math.max(...rows.map((r) => r.last));
    let lo = 0;
    for (let hi = cuts.length; lo < hi;) { const mid = (lo + hi) >> 1; if (cuts[mid].to > first) hi = mid; else lo = mid + 1; }
    const mine = [];
    for (let i = lo; i < cuts.length && cuts[i].from <= last; i++) mine.push(cuts[i]);
    let list = [];
    if (mine.length) {
      const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
      const sig = createHash('sha1').update(JSON.stringify([first, last, sum('calls'), sum('tokens'), sum('cost'), mine.map((c) => [c.s.id, c.from, c.to])])).digest('hex');
      const kept = st.known.get(day);
      if (kept?.sig === sig) list = JSON.parse(kept.uses);
      else {
        const by = new Map();
        let i = 0;
        for (const c of st.calls.all(day, mine[0].from, mine.at(-1).to)) {
          while (mine[i].to <= c.ts) i++;
          if (mine[i].from > c.ts) continue;
          const key = JSON.stringify([mine[i].s.id, c.source, c.project, c.model]), u = by.get(key) ?? by.set(key, [0, 0]).get(key);
          u[0] += c.cost; u[1] += c.tokens;
        }
        list = [...by].map(([k, u]) => [...JSON.parse(k), ...u]);
        try { st.keep.run(day, sig, JSON.stringify(list)); } catch (e) { if (!store.alone) throw e; } // disque plein : recalculé la prochaine fois
      }
    }
    seen.set(day, list);
    return list;
  }

  const blank = () => ({ seconds: 0, cost: 0, tokens: 0, estimated: 0, dayCost: 0 });
  const done = ({ seconds, cost, tokens, estimated, dayCost }, sessions) => ({ seconds: Math.round(seconds), cost, tokens, estimated, perHour: seconds >= SHORT ? cost / (seconds / 3600) : null, dayCost, sessions });
  const add = (map, key, n) => map.set(key, (map.get(key) ?? 0) + n);
  const ranked = (map) => [...map].sort((a, b) => b[1] - a[1]);

  /**
   * Mêmes filtres que l'aperçu. Ils portent sur le coût : Promethee ne sait pas quel outil a servi, le temps de focus reste entier.
   * Un rapport cloud donne un cumul par fil, sans dire quand. Le fil est réparti à parts égales entre son début et sa fin, ou sur les jours entiers de sa semaine quand on ne sait que ça,
   * et la part qui tombe pendant le focus s'ajoute, comptée à part dans `estimated`. Mêmes périodes que l'aperçu. Une session ne garde que ce qui est mesuré.
   */
  function read(q, now = new Date()) {
    const { start, ...range } = readRange(q, now), data = load(), groups = store.get('groups', {});
    const project = (p) => (Object.hasOwn(groups, p) ? groups[p] : p), want = ['source', 'project', 'model'].map((k) => q.get(k));
    const match = (s, p, m) => (!want[0] || s === want[0]) && (!want[1] || project(p) === want[1]) && (!want[2] || m === want[2]);
    const cloud = q.get('cloud') === '0' ? new Map() : cloudDays(store, pricing());
    const all = blank(), found = new Map(), byId = new Map(data.cuts.map((c) => [c.s.id, c.s]));
    const daily = Array.from({ length: range.days }, (_, i) => {
      const date = localDay(addDays(start, i)), f = blank(), here = new Set(), by = {};
      const entry = (s) => { here.add(s); return found.get(s) ?? found.set(s, { ...blank(), sources: new Map(), projects: new Map() }).get(s); };
      for (const r of data.costs.get(date) ?? []) if (match(r.source, r.project, r.model)) f.dayCost += r.cost;
      for (const [s, seconds] of data.focus.get(date) ?? []) { entry(s).seconds += seconds; f.seconds += seconds; }
      for (const [id, source, p, model, cost, tokens] of uses(data, date)) {
        const e = entry(byId.get(id));
        if (!match(source, p, model)) continue;
        e.cost += cost; e.tokens += tokens; f.cost += cost; f.tokens += tokens; by[source] = (by[source] ?? 0) + cost;
        add(e.sources, source, cost); add(e.projects, project(p), cost);
      }
      for (const s of here) found.get(s).dayCost += f.dayCost;
      const midnight = +addDays(start, i).setHours(0, 0, 0, 0), spans = data.spans.get(date) ?? [], whole = overlap(spans, midnight, +addDays(new Date(midnight), 1));
      for (const r of cloud.get(date) ?? []) {
        if ((range.days < 7 && !r.exact) || !match(r.source, r.folder, r.model)) continue;
        f.dayCost += r.cost;
        const share = r.exact ? overlap(spans, r.start, r.end) : whole;
        if (!share) continue;
        const cost = r.cost * share;
        f.cost += cost; f.estimated += cost; f.tokens += (r.input + r.cacheRead + r.cacheWrite + r.output) * share; by[r.source] = (by[r.source] ?? 0) + cost;
      }
      for (const k of Object.keys(all)) all[k] += f[k];
      return { date, ...done(f, here.size), bySource: by };
    });
    const sessions = [...found].sort(([a, x], [b, y]) => (q.get('sort') === 'cost' && y.cost - x.cost) || b.start - a.start || b.end - a.end).slice(0, LIST).map(([s, e]) => ({ id: s.id, task: s.task, start: s.start, end: s.end,
      sources: ranked(e.sources).map(([key, cost]) => ({ key, label: SOURCES[key] ?? key, cost })), projects: ranked(e.projects).map(([label, cost]) => ({ label, cost })), ...done(e, 1) }));
    return { range, totals: done(all, found.size), daily, sessions };
  }

  /** Les projets d'un jour, du plus cher au moins cher, sous les noms choisis dans l'app. Mesurés seulement ; ce qui n'a pas de projet n'en est pas un. */
  function projects(date) {
    const groups = store.get('groups', {}), by = new Map();
    for (const r of load().costs.get(date) ?? []) if (!/^Sans projet$|\(hors projet\)$/.test(r.project)) add(by, Object.hasOwn(groups, r.project) ? groups[r.project] : r.project, r.cost);
    return ranked(by).map(([name]) => name);
  }

  return {
    read, projects,
    /** Prépare tous les jours en laissant répondre le service : le premier affichage de « Tout » n'attend pas. */
    async warm() { for (const day of load().focus.keys()) { if (busy()) return; uses(load(), day); await new Promise(setImmediate); } },
  };
}
