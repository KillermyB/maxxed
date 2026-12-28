// Une analyse des journaux, dans son propre fil. Avec `stay`, il attend ensuite la suivante : tant qu'une fenêtre regarde, il y en a une toutes les
// 10 s, et rouvrir la base, recharger les lecteurs et relire l'état de chaque journal coûtait plus cher que l'analyse. Un message « stop » le ferme.
import { parentPort, workerData } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { openStore } from './store.js';
import { loadPricing, costOf } from './pricing.js';
import { readers } from './readers/index.js';
import { tellSkipped } from './readers/commun.js';

const { db, stay = false } = workerData;
const store = openStore(db);
store.stretch();
const SHARE = { 'claude-code': 5, codex: 3 }; // les deux plus gros, presque toujours
const known = new Map(); // lecteur → l'état de ses journaux, tel que la base le garde. Seul ce fil y écrit.
const statesOf = (id) => known.get(id) ?? known.set(id, store.files(id)).get(id);

async function analyse() {
  const pricing = loadPricing(), price = (e) => costOf(pricing, e);
  const hash = createHash('sha1').update(JSON.stringify([pricing.models, pricing.webSearch])).digest('hex');
  if (store.get('pricingHash') !== hash) {
    store.reprice(price);
    store.set('pricingHash', hash);
  }
  // Chaque lecteur ne connaît sa taille qu'en commençant : une part fixe chacun, pour que l'avancée ne recule jamais.
  const errors = [], share = (r) => SHARE[r.id] ?? 0.2, all = readers.reduce((s, r) => s + share(r), 0);
  let past = 0;
  let batches = 0;
  for (const reader of readers) {
    let skipped = 0;
    const files = statesOf(reader.id), fresh = [];
    try {
      const onProgress = ({ done, total }) => parentPort.postMessage({ progress: (past + (total ? share(reader) * Math.min(1, done / total) : 0)) / all }), onSkip = () => { skipped++; };
      for await (const batch of reader.scan({ files, onProgress, onSkip })) {
        // Un journal aux valeurs impossibles est sauté ; une base verrouillée ou pleine arrête tout, elle.
        if (++batches % 500 === 0) store.stretch(); // première analyse : la base grossit en route
        try { store.commit(reader.id, batch, price); fresh.push(batch.file); } catch (e) { if (e.code === 'ERR_SQLITE_ERROR') throw e; onSkip(); }
      }
      // Les lecteurs comparent à ce que la base disait au départ : le nouvel état n'entre qu'à la fin, passé par JSON comme s'il en revenait.
      // Un journal de plus : la base les redonnera dans l'ordre.
      if (fresh.some((f) => !files.has(f.path))) known.delete(reader.id); else
      for (const { path, size, mtimeMs, offset, carry } of fresh) files.set(path, { path, size, mtimeMs, offset, carry: carry ? JSON.parse(JSON.stringify(carry)) : null });
      tellSkipped(reader.id, skipped);
    } catch (e) {
      known.delete(reader.id); // la base fera foi au prochain passage
      console.error(e);
      errors.push(`${reader.id} : ${e.message}`);
    }
    past += share(reader);
  }
  store.refresh();
  return errors.join(' ; ') || null;
}

const run = async () => {
  const error = await analyse();
  if (stay) store.rest(); else store.close();
  parentPort.postMessage({ done: true, error });
};
if (stay) parentPort.on('message', (m) => { if (m !== 'stop') return run(); store.close(); parentPort.close(); });
await run();
