import { parentPort, workerData } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { openStore } from './store.js';
import { loadPricing, costOf } from './pricing.js';
import { readers } from './readers/index.js';
import { tellSkipped } from './readers/commun.js';

const store = openStore(workerData.db);
store.stretch();
const pricing = await loadPricing();
const price = (e) => costOf(pricing, e);

const hash = createHash('sha1').update(JSON.stringify([pricing.models, pricing.webSearch])).digest('hex');
if (store.get('pricingHash') !== hash) {
  store.reprice(price);
  store.set('pricingHash', hash);
}

const errors = [];
const progress = {};
const report = () => {
  const p = Object.values(progress);
  const total = p.reduce((s, x) => s + x.total, 0);
  parentPort.postMessage({ progress: total ? p.reduce((s, x) => s + x.done, 0) / total : 0 });
};
for (const reader of readers) {
  let skipped = 0, batches = 0;
  try {
    const onProgress = (p) => { progress[reader.id] = p; report(); }, onSkip = () => { skipped++; };
    for await (const batch of reader.scan({ files: store.files(reader.id), onProgress, onSkip })) {
      // Un journal aux valeurs impossibles est sauté ; une base verrouillée ou pleine arrête tout, elle.
      if (++batches % 500 === 0) store.stretch(); // première analyse : la base grossit en route
      try { store.commit(reader.id, batch, price); } catch (e) { if (e.code === 'ERR_SQLITE_ERROR') throw e; onSkip(); }
    }
    tellSkipped(reader.id, skipped);
  } catch (e) {
    console.error(e);
    errors.push(`${reader.id} : ${e.message}`);
  }
}
store.refresh();
store.close();
parentPort.postMessage({ done: true, error: errors.join(' ; ') || null });
