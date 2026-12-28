// Prévenir avant la fin de la semaine : à 80 %, à 95 %, et quand le rythme récent mène à court avant la remise à zéro.
// Le service décide et retient ce qui a été dit ; l'app Mac ou Windows affiche, puis le confirme. Rien n'est lu ici : tout vient des relevés déjà faits.
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, WEEK = 10080;
const NAMES = { anthropic: 'Claude', openai: 'ChatGPT', google: 'Gemini' };
const STEPS = [95, 80];
/** Un relevé plus vieux ne prévient plus. Sans remise à zéro connue, la semaine a pu finir depuis : il doit être tout frais. */
const FRESH = HOUR, FRESH_BLIND = 15 * MIN;
/** La prévision seule n'est dite qu'à la moitié du quota, et si le manque dépasse six heures : en dessous, le rythme se trompe trop souvent. */
const HALF = 50, MARGIN = 6 * HOUR;
/** Deux sources du même quota s'accordent à quelques minutes près sur sa remise à zéro. */
const near = (a, b) => Math.abs(a - b) < 2 * HOUR;

const keyOf = (l) => `${l.provider}:${l.model ?? ''}`;
const weekly = (l) => l.minutes === WEEK && Number.isFinite(l.used) && Number.isFinite(l.at);

/** Le quota connu, après un nouveau relevé. { at, used, resetsAt, since, said, seen: [[heure, utilisé]…], told: [{ resetsAt, said }] } */
function follow(was, { at, used, resetsAt }) {
  if (was && at <= was.at) return was;
  const over = was && (was.resetsAt ? at >= was.resetsAt : at - was.at > 7 * DAY), fell = was && used <= was.used - 5;
  // Un relevé sans remise à zéro garde celle de sa semaine.
  const reset = resetsAt ?? (was && !over && !fell ? was.resetsAt : null);
  const same = was && !over && (was.resetsAt && reset ? near(was.resetsAt, reset) : !fell);
  if (same) {
    const seen = fell ? [] : [...was.seen], last = seen.at(-1);
    // Une demi-heure sans changement n'ajoute rien : l'historique reste court.
    if (!last || last[1] !== used || at - last[0] >= 30 * MIN) seen.push([at, used]);
    while (seen.length > 2 && seen[1][0] < at - 2.5 * DAY) seen.shift();
    return { ...was, at, used, resetsAt: reset, seen };
  }
  // Une autre semaine, ou un autre compte : ce qui a déjà été dit pour celle d'avant est gardé, au cas où elle revienne.
  const told = [...(was?.told ?? []), ...(was?.resetsAt && was.said.length ? [{ resetsAt: was.resetsAt, said: was.said }] : [])].filter((t) => t.resetsAt > at).slice(-6);
  const back = reset && told.find((t) => near(t.resetsAt, reset));
  // Une remise à zéro qui glisse sans que le quota redescende : la même semaine, pour ne pas prévenir en boucle.
  const said = back ? back.said : was && !over && used >= was.used ? was.said : [];
  return { at, used, resetsAt: reset, since: at, said, seen: [[at, used]], told: told.filter((t) => t !== back) };
}

/** L'état après une lecture des quotas. Le même objet si rien n'a bougé. */
export function note(state, limits, now = Date.now()) {
  let next = state;
  for (const l of limits) {
    if (!weekly(l) || l.at > now + 5 * MIN) continue;
    const key = keyOf(l), was = state[key], q = follow(was, l);
    if (q !== was) next = { ...next, [key]: q };
  }
  return next;
}

/** Ce qui était utilisé à l'instant t, ou null si les relevés d'alors sont trop rares pour le dire. */
function usedAt(seen, t) {
  const k = seen.findLastIndex(([at]) => at <= t), a = seen[k], b = seen[k + 1];
  if (!a || !b) return null;
  if (b[1] - a[1] <= 2) return a[1];
  return b[0] - a[0] <= 6 * HOUR ? a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]) : null;
}
/** Quand le quota sera plein, au rythme des deux derniers jours, ou du dernier : des jours entiers, nuit comprise. null : pas à ce rythme. undefined : impossible à dire. */
function fullAt(q) {
  if (!q?.resetsAt || q.used >= 100) return undefined;
  const start = q.resetsAt - WEEK * MIN, seen = q.seen[0]?.[0] > start ? [[start, 0], ...q.seen] : q.seen;
  if (q.seen.length < 3) return undefined;
  for (const span of [2 * DAY, DAY]) {
    const then = q.at - span >= start ? usedAt(seen, q.at - span) : null;
    if (then !== null) return q.used > then ? Math.round(q.at + (100 - q.used) * span / (q.used - then)) : null;
  }
  return undefined;
}

/** Les quotas pour la page, avec `full` quand le rythme récent est connu : la tuile et l'alerte disent la même chose. */
export const paced = (state, limits) => limits.map((l) => {
  const q = weekly(l) ? state[keyOf(l)] : null, full = q?.at === l.at && q.used === l.used ? fullAt(q) : undefined;
  return full === undefined ? l : { ...l, full };
});

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const midnight = (t, n = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime(); };
const day = (t, now) => (t < midnight(now, 1) ? 'aujourd’hui' : t < midnight(now, 2) ? 'demain' : DAYS[new Date(t).getDay()]);
/** L'heure pleine d'ici, qui n'est pas celle de Greenwich en Inde ou au Népal. */
const nextHour = (t) => { const d = new Date(t); if (d.getMinutes() || d.getSeconds() || d.getMilliseconds()) d.setHours(d.getHours() + 1, 0, 0, 0); return d.getTime(); };
const clock = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** Ce qu'il reste à dire maintenant : [{ id, title, text }]. Un quota périmé se tait. */
export function alerts(state, limits, now = Date.now()) {
  return limits.filter(weekly).flatMap((l) => {
    const key = keyOf(l), q = state[key];
    if (!q || q.at !== l.at || (q.resetsAt && q.resetsAt <= now) || now - q.at > (q.resetsAt ? FRESH : FRESH_BLIND)) return [];
    const full = fullAt(q), short = full > now && full < q.resetsAt - MARGIN;
    const step = STEPS.find((s) => q.used >= s && !q.said.includes(s));
    const forecast = short && q.used >= HALF && !q.said.includes('court') && !q.said.includes(95);
    if (!step && !forecast) return [];
    const kinds = [...(step ? STEPS.filter((s) => s <= q.used) : []), ...(short ? ['court'] : [])];
    const name = l.label ?? `${NAMES[l.provider] ?? l.provider}${l.model ? ` ${l.model}` : ''}`, hour = short && nextHour(full), reset = q.resetsAt && Math.round(q.resetsAt / MIN) * MIN; // Claude écrit parfois 8:59:59,9
    return [{ id: `${kinds.join('+')}/${q.since}/${key}`,
      title: step ? `${name}\u00a0: ${Math.min(100, Math.floor(q.used))}\u00a0% de ta semaine` : `${name}\u00a0: à court avant la remise à zéro`,
      text: [short && `À ce rythme, ton quota sera plein ${day(hour, now)} vers ${clock(hour)}.`, reset ? `Remise à zéro ${day(reset, now)} à ${clock(reset)}.` : 'Remise à zéro inconnue.'].filter(Boolean).join(' ') }];
  });
}

/** L'état une fois l'alerte affichée. null si elle ne dit plus rien de connu. */
export function told(state, id) {
  const [, kinds, since, key] = /^([\w+]+)\/(\d+)\/(.+)$/.exec(id) ?? [], q = Object.hasOwn(state, key ?? '') ? state[key] : null;
  if (!q || q.since !== Number(since)) return null;
  const said = kinds.split('+').map((k) => (k === 'court' ? k : Number(k))).filter((k) => k === 'court' || STEPS.includes(k));
  return { ...state, [key]: { ...q, said: [...new Set([...q.said, ...said])] } };
}
