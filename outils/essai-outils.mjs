// Ce que partagent les essais Windows : souris, fenêtres, pages de l'app, faux GitHub. Sur une machine d'essai seulement.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const [part, served, proofs] = process.argv.slice(2).map((p, i) => (i ? resolve(p) : p));
const tools = join(proofs, '..'), hands = join(tools, 'essai.exe'), screens = join(tools, 'ecrans.exe');
export const PORT = 4799, CDP = 9333, BASE = `http://127.0.0.1:${PORT}`;
mkdirSync(proofs, { recursive: true });
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const until = async (f, ms = 15_000, step = 250) => { for (const end = performance.now() + ms; ;) { let v; try { v = await f(); } catch { v = null; } if (v || performance.now() > end) return v; await wait(step); } };
export const score = { good: 0, bad: [] };
export const check = (name, ok, more = '') => { if (ok) score.good++; else score.bad.push(name); console.log(`  ${ok ? 'ok ' : 'KO '} ${name} ${more}`); return ok; };
const run = (exe, a) => { try { return execFileSync(exe, a.map(String), { encoding: 'utf8', timeout: 60_000 }).trim(); } catch (e) { return e.stdout?.trim() ?? ''; } };
export const hand = (...a) => run(hands, a), screen = (...a) => run(screens, a);
let n = 0;
export const shot = (name) => hand('capture', join(proofs, `${String(++n).padStart(2, '0')}-${name}.png`));
export const windows = (name = 'Maxxed') => hand('fenetres', ...(name ? [name] : [])).split('\n').filter(Boolean).map((l) => { const [id, pid, proc, cls, title, x, y, w, h, cx, cy, cw, ch, front, small, dpi] = l.replace('\r', '').split('\t'); return { id, pid: +pid, proc, cls, title, x: +x, y: +y, w: +w, h: +h, cx: +cx, cy: +cy, cw: +cw, ch: +ch, front: front === 'devant', small: small === 'reduite', k: dpi / 96 }; });
export const main = () => windows().filter((w) => w.title === 'Maxxed' && w.cls.startsWith('WindowsForms')).sort((a, b) => b.w * b.h - a.w * a.h)[0];
export const widget = () => windows().find((w) => w.title === 'Maxxed, widget');
/** Les écrans : nom, place, taille, échelle, zone utile. */
export const displays = () => screen('liste').split('\n').map((l) => l.trim().split('\t')).filter((c) => c.length > 9).map(([name, x, y, w, h, scale, max, ax, ay, aw, ah]) => ({ name, x: +x, y: +y, w: +w, h: +h, scale: +scale, max: +max, ax: +ax, ay: +ay, aw: +aw, ah: +ah }));
/** La fenêtre tient dans la zone utile d'un écran, au bord invisible près. */
export const inside = (w, d) => { const rim = Math.ceil(8 * w.k) + 1; return w.x >= d.ax - rim && w.y >= d.ay && w.x + w.w <= d.ax + d.aw + rim && w.y + w.h <= d.ay + d.ah + rim; };
export const says = (w) => (w ? `${w.x},${w.y} ${w.w}×${w.h} à ${Math.round(w.k * 100)} %` : 'absente');
export const ps = (code) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${code}`], { encoding: 'utf8', timeout: 90_000 }).trim();

const errors = [];
export async function page(path) {
  const list = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json(), t = list.find((p) => p.webSocketDebuggerUrl && URL.canParse(p.url) && new URL(p.url).pathname === path);
  if (!t) return null;
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
  let id = 0; const waits = new Map();
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { waits.get(m.id)?.(m); waits.delete(m.id); } };
  const send = (method, params = {}) => Promise.race([new Promise((r) => { waits.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }), wait(20_000).then(() => ({}))]);
  await send('Runtime.enable');
  const js = async (code) => { const { result } = await send('Runtime.evaluate', { expression: `(async () => (${code}))()`, awaitPromise: true, returnByValue: true }); if (result?.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description); return result?.result?.value; };
  return { js, url: t.url, close: () => ws.close() };
}
export const text = (p) => p.js("document.body?.innerText ?? ''");
export const env = { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP}`, MAXXED_BASE: BASE, TMT_UPDATE_BASE: BASE };
export const install = (more = {}, code = `irm ${BASE}/install.ps1 | iex`) => { try { return execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${code}`], { encoding: 'utf8', env: { ...process.env, MAXXED_BASE: BASE, MAXXED_OUVRIR: 'non', ...more }, timeout: 180_000 }); } catch (e) { return `${e.stdout}${e.stderr}`; } };
export const app = (exe) => ({
  open: (...a) => spawn(exe, a, { env, detached: true, stdio: 'ignore' }).unref(),
  running: () => ps("@(Get-Process Maxxed -ErrorAction SilentlyContinue).Count") !== '0',
  async quit() { ps("try { $s = [Threading.EventWaitHandle]::OpenExisting('Local\\Maxxed-quitter'); [void]$s.Set() } catch { }"); return until(() => ps("@(Get-Process Maxxed, msedgewebview2 -ErrorAction SilentlyContinue).Count") === '0', 15_000, 400); },
});
export const VERSIONS = readdirSync(join(served, 'download')).map((v) => v.slice(1)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const site = spawn(process.execPath, [join(import.meta.dirname, 'essai-windows-site.mjs'), served, String(PORT)], { stdio: ['pipe', 'inherit', 'inherit'] });
export const offer = async (v) => { site.stdin.write(`${v}\n`); await wait(300); };
export function finish() { site.kill(); console.log(`${score.good} bons, ${score.bad.length} mauvais ${JSON.stringify(score.bad)}`); process.exit(score.bad.length ? 1 : 0); }
export function debugPort() { ps(`foreach ($r in 'HKLM:', 'HKCU:') { $k = "$r\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments"; New-Item -Path $k -Force | Out-Null; New-ItemProperty -Path $k -Name 'Maxxed.exe' -Value '--remote-debugging-port=${CDP}' -Force | Out-Null }`); hand('touches', 'echap'); }
