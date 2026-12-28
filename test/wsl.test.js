import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openBase } from '../src/readers/commun.js';
import { openStore } from '../src/store.js';
import { missing, whileAsleep, wslCommand, wslHomes, wslPlace } from '../src/wsl.js';

// Les lecteurs retiennent le dossier personnel à leur chargement : un dossier vide, pour ne pas lire les vrais journaux
const dir = mkdtempSync(join(tmpdir(), 'tmt-wsl-')), wsl = join(dir, 'wsl');
test.after(() => rmSync(dir, { recursive: true, force: true }));
Object.assign(process.env, { HOME: dir, USERPROFILE: dir, TMT_WSL: wsl });
delete process.env.CLAUDE_CONFIG_DIR;
delete process.env.CODEX_HOME;
const { detect: detectClaude, scan: scanClaude } = await import('../src/readers/claude-code.js');
const { detect: detectCodex, scan: scanCodex } = await import('../src/readers/codex.js');

const json = (...l) => l.map((x) => JSON.stringify(x) + '\n').join('');
const collect = async (scan) => { const out = []; for await (const b of scan({})) out.push(...b.events); return out; };

test('un chemin de WSL donne sa distribution et son dossier personnel', () => {
  assert.deepEqual(wslPlace('\\\\wsl$\\Ubuntu\\home\\lea\\.claude\\projects\\p\\s.jsonl'), { mount: '//wsl$/Ubuntu', home: '/home/lea' });
  assert.deepEqual(wslPlace('\\\\wsl.localhost\\Debian\\root\\.codex'), { mount: '//wsl.localhost/Debian', home: '/root' });
  assert.equal(wslPlace('C:\\Users\\lea\\.claude\\projects\\p\\s.jsonl'), null);
  assert.equal(wslPlace('/home/lea/.claude/projects/p/s.jsonl'), null);
});

test('Claude Code et Codex de deux distributions sont lus, avec leurs projets', async () => {
  const put = (path, data = '') => { mkdirSync(dirname(join(wsl, path)), { recursive: true }); writeFileSync(join(wsl, path), data); };
  const reply = (id, cwd) => ({ type: 'assistant', timestamp: '2026-12-01T10:00:00Z', sessionId: id, cwd, entrypoint: 'cli',
    message: { id, model: 'claude-test-1', usage: { input_tokens: 2, output_tokens: 10 } } });
  const rollout = (id, cwd) => json({ timestamp: '2026-12-01T10:00:00Z', type: 'session_meta', payload: { id, session_id: id, timestamp: '2026-12-01T10:00:00Z', cwd, originator: 'codex-tui', source: 'cli' } },
    { timestamp: '2026-12-01T10:00:05Z', type: 'token_usage_record', payload: { response_id: `r-${id}`, model: 'gpt-a', usage: { input_tokens: 5, cached_input_tokens: 0, cache_write_input_tokens: 0, output_tokens: 7, reasoning_output_tokens: 0 } } });

  put('Ubuntu/home/lea/dev/site/.git/HEAD');
  put('Ubuntu/home/lea/.claude/projects/p/wsl-a.jsonl', json(reply('wsl-a', '/home/lea/dev/site/src')));
  put('Debian/root/.claude/projects/p/wsl-b.jsonl', json(reply('wsl-b', '/root/outil')));
  put('Ubuntu/home/lea/.codex/sessions/2026/12/01/rollout-2026-12-01T10-00-00-wsl-c.jsonl', rollout('wsl-c', '/home/lea/dev/site/src'));
  put('Debian/root/code/outil/.git/HEAD');
  put('Debian/root/.codex/worktrees/w1/outil/.git', 'gitdir: /root/code/outil/.git/worktrees/w1\n');
  put('Debian/root/.codex/sessions/2026/12/01/rollout-2026-12-01T10-00-00-wsl-d.jsonl', rollout('wsl-d', '/root/.codex/worktrees/w1/outil'));
  const claude = new Map((await collect(scanClaude)).map((e) => [e.sessionId, e]));
  assert.deepEqual([...claude.keys()].sort(), ['wsl-a', 'wsl-b']);
  assert.deepEqual([claude.get('wsl-a').project, claude.get('wsl-a').projectPath], ['site', '/home/lea/dev/site']);
  assert.equal(claude.get('wsl-b').project, 'outil');
  assert.equal((await detectClaude()).sessions, 2);

  const codex = new Map((await collect(scanCodex)).map((e) => [e.sessionId, e]));
  assert.deepEqual([...codex.keys()].sort(), ['wsl-c', 'wsl-d']);
  assert.deepEqual([codex.get('wsl-c').project, codex.get('wsl-c').projectPath], ['site', '/home/lea/dev/site']);
  assert.deepEqual([codex.get('wsl-d').project, codex.get('wsl-d').projectPath], ['outil', '/root/code/outil']);
  assert.equal((await detectCodex()).sessions, 2);

  process.env.TMT_WSL = '';
  assert.deepEqual([...await collect(scanClaude), ...await collect(scanCodex)], []);
});

test('WSL arrêté : ses journaux restent dans l’inventaire, sauf si la distribution est supprimée', () => {
  const paths = ['\\\\wsl$\\Ubuntu\\home\\lea\\.codex\\a.jsonl', 'C:\\Users\\lea\\.codex\\b.jsonl'];
  assert.deepEqual([missing(paths, ['Ubuntu'], ['Ubuntu', 'Debian']), missing(paths, [], ['Ubuntu']), missing(paths, [], ['Debian']), missing(paths.slice(1), [], ['Ubuntu'])], [false, true, false, false]);

  const { detect, limits, coverage } = whileAsleep;
  assert.deepEqual(detect({ found: true, sessions: 45, lastUsed: 9 }, { found: false, sessions: 0, lastUsed: null }), { found: true, sessions: 45, lastUsed: 9 });
  assert.deepEqual(detect({ found: false, sessions: 0, lastUsed: null }, { found: true, sessions: 2, lastUsed: 3 }), { found: true, sessions: 2, lastUsed: 3 });
  const l = (minutes, used, at) => ({ provider: 'openai', minutes, used, at });
  assert.deepEqual(limits([l(300, 10, 5), l(10080, 40, 5)], [l(300, 2, 8)]), [l(300, 2, 8), l(10080, 40, 5)]);
  // Un réglage changé pendant que WSL dort se voit aussitôt ; les lignes tirées des journaux gardent leur compte.
  const was = [{ id: 'codex-sessions', n: 45 }, { id: 'codex-archived', n: 3 }, { id: 'chatgpt-quota', on: false }], now = [{ id: 'codex-sessions', n: 0 }, { id: 'chatgpt-quota', on: true }];
  assert.deepEqual(coverage(was, now), [{ id: 'codex-sessions', n: 45 }, { id: 'codex-archived', n: 3 }, { id: 'chatgpt-quota', on: true }]);
});

test('le wsl.exe que Windows a sans WSL n’est jamais lancé', () => {
  const env = { SystemRoot: '/w', ProgramFiles: '/p' }, seen = (...files) => wslCommand(env, (f) => files.map((x) => join(x)).includes(f));
  assert.equal(seen('/w/System32/wsl.exe'), null);
  assert.equal(seen('/w/System32/wsl.exe', '/w/System32/lxss/LxssManager.dll'), join('/w/System32/wsl.exe'));
  assert.equal(seen('/w/System32/wsl.exe', '/p/WSL/wsl.exe'), join('/p/WSL/wsl.exe'));
});

test('le dossier d’une autre personne est laissé de côté, sans passer pour illisible', { skip: process.platform === 'win32' || process.getuid() === 0 }, async () => {
  const base = join(dir, 'autres'), closed = join(base, 'Ubuntu/root');
  for (const d of ['Ubuntu/home/lea', 'Ubuntu/root']) mkdirSync(join(base, d), { recursive: true });
  chmodSync(closed, 0);
  process.env.TMT_WSL = base;
  try { assert.deepEqual(await wslHomes(), [join(base, 'Ubuntu/home/lea')]); } finally { chmodSync(closed, 0o700); process.env.TMT_WSL = ''; }
});

test('une base ouverte de l’autre côté du réseau est lue figée : son -shm n’est pas touché', { skip: process.platform === 'win32' }, () => {
  const path = join(dir, 'état #1.sqlite'), db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode=WAL; CREATE TABLE t(a); INSERT INTO t VALUES (1); PRAGMA wal_checkpoint(TRUNCATE); INSERT INTO t VALUES (2)");
  const shm = statSync(`${path}-shm`), read = (p) => { const b = openBase(p); try { return b.prepare('SELECT COUNT(*) n FROM t').get().n; } finally { b.close(); } };
  assert.deepEqual([read(path), read(`/${path}`)], [2, 1]);
  assert.deepEqual([statSync(`${path}-shm`).size, statSync(`${path}-shm`).ino], [shm.size, shm.ino]);
  db.close();
});

test('les journaux de WSL se retrouvent dans la base, sans relire l’état des autres', () => {
  const store = openStore(':memory:'), put = (reader, path) => store.commit(reader, { file: { path, size: 1, mtimeMs: 1, offset: 1, carry: { a: 1 } }, events: [] }, () => null);
  const linux = '\\\\wsl$\\Ubuntu\\home\\lea\\.claude\\projects\\a\\b.jsonl';
  put('claude-code', linux); put('claude-code', '\\\\wsm\\ailleurs.jsonl'); put('claude-code', '/Users/lea/.claude/a.jsonl'); put('claude-code', 'C:\\Users\\lea\\a.jsonl'); put('codex', linux + '2');
  assert.deepEqual(store.wslFiles('claude-code'), [linux]);
  assert.deepEqual(store.wslFiles('goose'), []);
  store.close();
});
