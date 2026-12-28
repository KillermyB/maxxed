// Une mise à jour truquée, servie depuis ce Mac à une copie jetable de l'app. À chaque refus, l'ancienne app doit rester entière.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAC = { skip: process.platform !== 'darwin' && 'install.sh est fait pour macOS' }, ID = 'ch.killermy.trackmytoken', SCRIPT = fileURLToPath(new URL('../install.sh', import.meta.url));
let dir, site, base, n = 0;
const web = new Map(); // adresse → octets, ou une fonction (res)
before(async () => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'maxxed-installation-')));
  site = createServer((req, res) => { const a = web.get(req.url); if (typeof a === 'function') a(res); else if (a) res.end(a); else { res.statusCode = 404; res.end(); } });
  await new Promise((r) => { site.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${site.address().port}`;
});
after(() => { site.closeAllConnections(); site.close(); rmSync(dir, { recursive: true, force: true }); });

/** Une fausse app signée comme la vraie, sans autorité. */
function app(folder, version, { id = ID, mark = version, spoil } = {}) {
  const root = join(folder, 'Maxxed.app/Contents');
  mkdirSync(join(root, 'MacOS'), { recursive: true });
  mkdirSync(join(root, 'Resources'));
  writeFileSync(join(root, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${id}</string><key>CFBundleShortVersionString</key><string>${version}</string><key>CFBundleExecutable</key><string>Maxxed</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>`);
  writeFileSync(join(root, 'MacOS/Maxxed'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  writeFileSync(join(root, 'Resources/marque'), mark);
  execFileSync('codesign', ['--force', '--deep', '-s', '-', join(folder, 'Maxxed.app')], { stdio: 'ignore' });
  if (spoil) writeFileSync(join(root, 'Resources/marque'), 'changé après la signature');
}
const folder = () => { const d = join(dir, String(n++)); mkdirSync(d); return d; };
const arch = () => { try { return execFileSync('sysctl', ['-n', 'hw.optional.arm64'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() === '1' ? 'arm64' : 'x64'; } catch { return 'x64'; } };
const zipped = (src) => { const out = join(src, 'a.zip'); execFileSync('ditto', ['-c', '-k', '--keepParent', join(src, 'Maxxed.app'), out]); return readFileSync(out); };
/** Publie cette archive sous ce numéro. change(octets) : ce que reçoit la personne à la place. */
function publish(version, bytes, change = (b) => b, sums) {
  const name = `Maxxed-${version}-${arch()}.zip`;
  web.clear();
  web.set('/latest/download/SHA256SUMS', sums ?? `${createHash('sha256').update(bytes).digest('hex')}  ${name}\n`);
  web.set(`/download/v${version}/${name}`, change(bytes));
}
const install = (dest, env = {}) => new Promise((ok) => {
  execFile('/bin/bash', [SCRIPT], { env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: join(dir, 'maison'), TMPDIR: tmpdir(), MAXXED_BASE: base, MAXXED_DEST: dest, MAXXED_OUVRIR: 'non', ...env } }, (e, out, err) => ok({ code: e?.code ?? 0, said: out + err }));
});
const mark = (dest) => readFileSync(join(dest, 'Maxxed.app/Contents/Resources/marque'), 'utf8');
/** Une app 1.5.0 déjà en place, puis cette publication. Rien ne doit avoir bougé, et rien ne doit traîner. */
async function refused(why, env) {
  const dest = folder();
  app(dest, '1.5.0');
  const { code, said } = await install(dest, env);
  assert.notEqual(code, 0, said);
  assert.match(said, why);
  assert.equal(mark(dest), '1.5.0');
  execFileSync('codesign', ['--verify', '--deep', '--strict', join(dest, 'Maxxed.app')]);
  assert.equal(execFileSync('ls', ['-A', dest], { encoding: 'utf8' }).trim(), 'Maxxed.app');
}
const pack = (version, o) => { const src = folder(); app(src, version, o); return zipped(src); };

test('une vraie mise à jour passe, par le terminal comme par le bouton de l’app', MAC, async () => {
  publish('1.6.0', pack('1.6.0'));
  for (const env of [{}, { MAXXED_APP: 'oui' }]) {
    const dest = folder();
    app(dest, '1.5.0');
    const { code, said } = await install(dest, env);
    assert.equal(code, 0, said);
    assert.equal(mark(dest), '1.6.0');
  }
});

test('une archive changée en route est refusée', MAC, async () => {
  const good = pack('1.6.0');
  for (const change of [(b) => { const c = Buffer.from(b); c[c.length >> 1] ^= 1; return c; }, (b) => Buffer.concat([b, Buffer.from('x')]), (b) => b.subarray(0, b.length - 9), () => pack('1.6.0', { mark: 'pirate' })]) {
    publish('1.6.0', good, change);
    await refused(/somme SHA-256 est différente|interrompu/);
  }
});

test('une archive dont la somme est juste mais le contenu faux est refusée', MAC, async () => {
  publish('1.6.0', pack('1.2.0'));
  await refused(/ne contient pas Maxxed 1\.6\.0/);
  publish('1.6.0', pack('1.6.0', { id: 'exemple.pirate' }));
  await refused(/ne contient pas Maxxed 1\.6\.0/);
  publish('1.6.0', pack('1.6.0', { spoil: true }));
  await refused(/archive abîmée/);
  publish('1.6.0', Buffer.from('pas une archive'));
  await refused(/archive abîmée/);
});

test('le bouton de l’app ne revient jamais à une version plus ancienne', MAC, async () => {
  for (const old of ['1.4.9', '0.9.0', '1.5.0']) {
    publish(old, pack(old));
    if (old === '1.5.0') { const dest = folder(); app(dest, old); assert.match((await install(dest, { MAXXED_APP: 'oui' })).said, /déjà à jour/); } else await refused(/plus ancienne que la tienne/, { MAXXED_APP: 'oui' });
  }
  publish('1.10.0', pack('1.10.0')); // 10 vient après 5
  const dest = folder();
  app(dest, '1.5.0');
  assert.equal((await install(dest, { MAXXED_APP: 'oui' })).code, 0);
});

test('une liste de sommes truquée ne fait rien exécuter ni écrire ailleurs', MAC, async () => {
  const a = arch(), sum = 'a'.repeat(64), trap = join(dir, 'piege');
  for (const sums of ['', '<html>', `${sum}  Maxxed-$(touch ${trap})-${a}.zip\n`, `${sum}  Maxxed-1.6.0;touch ${trap};-${a}.zip\n`, `${sum}  ../../Maxxed-1.6.0-${a}.zip\n`, `${sum}  Maxxed-1.6.0-${a}.zip/../../x\n`, `-o ${trap}  Maxxed-1.6.0-${a}.zip\n`, '\0'.repeat(5000)]) {
    publish('1.6.0', Buffer.from('x'), (b) => b, sums || '\n');
    await refused(/pas d'app pour ce Mac/);
    assert.equal(existsSync(trap), false);
  }
});

test('une archive qui vise un dossier au-dessus ne l’atteint pas', MAC, async () => {
  const src = folder(), inside = join(src, 'dedans');
  mkdirSync(inside);
  app(inside, '1.6.0');
  writeFileSync(join(src, 'evade'), 'pirate');
  execFileSync('zip', ['-q', '-r', '-y', join(src, 'a.zip'), 'Maxxed.app', '../evade'], { cwd: inside });
  publish('1.6.0', readFileSync(join(src, 'a.zip')));
  const dest = folder();
  app(dest, '1.5.0');
  await install(dest);
  assert.equal(existsSync(join(dest, 'evade')), false);
});

test('sans adresse d’essai, l’installation refuse toute adresse qui n’est pas en https', () => {
  const sh = readFileSync(SCRIPT, 'utf8'), ps = readFileSync(new URL('../install.ps1', import.meta.url), 'utf8');
  assert.match(sh, /PROTO='=https'\n/);
  assert.match(sh, /curl -fL --proto "\$PROTO"/);
  assert.match(ps, /-not \$env:MAXXED_BASE -and \$reponse\.ResponseUri\.Scheme -ne 'https'/);
  // L'app ne transmet jamais cette adresse d'essai à l'installation
  assert.match(readFileSync(new URL('../macos/main.swift', import.meta.url), 'utf8'), /filter \{ !\$0\.key\.hasPrefix\("MAXXED_"\) \}\.merging\(\["PATH"/);
  assert.match(readFileSync(new URL('../windows/Maxxed.cs', import.meta.url), 'utf8'), /"MAXXED_BASE", "MAXXED_DOSSIER" \}\) info\.EnvironmentVariables\.Remove\(name\)/);
});
