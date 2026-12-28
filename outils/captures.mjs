// Refait les images de docs/images/ à partir de la démo : aucune donnée de ce Mac n'y entre.
//   node outils/captures.mjs [dossier de sortie] [--port 4755] [--seulement apercu-clair,widget]
// Chrome est lancé à part, sans profil. Mieux vaut le soir : la journée en cours est alors bien remplie.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: opt, positionals } = parseArgs({ allowPositionals: true, options: { port: { type: 'string', default: '4755' }, seulement: { type: 'string' } } });
const out = resolve(positionals[0] ?? fileURLToPath(new URL('../docs/images', import.meta.url))), work = mkdtempSync(join(tmpdir(), 'maxxed-captures-'));
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Le widget est un petit panneau sans bouton de fenêtre ; sa hauteur suit son contenu.
const SHOTS = [
  { name: 'apercu-clair', path: '/?periode=30j', theme: 'clair', width: 1280, height: 860 },
  { name: 'apercu-sombre', path: '/?periode=30j', theme: 'sombre', width: 1280, height: 860 },
  { name: 'widget', path: '/widget.html', theme: 'sombre', width: 320 },
  { name: 'premier-lancement', path: '/', theme: 'clair', width: 1280, height: 860, fresh: true },
].filter((s) => !opt.seulement || opt.seulement.split(',').includes(s.name));

/** Lance la démo et rend son adresse une fois les journaux lus. */
async function demo(fresh) {
  const p = spawn(process.execPath, [fileURLToPath(new URL('demo.mjs', import.meta.url)), join(work, fresh ? 'neuf' : 'regle'), '--port', opt.port, ...(fresh ? ['--neuf'] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
  const [, base, key] = await new Promise((ok, no) => { let said = ''; p.stdout.on('data', (c) => { const m = /(http:\/\/127\.0\.0\.1:\d+)\/\?cle=([\w-]+)\n/.exec(said += c); if (m) ok(m); }); p.on('exit', () => no(new Error('La démo s’est arrêtée.'))); }), headers = { 'Maxxed-Cle': key };
  for (let i = 0; i < 120; i++) { const s = await (await fetch(`${base}/api/status`, { headers })).json(); if (s.lastScan && !s.scanning) break; await wait(500); }
  for (let i = 0; i < 40 && !(await (await fetch(`${base}/api/limits`, { headers })).json()).length; i++) await wait(250); // les quotas arrivent juste après
  // Le bilan de la semaine s'ouvrirait par-dessus la page.
  const seen = await fetch(`${base}/api/settings`, { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ semaineVue: '2099-01-05' }) });
  if (!seen.ok) throw new Error(await seen.text());
  return { base, key, stop: () => new Promise((r) => { p.removeAllListeners('exit'); p.on('exit', r); p.kill(); }) };
}

const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(work, 'chrome')}`, '--no-first-run', '--hide-scrollbars', '--lang=fr-FR', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const port = await new Promise((ok) => { let said = ''; chrome.stderr.on('data', (c) => { const m = /ws:\/\/127\.0\.0\.1:(\d+)/.exec(said += c); if (m) ok(m[1]); }); });
let target;
while (!(target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'))) await wait(100);
const socket = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map(), errors = [];
await new Promise((r) => { socket.onopen = r; });
let last = 0;
socket.onmessage = ({ data }) => {
  const d = JSON.parse(data);
  if (d.id) { waiting.get(d.id)(d.result ?? {}); waiting.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description);
};
const send = (method, params = {}) => new Promise((r) => { waiting.set(++last, r); socket.send(JSON.stringify({ id: last, method, params })); });
const js = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false });

/** La page, posée dans une fenêtre arrondie sur fond transparent. */
async function frame(png, { width, height, native, theme }) {
  const pad = 40, lights = native ? ['#ff5f57', '#febc2e', '#28c840'].map((c, i) => `<i style="position:absolute;top:14px;left:${16 + i * 20}px;width:12px;height:12px;border-radius:50%;background:${c}"></i>`).join('') : '';
  await send('Page.navigate', { url: 'about:blank' });
  await size(width + 2 * pad, height + 2 * pad);
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  const shadow = `0 0 0 1px ${theme === 'sombre' ? '#ffffff24' : '#0000001f'},0 14px 28px #00000038`;
  await js(`document.body.innerHTML = ${JSON.stringify(`<div style="position:absolute;left:${pad}px;top:${pad - 8}px;width:${width}px;height:${height}px;border-radius:${native ? 12 : 16}px;overflow:hidden;box-shadow:${shadow}"><img style="display:block;width:100%" src="data:image/png;base64,${png}">${lights}</div>`)}; document.images[0].decode()`);
}

const images = new Map();
mkdirSync(out, { recursive: true });
try {
  for (const d of ['Page', 'Runtime']) await send(`${d}.enable`);
  for (const fresh of [false, true]) {
    const list = SHOTS.filter((s) => !!s.fresh === fresh);
    if (!list.length) continue;
    const { base, key, stop } = await demo(fresh);
    for (const s of list) {
      const native = !!s.height; // l'app Mac laisse la place des trois boutons en haut de la page
      await send('Emulation.setUserAgentOverride', { userAgent: `Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15${native ? ' MaxxedApp' : ''}` });
      await send('Emulation.setDefaultBackgroundColorOverride');
      await size(s.width, s.height ?? 600);
      await send('Page.navigate', { url: `${base}/widget.html?cle=${key}` });
      await wait(400);
      await js(`localStorage.setItem('tmt:theme', '${s.theme}')`);
      await send('Page.navigate', { url: base + s.path });
      await wait(4500); // le temps que les colonnes montent
      const height = s.height ?? await js('Math.ceil(document.querySelector("main").getBoundingClientRect().height)');
      const { data: png } = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: s.width, height, scale: 1 } });
      await frame(png, { ...s, height, native });
      images.set(join(out, `${s.name}.webp`), Buffer.from((await send('Page.captureScreenshot', { format: 'webp', quality: 88 })).data, 'base64'));
    }
    await stop();
  }
  // Une page en panne donne une image vide : les anciennes restent en place.
  if (errors.length) throw new Error(`La page a signalé des erreurs, rien n’est écrit :\n${[...new Set(errors)].join('\n')}`);
  for (const [file, data] of images) { writeFileSync(file, data); console.log(`${file} (${Math.round(data.length / 1024)} ko)`); }
} finally { chrome.kill(); await wait(500); rmSync(work, { recursive: true, force: true, maxRetries: 5 }); }
process.exit(0);
