// Lit les appels de quelques sessions et dit ce qui a coûté, hors du fil du service. Voir raisons.js.
import { DatabaseSync } from 'node:sqlite';
import { parentPort, workerData } from 'node:worker_threads';
import { resolveModel } from './pricing.js';
import { explain } from './raisons.js';

const { db: path, list, pricing } = workerData;
const db = new DatabaseSync(path, { readOnly: true, timeout: 10_000 });
const calls = db.prepare(`SELECT id, file, kind, ts, day, provider, model, project, speed, input, cacheRead, cacheWrite5m, cacheWrite1h, output, webSearches, cost
  FROM events WHERE source=? AND sessionId=? AND quality='measured' ORDER BY file, kind, ts`);
const out = list.map(({ source, id }) => explain(calls.iterate(source, id), pricing, resolveModel));
db.close();
parentPort.postMessage(out);
