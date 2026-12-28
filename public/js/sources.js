// Qui est qui : nom, couleur et ordre des fournisseurs et de leurs sources, les mêmes dans toutes les vues.
import { english, list } from './format.js';

const PROVIDERS = {
  openai: { name: 'ChatGPT', full: 'ChatGPT et Codex', cls: 's-codex' },
  anthropic: { name: 'Claude', full: 'Claude', cls: 's-claude' },
  google: { name: 'Gemini', full: 'Google AI', cls: 's-google' },
  autre: { name: 'Autres', full: 'Autres agents', cls: 's-autre' },
};
// De bas en haut dans une colonne.
const SOURCES = { codex: ['openai', 's-codex'], chatgpt: ['openai', 's-chatgpt'], 'claude-code': ['anthropic', 's-claude'], 'claude-ai': ['anthropic', 's-claudeai'], 'claude-cloud': ['anthropic', 's-claudecloud'], 'gemini-cli': ['google', 's-google'], antigravity: ['google', 's-antigravity'], opencode: ['autre', 's-autre'], 'qwen-code': ['autre', 's-tiers'], pi: ['autre', 's-quart'] };

const names = new Map(); // agent → son nom, donné par le service
/** Un agent ajouté plus tard prend sa place dès que le service le nomme. */
export function learn(agents) { for (const a of agents) { names.set(a.id, a.label); const p = PROVIDERS[a.provider] && a.provider !== 'autre'; SOURCES[a.id] ??= p ? [a.provider, PROVIDERS[a.provider].cls] : ['autre', 's-tiers']; } }
export const providerOf = (source) => SOURCES[source]?.[0] ?? 'autre';
export const sourceClass = (source) => SOURCES[source]?.[1] ?? 's-tiers';
export const sourceRank = (source) => { const i = Object.keys(SOURCES).indexOf(source); return i < 0 ? 99 : i; };
export const providerClass = (id) => (PROVIDERS[id] ?? PROVIDERS.autre).cls;
export const providerName = (id) => (PROVIDERS[id] ?? PROVIDERS.autre).name;
export const providerFull = (id) => (PROVIDERS[id] ?? PROVIDERS.autre).full;
/** Ceux qui vendent un abonnement couvrant leur agent de code. */
export const SELLERS = ['anthropic', 'openai', 'google'];

/** Sources regroupées par fournisseur, dans l'ordre des colonnes. « Autres » prend le nom de l'agent quand il est seul. */
export function sides(rows) {
  return Object.entries(PROVIDERS).map(([id, p]) => {
    const mine = rows.filter((r) => providerOf(r.key) === id);
    return { id, ...(id === 'autre' && mine.length === 1 ? { cls: sourceClass(mine[0].key), name: mine[0].label ?? names.get(mine[0].key) ?? p.name } : { cls: p.cls, name: p.name }), cost: mine.reduce((n, r) => n + r.cost, 0), n: mine.length };
  }).filter((s) => s.n);
}
/** Fournisseurs à montrer : un agent trouvé, un usage connu ou un abonnement saisi. Les autres ne prennent pas de place. */
export function present({ agents, sources, settings }) {
  const has = new Set([...(agents ?? []).filter((a) => a.found).map((a) => a.provider), ...(sources ?? []).map(providerOf), ...(settings?.subscriptions ?? []).filter((s) => s.monthlyUsd > 0).map((s) => s.provider)]);
  return Object.keys(PROVIDERS).filter((p) => has.has(p));
}
/** Ce que rapportent les abonnements payés. Un outil sans abonnement (clé API) reste dans les totaux, pas dans le multiple.
 *  Un outil adopté après la période (0 jour) n'y compte pas.
 *  apart : payés, mais l'usage n'est pas lisible ici. Ils comptent dans ce qu'on paie, jamais dans le multiple. */
export function balance(subscriptions) {
  const all = (subscriptions ?? []).filter((s) => s.monthlyUsd > 0 && s.days !== 0), paying = all.filter((s) => s.readable !== false), sum = (list, k) => list.reduce((n, s) => n + s[k], 0);
  const paid = sum(paying, 'periodUsd'), covered = sum(paying, 'apiCost');
  return { paying, paid, covered, ratio: paid > 0 ? covered / paid : null, apart: sum(all, 'periodUsd') - paid };
}
/** « de Claude Code et d’OpenCode » : les agents trouvés, pour une phrase. */
export function ofAgents(agents) {
  if (english) {
    const names = agents.filter((a) => a.found).map((a) => a.label), more = names.length > 4 ? names.splice(3).length : 0;
    return 'of ' + (names.length ? list(more ? [...names, `${more} other agents`] : names) : 'your agents');
  }
  const names = agents.filter((a) => a.found).map((a) => (/^[aeiouyh]/i.test(a.label) ? 'd’' : 'de ') + a.label);
  if (names.length > 4) names.splice(3, names.length, `de ${names.length - 3} autres agents`);
  return names.length ? new Intl.ListFormat('fr').format(names) : 'de tes agents';
}
