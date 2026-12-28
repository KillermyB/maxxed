// Des historiques tirés au hasard, et leurs chiffres recalculés ici par un second calcul, sans base ni résumé : une simple boucle sur les appels.
// Les deux doivent dire la même chose, dans tous les fuseaux, à tous les changements d'heure et d'année. Plus de tirages : TMT_TIRAGES=500 node --test test/hasard.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { group, measured, overview, sessions, span, ungroup } from '../src/queries.js';
import { openStore } from '../src/store.js';
import { loadPricing, resolveModel } from '../src/pricing.js';
import { dice } from './aide.js';
import { openFocus } from '../src/promethee/focus.js';

const RUNS = Number(process.env.TMT_TIRAGES) || 24, ZONES = ['Europe/Zurich', 'America/New_York', 'Pacific/Auckland', 'Asia/Kolkata', 'America/Santiago', 'Australia/Lord_Howe', 'UTC'];
const DAY = 864e5, pricing = loadPricing();
const TOOLS = [['claude-code', 'anthropic'], ['codex', 'openai'], ['gemini-cli', 'google'], ['opencode', 'anthropic'], ['opencode', 'openai'], ['antigravity', 'anthropic'], ['chatgpt', 'openai'], ['droid', 'autre']];
const COVERS = { anthropic: ['claude-code', 'claude-ai', 'claude-cloud'], openai: ['codex', 'chatgpt'], google: ['gemini-cli', 'antigravity'] };

const pad = (n) => String(n).padStart(2, '0');
const dayOf = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const shift = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10); // le calendrier, sans fuseau
const count = (from, to) => (Date.parse(to) - Date.parse(from)) / DAY + 1;
const price = (e) => {
  const input = e.input * 2, cacheRead = e.cacheRead / 5, cacheWrite = e.cacheWrite5m * 3 + e.cacheWrite1h * 4, output = e.output * 10, other = (e.webSearches || 0) * 7;
  const priced = e.model !== 'sans-tarif', all = [input, cacheRead, cacheWrite, output, other].map((v) => (priced ? v : 0));
  return { cost: all.reduce((a, b) => a + b), parts: { input: all[0], cacheRead: all[1], cacheWrite: all[2], output: all[3], other: all[4] }, noCacheCost: all.reduce((a, b) => a + b) * 1.5, priced, approx: e.model === 'voisin' };
};
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b)), `${what} : ${a} au lieu de ${b}`);

/** Les instants où un calcul de jour se trompe : autour de minuit, des changements d'heure, du Nouvel An, du 29 février. */
function moment(d, now) {
  if (d.chance(0.35)) return Math.round(now - d.next() ** 2 * 420 * DAY);
  const [y, m, day] = d.pick([[2026, 11, 31], [2026, 0, 1], [2025, 11, 31], [2026, 2, 29], [2026, 9, 25], [2026, 10, 1], [2026, 2, 8], [2026, 3, 5], [2026, 8, 27], [2026, 8, 6], [2024, 1, 29]]);
  return Math.min(now, +new Date(y, m, day, d.pick([0, 0, 1, 2, 3, 12, 23, 23, 24, 25]), d.int(0, 59), d.int(0, 59), d.int(0, 999)));
}

/** Le même historique deux fois : dans la base, par petits envois, et dans une simple liste. mixed : des estimations partout ; sinon, comme dans la vraie vie, seulement dans les imports. */
function history(d, now, { mixed = true } = {}) {
  const store = openStore(':memory:'), kept = new Map(), files = d.int(1, 9), all = [];
  for (let f = 0; f < files; f++) {
    const file = { path: `/journal-${f}`, size: 1, mtimeMs: 1, offset: 1, carry: null };
    for (let pass = d.int(1, 3); pass > 0; pass--) {
      const reset = d.chance(0.25), events = Array.from({ length: d.int(0, 45) }, () => {
        const [source, provider] = d.pick(TOOLS), again = all.length && d.chance(0.12) ? d.pick(all) : null;
        const e = { id: again?.id ?? `${f}-${pass}-${all.length}-${d.int(0, 1e9)}`, ts: again && d.chance(0.8) ? again.ts : moment(d, now), source: again?.source ?? source, provider: again?.provider ?? provider,
          model: d.pick(['grand', 'petit', 'voisin', 'sans-tarif']), project: d.pick(['Barque', 'Phare', 'Quai', 'Île']), sessionId: `s${d.int(0, 12)}`, kind: d.pick(['main', 'main', 'subagent', 'review']),
          input: d.int(0, 90), cacheRead: d.int(0, 9000), cacheWrite5m: d.int(0, 300), cacheWrite1h: d.int(0, 300), output: d.int(0, 400), reasoning: d.int(0, 50), webSearches: d.int(0, 1), quality: (mixed ? d.chance(0.15) : (again?.source ?? source) === 'chatgpt') ? 'estimated' : 'measured' };
        all.push(e);
        return e;
      });
      if (reset) for (const [id, e] of kept) if (e.file === file.path) kept.delete(id);
      for (const e of events) { const was = kept.get(e.id); if (!was || e.output >= was.output) kept.set(e.id, { ...e, file: was?.file ?? file.path }); }
      store.commit('essai', { file, reset, events }, price);
      if (d.chance(0.3)) overview(store, new URLSearchParams(), context()); // des lectures au milieu : le résumé se tient à jour par morceaux
    }
  }
  return { store, calls: [...kept.values()].map((e) => ({ ...e, ...price(e), day: dayOf(e.ts), tokens: e.input + e.cacheRead + e.cacheWrite5m + e.cacheWrite1h + e.output })) };
}
const SUBS = [{ provider: 'anthropic', label: 'A', monthlyUsd: 100 }, { provider: 'openai', label: 'O', monthlyUsd: 20 }, { provider: 'google', label: 'G', monthlyUsd: null }];
const context = () => ({ settings: { subscriptions: SUBS, others: [] }, pricing, resolveModel });
const sum = (list, k) => list.reduce((n, x) => n + x[k], 0);
const by = (list, k) => { const m = {}; for (const e of list) m[e[k]] = (m[e[k]] ?? 0) + e.cost; return m; };
function period(d, today) {
  const to = shift(today, -d.pick([0, 0, 0, 1, 27, 58, d.int(0, 420)]));
  return { from: shift(to, 1 - d.pick([1, 1, 2, 7, 28, 30, 31, 365, d.int(1, 420)])), to };
}

test('historiques au hasard : chaque chiffre est celui d’un second calcul', () => {
  const zone = process.env.TZ, now = Date.now();
  try {
    for (let run = 0; run < RUNS; run++) {
      process.env.TZ = ZONES[run % ZONES.length];
      const d = dice(run + 1), { store, calls } = history(d, now), today = dayOf(now), groups = {};
      for (let ask = 0; ask < 14; ask++) {
        if (d.chance(0.2)) { const from = d.pick(['Barque', 'Quai']); if (groups[from]) { ungroup(store, from); delete groups[from]; } else { group(store, from, 'Phare'); groups[from] = 'Phare'; } }
        const { from, to } = period(d, today), want = { ...(d.chance(0.3) && { source: d.pick(TOOLS)[0] }), ...(d.chance(0.3) && { project: d.pick(['Barque', 'Phare', 'Quai']) }), ...(d.chance(0.2) && { model: d.pick(['grand', 'voisin']) }) };
        const where = `tirage ${run + 1}, ${process.env.TZ}, ${from} au ${to}, ${JSON.stringify(want)}`, q = new URLSearchParams({ from, to, ...want });
        const filed = calls.map((e) => ({ ...e, project: groups[e.project] ?? e.project })), fits = (e) => Object.entries(want).every(([k, v]) => e[k] === v);
        const inside = (a, z) => filed.filter((e) => e.day >= a && e.day <= z), mine = inside(from, to).filter(fits), days = count(from, to);
        const o = overview(store, q, context()), t = o.totals;
        assert.equal(o.range.days, days, where); assert.equal(t.calls, mine.length, `appels, ${where}`);
        for (const k of ['cost', 'tokens', 'output', 'reasoning', 'input', 'cacheRead']) near(t[k], sum(mine, k), `${k}, ${where}`);
        near(t.estimatedCost, sum(mine.filter((e) => e.quality === 'estimated'), 'cost'), `estimé, ${where}`);
        near(t.unpricedTokens, sum(mine.filter((e) => !e.priced), 'tokens'), `sans tarif, ${where}`);
        near(t.cacheSavings, sum(mine, 'noCacheCost') - sum(mine, 'cost'), `cache évité, ${where}`);
        near(Object.values(t.costParts).reduce((a, b) => a + b), t.cost, `postes, ${where}`);
        assert.equal(t.sessions, new Set(mine.map((e) => `${e.source} ${e.sessionId}`)).size, `sessions, ${where}`);
        near(o.previous.cost, sum(inside(shift(from, -days), shift(from, -1)).filter(fits), 'cost'), `période d’avant, ${where}`);
        assert.deepEqual(o.daily.map((x) => x.date), Array.from({ length: days }, (_, i) => shift(from, i)), `jours, ${where}`);
        const perDay = by(mine, 'day');
        for (const x of o.daily) { near(x.cost, perDay[x.date] ?? 0, `${x.date}, ${where}`); near(x.cost, Object.values(x.bySource).reduce((n, v) => n + v.cost, 0), `sources du ${x.date}, ${where}`); }
        for (const [list, k] of [[o.bySource, 'source'], [o.byModel, 'model'], [o.byProject, 'project'], [o.byKind, 'kind']]) {
          const own = by(mine, k);
          assert.deepEqual(list.map((x) => x.key).sort(), Object.keys(own).sort(), `${k}, ${where}`);
          for (const x of list) near(x.cost, own[x.key], `${k} ${x.key}, ${where}`);
        }
        const hours = {}; for (const e of mine) { const at = new Date(e.ts), key = `${(at.getDay() + 6) % 7}-${at.getHours()}`; hours[key] = (hours[key] ?? 0) + e.cost; }
        assert.equal(o.heatmap.length, Object.keys(hours).length, `heures, ${where}`);
        for (const [wd, hr, cost] of o.heatmap) near(cost, hours[`${wd}-${hr}`], `heure ${wd}-${hr}, ${where}`);
        for (const s of o.subscriptions) {
          const covered = filed.filter((e) => COVERS[s.provider].includes(e.source) && (e.provider === s.provider || e.source === 'antigravity')), first = covered.map((e) => e.day).sort()[0] ?? to;
          near(s.apiCost, sum(covered.filter((e) => e.day >= from && e.day <= to), 'cost'), `abonnement ${s.provider}, ${where}`);
          const paid = first > to ? 0 : count(first > from ? first : from, to);
          assert.equal(s.days, paid, `jours payés ${s.provider}, premier usage ${first}, ${where}`);
          if (s.monthlyUsd) near(s.periodUsd, (s.monthlyUsd * paid * 12) / 365.25, `prix ${s.provider}, ${where}`); else assert.equal(s.periodUsd, null);
        }
        // La liste des sessions, page après page, redonne le même total.
        let seen = 0, cost = 0; const ids = new Set();
        for (let offset = 0, total = 1; offset < total; offset += 7) {
          const page = sessions(store, new URLSearchParams({ ...Object.fromEntries(q), limit: 7, offset, ...(run % 2 && { sort: 'recent' }) }), context());
          total = page.total;
          for (const s of page.items) { seen++; cost += s.cost; ids.add(`${s.source} ${s.id}`); assert.ok(dayOf(s.start) >= from && dayOf(s.end) <= to, `dates de session, ${where}`); }
        }
        assert.equal(seen, t.sessions, `pages, ${where}`); assert.equal(ids.size, seen, `session en double, ${where}`); near(cost, t.cost, `somme des sessions, ${where}`);
      }
      const all = measured(store, pricing), sure = calls.filter((e) => e.quality === 'measured');
      for (const p of ['anthropic', 'openai', 'google', 'autre']) near(all[p], sum(sure.filter((e) => e.provider === p), 'cost'), `compteur ${p}, tirage ${run + 1}`);
      const { firstEvent, lastEvent } = span(store, pricing), times = calls.map((e) => e.ts);
      assert.equal(firstEvent, times.length ? Math.min(...times) : null); assert.equal(lastEvent, times.length ? Math.max(...times) : null);
      store.close();
    }
  } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
});

/** Un rapport d'usage inventé, et des dates pour une partie de ses fils : au jour, à l'heure, ou aucune. */
function reports(d, now) {
  const list = [], dates = {}, starts = {};
  for (const project of ['Barque', 'Nuage', 'Vent'].slice(0, d.int(1, 3))) {
    const ts = Math.round(now - d.next() * 40 * DAY), known = [];
    const threads = Array.from({ length: d.int(1, 6) }, (_, i) => ({ name: `${project} ${i}`, model: d.pick(['Opus', 'Sonnet']), input: d.int(0, 5000), output: d.int(100, 90000), cacheRead: d.int(0, 9e6), cacheWrite: d.int(0, 9e5) }));
    for (const { name } of threads) {
      const a = moment(d, ts), b = Math.min(ts, a + Math.round(d.next() * 9 * DAY));
      if (d.chance(0.35)) known.push({ name, from: new Date(a).toISOString(), to: new Date(b).toISOString() }); else if (d.chance(0.4)) known.push({ name, from: dayOf(a), to: dayOf(b) });
    }
    list.push({ project, ts, total: null, threads });
    if (known.length) dates[project] = known; else if (d.chance(0.6)) starts[project] = dayOf(ts - d.int(0, 200) * DAY);
  }
  return { list, dates, starts };
}

test('projets cloud au hasard : rien ne se perd ni ne se double d’une période à l’autre', () => {
  const zone = process.env.TZ, now = Date.now();
  try {
    for (let run = 0; run < RUNS; run++) {
      process.env.TZ = ZONES[run % ZONES.length];
      const d = dice(9000 + run), { store, calls } = history(d, now), { list, dates, starts } = reports(d, now), today = dayOf(now), where = `tirage ${run + 1}, ${process.env.TZ}`;
      for (const r of list) store.saveReport(r);
      store.set('cloudDates', dates); store.set('cloudStarts', starts);
      const ask = (from, to, more = {}) => overview(store, new URLSearchParams({ from, to, ...more }), context());
      // Tout l'historique, comme la page le demande : du premier usage connu à aujourd'hui.
      const { firstDay } = span(store, pricing), cloud = ask(today, today, { cloud: 1 }).cloud.cost, whole = ask(firstDay, today, { cloud: 1 });
      near(whole.totals.cost, sum(calls, 'cost') + cloud, `« Tout » contient tout, ${where}`);
      near(whole.daily.reduce((n, x) => n + x.cost, 0) + whole.cloud.undated, whole.totals.cost, `jours et sans date, ${where}`);
      near(whole.cloud.weekly + whole.cloud.timed + whole.cloud.loose + whole.cloud.undated, cloud, `sortes de dates, ${where}`);
      for (const k of ['bySource', 'byModel', 'byProject', 'byKind']) near(sum(whole[k], 'cost'), whole.totals.cost, `${k}, ${where}`);
      const found = sessions(store, new URLSearchParams({ from: firstDay, to: today, cloud: 1, limit: 500 }), context());
      near(sum(found.items, 'cost'), whole.totals.cost, `sessions, ${where}`); assert.equal(found.total, whole.totals.sessions, where);
      // Des morceaux d'une semaine au moins, bout à bout, redonnent la période entière.
      const from = shift(today, -d.int(60, 420)), whole2 = ask(from, today);
      let cost = 0;
      for (let a = from; a <= today;) { let z = shift(a, d.int(6, 40)); if (count(z, today) < 8) z = today; cost += ask(a, z).totals.cost; a = shift(z, 1); }
      near(cost, whole2.totals.cost, `morceaux, ${where}`);
      near(whole2.daily.reduce((n, x) => n + x.cost, 0), whole2.totals.cost, `jours, ${where}`);
      const half = shift(today, -d.int(30, 90)), len = count(half, today);
      near(ask(half, today).previous.cost, ask(shift(half, -len), shift(half, -1)).totals.cost, `période d’avant, ${where}`);
      near(ask(from, today, { cloud: 0 }).totals.cost, sum(calls.filter((e) => e.day >= from), 'cost'), `sans cloud, ${where}`);
      store.close();
    }
  } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
});

test('focus au hasard : chaque appel va à la session commencée en dernier, une seule fois', () => {
  const zone = process.env.TZ, now = Date.now();
  try {
    for (let run = 0; run < RUNS; run++) {
      process.env.TZ = ZONES[run % ZONES.length];
      const d = dice(50_000 + run), { store, calls } = history(d, now, { mixed: false }), focus = openFocus(store, () => pricing, () => false), today = dayOf(now), list = [];
      const add = store.db.prepare('INSERT OR REPLACE INTO focus_sessions VALUES (?,?,?,?,?)');
      for (let i = d.int(0, 60); i > 0; i--) {
        const near = calls.length && d.chance(0.8) ? d.pick(calls).ts - d.int(0, 9e6) : moment(d, now), start = Math.floor(near / 1000) * 1000, end = start + d.int(60, d.chance(0.1) ? 100_000 : 9000) * 1000;
        list.push({ id: `f${String(i).padStart(3, '0')}`, start, end, seconds: Math.round((end - start) / 1000 * (0.5 + d.next() / 2)) });
      }
      store.tx(() => { for (const s of list) add.run(s.id, 'Écrire', s.start, s.end, s.seconds); });
      // À début égal, la plus courte passe devant ; à durée égale, la dernière par son nom.
      const owner = (t) => list.filter((s) => s.start <= t && t < s.end).sort((a, b) => b.start - a.start || a.end - b.end || (a.id < b.id ? 1 : -1))[0];
      const sure = calls.filter((e) => e.quality === 'measured');
      for (let ask = 0; ask < 5; ask++) {
        const { from, to } = period(d, today), want = d.chance(0.4) ? { source: d.pick(TOOLS)[0] } : {}, where = `tirage ${run + 1}, ${process.env.TZ}, ${from} au ${to}, ${JSON.stringify(want)}`;
        const r = focus.read(new URLSearchParams({ from, to, ...want })), fits = (e) => !want.source || e.source === want.source;
        const mine = sure.filter((e) => e.day >= from && e.day <= to && fits(e) && owner(e.ts));
        near(r.totals.cost, sum(mine, 'cost'), `coût en focus, ${where}`); near(r.totals.tokens, sum(mine, 'tokens'), `tokens en focus, ${where}`);
        near(r.totals.dayCost, sum(sure.filter((e) => e.day >= from && e.day <= to && fits(e)), 'cost'), `coût du jour, ${where}`);
        near(sum(r.daily, 'cost'), r.totals.cost, `jours, ${where}`); if (r.totals.sessions <= 200) near(sum(r.sessions, 'cost'), r.totals.cost, `sessions, ${where}`);
        for (const s of r.sessions) near(s.cost, sum(mine.filter((e) => owner(e.ts).id === s.id), 'cost'), `session ${s.id}, ${where}`);
        assert.ok(r.daily.every((x) => x.seconds <= 25 * 3600), `plus de 25 h dans un jour, ${where}`);
      }
      store.close();
    }
  } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
});
