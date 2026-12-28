import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { wslPlace } from '../src/wsl.js';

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
