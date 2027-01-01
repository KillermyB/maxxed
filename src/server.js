import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdtemp, open, readdir, readFile, realpath, rm, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { Worker } from 'node:worker_threads';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entries, extract } from './archive.js';
import { dataDir, explain, PHRASES } from './store.js';
import { copyDue, doubt, openSafely } from './rescue.js';
import { cloudReports, dearest, group, listGroups, measured, overview, sessions, span, spending, ungroup } from './queries.js';
import { checkDates, checkStart, parseReports, saveReports } from './cloud.js';
import { costOf, loadPricing, resolveModel } from './pricing.js';
import { changeSettings, deletePhoto, imageType, MAX_PHOTO, readPhoto, readPortrait, readSettings, savePhoto } from './settings.js';
import { checkDue, checkUpdates, updatesState } from './updates.js';
import { alerts, note, paced, told } from './alertes.js';
import { advise, note as keep, planOf } from './conseil.js';
import { openPromethee } from './promethee.js';
import { openReasons } from './raisons.js';
import { traduireHtml, traduireJs, traduireReponse } from './traduire.js';
import { joined, sendReport } from './retour.js';
import { readers } from './readers/index.js';
import { whileAsleep, wslAsleep } from './wsl.js';
import { importFile as importClaude } from './readers/claude-export.js';
import { importFile as importChatgpt } from './readers/chatgpt-export.js';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.ico': 'image/x-icon' };
const fail = (status, message) => Object.assign(new Error(message), { status });
process.umask(0o077); // base, photo, brouillons : à la seule personne qui a ouvert l'app

/**
 * La clé de l'API, neuve à chaque lancement : l'app la tire et la donne dans TMT_CLE, sinon le service la tire et l'écrit dans le terminal.
 * 127.0.0.1 est ouvert à tous les comptes et à toutes les apps de l'ordinateur ; seules la page et l'app de la personne la connaissent.
 * Elle est retirée de l'environnement avant qu'un fil ou une commande en hérite.
 */
const KEY = process.env.TMT_CLE || randomBytes(32).toString('base64url'), mine = !process.env.TMT_CLE;
delete process.env.TMT_CLE;
const print = (s) => createHash('sha256').update(String(s ?? '')).digest(), wanted = print(KEY);
const opens = (key) => timingSafeEqual(print(key), wanted);
/** Le port est dans le nom : deux copies de l'app partagent leurs cookies. */
const cookie = () => `maxxed-${server.address().port}`;
const keyOf = (req) => req.headers['maxxed-cle'] ?? req.headers.cookie?.split('; ').find((c) => c.startsWith(`${cookie()}=`))?.slice(cookie().length + 1);

// Une installation neuve prend la langue de l'ordinateur, que l'app donne dans TMT_LANGUE. Une base déjà là garde la sienne.
const isNew = !['data.db', 'data.db.secours'].some((f) => existsSync(join(dataDir(), f)));
const store = openSafely();
if (isNew && process.env.TMT_LANGUE === 'en') try { store.set('settings', { language: 'en' }); } catch (e) { console.error(e); }
let pricing = loadPricing();
const settings = () => readSettings(store);
const english = () => { try { return settings().language === 'en'; } catch { return false; } };
/**
 * La page en anglais : chaque fichier est traduit une fois, puis gardé tant qu'il ne change pas. Ses scripts ont leur propre adresse, /en/js/ :
 * WebKit garde les modules importés d'un chargement à l'autre, même sous no-store, et resservait les français après le changement de langue.
 */
const said = new Map();
async function inEnglish(path, name, mtimeMs) {
  if (said.get(path)?.mtimeMs !== mtimeMs) {
    const text = await readFile(path, 'utf8');
    said.set(path, { mtimeMs, text: extname(path) === '.js' ? traduireJs(text, name) : traduireHtml(text, name).replaceAll('"/js/', '"/en/js/') });
  }
  return said.get(path).text;
}

const status = { scanning: false, progress: 0, lastScan: store.get('lastScan'), error: null };
const promethee = openPromethee({ store, settings, pricing: () => pricing, scan: () => status });
const reasons = openReasons(join(dataDir(), 'data.db'));
let took = 0, watched = 0;
// Base réparée à l'ouverture : dit une fois, le temps qu'une fenêtre l'affiche. Base trouvée abîmée en marche : dit jusqu'à la relance.
let notice = store.get('avis'), noticed = 0, hurt = null;
function tell(seen) {
  if (notice && seen && !status.scanning && !noticed) { noticed = Date.now(); try { store.set('avis', null); } catch (e) { console.error(e); } }
  if (noticed && Date.now() - noticed > 600_000) notice = null;
  return status.error ?? hurt ?? notice;
}
/** Une page abîmée, vue en marche. */
function wound({ kind, message }) { if (kind === 'abimee' && hurt !== message) { hurt = message; doubt(); } }
let copying = false;
function saveCopy() {
  if (copying || !(store.unchecked || copyDue())) return;
  copying = true;
  const check = store.unchecked;
  store.unchecked = false;
  const w = new Worker(new URL('./copy-worker.js', import.meta.url), { workerData: { db: join(dataDir(), 'data.db'), check } });
  w.on('message', (e) => { if (e?.unchecked && e.kind !== 'abimee') store.unchecked = true; /* base occupée : le contrôle reste à faire */ if (e?.kind === 'abimee') wound(e); else if (e && !e.kind) console.error(e.message); });
  w.on('error', (e) => console.error(e));
  w.on('exit', () => { copying = false; });
}
let again = false;
// Le fil d'analyse reste ouvert d'une lecture à l'autre tant qu'une fenêtre ou le widget regarde : voir scan-worker.js.
// Sans borne, ses objets de passage occupent jusqu'à 100 Mo de plus avant d'être ramassés, sans rien gagner en vitesse.
let scanner = null, finish = null;
function openScanner() {
  const w = new Worker(new URL('./scan-worker.js', import.meta.url), { workerData: { db: join(dataDir(), 'data.db'), stay: true }, resourceLimits: { maxYoungGenerationSizeMb: 16 } });
  const lost = (why) => { if (scanner === w) { scanner = null; finish?.(why); } };
  w.on('message', (m) => { if (scanner === w) { if (m.done) finish?.(m.error); else status.progress = m.progress; } });
  w.on('error', (e) => { console.error(e); lost(e.message); });
  w.on('exit', () => lost("L'analyse s'est arrêtée avant la fin."));
  return w;
}
function closeScanner() { const w = scanner; scanner = null; w?.postMessage('stop'); }
/** quiet : lecture automatique, que l'interface ne signale pas. after : une lecture en cours a pu commencer trop tôt, une autre la suit. */
function rescan(quiet = false, after = false) {
  if (status.scanning) { if (!quiet) status.quiet = false; again ||= after; return; }
  if (store.alone) { status.error = PHRASES[0]; return; } // disque plein à l'ouverture : la base est en lecture jusqu'à la relance
  Object.assign(status, { scanning: true, progress: 0, quiet });
  store.pause(true);
  const start = Date.now();
  finish = (error) => {
    finish = null;
    store.pause(false);
    const now = Date.now();
    // Disque plein ou base occupée : l'app reste ouverte et le dit, la lecture suivante réessaie.
    if (!error) try { store.set('lastScan', now); } catch (e) { error = e.message; }
    // Une longue analyse laisse derrière elle beaucoup de mémoire : son fil se ferme, le suivant repart léger. Après une panne aussi.
    if (error || now - start > 5000 || now - watched > 15_000) closeScanner();
    Object.assign(status, { scanning: false, error: PHRASES.find((p) => error?.includes(p)) ?? error }); // une seule cause, répétée par chaque lecteur
    if (error?.includes(PHRASES[2])) doubt();
    if (!error) { status.progress = 1; status.lastScan = now; if (!status.quiet || now - took > 55_000) { took = now; setTimeout(() => { takeInventory(); saveCopy(); }, 1500); } }
    if (again) { again = false; rescan(true); }
  };
  if (scanner) scanner.postMessage('encore'); else scanner = openScanner();
}

/** Garde au plus max octets, mais laisse le navigateur finir d'envoyer : coupé en route, il ne verrait pas la réponse. */
async function readBody(req, max, message = 'Requête trop grosse.') {
  const parts = [];
  let size = 0;
  for await (const c of req) if ((size += c.length) <= max) parts.push(c); else if (size > max + 1e8) break;
  if (size > max) throw fail(413, message);
  return Buffer.concat(parts);
}
const textOf = (v) => (typeof v === 'string' ? v : '');
async function readJson(req, max = 1e5) {
  const body = await readBody(req, max);
  try { return JSON.parse(body.toString('utf8')); } catch { throw fail(400, 'JSON illisible.'); }
}

async function importExport(path, workDir) {
  if (!(await stat(path).catch(() => null))?.isFile()) throw fail(400, 'Fichier introuvable.');
  const fd = await open(path).catch(() => { throw fail(400, 'Maxxed n’a pas le droit de lire ce fichier.'); });
  const head = Buffer.alloc(4);
  await fd.read(head, 0, 4, 0).finally(() => fd.close());
  let files = [path];
  if (head.toString('latin1', 0, 2) === 'PK') {
    const said = (e) => fail(400, e.zip === 'protegee' ? 'Archive protégée par un mot de passe. Décompresse-la, puis importe conversations.json.' : 'Archive abîmée. Télécharge l’export à nouveau.');
    const found = (await entries(path).catch((e) => { throw e.zip ? said(e) : e; })).filter((e) => /(^|\/)conversations(-\d+)?\.json$/.test(e.name));
    if (!found.length) throw fail(400, "Pas de conversations.json dans cette archive. Est-ce bien l'export ChatGPT ou claude.ai ?");
    files = [];
    for (const [i, entry] of found.entries()) {
      const out = join(workDir, `c${i}.json`);
      await extract(path, entry, out).catch((e) => { throw e.zip ? said(e) : e; });
      files.push(out);
    }
  }
  let imported = 0, source = null;
  for (const f of files) {
    let probe = '';
    for await (const c of createReadStream(f, { encoding: 'utf8', end: 4e6 })) {
      probe += c;
      if (/"(mapping|chat_messages)"\s*:/.test(probe)) break;
    }
    const m = /"(mapping|chat_messages)"\s*:/.exec(probe);
    if (!m) throw fail(400, "Format non reconnu : il faut l'export ChatGPT ou claude.ai.");
    source = m[1] === 'mapping' ? 'chatgpt' : 'claude-ai';
    let batch = [];
    const flush = () => { store.importEvents(batch, `import:${source}`, (e) => costOf(pricing, e)); imported += batch.length; batch = []; };
    for await (const e of (source === 'chatgpt' ? importChatgpt : importClaude)(f)) if (batch.push(e) >= 2000) flush();
    flush();
  }
  store.refresh(true); // la page redemande ses chiffres tout de suite, même si une analyse est en cours
  return { imported, source };
}

async function handleImport(req) {
  const dir = await mkdtemp(join(dataDir(), 'import-'));
  try {
    if (req.headers['content-type']?.startsWith('application/json')) return await importExport(textOf((await readJson(req))?.path), dir);
    const path = join(dir, 'upload');
    let size = 0;
    const cap = new Transform({ transform(c, _, cb) { (size += c.length) > 4e9 ? cb(fail(413, 'Fichier trop gros.')) : cb(null, c); } });
    await pipeline(req, cap, createWriteStream(path, { mode: 0o600 }));
    return await importExport(path, dir);
  } finally { await rm(dir, { recursive: true, force: true }); }
}

/** Un import ou une copie de secours coupés par un arrêt laissent un brouillon : il est effacé le lendemain, avec le verrou d'une réparation. */
async function clearImports() {
  for (const name of await readdir(dataDir())) {
    const path = join(dataDir(), name);
    if (/^(import-|data\.db\.(brouillon-|verrou))/.test(name) && Date.now() - (await stat(path)).mtimeMs > 864e5) await rm(path, { recursive: true, force: true });
  }
}

// L'inventaire des sources relit des journaux : il est refait en tâche de fond après chaque analyse, jamais pendant une requête.
// Il attend que la page ait redemandé ses chiffres.
let inventory = null, pending = null;
/** WSL arrêté, ses journaux ne se lisent plus : sans cela, l'app dirait qu'il n'y en a pas, et le quota de Codex disparaîtrait. */
async function answer(r, job, more) {
  // Le quota de Claude vient de l'app, pas de WSL. Un relevé demandé à Codex n'est jamais gardé : sans l'accord de la personne, il doit être oublié.
  const held = whileAsleep[job] && (job !== 'limits' || (r.id === 'codex' && !more.settings.quotaChatgpt));
  const paths = held ? store.wslFiles(r.id) : [], asleep = paths.length > 0 && await wslAsleep(paths);
  const now = await r[job]?.(more) ?? [];
  if (!paths.length) return now;
  const kept = store.get('wsl', {}), was = kept[r.id]?.[job];
  if (asleep) return was ? whileAsleep[job](was, now) : now;
  try { store.set('wsl', { ...kept, [r.id]: { ...kept[r.id], [job]: now } }); } catch { /* disque plein : l'analyse le dit déjà */ }
  return now;
}
const ask = (job, broken = () => [], more = {}) => Promise.all(readers.map(async (r) => {
  try { return await answer(r, job, { settings: readSettings(store), ...more }); } catch (e) { console.error(e); return broken(r); }
})).then((l) => l.flat());
const chosen = () => Object.fromEntries(settings().subscriptions.map((s) => [s.provider, planOf(pricing.plans, s)?.id ?? null]));
/** Les relevés de quota gardés pour le conseil. La première fois, ceux du dernier mois encore sur l'ordinateur ; ensuite, ce qui est nouveau. */
let keeping = false;
async function keepReadings(now) {
  if (keeping) return;
  keeping = true;
  try {
    const at = Date.now(), old = await ask('history', undefined, { since: store.get('relevesLus', 0) });
    const was = store.get('releves', {}), next = keep(was, [...old, ...now], chosen());
    if (next !== was) store.set('releves', next);
    store.set('relevesLus', at);
  } finally { keeping = false; }
}
function takeInventory() {
  lookForAgents().then((l) => { if (!status.scanning && JSON.stringify(l) !== JSON.stringify(store.get('agents'))) store.set('agents', l); }).catch((e) => console.error(e));
  ask('limits').then((l) => {
    store.set('limits', l);
    const was = store.get('alertes', {}), next = note(was, l);
    if (next !== was) store.set('alertes', next);
    return keepReadings(l);
  }).catch((e) => console.error(e));
  return pending ??= ask('coverage', ({ id, agent }) => [{ id: `${id}-erreur`, label: agent.label, provider: agent.provider, status: 'uncovered', detail: 'Contrôle de couverture impossible.', action: null }])
    .then((list) => (inventory = list)).finally(() => { pending = null; });
}
const sources = () => inventory ?? takeInventory();
/** Les agents trouvés, relus avec l'inventaire et pas à chaque demande : la page les redemande après chaque lecture, toutes les 10 s, et WSL ne dormirait jamais.
 *  Au lancement, ceux de la dernière fois : les chercher de nouveau retarderait les premiers chiffres. */
let present = store.get('agents');
const lookForAgents = () => (present = findAgents());
const findAgents = () => Promise.all(readers.map(async (r) => {
  const { id, agent: { label, provider, url } } = r, d = await answer(r, 'detect').catch((e) => { console.error(e); return {}; });
  return { id, label, provider, url, found: Boolean(d.found), sessions: d.sessions ?? 0, lastUsed: d.lastUsed ?? null };
}));

const updates = () => updatesState(store, settings().updates, pricing);
async function lookForUpdates() {
  // Nouveaux tarifs : l'analyse suivante recalcule les coûts, voir scan-worker.js.
  if (await checkUpdates(store, pricing)) { pricing = loadPricing(); if (!process.env.TMT_NO_SCAN) rescan(true, true); }
  return updates();
}
/** Sans que personne ne l'ait demandé : seulement si le réglage le permet. */
const lookQuietly = async () => { try { if (settings().updates) await lookForUpdates(); } catch (e) { if (!explain(e).kind) console.error(e); } };
// Pendant une analyse, la page garde ses chiffres : résumer ici des jours à moitié relus ferait attendre toutes les réponses.
let known = null;
const state = () => {
  if (!known || !status.scanning) { const { version, firstEvent, firstDay, cloud } = span(store, pricing); known = { version, firstEvent, firstDay, cloud }; }
  return { ...status, ...known };
};

const api = {
  'GET /api/overview': (_, q) => overview(store, q, { settings: settings(), pricing, resolveModel }),
  'GET /api/sessions': (_, q) => sessions(store, q, { pricing }),
  'GET /api/raisons': (_, q) => reasons(dearest(store, q, { pricing }), q, pricing),
  'GET /api/total': () => ({ ...measured(store, pricing), at: status.lastScan, tarifs: store.get('pricingHash') ?? null }),
  'GET /api/coverage': async () => {
    const items = [...await sources()];
    const reports = cloudReports(store, pricing), cloud = items.findIndex((i) => i.id === 'claude-code-cloud');
    if (cloud >= 0) {
      const add = { label: 'Ajouter mes projets', kind: 'cloud' }, threads = reports.reduce((n, r) => n + r.threads, 0);
      if (reports.length) items.splice(cloud, 0, { id: 'claude-cloud-reports', label: 'Projets Claude importés', provider: 'anthropic', status: 'estimated', action: add,
        detail: `${reports.length} ${reports.length > 1 ? 'projets' : 'projet'}, ${threads} ${threads > 1 ? 'fils' : 'fil'}, d’après les rapports collés. Tokens arrondis, datés à la semaine quand elle est connue, sans version exacte du modèle ; un rapport ne se met pas à jour seul.` });
      const at = items.findIndex((i) => i.id === 'claude-code-cloud'), rest = items[at] = { ...items[at] };
      rest.action = add;
      if (reports.length) rest.label = 'Autres projets et sessions Claude Code dans le cloud';
    }
    const { firstEvent, lastEvent, imported } = span(store, pricing);
    return { items, imported, firstEvent, lastEvent };
  },
  // Un relevé plus vieux que sa propre fenêtre ne dit plus rien.
  'GET /api/limits': () => paced(store.get('alertes', {}), store.get('limits', []).filter((l) => Date.now() - l.at < l.minutes * 60000)),
  'GET /api/conseil': () => {
    const { subscriptions } = overview(store, new URLSearchParams(), { settings: settings(), pricing, resolveModel }), seen = spending(store, pricing, Date.now() - 40 * 864e5);
    return advise({ log: keep(store.get('releves', {}), [], chosen()), pricing, subscriptions, spentOf: seen.of, fable: seen.fable });
  },
  // Ce que l'app doit afficher maintenant ; elle confirme ensuite, et l'alerte ne revient plus.
  'GET /api/alertes': () => (settings().quotaAlerts ? alerts(store.get('alertes', {}), store.get('limits', [])) : []),
  'POST /api/alertes': async (req) => {
    const next = told(store.get('alertes', {}), textOf((await readJson(req))?.id));
    if (next) store.set('alertes', next);
    return { ok: Boolean(next) };
  },
  'GET /api/pricing': () => pricing,
  'GET /api/agents': () => present ?? lookForAgents(),
  'GET /api/settings': settings,
  'PUT /api/settings': async (req) => {
    const patch = await readJson(req), was = settings().updates, s = changeSettings(store, patch);
    if (s.updates && !was) lookQuietly();
    return s;
  },
  'GET /api/avatar': readPhoto,
  'PUT /api/avatar': async (req) => savePhoto(store, await readBody(req, MAX_PHOTO, 'Image trop grosse : 2 Mo au maximum.')),
  'DELETE /api/avatar': () => deletePhoto(store),
  'GET /api/updates': updates,
  'POST /api/updates': lookForUpdates,
  'GET /api/retour': joined,
  'POST /api/retour': async (req) => sendReport(await readJson(req)),
  'GET /api/status': (_, q) => { if (q.get('vue')) watched = Date.now(); return status.scanning && !status.lastScan ? status : { ...state(), error: tell(q.get('vue')) }; },
  'POST /api/rescan': () => { present = null; rescan(); return status; },
  'GET /api/promethee': promethee.state,
  'PUT /api/promethee': async (req) => { const body = await readJson(req); return body && 'noteProjects' in body ? promethee.setNoteProjects(body.noteProjects) : promethee.setNote(body?.note); },
  'DELETE /api/promethee': promethee.forget,
  'POST /api/promethee/connect': () => promethee.connect(server.address().port),
  'POST /api/promethee/sync': promethee.refresh,
  'GET /api/focus': (_, q) => promethee.focus(q),
  'POST /api/import': handleImport,
  'GET /api/groups': () => ({ groups: listGroups(store) }),
  'POST /api/groups': async (req) => { const { from, to } = await readJson(req) ?? {}; group(store, from, to); return { groups: listGroups(store) }; },
  'DELETE /api/groups': (_, q) => { ungroup(store, q.get('from')); return { groups: listGroups(store) }; },
  'GET /api/cloud': () => ({ reports: cloudReports(store, pricing) }),
  'POST /api/cloud': async (req) => {
    const reports = parseReports(textOf((await readJson(req, 5e6))?.text));
    const names = new Set(saveReports(store, reports));
    return { imported: cloudReports(store, pricing).filter((r) => names.has(r.project)) };
  },
  'PUT /api/cloud/dates': async (req) => { store.set('cloudDates', checkDates((await readJson(req, 5e6))?.dates)); return { reports: cloudReports(store, pricing) }; },
  'PUT /api/cloud/start': async (req) => {
    const { project, from } = checkStart(await readJson(req), store.reports()), { [project]: _, ...rest } = store.get('cloudStarts', {});
    store.set('cloudStarts', from ? { ...rest, [project]: from } : rest);
    return { reports: cloudReports(store, pricing) };
  },
  'DELETE /api/cloud': (_, q) => { const { [q.get('project')]: gone, ...rest } = store.get('cloudStarts', {}); if (gone) store.set('cloudStarts', rest); store.deleteReport(q.get('project') ?? ''); return { reports: cloudReports(store, pricing) }; },
};

const server = createServer(async (req, res) => {
  const headers = {
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin',
  };
  const json = (code, body, path) => { res.writeHead(code, { ...headers, 'Content-Type': TYPES['.json'] }); res.end(JSON.stringify(english() ? traduireReponse(path, body) : body)); };
  try {
    // Un site web ouvert dans le navigateur ne doit pouvoir ni lire ni modifier ces données (DNS rebinding, CSRF).
    const port = server.address().port;
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!hosts.includes(req.headers.host)) throw fail(403, 'Accès refusé.');
    // Seule exception aux deux contrôles suivants : la page de connexion de Promethee renvoie ici le navigateur. Sans demande en cours et son `state`, rien ne se passe.
    if (req.method === 'GET' && req.url.startsWith('/promethee/retour?') && ['navigate', undefined].includes(req.headers['sec-fetch-mode']) && ['document', undefined].includes(req.headers['sec-fetch-dest'])) {
      const { code, html } = await promethee.land(new URL(req.url, `http://${hosts[0]}`).searchParams);
      res.writeHead(code, { ...headers, 'Content-Type': TYPES['.html'] });
      return res.end(english() ? traduireHtml(html) : html);
    }
    if (req.headers.origin && !hosts.some((h) => req.headers.origin === `http://${h}`)) throw fail(403, 'Accès refusé.');
    if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) throw fail(403, 'Accès refusé.');
    const url = new URL(req.url, `http://${hosts[0]}`);
    if (url.pathname.startsWith('/api/')) {
      if (!opens(keyOf(req))) throw fail(403, 'Ouvre Maxxed depuis son app, ou avec l’adresse complète écrite dans le terminal.');
      const portrait = req.method === 'GET' && /^\/api\/portrait\/([\w.-]+)$/.exec(url.pathname)?.[1];
      const h = portrait ? () => readPortrait(portrait) : api[`${req.method} ${url.pathname}`];
      if (!h) throw fail(404, 'Adresse inconnue.');
      const out = await h(req, url.searchParams);
      if (!Buffer.isBuffer(out)) return json(200, out, url.pathname);
      const type = imageType(out);
      if (!type) throw fail(404, 'Image introuvable.');
      res.writeHead(200, { ...headers, 'Content-Type': type });
      return res.end(out);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'Méthode refusée.');
    // Première ouverture : la clé quitte l'adresse pour un cookie qu'aucun script ne lit et qu'aucun autre site n'envoie.
    if (url.searchParams.has('cle')) {
      if (!opens(url.searchParams.get('cle'))) throw fail(403, 'Accès refusé.');
      url.searchParams.delete('cle');
      res.writeHead(302, { ...headers, 'Set-Cookie': `${cookie()}=${KEY}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`, Location: url.pathname.replace(/^\/+/, '/') + url.search });
      return res.end();
    }
    const root = await realpath(PUBLIC);
    const own = url.pathname.startsWith('/en/js/'), asked = own ? url.pathname.slice(3) : url.pathname;
    const path = await realpath(join(root, decodeURIComponent(asked === '/' ? '/index.html' : asked))).catch(() => null);
    const info = path?.startsWith(root + sep) && await stat(path);
    if (!info || !info.isFile()) throw fail(404, 'Page introuvable.');
    const body = req.method === 'HEAD' ? undefined : (own ? path.endsWith('.js') : path.endsWith('.html') && english()) ? await inEnglish(path, relative(root, path).split(sep).join('/'), info.mtimeMs) : await readFile(path);
    res.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch (err) {
    const e = explain(err);
    wound(e);
    const code = e.status || (e instanceof RangeError || e instanceof URIError || e.code === 'ERR_INVALID_URL' ? 400 : 500);
    if (code === 500) console.error(e);
    if (!res.headersSent) json(code, { error: code === 500 ? 'Erreur interne, voir le journal du serveur.' : e.message });
    else res.destroy();
  }
});

let port = Number(process.env.TMT_PORT ?? 4747);
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && port !== 0) { port = 0; server.listen(0, '127.0.0.1'); } else throw e;
});
server.on('listening', () => {
  console.log(`Maxxed : http://127.0.0.1:${server.address().port}`);
  if (mine) console.log(`À ouvrir dans ton navigateur : http://127.0.0.1:${server.address().port}/?cle=${KEY}`);
  lookQuietly();
  setInterval(() => { if (checkDue()) lookQuietly(); }, 15 * 60_000);
  setInterval(async () => { try { await promethee.tick(Date.now() - watched < 15_000); } catch (e) { if (!explain(e).kind) console.error(e); } }, 10_000);
  clearImports().catch((e) => console.error(e));
  if (process.env.TMT_NO_SCAN) return;
  // App coupée avant la fin d'un résumé : ces jours sont résumés avant que l'analyse mette la base en pause. À la première analyse, la page attend de toute façon la fin.
  if (status.lastScan) try { store.refresh(); } catch (e) { const why = explain(e); wound(why); hurt = why.message; }
  rescan();
  // Fenêtre ou widget à l'écran : une lecture toutes les 10 s, pour que les dollars s'ajoutent en direct. Sinon une par minute.
  setInterval(() => { const now = Date.now(); if (now - watched < 15_000 || now - (status.lastScan ?? 0) > 58_000) rescan(true); }, 10_000);
});
server.requestTimeout = 0;
server.listen(port, '127.0.0.1');

// Lancé par l'app Mac : s'arrêter avec elle, même si elle plante.
if (process.env.TMT_PARENT) { process.stdin.on('end', () => process.exit(0)); process.stdin.resume(); }
