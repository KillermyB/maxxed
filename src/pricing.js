import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir } from './store.js';

export const PRICING_FILE = new URL('../data/pricing.json', import.meta.url);
const PER_TOKEN = 1e-6;

// Seuls suffixes admis après un id connu : une date de version, « -latest » ou « [1m] ».
// « claude-opus-5-7 » ou « gpt-5.4-pro » ne doivent pas hériter du prix de « claude-opus-5 » ou « gpt-5.4 ».
const VERSION_SUFFIX = /^(?:[-@](?:\d{8}|\d{4}-\d{2}-\d{2}|latest))?(?:\[1m\])?$/;

const STANDARD_SPEEDS = new Set(['standard', 'default', 'auto']);
const SPEED_FIELD = { fast: 'fast', priority: 'fast', ultrafast: 'ultrafast' };

const compiledCache = new WeakMap();

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
export const receivedFile = () => join(dataDir(), 'pricing.json');

/** Les tarifs livrés avec l'app, ou ceux reçus depuis (voir updates.js) s'ils sont plus récents. */
export function loadPricing(file) {
  if (file) return read(file);
  const own = read(PRICING_FILE);
  try {
    const got = checkPricing(read(receivedFile()));
    if (got.checkedAt > own.checkedAt) return got;
  } catch { /* rien reçu, ou fichier abîmé */ }
  return own;
}

export const PROVIDERS = ['anthropic', 'openai', 'google', 'autre'];
const RATES = ['input', 'cacheRead', 'cacheWrite5m', 'cacheWrite1h', 'output'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Contrôle un fichier de tarifs venu d'Internet et rend une copie qui ne contient que des champs vérifiés.
 * current : tarifs en service ; un fichier qui oublie plus d'un quart de leurs modèles est refusé.
 */
export function checkPricing(data, current = null) {
  const need = (ok, what) => { if (!ok) throw new Error(`Tarifs refusés : ${what}.`); };
  const object = (x, what) => { need(x && typeof x === 'object' && !Array.isArray(x), what); return x; };
  const list = (x, max, what) => { need(Array.isArray(x) && x.length <= max, what); return x; };
  const text = (x, max, what) => { need(typeof x === 'string' && x.trim() && x.length <= max, what); return x; };
  const amount = (x, max, what) => { need(Number.isFinite(x) && x > 0 && x <= max, what); return x; };
  const day = (x, what) => { need(typeof x === 'string' && DAY.test(x) && new Date(`${x}T00:00Z`).toJSON()?.startsWith(x), what); return x; };
  const provider = (x, what) => { need(PROVIDERS.includes(x), what); return x; };
  const link = (x, what) => { need(typeof x === 'string' && x.length <= 500 && x.startsWith('https://') && URL.canParse(x), what); return x; };
  const rates = (x, what, kind) => {
    object(x, what);
    const out = Object.fromEntries(RATES.map((k) => [k, amount(x[k], 1e4, `${what}, ${k}`)]));
    if (kind === 'longContext') return { above: amount(x.above, 1e8, `${what}, seuil`), ...out };
    // Un palier absent et un palier nul ne disent pas la même chose à costOf : la différence est gardée.
    for (const k of kind ? ['longContext'] : ['longContext', 'fast', 'ultrafast']) if (x[k] !== undefined) out[k] = x[k] === null ? null : rates(x[k], what, k);
    return out;
  };

  object(data, 'forme inconnue');
  need(data.currency === 'USD' && data.unit === 'per_million_tokens', 'unité inconnue');
  // Une date lointaine bloquerait toutes les mises à jour suivantes.
  need(Date.parse(day(data.checkedAt, 'date illisible')) < Date.now() + 2 * 864e5, 'date dans le futur');
  const names = new Set();
  const name = (x) => { const k = text(x, 100, 'nom de modèle').toLowerCase(); need(!names.has(k), `« ${k} » en double`); names.add(k); return x; };
  const models = list(data.models, 1000, 'liste des modèles').map((m) => {
    const id = name(object(m, 'modèle illisible').id);
    need(m.note == null || (typeof m.note === 'string' && m.note.length <= 1000), `${id}, note`);
    need(m.approx === undefined || typeof m.approx === 'boolean', `${id}, approximation`);
    let last = '';
    const periods = list(m.periods, 100, `${id}, périodes`).map((p, i) => {
      const from = object(p, `${id}, période`).from ?? null;
      need(i ? day(from, `${id}, date de période`) > last : from === null, `${id}, ordre des périodes`);
      last = from ?? '';
      return { from, ...rates(p, id) };
    });
    need(periods.length, `${id}, aucune période`);
    return { id, label: text(m.label, 100, `${id}, libellé`), provider: provider(m.provider, `${id}, fournisseur inconnu`),
      aliases: list(m.aliases ?? [], 100, `${id}, alias`).map(name), source: link(m.source, `${id}, source`), note: m.note ?? null, approx: m.approx ?? false, periods };
  });
  need(models.length, 'aucun modèle');
  if (current) {
    const gone = current.models.filter((m) => !names.has(m.id.toLowerCase())).length;
    need(gone <= current.models.length / 4, 'trop de modèles connus ont disparu');
  }
  const webSearch = Object.fromEntries(Object.entries(object(data.webSearch ?? {}, 'recherche web'))
    .map(([k, v]) => [provider(k, 'recherche web, fournisseur inconnu'), v === 0 ? 0 : amount(v, 100, 'recherche web')]));
  const plans = list(data.plans ?? [], 200, 'abonnements').map((p) => ({ id: text(object(p, 'abonnement').id, 100, 'abonnement'),
    provider: provider(p.provider, 'abonnement, fournisseur inconnu'), label: text(p.label, 100, 'abonnement, libellé'),
    monthlyUsd: amount(p.monthlyUsd, 1e5, 'abonnement, prix'),
    // Quota publié, en multiple de la plus petite formule : par semaine, par 5 heures (0 : sans limite), et la part qu'un modèle à part peut en prendre. Absents : non publiés.
    ...Object.fromEntries(['week', 'session', 'fable'].filter((k) => p[k] !== undefined).map((k) => [k, p[k] === 0 && k !== 'week' ? 0 : amount(p[k], 1000, `abonnement, ${k}`)])), source: link(p.source, 'abonnement, source') }));
  // Une promotion pendant laquelle l'usage compte moins dans les quotas.
  const instant = (x) => { need(typeof x === 'string' && x.length <= 30 && Number.isFinite(Date.parse(x)), 'promotion, date'); return x; };
  const promos = list(data.promos ?? [], 100, 'promotions').map((p) => ({ provider: provider(object(p, 'promotion').provider, 'promotion, fournisseur inconnu'), from: instant(p.from), to: instant(p.to),
    factor: amount(p.factor, 100, 'promotion, facteur'), source: link(p.source, 'promotion, source') }));
  // Les autres services qu'on peut payer : leur prix public quand il est connu, sinon la personne l'écrit.
  const services = list(data.services ?? [], 200, 'autres abonnements').map((s) => {
    const label = text(object(s, 'autre abonnement').label, 40, 'autre abonnement, nom'), known = list(s.plans ?? [], 20, `${label}, formules`);
    need(/^[a-z0-9-]{1,40}$/.test(s.id), `${label}, identifiant`);
    return { id: s.id, label, ...(known.length && { source: link(s.source, `${label}, source`) }), plans: known.map((x) => ({ label: text(object(x, label).label, 40, `${label}, formule`), monthlyUsd: amount(x.monthlyUsd, 1e5, `${label}, prix`) })) };
  });
  return { checkedAt: data.checkedAt, currency: 'USD', unit: 'per_million_tokens', models, webSearch, plans, promos, services };
}

function compile(pricing) {
  let compiled = compiledCache.get(pricing);
  if (compiled) return compiled;
  const exact = new Map();
  for (const model of pricing.models) exact.set(model.id.toLowerCase(), model);
  for (const model of pricing.models) {
    for (const alias of model.aliases ?? []) {
      const key = alias.toLowerCase();
      if (!exact.has(key)) exact.set(key, model);
    }
  }
  const periods = new Map();
  for (const model of pricing.models) {
    periods.set(model, model.periods
      .map((rates) => ({ start: rates.from ? Date.parse(rates.from) : -Infinity, rates }))
      .sort((a, b) => a.start - b.start));
  }
  compiled = {
    exact,
    prefixes: [...exact.keys()].sort((a, b) => b.length - a.length),
    periods,
    resolved: new Map(),
  };
  compiledCache.set(pricing, compiled);
  return compiled;
}

/** Modèle du tarif correspondant à un id brut, ou null s'il est inconnu. */
export function resolveModel(pricing, modelId) {
  if (typeof modelId !== 'string' || modelId === '') return null;
  const compiled = compile(pricing);
  const known = compiled.resolved.get(modelId);
  if (known !== undefined) return known;

  const key = modelId.trim().toLowerCase();
  let model = compiled.exact.get(key) ?? null;
  if (!model) {
    const prefix = compiled.prefixes.find((p) => key.startsWith(p) && VERSION_SUFFIX.test(key.slice(p.length)));
    if (prefix) model = compiled.exact.get(prefix);
  }
  compiled.resolved.set(modelId, model);
  return model;
}

function periodAt(periods, ts) {
  if (!Number.isFinite(ts)) return periods[periods.length - 1].rates;
  for (let i = periods.length - 1; i > 0; i--) {
    if (ts >= periods[i].start) return periods[i].rates;
  }
  return periods[0].rates;
}

const count = (n) => (n > 0 ? n : 0);

/**
 * Équivalent API d'un appel, en USD.
 * noCacheCost : même appel si tous les tokens de cache avaient été payés au prix d'entrée normal.
 * priced: false : modèle inconnu, coût nul (à compter comme « sans tarif », jamais comme gratuit).
 */
export function costOf(pricing, event) {
  const model = resolveModel(pricing, event.model);
  if (!model) {
    return {
      cost: 0,
      parts: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, other: 0 },
      noCacheCost: 0,
      priced: false,
      approx: false,
    };
  }

  const inputTokens = count(event.input);
  const readTokens = count(event.cacheRead);
  const write5m = count(event.cacheWrite5m);
  const write1h = count(event.cacheWrite1h);
  const cacheTokens = readTokens + write5m + write1h;

  let rates = periodAt(compile(pricing).periods.get(model), event.ts);
  const standardLongContext = rates.longContext;
  let approx = Boolean(model.approx);

  if (event.speed && !STANDARD_SPEEDS.has(event.speed)) {
    const tier = rates[SPEED_FIELD[event.speed]];
    if (tier) rates = tier;
    else approx = true; // palier sans prix publié : prix standard, signalé comme approximatif
  }

  // Un palier rapide sans longContext garde le même prix quelle que soit la longueur (Anthropic).
  const longContext = rates.longContext;
  // Un événement agrégé additionne plusieurs appels : sa taille ne dit rien du seuil, qui vaut par appel.
  const aggregate = event.aggregate || (typeof event.id === 'string' && event.id.startsWith('cc-hidden:'));
  if (aggregate) approx ||= Boolean(standardLongContext) && inputTokens + cacheTokens > standardLongContext.above;
  else if (longContext && inputTokens + cacheTokens > longContext.above) rates = longContext;
  else if (longContext === undefined && standardLongContext
    && inputTokens + cacheTokens > standardLongContext.above) approx = true;

  const input = inputTokens * rates.input * PER_TOKEN;
  const cacheRead = readTokens * rates.cacheRead * PER_TOKEN;
  const cacheWrite = (write5m * rates.cacheWrite5m + write1h * rates.cacheWrite1h) * PER_TOKEN;
  const output = count(event.output) * rates.output * PER_TOKEN;
  const other = count(event.webSearches) * (pricing.webSearch?.[model.provider] ?? 0);

  return {
    cost: input + cacheRead + cacheWrite + output + other,
    parts: { input, cacheRead, cacheWrite, output, other },
    noCacheCost: input + cacheTokens * rates.input * PER_TOKEN + output + other,
    priced: true,
    approx,
  };
}
