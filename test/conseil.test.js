// Le conseil d'abonnement : ce qu'il a le droit de dire, et ce qu'il tait quand les relevés manquent. Toutes les données sont inventées.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advise, judge, note, weeks } from '../src/conseil.js';
import { checkPricing, loadPricing, PRICING_FILE } from '../src/pricing.js';

const HOUR = 3_600_000, DAY = 24 * HOUR, now = Date.parse('2026-11-25T12:00:00Z');
const { plans, promos } = loadPricing(PRICING_FILE), plan = (id) => plans.find((p) => p.id === id);
/** Des semaines finies il y a 1, 8, 15… jours, la plus ancienne d'abord : quatre relevés chacune, le dernier deux heures avant la fin. */
const month = (peaks, { provider = 'anthropic', minutes = 10080, model, late = 2 * HOUR, to = now - DAY } = {}) => peaks.flatMap((peak, i) => {
  const end = to - (peaks.length - 1 - i) * 7 * DAY;
  return [0.1, 0.4, 0.8, 1].map((part, k) => ({ provider, minutes, model, used: peak * part, resetsAt: end, at: k === 3 ? end - late : end - 7 * DAY + (k + 1) * DAY }));
});
const ask = (id, readings, more = {}) => judge({ plan: plan(id), plans, promos, log: note({}, readings, { [plan(id).provider]: id }, more.now ?? now), now, ...more });

test('les formules de Claude portent leurs quotas publiés, celles d’OpenAI non, et tout survit au contrôle des tarifs', () => {
  assert.deepEqual(['claude-pro', 'claude-max', 'claude-ultra'].map((id) => [plan(id).week, plan(id).session, plan(id).fable]), [[1, 1, 0], [5, 5, 0.5], [10, 0, 0.5]]);
  assert.ok(plans.filter((p) => p.provider !== 'anthropic').every((p) => p.week === undefined));
  const all = loadPricing(PRICING_FILE), copy = checkPricing(all);
  assert.deepEqual([copy.plans, copy.promos], [all.plans, all.promos]);
  assert.throws(() => checkPricing({ ...all, promos: [{ ...all.promos[0], factor: 0 }] }), /promotion/);
});

test('une formule plus petite suffisait : seulement avec trois semaines entières', () => {
  const r = ask('claude-ultra', month([30, 41, 22, 35]));
  assert.deepEqual([r.verdict, r.other.id, r.other.saves, r.other.session, r.line], ['grand', 'claude-max', 100, true, { label: 'Claude Max', share: 50 }]);
  assert.equal(ask('claude-ultra', month([30, 41])).verdict, 'attente');
  // Un relevé trop loin de la fin de sa semaine : ce qui a suivi est inconnu.
  assert.equal(ask('claude-ultra', month([30, 41, 22, 35], { late: 2 * DAY })).verdict, 'attente');
  // La moins chère qui suffit, pas la suivante.
  assert.equal(ask('claude-ultra', month([3, 4, 2, 5])).other.id, 'claude-pro');
});

test('la plus petite ne suffisait pas : la raison est dite', () => {
  const why = (id, readings, more) => { const r = ask(id, readings, more); return [r.verdict, r.why]; };
  assert.deepEqual(why('claude-ultra', month([30, 72, 22, 35])), ['bon', 'deborde']);
  assert.deepEqual(why('claude-ultra', month([30, 48, 22, 35])), ['bon', 'juste']);
  assert.deepEqual(why('claude-max', month([8, 12, 9, 10]), { fable: true }), ['bon', 'fable']);
  assert.deepEqual(why('claude-max', [...month([8, 12, 9, 10]), { provider: 'anthropic', minutes: 300, used: 60, resetsAt: null, at: now - 3 * DAY }]), ['bon', 'session']);
  // Fable n'a droit qu'à la moitié de la semaine : sans son propre relevé, tout doit y tenir.
  assert.deepEqual(why('claude-ultra', month([30, 41, 22, 35]), { fable: true }), ['bon', 'juste']);
  assert.equal(ask('claude-ultra', month([12, 20, 9, 15]), { fable: true }).verdict, 'grand');
});

test('l’usage lu après le dernier relevé compte, et une promotion ne fait pas passer pour trop grand', () => {
  const end = now - DAY, spent = (a, b) => (a < end - HOUR && b > end - 2 * HOUR ? (b - Math.max(a, end - 2 * HOUR)) / HOUR : 0) + (b <= end - 2 * HOUR && b > end - 3 * HOUR ? 1 : 0);
  assert.equal(ask('claude-ultra', month([30, 41, 22, 35])).verdict, 'grand');
  assert.notEqual(ask('claude-ultra', month([30, 41, 22, 35]), { spent }).verdict, 'grand');
  const promo = [{ provider: 'anthropic', from: '2026-11-10T00:00:00Z', to: '2026-11-20T00:00:00Z', factor: 2 }];
  assert.deepEqual([ask('claude-ultra', month([30, 41, 22, 35]), { promos: promo }).why, ask('claude-ultra', month([20, 21, 19, 20]), { promos: promo }).verdict], ['juste', 'grand']);
});

test('quota plein : une plus grande si elle existe, une seule fois ne suffit pas', () => {
  const max = ask('claude-max', month([100, 60, 100, 80])), ultra = ask('claude-ultra', month([100, 60, 100, 80])), plus = ask('chatgpt-plus', month([100, 60, 100, 80], { provider: 'openai' }));
  assert.deepEqual([max.verdict, max.other.id, max.other.times, max.full], ['petit', 'claude-ultra', 2, 2]);
  assert.equal(ultra.verdict, 'plein');
  assert.deepEqual([plus.verdict, plus.other.id, plus.other.times], ['petit', 'chatgpt-pro-100', null]);
  assert.equal(ask('claude-max', month([20, 60, 100, 80])).verdict, 'bon');
});

test('sans écart publié, aucune formule plus petite n’est conseillée', () => {
  const value = (ratio) => ({ ratio, days: 30, apiCost: 0, periodUsd: 0 }), low = month([12, 19, 8, 15], { provider: 'openai' });
  assert.deepEqual([ask('chatgpt-pro-100', low, { value: value(3) }).verdict, ask('chatgpt-pro-100', low, { value: value(0.4) }).verdict, ask('chatgpt-pro-100', month([12, 70, 8, 15], { provider: 'openai' })).verdict], ['marge', 'cher', 'bon']);
  assert.ok([low, []].every((l) => ask('chatgpt-pro-100', l).verdict !== 'grand'));
  assert.equal(ask('chatgpt-pro-100', []).verdict, 'vide');
});

test('les semaines : remise à zéro connue, chute sans remise à zéro, remise à zéro offerte', () => {
  const at = (d) => now - 30 * DAY + d * DAY, row = (d, used, reset = null) => [at(d), used, reset && at(reset), 'x'];
  assert.deepEqual(weeks([row(0, 10, 7), row(6.9, 40, 7), row(7.1, 41, 14)]).map((w) => w.used), [40, 41]);
  assert.deepEqual(weeks([row(0, 10), row(6, 90), row(7, 0), row(9, 30), row(10, 5), row(12, 60)]).map((w) => [w.used, w.to === null]), [[90, false], [30, false], [60, true]]);
  // Deux morceaux d'une même semaine s'ajoutent : 30 puis 35 ne tiennent pas dans la moitié du quota.
  const cut = [...month([20, 20, 20], { to: now - 8 * DAY }), ...[[-7.9, 5], [-5, 30], [-4.9, 0], [-1.2, 35]].map(([d, used]) => ({ provider: 'anthropic', minutes: 10080, used, resetsAt: null, at: now + d * DAY }))];
  assert.equal(ask('claude-ultra', cut).verdict, 'bon');
});

test('les relevés : ni doublon ni palier, un mois et demi au plus, et chaque formule garde les siens', () => {
  const key = 'anthropic:10080:', r = (d, used) => ({ provider: 'anthropic', minutes: 10080, used, resetsAt: null, at: now + d * DAY });
  let log = note({}, [r(-60, 9), r(-4, 5), r(-3, 5), r(-2, 5), r(-1, 8)], { anthropic: 'claude-max' }, now);
  assert.deepEqual(log[key].map((x) => x[1]), [5, 5, 8]);
  assert.equal(note(log, [r(-1, 8)], { anthropic: 'claude-max' }, now), log);
  // Corrigée le jour même, la formule vaut pour tout ; changée une semaine plus tard, seulement pour la suite.
  log = note(log, [], { anthropic: 'claude-pro' }, now + HOUR);
  assert.ok(log[key].every((x) => x[3] === 'claude-pro'));
  log = note(log, [r(7, 20)], { anthropic: 'claude-ultra' }, now + 7 * DAY);
  assert.deepEqual(log[key].map((x) => x[3]), ['claude-pro', 'claude-pro', 'claude-pro', 'claude-ultra']);
  assert.equal(judge({ plan: plan('claude-ultra'), plans, log, now: now + 7 * DAY }).weeks.length, 1);
});

test('la phrase du haut : l’économie d’abord, puis garder, et rien sans abonnement', () => {
  const sub = (id, ratio, more) => ({ ...plan(id), ratio, days: 30, apiCost: 100 * ratio, periodUsd: 100, ...more });
  const say = (readings, subscriptions) => { const log = note({}, readings, Object.fromEntries(subscriptions.map((s) => [s.provider, s.id])), now); return advise({ log, pricing: { plans, promos }, subscriptions, now }); };
  const full = month([100, 60, 100, 100]), low = month([12, 19, 8, 15], { provider: 'openai' }), two = [sub('claude-ultra', 9), sub('chatgpt-pro-100', 3)];
  assert.deepEqual(say([...full, ...low], two).lead, { kind: 'garder', provider: null });
  assert.deepEqual(say([...month([12, 19, 8, 15]), ...low], two).lead, { kind: 'grand', provider: 'anthropic' });
  assert.deepEqual(say([...full, ...low], [two[0], sub('chatgpt-pro-100', 0.3)]).lead, { kind: 'cher', provider: 'openai' });
  assert.equal(say([], [sub('claude-max', 0.5)]).lead.kind, 'attente');
  assert.deepEqual(say(full, [{ provider: 'anthropic', label: 'Claude', monthlyUsd: 90, ratio: 2, days: 30 }]).plans[0].verdict, 'libre');
  assert.deepEqual(say([], [{ provider: 'google', label: 'Aucun', monthlyUsd: 0 }, { provider: 'autre', id: 'copilot', label: 'GitHub Copilot', monthlyUsd: 10 }]), { lead: { kind: 'aucun', provider: null }, plans: [] });
});

test('une remise à zéro anticipée finit la semaine là où la suivante commence : deux semaines ne se chevauchent pas', () => {
  const at = (d) => now - 20 * DAY + d * DAY, list = weeks([[at(0), 5, at(7), 'x'], [at(4), 21, at(7), 'x'], [at(5), 1, at(11.5), 'x'], [at(9), 8, at(11.5), 'x']]);
  assert.deepEqual(list.map((w) => [w.from, w.to]), [[at(0), at(4.5)], [at(4.5), at(11.5)]]);
});
