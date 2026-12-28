// Un dossier servi sur cette machine. Pas le serveur de Python : il cherche le nom de l'hôte sur le réseau, et macOS 26 pose alors une question par-dessus l'essai.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize } from 'node:path';
const [dir, port] = process.argv.slice(2);
createServer(async (q, r) => {
  const body = await readFile(join(dir, normalize(decodeURIComponent(q.url.split('?')[0])))).catch(() => null);
  r.writeHead(body ? 200 : 404).end(body ?? '');
}).listen(Number(port), '127.0.0.1');
