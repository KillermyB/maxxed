// Le contrôle d'une grosse base et la copie de secours, à part : ils prennent plusieurs secondes, et l'app ne répondrait plus pendant ce temps.
import { parentPort, workerData } from 'node:worker_threads';
import { openStore } from './store.js';
import { keepCopy, verify } from './rescue.js';

let store, broken = null, unchecked = workerData.check;
try {
  store = openStore(workerData.db);
  if (unchecked) verify(store, workerData.db);
  unchecked = false;
  keepCopy(store, workerData.db);
} catch (e) { broken = { kind: e.kind ?? null, message: e.message, unchecked }; } finally { store?.close(); }
parentPort.postMessage(broken);
