// Le conseil d'abonnement : la formule payée est-elle la bonne ? Il part des quotas relevés, jamais du coût au tarif API, qui ne dit pas ce qu'une autre
// formule aurait laissé passer. Le service rend des chiffres et des codes, la page écrit les phrases. Règles : « Conseil d'abonnement » dans docs/CONTRAT.md.
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, WEEK = 10080, SESSION = 300;
/** Ce qui est gardé, et ce qui est jugé : les quatre dernières semaines, et celle qui finissait juste avant. */
const KEEP = 40 * DAY, SPAN = 30 * DAY;
/** Une semaine est connue si son dernier relevé est à moins d'un jour de sa fin. Il en faut trois, sur trois semaines, pour dire qu'une formule plus petite suffisait. */
const LATE = DAY, WEEKS = 3, LONG = 20 * DAY;
/** Une formule plus petite doit garder un dixième de son quota libre. Au-delà de la moitié d'un quota, on ne parle plus de marge. */
const ROOM = 90, FULL = 99.5, HALF = 50;

const keyOf = (l) => `${l.provider}:${l.minutes}:${l.model ?? ''}`;
export const planOf = (plans, s) => (s?.monthlyUsd > 0 ? plans.find((p) => p.provider === s.provider && p.label === s.label && p.monthlyUsd === s.monthlyUsd) ?? null : null);

/** Un palier n'a besoin que de ses deux bouts. Une fenêtre de 5 heures, que de son plus haut du jour. */
function thin(list, minutes) {
  if (minutes === SESSION) {
    const top = new Map();
    for (const r of list) { const day = Math.floor(r[0] / DAY), was = top.get(day); if (!was || r[1] > was[1]) top.set(day, r); }
    return [...top.values()];
  }
  const flat = (a, b) => a[1] === b[1] && a[3] === b[3] && Math.abs((a[2] ?? 0) - (b[2] ?? 0)) < 2 * HOUR;
  return list.filter((r, i) => !i || i === list.length - 1 || !flat(list[i - 1], r) || !flat(r, list[i + 1]));
}

/**
 * Les relevés, après de nouvelles lectures. log : { [fournisseur:minutes:modèle]: [[heure, utilisé, remise à zéro, formule]…], plans: { [fournisseur]: { id, since } } }.
 * plans : { fournisseur: id de la formule réglée }. Le même objet si rien n'a changé.
 */
export function note(log, readings, plans, now = Date.now()) {
  let next = log;
  for (const [provider, id] of Object.entries(plans)) {
    const was = log.plans?.[provider];
    if (!id || was?.id === id) continue;
    // Formule choisie, ou corrigée dans la journée : elle vaut pour tout ce qui est déjà relevé. Changée plus tard : les anciens relevés gardent la leur.
    const all = !was || now - was.since < DAY;
    next = { ...next, plans: { ...next.plans, [provider]: { id, since: now } } };
    for (const k of Object.keys(next)) if (k.startsWith(`${provider}:`)) next[k] = next[k].map((r) => (r[3] === null || (all && r[3] === was?.id) ? [r[0], r[1], r[2], all ? id : was.id] : r));
  }
  const fresh = Map.groupBy(readings.filter((l) => (l.minutes === WEEK || (l.minutes === SESSION && !l.model)) && Number.isFinite(l.used) && l.at > now - KEEP && l.at < now + 5 * MIN), keyOf);
  for (const [key, list] of fresh) {
    const old = next[key] ?? [], times = new Set(old.map((r) => r[0])), more = list.filter((l) => !times.has(l.at) && times.add(l.at));
    if (!more.length) continue;
    const merged = thin([...old, ...more.map((l) => [l.at, l.used, l.resetsAt ?? null, plans[l.provider] ?? null])].filter((r) => r[0] > now - KEEP).sort((a, b) => a[0] - b[0]), list[0].minutes);
    if (JSON.stringify(merged) !== JSON.stringify(old)) next = { ...next, [key]: merged };
  }
  return next;
}

/** Les semaines d'un quota, d'une remise à zéro à la suivante : { from, to, last, used, plan }. to est null quand rien ne dit sa fin. */
export function weeks(list = []) {
  const out = [];
  let w = null;
  for (const [at, used, reset, plan] of list) {
    const over = w && ((w.to && at >= w.to - MIN) || used <= w.now - 5 || at - w.first > 7 * DAY + HOUR || (w.to && reset && w.now > 0 && reset - w.to > (used < w.now ? 2 * HOUR : DAY)));
    if (!w || over) out.push(w = { first: at, to: null, used: 0, plan });
    Object.assign(w, { last: at, now: used, used: Math.max(w.used, used), to: reset ?? w.to });
  }
  // Une remise à zéro anticipée coupe la semaine : elle finit quand la suivante commence.
  return out.map(({ first, to, last, used, plan }, i) => ({ from: to ? Math.min(first, to - 7 * DAY) : first, first, to: Math.min(to ?? Infinity, out[i + 1]?.first ?? Infinity), last, used, plan }))
    .map((x, i, all) => ({ ...x, from: Math.max(x.from, all[i - 1]?.last ?? 0) }))
    .map((x, i, all) => { const to = Math.min(x.to, all[i + 1]?.from ?? Infinity); return { ...x, to: to === Infinity ? null : to }; });
}

/**
 * Le verdict d'une formule.
 * spent(de, à) : coût lu dans les journaux, pour savoir si l'usage a continué après le dernier relevé. value : la ligne de l'abonnement dans l'aperçu de 30 jours.
 * verdict : 'petit' (déborde, une plus grande existe), 'plein' (déborde, c'est la plus grande), 'grand' (une plus petite suffisait), 'bon', 'marge' (peu rempli, mais les
 * écarts entre formules ne sont pas publiés), 'cher' (peu rempli, et moins d'usage que le prix), 'attente' (pas assez de semaines), 'vide' (aucun relevé).
 */
export function judge({ plan, plans, log, promos = [], spent = () => 0, fable = false, value = null, now = Date.now() }) {
  const { provider } = plan, mine = (l) => (l ?? []).filter((r) => r[3] === plan.id), recent = (x) => (x.to ?? x.last) > now - SPAN;
  const list = weeks(mine(log[`${provider}:${WEEK}:`])).filter(recent), current = list.at(-1)?.to > now ? list.at(-1) : null;
  const ladder = plans.filter((p) => p.provider === provider).sort((a, b) => a.monthlyUsd - b.monthlyUsd), rank = ladder.findIndex((p) => p.id === plan.id);
  const below = ladder.slice(0, rank).filter((p) => plan.week && p.week), up = ladder[rank + 1] ?? null, next = below.at(-1) ?? null;
  const twice = (a, b) => Math.max(1, ...promos.filter((p) => p.provider === provider && Date.parse(p.from) < b && Date.parse(p.to) > a).map((p) => p.factor));
  const whole = list.map((x) => {
    const end = Math.min(x.to ?? now, now), before = spent(x.from, x.last), after = spent(x.last, end), full = x.used >= FULL;
    // Une remise à zéro offerte en cours de semaine : sans elle, les deux morceaux auraient tenu dans le même quota.
    const beside = list.filter((y) => y !== x && y.first >= x.last - 7 * DAY && y.last < x.first).reduce((n, y) => n + y.used, 0);
    const need = (x.used * (after > 0 ? (before > 0 ? 1 + after / before : Infinity) : 1) + beside) * twice(x.from, end);
    return { from: x.from, to: x.to ?? Math.min(now, x.first + 7 * DAY), used: x.used, full, current: x === current, known: full || end - x.last <= LATE, need };
  });
  const top = Math.max(0, ...whole.map((x) => x.used)), known = whole.filter((x) => x.known), full = whole.filter((x) => x.full).length;
  const short = (p) => ({ id: p.id, label: p.label, monthlyUsd: p.monthlyUsd });
  const out = { provider, plan: short(plan), weeks: whole.map(({ need, known: sure, ...x }) => ({ ...x, partial: !sure })), top, full, known: known.length, needed: WEEKS,
    // La part de cette formule que la précédente aurait couverte.
    line: next ? { label: next.label, share: (100 * next.week) / plan.week } : null, value };
  if (!list.length) return { ...out, verdict: 'vide' };
  if (full >= 2 && whole.slice(-3).some((x) => x.full)) return up ? { ...out, verdict: 'petit', other: { ...short(up), times: up.week && plan.week ? up.week / plan.week : null } } : { ...out, verdict: 'plein' };

  const seen = known.length >= WEEKS && Math.min(now, whole.at(-1).to) - whole[0].from >= LONG, enough = seen && whole.every((x) => x.known);
  const sessions = mine(log[`${provider}:${SESSION}:`]).filter((r) => r[0] > now - SPAN);
  const scoped = Object.entries(log).filter(([k]) => k.startsWith(`${provider}:${WEEK}:`) && k !== `${provider}:${WEEK}:`).flatMap(([, l]) => mine(l)).filter((r) => r[0] > now - SPAN);
  /** Pourquoi la formule p n'aurait pas suffi, ou null. */
  const missing = (p) => {
    const ratio = plan.week / p.week;
    if (top * ratio > 100) return 'deborde';
    if (fable && p.fable === 0) return 'fable';
    // Le quota propre à un modèle n'est pas toujours relevé : tout l'usage doit alors y tenir.
    const cap = ROOM * (fable && p.fable ? p.fable : 1);
    if (whole.some((x) => x.need * ratio > cap) || scoped.some((r) => r[1] * twice(r[0], r[0] + 1) * ratio > ROOM)) return 'juste';
    return p.session && plan.session && sessions.some((r) => (r[1] * twice(r[0], r[0] + 1) * plan.session) / p.session > ROOM) ? 'session' : null;
  };
  const other = below.find((p) => !missing(p));
  // session : ce que la plus petite limite par 5 heures, et que les relevés ne montrent pas en entier.
  if (other && enough) return { ...out, verdict: 'grand', other: { ...short(other), saves: plan.monthlyUsd - other.monthlyUsd, session: other.session > 0 } };
  if (next && !other) { const why = missing(next); return { ...out, verdict: 'bon', why, other: { ...short(next), times: (top * plan.week) / next.week / 100 } }; }
  // Pour dire qu'une plus petite suffisait, aucune semaine ne doit manquer. Pour dire ce qui a été relevé, trois suffisent.
  if (other || !seen) return { ...out, verdict: 'attente' };
  if (top >= HALF || rank === 0) return { ...out, verdict: 'bon' };
  return { ...out, verdict: value?.ratio < 1 && value.days >= 28 ? 'cher' : 'marge' };
}

/** Le conseil entier : la phrase du haut (`lead`), puis chaque abonnement payé. subscriptions : ceux de l'aperçu sur 30 jours. */
export function advise({ log, pricing, subscriptions, spentOf = () => undefined, fable = false, now = Date.now() }) {
  const paid = subscriptions.filter((s) => s.monthlyUsd > 0 && s.readable !== false && s.provider !== 'autre');
  const plans = paid.map((s) => {
    const plan = planOf(pricing.plans, s), value = { apiCost: s.apiCost, periodUsd: s.periodUsd, ratio: s.ratio, days: s.days };
    return plan ? judge({ plan, plans: pricing.plans, log, promos: pricing.promos, spent: spentOf(s.provider), fable: fable && s.provider === 'anthropic', value, now })
      : { provider: s.provider, plan: { id: null, label: s.label, monthlyUsd: s.monthlyUsd }, weeks: [], top: 0, full: 0, known: 0, needed: WEEKS, line: null, value, verdict: 'libre' };
  });
  const first = (v) => plans.find((p) => p.verdict === v), pays = (p) => p.value.ratio >= 1;
  const [kind, about] = [['grand', first('grand')], ['petit', first('petit')], ['cher', first('cher')]].find(([, p]) => p)
    ?? (plans.length && plans.every(pays) ? ['garder', null] : [plans.length ? 'attente' : 'aucun', null]);
  return { lead: { kind, provider: about?.provider ?? null }, plans };
}
