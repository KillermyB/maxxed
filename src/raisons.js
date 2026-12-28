// Pourquoi une session a coûté cher, d'après ses appels un par un : contexte trop long, cache perdu, mode rapide, modèle.
// Chaque économie est le même appel recalculé au tarif sans ce défaut (costOf), jamais une moyenne. Voir docs/CONTRAT.md, « Raisons ».
import { Worker } from 'node:worker_threads';
import { costOf } from './pricing.js';

/** Au-delà, un fil neuf ou un résumé vaut mieux : c'est le plafond avec lequel l'appel est recalculé. */
export const LONG = 150_000;
const MIN = 60_000;

// --- Le modèle qui ferait le même travail pour moins cher -----------------------

const FAMILY = /^(?:claude|gpt)-(?:[\d.]+-)?(fable|mythos|opus|sonnet|haiku|astra|sol|terra|luna)\b/;
const BELOW = { fable: 'opus', mythos: 'opus', opus: 'sonnet', astra: 'sol' }; // un seul cran, et jamais vers un petit modèle
const family = (id) => FAMILY.exec(id)?.[1];
const RATES = ['input', 'cacheRead', 'cacheWrite5m', 'cacheWrite1h', 'output'];
const cheaper = (a, b) => { const [x, y] = [a.periods.at(-1), b.periods.at(-1)]; return RATES.every((k) => x[k] <= y[k]) && RATES.some((k) => x[k] < y[k]); };
/** Le plus récent de la même famille s'il coûte moins (« recent »), sinon le cran en dessous (« cran »). Dans pricing.json, le plus récent d'une famille vient en premier. */
export function cheaperModel(pricing, model) {
  const mine = family(model.id), newest = (name) => pricing.models.find((m) => m.provider === model.provider && family(m.id) === name);
  if (!mine) return null;
  const recent = newest(mine), below = BELOW[mine] && newest(BELOW[mine]);
  return recent !== model && cheaper(recent, model) ? { id: recent.id, label: recent.label, kind: 'recent' }
    : below && cheaper(below, model) ? { id: below.id, label: below.label, kind: 'cran' } : null;
}

// --- Une session, appel par appel -------------------------------------------------

/** Combien de temps le fournisseur garde le cache, d'après sa documentation ; pour Claude, d'après la durée réellement écrite. */
const kept = (e, hour) => (e.provider === 'anthropic' ? (hour ? 60 : 5) : e.provider === 'openai' ? 30 : 60) * MIN;

const part = (e) => ({ day: e.day, model: e.model, project: e.project, cost: 0, calls: 0, context: 0, peak: 0, over: 0, longUsd: 0, back: 0, backUsd: 0, swap: 0, swapUsd: 0, fast: 0, fastUsd: 0, spared: 0, altUsd: 0, alt: null });

/** events : les appels mesurés d'une session, rangés par journal puis par heure. Rend une ligne par jour, modèle et projet. */
export function explain(events, pricing, resolveModel) {
  const out = new Map(), alts = new Map();
  const altOf = (id) => { if (!alts.has(id)) { const m = resolveModel(pricing, id); alts.set(id, m && cheaperModel(pricing, m)); } return alts.get(id); };
  let chain = '', prev = null;
  for (const e of events) {
    if (e.id.startsWith('cc-hidden:')) continue; // plusieurs appels en un : sa taille ne dit rien du contexte
    const write = e.cacheWrite5m + e.cacheWrite1h, context = e.input + e.cacheRead + write, key = `${e.file}\n${e.kind}`;
    if (key !== chain) { chain = key; prev = null; }
    const at = `${e.day}\n${e.model}\n${e.project}`, p = out.get(at) ?? out.set(at, part(e)).get(at);
    const saved = (x) => Math.max(0, e.cost - costOf(pricing, x).cost);
    p.cost += e.cost; p.calls++; p.context += context; p.peak = Math.max(p.peak, context);
    let best = e;
    // Le fil continue, mais ce qui était en cache est payé de nouveau. Un contexte qui a fondu vient d'être résumé : c'est normal.
    const common = prev && context >= prev.context * 0.8 ? Math.min(prev.context, context) : 0, lost = common - e.cacheRead;
    if (lost >= 5000 && lost >= common * 0.2) {
      const swap = prev.model !== e.model, back = !swap && e.ts - prev.ts > kept(e, prev.hour);
      if (swap || back) { // sinon le fournisseur a oublié tout seul : personne n'y peut rien
        const w = Math.min(lost, write), share = write ? 1 - w / write : 1;
        best = { ...e, cacheRead: e.cacheRead + lost, cacheWrite5m: e.cacheWrite5m * share, cacheWrite1h: e.cacheWrite1h * share, input: Math.max(0, e.input - (lost - w)) };
        if (swap) { p.swap++; p.swapUsd += saved(best); } else { p.back++; p.backUsd += saved(best); }
      }
    }
    const short = (x) => ({ ...x, cacheRead: Math.min(x.cacheRead, Math.max(0, LONG - x.input - x.cacheWrite5m - x.cacheWrite1h)) });
    if (context > LONG) { p.over++; p.longUsd += saved(short(e)); best = short(best); }
    if (e.speed !== 'standard') { const usd = saved({ ...e, speed: 'standard' }); if (usd > 0) { p.fast++; p.fastUsd += usd; best = { ...best, speed: 'standard' }; } }
    if (best !== e) p.spared += saved(best); // tout corrigé à la fois : les économies se recoupent, elles ne s'additionnent pas
    const alt = altOf(e.model);
    if (alt) { p.alt = alt; p.altUsd += saved({ ...e, model: alt.id }); }
    prev = { ts: e.ts, context, model: e.model, hour: e.cacheWrite1h > 0 || (!e.cacheWrite5m && prev?.hour) };
  }
  return [...out.values()];
}

// --- Le verdict -------------------------------------------------------------------

const SUMS = ['cost', 'calls', 'context', 'over', 'longUsd', 'back', 'backUsd', 'swap', 'swapUsd', 'fast', 'fastUsd', 'spared'];
export function verdict(parts, cost) {
  const t = Object.fromEntries(SUMS.map((k) => [k, parts.reduce((n, p) => n + p[k], 0)]));
  const alts = new Map();
  for (const p of parts) if (p.alt) { const a = alts.get(p.model) ?? { model: p.model, ...p.alt, usd: 0, cost: 0 }; alts.set(p.model, a); a.usd += p.altUsd; a.cost += p.cost; }
  const alt = [...alts.values()].sort((a, b) => b.usd - a.usd)[0] ?? null;
  const causes = { contexte: t.longUsd, cache: t.backUsd + t.swapUsd, rapide: t.fastUsd };
  // Un modèle plus récent et moins cher ne demande aucun sacrifice : il compte comme les autres. Un cran en dessous, seulement quand rien d'autre n'explique le prix.
  const ranked = Object.entries({ ...causes, ...(alt?.kind === 'recent' && { modele: alt.usd }) }).sort((a, b) => b[1] - a[1]), [first, usd] = ranked[0];
  const [main, saved] = usd >= cost * 0.1 ? [first, usd] : alt && alt.usd >= cost * 0.1 ? ['modele', alt.usd] : usd >= cost * 0.03 ? [first, usd] : [null, 0];
  return { main: saved >= 0.01 ? main : null, saved, spared: t.spared, causes, alt, calls: t.calls, over: t.over, pause: t.backUsd >= t.swapUsd, back: t.back, swap: t.swap, fast: t.fast,
    context: t.calls ? t.context / t.calls : 0, peak: parts.reduce((n, p) => Math.max(n, p.peak), 0) };
}

// --- La réponse --------------------------------------------------------------------

/**
 * Rien n'est calculé tant que personne ne le demande, et jamais dans le fil du service. Une session déjà lue ne l'est de nouveau que si elle a bougé.
 * dearest : voir queries.js.
 */
export function openReasons(db) {
  const known = new Map();
  let turn = Promise.resolve(), of = null;
  const read = (list, pricing) => new Promise((done, fail) => {
    const w = new Worker(new URL('./raisons-worker.js', import.meta.url), { workerData: { db, list, pricing }, resourceLimits: { maxYoungGenerationSizeMb: 16 } });
    w.once('message', done); w.once('error', fail); w.once('exit', () => fail(new Error('Le calcul des raisons s’est arrêté avant la fin.')));
  });
  const learn = (wanted, pricing) => (turn = turn.catch(() => {}).then(async () => {
    if (of !== pricing) { known.clear(); of = pricing; }
    const stale = wanted.filter((s) => known.get(s.key)?.print !== s.print);
    if (!stale.length) return;
    const got = await read(stale.map(({ source, id }) => ({ source, id })), pricing);
    stale.forEach((s, i) => known.set(s.key, { print: s.print, parts: got[i] }));
  }));
  return async function reasons({ found, keep }, q, pricing) {
    const one = q.get('session'), limit = Math.min(Math.max(Number.parseInt(q.get('limit'), 10) || 5, 1), 50);
    const mine = (one ? found.filter((s) => s.id === one && s.source === q.get('de')) : found).filter((s) => s.readable);
    await learn(mine, pricing);
    const told = mine.map((s) => ({ s, parts: (known.get(s.key)?.parts ?? []).filter(keep) }));
    const items = told.slice(0, limit).map(({ s, parts }) => ({ ...s.item(), why: verdict(parts, s.cost) }));
    if (one) return items[0]?.why ?? null;
    const cost = mine.reduce((n, s) => n + s.cost, 0), aside = found.reduce((n, s) => n + s.cost, 0) - cost;
    const all = told.flatMap((t) => t.parts), sessions = (k) => told.filter((t) => t.parts.some((p) => p[k] > 0)).length;
    const { spared, causes, pause } = verdict(all, cost), alt = all.reduce((n, p) => n + p.altUsd, 0);
    return { cost, aside, spared, causes: [{ id: 'contexte', usd: causes.contexte, sessions: sessions('over') }, { id: 'cache', usd: causes.cache, pause, sessions: told.filter((t) => t.parts.some((p) => p.back + p.swap > 0)).length },
      { id: 'rapide', usd: causes.rapide, sessions: sessions('fast') }, { id: 'modele', usd: alt, sessions: sessions('altUsd') }], items };
  };
}
