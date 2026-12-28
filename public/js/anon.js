// Mode anonyme : les vrais noms sont remplacés dès la réponse du service local, avant tout affichage.
// La table de correspondance reste dans ce navigateur pour que « Projet 3 » désigne toujours le même projet.
const ON = 'tmt.anonyme', NAMES = 'tmt.noms', ALIAS = /^Proje(?:t|ct) (\d+)$/;
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* stockage indisponible : vaut pour cette fenêtre */ } };

let active = read(ON) === '1', names = [];
try { names = JSON.parse(read(NAMES)) ?? []; } catch { /* table illisible : on repart de zéro */ }
const ids = new Map();

export const isOn = () => active;
export function setOn(v) { active = v; write(ON, v ? '1' : '0'); }

export function alias(name) {
  if (!name) return name;
  let i = names.indexOf(name);
  if (i < 0) { i = names.push(name) - 1; write(NAMES, JSON.stringify(names)); }
  return `Projet ${i + 1}`;
}
export const real = (label) => names[ALIAS.exec(label ?? '')?.[1] - 1] ?? label;
/** Nom de projet venu de l'adresse : jamais un vrai nom quand le mode est actif. */
export const safeProject = (p) => (active ? (ALIAS.test(p) ? (names.includes(real(p)) ? alias(real(p)) : p) : '') : real(p));

const titles = new Map();
const number = (id) => { if (!ids.has(id)) ids.set(id, ids.size + 1); return ids.get(id); };
export const mask = {
  overview(o) {
    if (active) for (const p of [...o.byProject, ...o.filters.projects]) p.key = p.label = alias(p.key);
    return o;
  },
  sessions(r) {
    for (const s of r.items) s.ref = s.id; // pour redemander cette session au service
    if (active) for (const s of r.items) { const n = number(`${s.source}:${s.id}`); Object.assign(s, { id: String(n), title: `Session ${n}`, project: alias(s.project) }); }
    return r;
  },
  focus(r) {
    const title = (t) => { if (!t?.trim()) return t; if (!titles.has(t)) titles.set(t, titles.size + 1); return `Session ${titles.get(t)}`; };
    if (active) for (const s of r.sessions) { s.task = title(s.task); for (const p of s.projects) p.label = alias(p.label); }
    return r;
  },
  groups(r) {
    if (active) for (const g of r.groups) Object.assign(g, { from: alias(g.from), to: alias(g.to) });
    return r;
  },
  cloud(r) {
    if (active) for (const x of r.reports ?? r.imported) x.project = alias(x.project);
    return r;
  },
};
