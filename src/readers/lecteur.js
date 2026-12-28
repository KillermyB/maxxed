// De quoi faire un lecteur en disant seulement où sont ses journaux et ce qu'une ligne contient. Voir docs/COUVERTURE-AUTRES.md.
import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { modelOf, gaps, lastUse, MOST, num, openBase, outdated, plural, providerOf, scanJournals, skippedBy, tooHeavy } from './commun.js';

const BASE = /\.(db|sqlite)$/, COUNTERS = ['input', 'read', 'write', 'output', 'reasoning'];

// Une base et ses écritures en attente ne font qu'un
async function whole(f) {
  const wal = await stat(`${f.path}-wal`).catch(() => null);
  return { ...f, size: f.size + (wal?.size ?? 0), mtimeMs: Math.max(f.mtimeMs, wal?.mtimeMs ?? 0) };
}

/**
 * find(r, closed) : les fichiers à lire ; r contient home, dir (roots[id] ou where(home)) et known, les chemins trouvés.
 * wanted, start, consume : voir scanJournals ; consume reçoit aussi r. base(db, carry, r, push) lit une base SQLite et rend ce qu'il faut pour reprendre.
 * totals(f, r) : pour un outil qui ne note que le cumul de chaque session. Rend ces cumuls, avec une clé fixe ; seule la hausse depuis la dernière lecture compte.
 * version : voir scanJournals ; sans effet avec totals, dont les hausses déjà comptées ne se retrouvent pas.
 * stamp(f) : taille et date d'un fichier lu avec d'autres.
 * count(files) : nombre de sessions, un fichier par défaut. push reçoit { key, ts, sid, model, provider, project, input, read, write, output… }.
 */
export function lecteur({ id, label, url, surface = 'CLI', one = 'session', many = 'sessions', note = 'tous fournisseurs confondus.', count = (l) => l.length, where, find, wanted = [], start, consume, base, totals, stamp = whole, version }) {
  const place = (roots) => {
    if (typeof roots === 'string') roots = { [id]: roots };
    const home = roots?.home ?? homedir();
    return { home, dir: roots?.[id] ?? where(home) };
  };
  const eventOf = ({ key, ts, sid, title, model, provider, project, input, read, write, write1h, output, reasoning, sub }) => {
    const long = Math.min(num(write1h), num(write)), out = num(output);
    return {
      id: `${id}:${key}`, ts, source: id, provider: providerOf(provider), surface, model: modelOf(model), project: project.name, projectPath: project.path,
      sessionId: sid, sessionTitle: title ?? null, kind: sub ? 'subagent' : 'main', input: num(input), cacheRead: num(read), cacheWrite5m: num(write) - long, cacheWrite1h: long,
      output: out, reasoning: Math.min(num(reasoning), out), webSearches: 0, speed: 'standard', quality: 'measured',
    };
  };
  const pushTo = (put) => Object.assign((e) => { if ((num(e.input) || num(e.read) || num(e.write) || num(e.output)) && Number.isFinite(e.ts)) put(eventOf(e)); }, { forget: put.forget });

  return {
    id, agent: { label, provider: 'autre', url },
    async detect({ roots } = {}) {
      const list = await find(place(roots));
      return { found: list.length > 0, sessions: count(list), lastUsed: lastUse(list) };
    },
    async* scan({ files = new Map(), roots, onProgress = () => {}, onSkip = () => {} } = {}) {
      const r = place(roots), list = await find(r);
      r.known = new Set(list.map((f) => f.path));
      for (const found of list.filter((f) => base && BASE.test(f.path))) {
        const f = await whole(found), old = files.get(f.path), again = outdated(old, version), events = [];
        if (old?.size === f.size && old.mtimeMs === f.mtimeMs && !again) continue;
        let db, carry;
        try { db = openBase(f.path); carry = base(db, again ? undefined : old?.carry, r, pushTo((e) => events.push(e))) ?? {}; } catch { onSkip(); continue; } finally { db?.close(); }
        if (version) carry.v = version;
        // L'outil vient d'y écrire : rien n'est retenu, elle sera relue
        const now = await stat(f.path).then((s) => whole({ path: f.path, size: s.size, mtimeMs: s.mtimeMs }), () => null);
        if (now?.size === f.size && now.mtimeMs === f.mtimeMs) yield { file: { path: f.path, size: f.size, mtimeMs: f.mtimeMs, offset: 0, carry }, reset: again, events };
      }
      for (const found of totals ? list : []) {
        const old = files.get(found.path), events = [], seen = { ...old?.carry?.seen };
        let f;
        try {
          f = await stamp(found);
          if (old?.size === f.size && old.mtimeMs === f.mtimeMs) continue;
          if (!BASE.test(f.path) && tooHeavy(f)) throw new Error('journal trop lourd');
          for (const row of await totals(f, r)) {
            if (COUNTERS.some((k) => row[k] >= MOST)) continue; // retenu, ce cumul impossible cacherait tous les suivants
            const was = seen[row.key] ?? [], now = COUNTERS.map((k, i) => Math.max(num(row[k]), was[i] ?? 0));
            seen[row.key] = now;
            pushTo((e) => events.push(e))({ ...row, key: `${row.key}:${now.reduce((a, b) => a + b, 0)}`, ...Object.fromEntries(COUNTERS.map((k, i) => [k, now[i] - (was[i] ?? 0)])) });
          }
        } catch { onSkip(); continue; }
        yield { file: { path: f.path, size: f.size, mtimeMs: f.mtimeMs, offset: 0, carry: { seen } }, reset: false, events };
      }
      if (!totals) yield* scanJournals({
        files, list: list.filter((f) => !BASE.test(f.path)), onProgress, onSkip, wanted, version,
        start: (f) => start(f, r), consume: (d, c, push) => consume(d, c, pushTo(push), r),
      });
    },
    async coverage({ roots, skipped = skippedBy(id) } = {}) {
      const closed = new Set(), n = count(await find(place(roots), closed)), missing = gaps(skipped, closed);
      return n || missing ? [{ id, label: `${label} sur ce Mac`, provider: 'autre', status: n ? 'measured' : 'uncovered', action: null, detail: `${plural(n, one, many)}, ${note}${missing}` }] : [];
    },
  };
}
