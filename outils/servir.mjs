// Un dossier servi sur cette machine. Pas le serveur de Python : il cherche le nom de l'hôte sur le réseau, et macOS 26 pose alors une question par-dessus l'essai.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize } from 'node:path';
const [dir, port] = process.argv.slice(2);
createServer(async (q, r) => {
  const body = await readFile(join(dir, normalize(decodeURIComponent(q.url.split('?')[0])))).catch(() => null);
  if (!body?.length || !q.url.includes('.zip')) return r.writeHead(body ? 200 : 404).end(body ?? '');
  // L'archive arrive en 5 secondes, comme par une vraie connexion : la progression a le temps d'être vue.
  r.writeHead(200, { 'Content-Length': body.length });
  for (let i = 0; i < 20; i++) { r.write(body.subarray(Math.floor(i * body.length / 20), Math.floor((i + 1) * body.length / 20))); await new Promise((f) => setTimeout(f, 250)); }
  r.end();
}).listen(Number(port), '127.0.0.1');
