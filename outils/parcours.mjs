// Parcourt chaque écran et chaque bouton de Maxxed, sur la démo, dans un Chrome sans fenêtre : erreurs, chiffres impossibles, textes coupés, débordements, français dans la page anglaise.
//   node outils/parcours.mjs [--webkit] [--port 4830] [--seulement clair,etroit] [--images dossier]
// --webkit : dans WebKit, comme la fenêtre du Mac, hors de l'écran.
// Rien ne sort de ce Mac : signalements, liens et mises à jour sont coupés. Rend 1 s'il reste un souci.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: opt } = parseArgs({ options: { port: { type: 'string', default: '4830' }, seulement: { type: 'string' }, images: { type: 'string' }, max: { type: 'string', default: '700' }, webkit: { type: 'boolean' } } });
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PLANS = [
  { name: 'clair', demo: [], width: 1280, height: 860 },
  { name: 'sombre-anglais', demo: ['--promethee', '--longues'], width: 1280, height: 860, dark: true, language: 'en' },
  { name: 'etroit', demo: ['--promethee', '--longues'], width: 390, height: 780 },
  { name: 'etroit-anglais', demo: ['--promethee'], width: 390, height: 780, dark: true, language: 'en' },
  { name: 'periodes', demo: ['--promethee', '--longues', '--jours', '420'], width: 1000, height: 700, vues: ['apercu', 'analyse', 'records', 'sessions'], periodes: ['jour', '7j', 'mois', 'tout'] },
  { name: 'neuf', demo: ['--neuf'], width: 1100, height: 760 },
  { name: 'vide', demo: ['--vide'], width: 1100, height: 760, dark: true },
  { name: 'un-jour', demo: ['--jours', '1'], width: 1280, height: 860 },
  { name: 'memoire', demo: ['--promethee'], width: 1280, height: 860, memoire: true }, // dans Chrome, qui sait compter
].filter((p) => !(opt.webkit && p.memoire)).filter((p) => !opt.seulement || opt.seulement.split(',').includes(p.name));
const work = mkdtempSync(join(tmpdir(), 'maxxed-parcours-')), clics = readFileSync(new URL('clics.js', import.meta.url), 'utf8');
const titles = [...['demo.mjs', 'faux-promethee.mjs'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n').matchAll(/['’](?=[A-ZÉÀ])([^'\n]{6,80})'/g)].map((m) => m[1]);

async function demo({ demo: args, language }, port) {
  const p = spawn(process.execPath, [fileURLToPath(new URL('demo.mjs', import.meta.url)), join(work, `demo-${port}`), '--port', String(port), ...args], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, TMT_UPDATE_BASE: 'http://127.0.0.1:9' } });
  const [, base, key] = await new Promise((ok, no) => { let said = ''; p.stdout.on('data', (c) => { const m = /(http:\/\/127\.0\.0\.1:\d+)\/\?cle=([\w-]+)\n/.exec(said += c); if (m) ok(m); }); p.on('exit', () => no(new Error('La démo s’est arrêtée.'))); }), headers = { 'Maxxed-Cle': key };
  for (let i = 0; i < 240; i++) { const s = await (await fetch(`${base}/api/status`, { headers })).json(); if (s.lastScan && !s.scanning) break; await wait(250); }
  if (language) await fetch(`${base}/api/settings`, { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ language }) });
  return { base, key, stop: () => new Promise((r) => { p.removeAllListeners('exit'); p.on('exit', r); p.kill(); }) };
}

for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { chrome.kill(); stopDemo(); rmSync(work, { recursive: true, force: true, maxRetries: 5 }); process.exit(1); });
let stopDemo = () => {};
const tool = join(work, 'fenetre');
if (opt.webkit) execFileSync('swiftc', ['-O', '-o', tool, fileURLToPath(new URL('fenetre.swift', import.meta.url))], { stdio: ['ignore', 'inherit', 'ignore'] });
const chrome = opt.webkit ? { kill() {} } : spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(work, 'chrome')}`, '--no-first-run', '--hide-scrollbars', '--mute-audio', '--lang=fr-FR', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
let send, js;
if (!opt.webkit) {
  const port = await new Promise((ok) => { let said = ''; chrome.stderr.on('data', (c) => { const m = /ws:\/\/127\.0\.0\.1:(\d+)/.exec(said += c); if (m) ok(m[1]); }); });
  let target, last = 0;
  while (!(target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'))) await wait(100);
  const socket = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map();
  await new Promise((r) => { socket.onopen = r; });
  socket.onmessage = ({ data }) => { const d = JSON.parse(data); if (d.method === 'Page.javascriptDialogOpening') { console.log(`  boîte du navigateur : ${d.params.message}`); send('Page.handleJavaScriptDialog', { accept: true }); } if (d.id) { waiting.get(d.id)(d.result ?? {}); waiting.delete(d.id); } };
  send = (method, params = {}) => new Promise((r) => { waiting.set(++last, r); socket.send(JSON.stringify({ id: last, method, params })); });
  js = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
}
/** Ce qui est posé dans la page avant qu'elle ne se charge. */
const inject = (plan) => `if (location.pathname === '/') { window.clicsOptions = ${JSON.stringify({ langue: plan.language ?? 'fr', max: Number(opt.max), vues: plan.vues, periodes: plan.periodes })}; window.clicsTitres = ${JSON.stringify(titles)}; if (!sessionStorage.getItem('clics-lance')) { sessionStorage.setItem('clics-lance', '1'); localStorage.setItem('tmt:theme', '${plan.dark ? 'sombre' : 'clair'}'); addEventListener('DOMContentLoaded', () => { ${clics} }); } }`;
async function inChrome(plan, address) {
  await send('Emulation.setDeviceMetricsOverride', { width: plan.width, height: plan.height, deviceScaleFactor: 1, mobile: false });
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: inject(plan) });
  await send('Page.navigate', { url: address });
  let r;
  for (let n = 0; n < 900; n++) { await wait(500); r = await js('window.clics'); if (r?.fini) break; if (process.env.SUIVI && n % 20 === 0) console.error(plan.name, r?.vus, r?.ou); }
  if (opt.images) writeFileSync(join(opt.images, `${plan.name}.png`), Buffer.from((await send('Page.captureScreenshot')).data ?? '', 'base64'));
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  return r;
}
/** Chaque onglet est revu dix fois, deux fois de suite : ce qui reste en mémoire ne doit plus grandir. */
async function leftovers(address) {
  await send('Performance.enable'); await send('Page.navigate', { url: address }); await wait(3000);
  const tabs = await js("[...document.querySelectorAll('.onglets button')].map((b) => b.id)"), kept = [];
  for (let turn = 0; turn < 3; turn++) {
    for (let n = 0; n < 5; n++) for (const id of tabs) { await js(`document.getElementById('${id}').click()`); await wait(300); }
    await wait(2000); await send('HeapProfiler.collectGarbage'); kept.push((await send('Performance.getMetrics')).metrics.find((m) => m.name === 'Nodes').value);
  }
  return { fini: true, vus: tabs.length * 15, soucis: kept[2] > kept[1] * 1.15 ? [`des écrans quittés restent en mémoire : ${kept.join(', puis ')} éléments`] : [] };
}
async function inWebKit(plan, address) {
  const file = join(work, `${plan.name}.js`);
  writeFileSync(file, inject(plan));
  const p = spawn(tool, [address, file, String(plan.width), String(plan.height), '450', ...(opt.images ? [join(opt.images, `${plan.name}.png`)] : [])], { stdio: ['ignore', 'pipe', 'ignore'] });
  let said = ''; p.stdout.on('data', (c) => { said += c; });
  await new Promise((r) => { p.on('exit', r); });
  return JSON.parse(said.trim().split('\n').at(-1) || 'null');
}

let bad = 0;
try {
  if (opt.images) mkdirSync(opt.images, { recursive: true });
  if (send) { for (const d of ['Page', 'Runtime', 'Network']) await send(`${d}.enable`); await send('Browser.setDownloadBehavior', { behavior: 'deny' }); }
  for (const [i, plan] of PLANS.entries()) {
    const { base, key, stop } = await demo(plan, Number(opt.port) + i), start = Date.now(); stopDemo = stop;
    const r = await (plan.memoire ? leftovers(`${base}/?cle=${key}`) : (opt.webkit ? inWebKit : inChrome)(plan, `${base}/?cle=${key}`));
    console.log(`${plan.name} : ${r?.vus ?? 0} gestes en ${Math.round((Date.now() - start) / 1000)} s, ${r?.soucis.length ?? '?'} souci(s)${r?.fini ? '' : `, PAS FINI, dernier geste : ${r?.ou}`}`);
    for (const s of r?.soucis ?? []) console.log(`  ${s}`);
    if (!r?.fini || r.soucis.length) bad++;
    await stop();
  }
} finally { chrome.kill(); await wait(500); rmSync(work, { recursive: true, force: true, maxRetries: 5 }); }
process.exit(bad ? 1 : 0);
