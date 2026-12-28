// La version anglaise : chaque texte a sa traduction, aucun identifiant n'est touché, et les dates, les nombres et les messages suivent.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { EN } from '../src/anglais.js';
import { dire, englishFor, literals, traduireHtml, traduireJs, traduireReponse } from '../src/traduire.js';

const ROOT = join(import.meta.dirname, '..'), PUBLIC = join(ROOT, 'public');
const list = (dir, end) => readdirSync(join(ROOT, dir), { recursive: true }).map(String).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith(end));
const pages = list('public/js', '.js').map((f) => `js/${f}`), read = (f) => readFileSync(join(PUBLIC, f), 'utf8');
const bare = (s) => s.replace(/\{\d[^}]*\}/g, '');
/** Un accent, une apostrophe courbe ou un petit mot français : le texte est lu par quelqu'un. */
const FRENCH = /[à-öø-ÿÀ-ÖØ-Þ’«»…]|(^|[\s'])(de|le|la|les|un|une|des|du|ne|pas|est|et|en|sur|pour|dans|par|ton|tes|mon|mes|aucun|sans|avec|ce|cette|tout|depuis)([\s,.]|$)|[ \u00a0\u202f][:;?!%]/i;
// Écrits en français exprès : le nom d'une langue, une réparation de grammaire, un seul mot anglais.
const LEFT = new Set(['Français', 'Français, English', 'à les', 'de ', 'd’', 'de {0} autres agents', 'de tes agents', 'tout', 'en', 'du', '…', 'max(3px, {0}%)', 'Project usage report (…)']);
// Un mot seul qui commence par une majuscule est un bouton ou un titre : traduit, ou inscrit ici parce qu'il s'écrit pareil.
const SAME = new Set(('Maxxed MaxxedApp Promethee Claude Gemini Google ChatGPT Codex OpenCode English Focus Zoom Total Tokens Agents Source Sources Code Quota Quotas Duel Image Vertical Format Multiple Avatar Session Sessions Date Dates Import Usage Widget '
  + 'Escape Enter Home Content-Type ArrowLeft Geist Constellation Projects Threads More Draft').split(' '));
const alone = (s) => /^\p{Lu}\p{Ll}[\p{L}-]+/u.exec(s)?.[0];

// Des morceaux que le service assemble (l'essai des messages les lit entiers), et une erreur réservée aux essais.
const PIECES = ['TMT_PROMETHEE attend', 'Demandé à la commande', '{0}, comptés comme', '{0} par Codex', '{0} L’export officiel'];

test('chaque texte français de la page a sa version anglaise', () => {
  const missing = [];
  for (const file of pages) for (const l of literals(read(file))) {
    if ((FRENCH.test(bare(l.text)) || alone(l.text) && !SAME.has(alone(l.text))) && !LEFT.has(l.text) && englishFor(l, file) === undefined && !/^(class|data-fk|id|vars)$/.test(l.prop)) missing.push(`${file} : ${l.text}`);
  }
  assert.deepEqual(missing, []);
});

test('chaque message du service a sa version anglaise', () => {
  const missing = [], known = new Set(Object.keys(EN.service).map((k) => bare(k)));
  const say = (s) => dire(s.replace(/\{\d\}/g, '7'));
  for (const file of list('src', '.js').filter((f) => !/^(traduire|anglais)\.js$/.test(f))) {
    for (const l of literals(readFileSync(join(ROOT, 'src', file), 'utf8'))) {
      if (!/^(fail|bad|refusal|Error|RangeError|item|consent|line|change)$/.test(l.call.split('.').at(-1)) || !FRENCH.test(bare(l.text)) || !/[.!?]$/.test(l.text) || PIECES.some((p) => l.text.startsWith(p))) continue;
      const out = say(l.text);
      if (FRENCH.test(out.replace(/[’“”]/g, '')) && !known.has(bare(l.text))) missing.push(`${file} : ${l.text} => ${out}`);
    }
  }
  assert.deepEqual(missing, []);
  const notes = JSON.parse(readFileSync(join(ROOT, 'data', 'pricing.json'), 'utf8')).models.map((m) => m.note).filter(Boolean);
  assert.deepEqual(notes.filter((n) => /[à-ÿ]|(^| )(de|le|la|du|des) /i.test(dire(n))), []);
});

test('aucune traduction ne traîne, et chacune garde les valeurs de sa phrase', () => {
  const used = new Set();
  for (const file of pages) for (const l of literals(read(file))) { used.add(l.text).add(`${l.call.split('.').at(-1)}>${l.text}`); }
  const html = read('index.html') + read('widget.html');
  assert.deepEqual(Object.keys(EN.textes).filter((k) => !used.has(k) && !html.includes(k)), []);
  for (const [file, texts] of Object.entries(EN.fichiers)) { const here = new Set(literals(read(file)).map((l) => l.text)); assert.deepEqual(Object.keys(texts).filter((k) => !here.has(k)), [], file); }
  const holes = (s) => new Set([...s.matchAll(/\{(\d)/g)].map((m) => m[1])), agree = ['{0} déjà mesuré{1} sur ce Mac', '{0}, prêt{1} à importer'];
  for (const [k, v] of [...Object.entries(EN.textes), ...Object.entries(EN.service)]) if (!agree.includes(k)) assert.deepEqual(holes(v), holes(k), k);
});

test('la page anglaise se charge, parle anglais et garde ses identifiants', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'maxxed-anglais-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  cpSync(join(PUBLIC, 'js'), join(dir, 'js'), { recursive: true });
  for (const file of pages) writeFileSync(join(dir, file), traduireJs(read(file), file));
  const saved = globalThis.document;
  globalThis.document = { documentElement: { lang: 'en' } };
  t.after(() => { globalThis.document = saved; });
  const load = (f) => import(pathToFileURL(join(dir, 'js', f)));
  const f = await load('format.js'), state = await load('state.js');
  assert.deepEqual([f.cost(1234.5), f.tokens(25_400_000), f.pct(0.12), f.pct(0.001), f.times(4.2), f.duration(4_800_000), f.hour(22)], ['$1,235', '25.4M', '12%', '<1%', '×4.2', '1h\u00a020m', '10 PM']);
  assert.equal(f.plural(1, 'day'), '1\u00a0day');
  assert.equal(f.plural(0, 'day'), '0\u00a0days');
  assert.equal(f.dayYear('2026-12-28'), 'Dec 28, 2026');
  assert.equal(f.WEEKDAYS[0], 'Monday');
  assert.deepEqual(state.PERIODS.map(([id, name]) => `${id} ${name}`), ['jour Today', '7j 7 d', '30j 30 d', ...state.PERIODS.slice(3).map(([id, name]) => `${id} ${name}`)]);
  const { DESSINS } = await load('partage/dessins.js').catch(() => ({}));
  for (const d of DESSINS ?? []) assert.ok(!FRENCH.test(d.pitch.replace(/’/g, '')), d.pitch);
});

test('les phrases du service : dates, nombres, journal d’analyse, plusieurs phrases', () => {
  assert.equal(dire('GitHub ne répond pas.'), 'GitHub isn’t responding.');
  assert.equal(dire('GitHub a répondu par une erreur 500.'), 'GitHub returned error 500.');
  assert.equal(dire('1\u202f234 sessions, tous fournisseurs confondus. Il manque 2 journaux illisibles et 1 dossier illisible.'), '1,234 sessions, all providers combined. Missing: 2 unreadable logs and 1 unreadable folder.');
  assert.equal(dire('Ta base était abîmée. Maxxed a repris sa copie de secours du 3 décembre et relit tes journaux. L’ancienne est gardée à côté, sous le nom maxxed.db.abimee.'), 'Your database was damaged. Maxxed went back to its backup from December 3 and is reading your logs again. The old one is kept next to it, as maxxed.db.abimee.');
  assert.equal(dire('codex : Fichier illisible. ; opencode : Accès refusé.'), 'codex: Unreadable file.; opencode: Access denied.');
  assert.equal(dire('1 journal archivé, comptés comme les autres.'), '1 archived log, counted like the others.');
  assert.equal(dire('3 revues lancées par Codex pour valider ses propres actions. Codex ne nomme pas toujours le vrai modèle : il écrit « codex-auto-review ».'), '3 reviews started by Codex to approve its own actions. Codex doesn’t always name the real model: it writes “codex-auto-review”.');
  assert.equal(dire('L’app liste 12 conversations, titres et dates, sans tokens. L’export officiel permet une estimation.'), 'The app lists 12 conversations, titles and dates, no tokens. The official export allows an estimate.');
  assert.equal(dire('2 projets, 14 fils, d’après les rapports collés.'), '2 projects, 14 threads, from the pasted reports.');
  assert.equal(dire('Mon projet à moi'), 'Mon projet à moi');
});

test('la réponse du service : seuls les textes de Maxxed changent', () => {
  const out = traduireReponse('/api/coverage', { items: [{ id: 'x', label: 'Codex sur ce Mac', detail: 'Codex n’a pas répondu.', action: { label: 'Arrêter', kind: 'reglage' } }], firstEvent: 1 });
  assert.deepEqual(out, { items: [{ id: 'x', label: 'Codex on this Mac', detail: 'Codex didn’t respond.', action: { label: 'Stop', kind: 'reglage' } }], firstEvent: 1 });
  const sessions = { sessions: [{ title: 'Quitter', project: 'Aucun' }] };
  assert.equal(traduireReponse('/api/sessions', sessions), sessions);
  assert.deepEqual(traduireReponse('/api/settings', { error: 'Devise inconnue.' }), { error: 'Unknown currency.' });
});

test('les deux pages en anglais', () => {
  for (const file of ['index.html', 'widget.html']) {
    const out = traduireHtml(read(file), file), said = [...out.matchAll(/(?:aria-label|title)="([^"]*)"|>([^<]+)</g)].map((m) => (m[1] ?? m[2]).trim()).filter(Boolean);
    assert.match(out, /<html lang="en"/);
    assert.deepEqual(said.filter((s) => /[à-ÿ]|’a|(^| )(de|la|le|du) /.test(s)), [], file);
  }
});

test('réponses : les deux échecs d’une vérification sont traduits, pas seulement le premier', () => {
  const both = { error: 'Pas de connexion à GitHub.', pricing: { error: 'Pas de connexion à GitHub.', checkedAt: '2026-01-01' } };
  assert.deepEqual(traduireReponse('/api/updates', both), { error: 'No connection to GitHub.', pricing: { error: 'No connection to GitHub.', checkedAt: '2026-01-01' } });
  assert.deepEqual(traduireReponse('/api/coverage', { error: 'GitHub ne répond pas.' }), { error: 'GitHub isn’t responding.' }, 'un refus garde sa forme');
});

test('dates choisies : « du … au … » est traduit, sans toucher aux noms des deux champs', () => {
  const out = traduireJs(read('js/main.js'), 'js/main.js');
  assert.match(out, /h\('span', null, "from"\), field\('du', "Start date"\), h\('span', null, "to"\), field\('au', "End date"\)/);
});
