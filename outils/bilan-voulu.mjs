// Le bilan de la semaine tourne d'après la date du premier usage : ici, elle est choisie pour voir celui qu'on veut.   node outils/bilan-voulu.mjs <maison> <rang|ville|carte>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
globalThis.document = { getElementById: () => null, documentElement: {} };
const { ofWeek } = await import('../public/js/partage/semaine.js');
const [home, wanted] = process.argv.slice(2), d = new Date(), monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7 - 7);
const from = [monday.getFullYear(), monday.getMonth() + 1, monday.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
let ts = Date.parse('2026-01-05T09:00:00Z');
while (ofWeek(from, ts) !== wanted) ts++;
const dir = join(home, '.claude/projects/-demo-premier'), at = new Date(ts).toISOString(), sessionId = '11111111-2222-4333-8444-555555555555';
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${sessionId}.jsonl`), JSON.stringify({ type: 'assistant', timestamp: at, sessionId, cwd: '/tmp/premier', entrypoint: 'cli', message: { id: 'msg_premier', model: 'claude-opus-5', usage: { input_tokens: 10, output_tokens: 20 } } }) + '\n');
console.log(wanted, from, at);
