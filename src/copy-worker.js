// La copie de secours, à part : sur une grosse base elle prend plusieurs secondes, et l'app ne répondrait plus pendant ce temps.
import { parentPort, workerData } from 'node:worker_threads';
import { openStore } from './store.js';
import { keepCopy } from './rescue.js';

let store, broken = null;
try { store = openStore(workerData.db); keepCopy(store, workerData.db); } catch (e) { broken = { kind: e.kind ?? null, message: e.message }; } finally { store?.close(); }
parentPort.postMessage(broken);
