// Le vrai service, lancé sur un faux dossier personnel rempli de journaux inventés. Aucune adresse d'Internet ne lui est donnée.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { Agent, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { corpus, plant } from './journaux.js';

export const KEY = 'cle-des-essais', NOWHERE = 'http://127.0.0.1:9';
const HOMES = { 'claude-code': '.claude', codex: '.codex', pi: '.pi/agent', 'gemini-cli': '.gemini', openclaw: '.openclaw/agents' };

export async function serve(t, env = {}, change = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), 'maxxed-service-')), home = join(dir, 'maison');
  for (const s of corpus()) if (HOMES[s.id]) { change(s); mkdirSync(join(home, HOMES[s.id]), { recursive: true }); plant(s, join(home, HOMES[s.id])); }
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/server.js', import.meta.url))], { stdio: ['pipe', 'pipe', 'pipe'], env: {
    PATH: '/usr/bin:/bin', SystemRoot: process.env.SystemRoot, HOME: home, USERPROFILE: home, LOCALAPPDATA: join(home, 'AppData/Local'), APPDATA: join(home, 'AppData/Roaming'), TMT_DATA_DIR: join(dir, 'donnees'),
    NODE_NO_WARNINGS: '1', TMT_PORT: '0', TMT_PARENT: '1', TMT_WSL: '', TMT_LANGUE: 'fr', TMT_CLE: KEY, TMT_UPDATE_BASE: NOWHERE, TMT_PROMETHEE: NOWHERE, ...env } });
  const s = { dir, home, child, noise: '', port: 0 }, agent = new Agent({ keepAlive: true, maxSockets: 40 }); // une connexion par demande viderait les ports du Mac
  child.stderr.on('data', (c) => { s.noise += c; });
  t.after(async () => { agent.destroy(); if (child.exitCode === null && child.signalCode === null) await new Promise((r) => { child.once('exit', r); child.kill(); }); rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
  s.port = await new Promise((ok, ko) => { let out = ''; child.stdout.on('data', (c) => { out += c; const m = /http:\/\/127\.0\.0\.1:(\d+)\n/.exec(out); if (m) ok(Number(m[1])); }); child.on('exit', () => ko(new Error(`service arrêté : ${s.noise}`))); });
  /** Une requête telle quelle : fetch refuserait plusieurs de ces en-têtes et de ces adresses. */
  s.send = (method, path, { headers = {}, body, key = true, wait = 10_000 } = {}) => new Promise((ok, ko) => {
    const req = request({ host: '127.0.0.1', port: s.port, method, path, agent, timeout: wait, headers: { ...(key && { 'Maxxed-Cle': KEY }), ...headers } }, (res) => {
      const parts = [];
      res.on('data', (c) => parts.push(c)); res.on('error', ko);
      res.on('end', () => { const text = Buffer.concat(parts).toString(); ok({ status: res.statusCode, headers: res.headers, text, get data() { return JSON.parse(text); } }); });
    });
    req.on('timeout', () => req.destroy(new Error('sans réponse'))); req.on('error', ko);
    req.end(body);
  });
  s.idle = async () => { for (let i = 0; i < 400; i++) { const d = (await s.send('GET', '/api/status')).data; if (!d.scanning && d.lastScan) return d; await new Promise((r) => { setTimeout(r, 25); }); } throw new Error('l’analyse ne finit pas'); };
  return s;
}
