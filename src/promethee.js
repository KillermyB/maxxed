// Maxxed relié à Promethee, si la personne le veut : ses sessions de focus, gardées sur ce Mac, et un bilan du jour dans sa note si elle l'active.
// Ce qui part, quand et comment couper : docs/PROMETHEE.md. Sans connexion, ce fichier ne fait aucune requête.
import { localDay } from './store.js';
import { addDays } from './queries.js';
import { fail, openAuth } from './promethee/auth.js';
import { openFocus } from './promethee/focus.js';
import { openMcp } from './promethee/mcp.js';

const MIN = 60_000, DAY = 864e5;
const SPAN = 92 * DAY, PAGES = 100, SLICES = 45; // plage permise par Promethee ; bornes des boucles de lecture, dix ans en une fois
const NAMED = 5; // projets nommés dans le bilan, du plus cher au moins cher ; les autres sont comptés
const MORNING = 4; // heure à partir de laquelle la veille est finie : une session peut passer minuit
const SYMBOL = { USD: '$', CHF: 'CHF', EUR: '€' }, SP = '\u00a0';

/** « Maxxed : 3 h 10 de focus, 142 $ de tokens pendant ce temps (45 $/h), 180 $ sur la journée. » Jamais de titre ; le nom des projets seulement si la personne l'a choisi. null sans focus. */
export function report({ seconds, cost, perHour, dayCost }, { displayCurrency, fxRate, language }, projects = []) {
  const minutes = Math.round(seconds / 60);
  if (!minutes) return null;
  const names = projects.slice(0, NAMED).map((p) => { const all = [...p.replace(/[\p{Cc}\s]+/gu, ' ').trim()]; return all.length > 60 ? all.slice(0, 59).join('') + '…' : all.join(''); }), more = projects.length - names.length;
  if (language === 'en') {
    const sign = displayCurrency === 'CHF' ? `CHF${SP}` : SYMBOL[displayCurrency], hours = Math.floor(minutes / 60);
    const money = (usd) => { const v = usd * fxRate; return sign + new Intl.NumberFormat('en-US', v >= 10 || !v ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v); };
    const time = [hours && `${hours}h`, (minutes % 60 || !hours) && `${minutes % 60}m`].filter(Boolean).join(SP);
    return `Maxxed: ${time} of focus, ${money(cost)} of tokens during that time${perHour ? ` (${money(perHour)}/h)` : ''}, ${money(dayCost)} over the day.${names.length ? ` Projects: ${names.join(', ')}${more ? ` and ${more} more` : ''}.` : ''}`;
  }
  const money = (usd) => { const v = usd * fxRate; return new Intl.NumberFormat('fr-FR', v >= 10 || !v ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v) + SP + SYMBOL[displayCurrency]; };
  const time = minutes < 60 ? `${minutes}${SP}min` : `${Math.floor(minutes / 60)}${SP}h${SP}${String(minutes % 60).padStart(2, '0')}`;
  return `Maxxed${SP}: ${time} de focus, ${money(cost)} de tokens pendant ce temps${perHour ? ` (${money(perHour)}/h)` : ''}, ${money(dayCost)} sur la journée.${names.length ? ` Projets${SP}: ${names.join(', ')}${more ? ` et ${more} autre${more > 1 ? 's' : ''}` : ''}.` : ''}`;
}

/** Une session telle qu'on la garde, ou null si elle n'a pas de sens. Le titre est du texte libre : une ligne, bornée. */
function clean(s) {
  const start = s?.started_at_ms, end = s?.ended_at_ms;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return null;
  const span = (end - start) / 1000;
  if (typeof s?.id !== 'string' || !s.id || s.id.length > 200 || !(span > 0) || span > 7 * 86400) return null;
  return { id: s.id, task: typeof s.task === 'string' ? [...s.task.replace(/[\p{Cc}\s]+/gu, ' ').trim()].slice(0, 300).join('') : '', start, end,
    seconds: Math.round(Number.isFinite(s.duration_seconds) ? Math.min(Math.max(s.duration_seconds, 0), span) : span) };
}

/** La note d'un jour contient-elle déjà un bilan ? La date se lit dans la note ; sans date du tout, on suppose que oui plutôt que d'écrire deux fois. */
export function mentions(node, day, date = null) {
  if (typeof node === 'string') return (date ?? day) === day && /Maxxed(\s:.* de|:.* of) focus/.test(node);
  if (node === null || typeof node !== 'object') return false;
  if (!Array.isArray(node)) {
    const own = Object.values(node).find((v) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v)), ms = Object.entries(node).find(([k, v]) => k.endsWith('_ms') && Number.isFinite(v))?.[1];
    date = own ?? (ms === undefined ? date : date ?? localDay(new Date(ms)));
  }
  return Object.values(node).some((v) => mentions(v, day, date));
}

/** `pricing()` : les tarifs du moment. `scan()` : { scanning, lastScan } de la lecture des journaux. `now` : horloge, avancée par les tests. */
export function openPromethee({ store, settings, pricing, scan, now = Date.now }) {
  const { db } = store, focus = openFocus(store, pricing, () => scan().scanning);
  db.exec('PRAGMA secure_delete=ON'); // un titre corrigé ou effacé ne reste pas lisible dans les pages libres de la base
  db.exec('CREATE TABLE IF NOT EXISTS focus_notes (day TEXT PRIMARY KEY, state TEXT, at INTEGER) WITHOUT ROWID');
  const st = {
    count: db.prepare('SELECT COUNT(*) n FROM focus_sessions'), first: db.prepare('SELECT start FROM summary WHERE guesses=0 ORDER BY day LIMIT 1'),
    within: db.prepare('SELECT * FROM focus_sessions WHERE start>=? AND "end"<=?'), one: db.prepare('SELECT * FROM focus_sessions WHERE id=?'),
    put: db.prepare('INSERT OR REPLACE INTO focus_sessions VALUES (?,?,?,?,?)'), drop: db.prepare('DELETE FROM focus_sessions WHERE id=?'),
    trace: db.prepare('SELECT state FROM focus_notes WHERE day=?'), claim: db.prepare('INSERT OR IGNORE INTO focus_notes VALUES (?,?,?)'),
    mark: db.prepare('UPDATE focus_notes SET state=?, at=? WHERE day=?'), written: db.prepare("SELECT MAX(day) day FROM focus_notes WHERE state='écrit'"),
  };
  // { lastSync, oldest : jusqu'où l'historique est lu, note, noteFrom : premier jour du bilan, noteProjects : le nom des projets y est }
  const kept = () => store.get('promethee', {}), keep = (patch) => store.set('promethee', { ...kept(), ...patch });
  /** Jusqu'où l'historique doit remonter : la veille du premier usage mesuré, qui recule quand une analyse, un import ou un nouvel agent en apporte. */
  const goal = () => {
    if (!scan().scanning) store.refresh();
    return Math.max(st.first.get()?.start ?? Infinity, now() - 3660 * DAY) - DAY;
  };
  let error = null, tried = kept().lastSync ?? 0, syncing = null;

  /** Efface tout ce qui vient de Promethee, jusque dans le journal de la base. Si une analyse le tient à cet instant, `tick` finit le travail. */
  let traces = false;
  function scrub() {
    db.exec('PRAGMA busy_timeout=0');
    try { traces = db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy !== 0; } catch { traces = true; }
    db.exec('PRAGMA busy_timeout=10000');
  }
  function wipe() {
    store.tx(() => db.exec("DELETE FROM focus_sessions; DELETE FROM focus_days; DELETE FROM focus_notes; DELETE FROM kv WHERE k='promethee'"));
    error = null; tried = 0;
    scrub();
  }
  const auth = openAuth({ onNewAccount: wipe }), call = openMcp(auth);

  /** Relit [from, to] et rend true si Promethee ne donne rien de plus ancien. Une session qui n'y est plus disparaît ici, sauf hors de la fenêtre qu'il ouvre. */
  async function slice(from, to, still) {
    const seen = new Map();
    let opens = from, locked = false;
    for (let page = 0, cursor; page < PAGES; page++) {
      const r = await call('list_sessions', { from_ms: from, to_ms: to, limit: 100, ...(cursor && { cursor }) });
      still();
      if (!Array.isArray(r.sessions)) throw fail(502, 'Réponse inattendue de Promethee.');
      for (const s of r.sessions.map(clean)) if (s) seen.set(s.id, s);
      if (Number.isFinite(r.window_start_ms)) opens = Math.max(opens, r.window_start_ms);
      locked ||= r.locked_before_window === true;
      if (!r.next_cursor) {
        const gone = st.within.all(opens, to).filter((s) => !seen.has(s.id));
        const fresh = [...seen.values()].filter((s) => { const old = st.one.get(s.id); return !old || Object.keys(s).some((k) => s[k] !== old[k]); });
        if (gone.length || fresh.length) store.tx(() => { for (const s of gone) st.drop.run(s.id); for (const s of fresh) st.put.run(s.id, s.task, s.start, s.end, s.seconds); });
        return locked;
      }
      if (r.next_cursor === cursor) break;
      cursor = r.next_cursor;
    }
    throw fail(502, 'Promethee renvoie trop de sessions. Réessaie plus tard.');
  }

  async function run() {
    const mine = auth.link()?.since, to = now();
    // Déconnecté ou relié à un autre compte pendant une requête : ce qu'elle rapporte n'a plus sa place ici.
    const still = () => { if (auth.link()?.since !== mine) throw fail(409, 'La connexion à Promethee a changé.'); };
    tried = to;
    try {
      // D'abord le récent : trois jours avant la dernière lecture, pour les corrections et les Mac restés éteints.
      const { lastSync, oldest } = kept(), recent = Math.min(lastSync ?? to, to) - 3 * DAY;
      let at = to, locked = false, left = SLICES;
      const back = async (until, step) => { while (at > until && !locked && left-- > 0) { const from = Math.max(until, at - SPAN); locked = await slice(from, at, still); at = from; step?.(); } };
      await back(recent);
      // Puis l'historique, jusqu'au premier usage mesuré. Repris où il en était si la lecture a été coupée.
      at = Math.min(oldest ?? at, at);
      if (oldest === undefined) keep({ oldest: locked ? 0 : at });
      await back(goal(), () => keep({ oldest: locked ? 0 : at }));
      keep({ lastSync: to });
      error = null;
      await daily(still);
      await focus.warm();
    } catch (e) {
      if (!e.status) { console.error(e); e.message = 'Erreur interne, voir le journal du serveur.'; }
      if (auth.link()?.since === mine) error = e.message;
    }
  }
  const sync = () => (syncing ??= run().finally(() => { syncing = null; }));

  // Ce qui part dans une note est mesuré : rien du cloud, dont le montant et l'heure sont estimés.
  const day = (date) => focus.read(new URLSearchParams({ from: date, to: date, cloud: 0 }), new Date(now())).totals;
  const summary = (date) => report(day(date), settings(), kept().noteProjects === true ? focus.projects(date) : []);

  /** Le bilan de la veille : une seule tentative par jour. Une réponse perdue ne se renvoie pas, mieux vaut un bilan en moins qu'en double. */
  async function daily(still) {
    const today = new Date(now()), date = localDay(addDays(today, -1)), midnight = new Date(today).setHours(0, 0, 0, 0);
    const wanted = () => kept().note === true && date >= kept().noteFrom;
    if (!wanted() || today.getHours() < MORNING || (scan().lastScan ?? 0) < midnight) return;
    store.refresh();
    const trace = st.trace.get(date)?.state, text = summary(date);
    if (trace ? trace !== 'envoi' : !text) return;
    // Un autre Mac a pu l'écrire, ou celui-ci juste avant de s'arrêter. Sans droit de lecture, seule la trace compte.
    const found = await call('list_notes', { from_ms: midnight - 2 * DAY, to_ms: midnight + DAY }).then((r) => mentions(r, date), (e) => { if (e.refused) return false; throw e; });
    still();
    if (trace) { st.mark.run(found ? 'écrit' : 'perdu', now(), date); return; }
    if (!wanted()) return;
    // La trace est sur le disque avant l'envoi : un arrêt entre les deux ne peut pas faire écrire deux fois.
    db.exec('PRAGMA synchronous=FULL');
    const { changes } = st.claim.run(date, found ? 'écrit' : 'envoi', now());
    db.exec('PRAGMA synchronous=NORMAL');
    if (found || !changes) return;
    try {
      await call('add_daily_note', { date, mode: 'append', text });
      st.mark.run('écrit', now(), date);
    } catch (e) {
      st.mark.run(e.refused ? 'refusé' : 'perdu', now(), date);
      throw fail(502, e.refused ? 'Promethee a refusé le bilan. Vérifie que les notes y sont activées et que Maxxed a le droit d’en ajouter.' : 'Le bilan d’hier n’a pas pu être confirmé. Il ne sera pas renvoyé.');
    }
  }

  function state() {
    const c = auth.link(), k = kept();
    return { status: auth.waiting() ? 'attente' : !c ? 'off' : c.access ? 'on' : 'expire', since: c?.since ?? null, lastSync: k.lastSync ?? null, sessions: st.count.get().n,
      error, note: k.note === true, noteProjects: k.noteProjects === true, apercu: c ? summary(localDay(new Date(now()))) : null, lastNote: st.written.get().day };
  }

  const page = (title, text) => `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Maxxed</title>
<style>body{font:18px/1.5 system-ui;display:grid;place-content:center;min-height:90vh;margin:0;padding:0 1.5rem;text-align:center;color-scheme:light dark}h1{font-size:1.6rem;margin:0}p{margin:.4rem 0;opacity:.7}</style>
<h1>${title}</h1><p>${text}</p></html>`;

  return {
    state, sync,
    focus: (q) => ({ linked: Boolean(auth.link()), ...focus.read(q, new Date(now())) }),
    connect: async (port) => ({ url: await auth.connect(port) }),
    /** Fin de la connexion, dans le navigateur. La page ne montre que nos phrases, jamais un texte venu de l'adresse. */
    async land(q) {
      try { await auth.finish(q); } catch (e) {
        if (!e.status) console.error(e);
        return { code: e.status ?? 500, html: page('Ça n’a pas marché.', `${e.status ? e.message : 'Erreur interne.'} Reviens dans Maxxed et recommence.`) };
      }
      error = null;
      if (syncing) syncing.then(sync); else sync();
      return { code: 200, html: page('C’est relié.', 'Tu peux revenir dans Maxxed.') };
    },
    async refresh() {
      if (!auth.link()?.access) throw fail(409, 'Relie d’abord Promethee.');
      await sync();
      return state();
    },
    setNote(on) {
      if (typeof on !== 'boolean') throw fail(400, 'Réglage « note » illisible.');
      if (on && !auth.link()) throw fail(409, 'Relie d’abord Promethee.');
      // Le bilan commence le jour où il est activé : rien n'est écrit pour les jours d'avant.
      if (on !== (kept().note === true)) keep({ note: on, ...(on && { noteFrom: localDay(new Date(now())) }) });
      return state();
    },
    /** Le nom des projets dans le bilan : coupé tant que la personne ne l'a pas demandé, un nom peut être privé. */
    setNoteProjects(on) {
      if (typeof on !== 'boolean') throw fail(400, 'Réglage « noteProjects » illisible.');
      if (!auth.link()) throw fail(409, 'Relie d’abord Promethee.');
      if (on !== (kept().noteProjects === true)) keep({ noteProjects: on });
      return state();
    },
    forget() { auth.forget(); wipe(); return state(); },
    /**
     * Toutes les 10 min quand une fenêtre regarde, toutes les heures sinon. Tout de suite si l'historique est à compléter : à la première
     * analyse, on peut être relié avant que le premier usage soit connu, et l'on attend alors sa fin. Un échec attend le tour suivant.
     */
    tick(watching) {
      if (traces) scrub();
      const c = auth.link();
      // Sans connexion, rien de Promethee ne reste ici : l'app a pu s'arrêter au milieu d'une déconnexion.
      if (!c && (st.count.get().n || Object.keys(kept()).length)) wipe();
      if (syncing || !c?.access) return;
      if (now() - tried >= (watching ? 10 : 60) * MIN || (!error && !scan().scanning && kept().oldest > goal())) return sync();
    },
  };
}
