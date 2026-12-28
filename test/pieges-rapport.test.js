// Le rapport cloud est un texte collé : il peut venir de n'importe où, et l'app le lit pendant que la page attend.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chew, dice, NASTY } from './hasard.js';
import { parseReports } from '../src/cloud.js';

const TRIES = (Number(process.env.MAXXED_ESSAIS) || 40) * 25, SEED = process.env.MAXXED_GRAINE ?? 'maxxed';
const HEAD = 'Project usage report (2026-06-10T10:00:00Z)\nProject: Boussole\n', USE = '1.2M in / 3K out / 4,000 cache read / 5 cache write';
const REPORT = `${HEAD}Tokens: 1.2M (${USE})\nBy model\n- opus (2): ${USE}\nThreads\n- Dessiner [opus] (fini): 1.2M · ${USE}\n  • Écrire (v2) [opus]: 5K · ${USE}\n`;
const check = (text, what) => {
  let out;
  try { out = parseReports(text); } catch (e) { assert.equal(e.status, 400, `${what} : ${e.stack}`); return; }
  for (const r of out) for (const row of [...r.threads, ...(r.total ? [r.total] : [])]) for (const k of ['input', 'output', 'cacheRead', 'cacheWrite']) assert.ok(row[k] >= 0 && row[k] < 1e12, `${what} : ${k} = ${row[k]}`);
};

test('le rapport d’origine se lit toujours de la même façon', () => {
  const [r] = parseReports(REPORT.replaceAll('\n', '\r\n')), use = { input: 1.2e6, output: 3000, cacheRead: 4000, cacheWrite: 5 };
  assert.deepEqual(r, { project: 'Boussole', ts: Date.parse('2026-06-10T10:00:00Z'), total: use, threads: [{ name: 'Dessiner', model: 'opus', ...use }, { name: 'Écrire (v2)', model: 'opus', ...use }] });
});

test(`${TRIES} rapports abîmés au hasard : des chiffres possibles, ou un refus clair`, () => {
  for (let i = 0; i < TRIES; i++) {
    const d = dice(`${SEED}-rapport-${i}`), lines = REPORT.split('\n');
    for (let k = 1 + d.int(4); k; k--) {
      const at = 2 + d.int(lines.length - 2), odd = String(d.pick(NASTY.filter((x) => typeof x === 'string' && x.length < 5000)));
      lines[at] = d.pick([() => odd, () => lines[at] + odd, () => lines[at].replace(/[\d.,]+[KMB]/, d.pick(['1.2.3M', '....', ',', '9'.repeat(400), '999999999B', '0', '1e9M'])), () => lines[d.int(lines.length)], () => ''])();
    }
    check(d.int(3) ? lines.join('\n') : chew(Buffer.from(lines.join('\n')), d).toString(), `${SEED} ${i}`);
  }
});

test('un texte énorme et vicieux ne fait pas attendre', () => {
  const fill = (s) => s.repeat(Math.ceil(1e6 / s.length));
  for (const s of [' ', '\n', ' \n', '\t\n ', '- a [b]: ', '- a [b]: \n', '- x (1): ', `- x (1): ${USE}\n`, `- x [y]: 1 · ${USE}\n`, `- ${'a [b] (c)'.repeat(150)}\n`, `- ${'a [b]: · '.repeat(200)}\n`, `- ${'x (1): '.repeat(250)}\n`, `Tokens:${'(1 in / '.repeat(200)}\n`, 'Project: \n', 'Project usage report (', HEAD, '1', '(', '· ']) {
    const start = performance.now();
    check(HEAD + fill(s), s.slice(0, 40));
    assert.ok(performance.now() - start < 5000, `${JSON.stringify(s.slice(0, 40))} : ${Math.round(performance.now() - start)} ms`);
  }
});
