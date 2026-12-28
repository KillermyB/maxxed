// Un faux GitHub pour l'essai Windows : la version proposée arrive par l'entrée standard.
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [served, port] = process.argv.slice(2);
let latest;
process.stdin.on('data', (d) => { latest = String(d).trim().split('\n').at(-1); });
process.stdin.on('end', () => process.exit(0));
createServer((req, res) => {
  const url = req.url;
  if (url.endsWith('/releases/latest')) { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ tag_name: `v${latest}` })); }
  const path = join(served, url === '/latest/download/SHA256SUMS' ? `download/v${latest}/SHA256SUMS` : url);
  if (url.includes('..') || !existsSync(path) || !statSync(path).isFile()) { res.statusCode = 404; return res.end(); }
  res.writeHead(200, { 'Content-Type': url.endsWith('.ps1') ? 'text/plain; charset=utf-8' : 'application/octet-stream', 'Content-Length': statSync(path).size });
  createReadStream(path).pipe(res);
}).listen(+port, '127.0.0.1');
