// L'app Windows pour de vrai : installée, ouverte, cliquée à la souris, mise à jour, désinstallée. Données inventées.
//   node outils/essai-windows.mjs <dossier des versions servies> <dossier des preuves>
// Sur une machine d'essai seulement : il installe Maxxed et pilote la souris.
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, openSync, closeSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [served, proofs] = process.argv.slice(2, 4).map((p) => resolve(p)), hands = join(proofs, '..', 'essai.exe');
const { LOCALAPPDATA, APPDATA, USERPROFILE } = process.env;
const DEST = join(LOCALAPPDATA, 'Programs', 'Maxxed'), EXE = join(DEST, 'Maxxed.exe'), PORT = 4799, CDP = 9333, BASE = `http://127.0.0.1:${PORT}`;
const [V0, V1, ...CHAIN] = process.argv.slice(4); // la version d'ici, la fausse suivante, puis les versions par où passe quelqu'un qui met à jour
mkdirSync(proofs, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 15_000, step = 250) => { for (const end = Date.now() + ms; ;) { let v; try { v = await f(); } catch { v = null; } if (v) return v; if (Date.now() > end) return v; await wait(step); } };
let good = 0, n = 0; const bad = [];
const check = (name, ok, more = '') => { if (ok) good++; else bad.push(name); console.log(`  ${ok ? 'ok ' : 'KO '} ${name} ${more}`); return ok; };
const hand = (...a) => { try { return execFileSync(hands, a.map(String), { encoding: 'utf8', timeout: 60_000 }).trim(); } catch (e) { return e.stdout?.trim() ?? ''; } };
const shot = (name) => hand('capture', join(proofs, `${String(++n).padStart(2, '0')}-${name}.png`));
const windows = (name = 'Maxxed') => hand('fenetres', ...(name ? [name] : [])).split('\n').filter(Boolean).map((l) => { const [id, pid, proc, cls, title, x, y, w, h, cx, cy, cw, ch, front, small, dpi] = l.replace('\r', '').split('\t'); return { id, pid: +pid, proc, cls, title, x: +x, y: +y, w: +w, h: +h, cx: +cx, cy: +cy, cw: +cw, ch: +ch, front: front === 'devant', small: small === 'reduite', k: dpi / 96 }; });
const main = () => windows().find((w) => w.title === 'Maxxed' && w.cls.startsWith('WindowsForms'));
const widget = () => windows().find((w) => w.title === 'Maxxed, widget');
const ps = (code) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${code}`], { encoding: 'utf8', timeout: 60_000 }).trim();
const alive = (name) => ps(`@(Get-Process -Name ${name} -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '${DEST}\\*' }).Count`) !== '0';
const version = () => { try { return ps(`(Get-Item '${EXE}').VersionInfo.FileVersion`).replace(/\.0$/, ''); } catch { return null; } };

// Les pages de l'app, par le port de débogage de WebView2 : sert à lire et à viser, les clics passent par la souris.
const errors = [];
async function page(path) {
  const list = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json(), t = list.find((p) => p.webSocketDebuggerUrl && URL.canParse(p.url) && new URL(p.url).pathname === path);
  if (!t) return null;
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
  let id = 0; const waits = new Map();
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { waits.get(m.id)?.(m); waits.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' ')); };
  const send = (method, params = {}) => new Promise((r) => { waits.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable');
  const js = async (code) => { const { result } = await send('Runtime.evaluate', { expression: `(async () => (${code}))()`, awaitPromise: true, returnByValue: true }); if (result?.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description); return result?.result?.value; };
  return { js, close: () => ws.close() };
}
const FIND = (label) => `(() => { const all = [...(document.querySelector('dialog[open]') ?? document).querySelectorAll('button, a, input, label, [role=tab], summary')], text = (e) => (e.getAttribute('aria-label') ?? e.textContent).trim(); const e = all.find((e) => text(e) === ${JSON.stringify(label)} && e.getClientRects().length) ?? all.find((e) => text(e).startsWith(${JSON.stringify(label)}) && e.getClientRects().length); if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); return new Promise((r) => setTimeout(() => { const b = e.getBoundingClientRect(); r([b.left + b.width / 2, b.top + b.height / 2]); }, 350)); })()`;
/** Les machines ARM ouvrent d'elles-mêmes une console « wsl.exe » par-dessus tout. Son parent est écrit, pour être sûr que ce n'est pas Maxxed. */
function clean() {
  ps(`$t = Add-Type -PassThru -Name W -Namespace X -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);'; Get-Process hosted-compute-agent -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { [void]$t::ShowWindow($_.MainWindowHandle, 6) }`);
  const said = ps("Get-CimInstance Win32_Process -Filter \"Name='wsl.exe'\" | ForEach-Object { $up = Get-CimInstance Win32_Process -Filter \"ProcessId=$($_.ParentProcessId)\"; \"$($_.CommandLine) lancé par $($up.Name)\"; Stop-Process -Id $_.ProcessId -Force }");
  console.log('  devant Maxxed :', said || windows(null).find((w) => w.front)?.title || 'rien');
}
async function press(p, win, label, ms = 8000) {
  const at = await until(() => p.js(FIND(label)), ms);
  if (!at) return false;
  let w = win(); if (win === main && !w?.front) { clean(); await wait(600); w = win(); }
  // La palette des icônes cachées reprend parfois la main, et le widget se ferme dès qu'il la perd : c'est voulu.
  for (let turn = 1; win === widget && !w && turn <= 3; turn++) { console.log(`   widget refermé par une autre fenêtre : rouvert, ${turn}`); hand('touches', 'ctrl', 'alt', 't'); await until(widget, 5000); await wait(900); w = win(); }
  hand('clic', Math.round(w.cx + at[0] * w.k), Math.round(w.cy + at[1] * w.k));
  return true;
}
const text = (p) => p.js("document.body?.innerText ?? ''");

// L'app ouverte depuis PowerShell 7 : sa mise à jour, lancée par Windows PowerShell, doit s'en sortir.
const env = { ...process.env, PSModulePath: 'C:\\Program Files\\PowerShell\\7\\Modules', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP}`, MAXXED_BASE: BASE, TMT_UPDATE_BASE: BASE };
const open = (...a) => spawn(EXE, a, { env, detached: true, stdio: 'ignore' }).unref();
// L'app ne laisse plus passer d'adresse d'essai : sur cette machine, on l'écrit dans l'install.ps1 posé à côté d'elle.
const aim = () => { const f = join(DEST, 'install.ps1'), said = readFileSync(f, 'utf8'), line = '  $base = if ($env:MAXXED_BASE)'; if (said.includes(`'${BASE}'`)) return; if (!said.includes(line)) throw new Error('install.ps1 a changé'); writeFileSync(f, said.replace(line, () => `  $env:MAXXED_BASE = '${BASE}'\n${line}`)); };
const install = (more = {}, code = `irm ${BASE}/install.ps1 | iex`) => { try { return execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', code], { encoding: 'utf8', env: { ...process.env, MAXXED_BASE: BASE, MAXXED_OUVRIR: 'non', ...more }, timeout: 180_000 }); } catch (e) { return `${e.stdout}${e.stderr}`; } };

// Un faux GitHub, dans un autre processus : celui-ci s'arrête pendant chaque commande.
const site = spawn(process.execPath, [join(import.meta.dirname, 'essai-windows-site.mjs'), served, String(PORT)], { stdio: ['pipe', 'inherit', 'inherit'] });
const offer = async (v) => { site.stdin.write(`${v}\n`); await wait(300); };
await wait(1000); await offer(V0);

try {
  console.log(`Windows ${ps('(Get-CimInstance Win32_OperatingSystem).Caption')}, ${ps('[Environment]::OSVersion.Version.ToString()')}, puce ${process.arch}`);
  console.log('— Installation');
  let said = install();
  check('installée par la commande', version() === V0, said.trim().split('\n').slice(-3).join(' / '));
  check('accents lisibles', said.includes('Téléchargement de Maxxed') && said.includes("menu Démarrer"));
  const link = join(APPDATA, 'Microsoft/Windows/Start Menu/Programs/Maxxed.lnk');
  check('menu Démarrer', existsSync(link));
  check('Paramètres, Applications', ps("(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Maxxed').DisplayVersion") === V0);
  check('aucun reste', !readdirSync(join(LOCALAPPDATA, 'Programs')).some((x) => x.startsWith('.Maxxed')), readdirSync(join(LOCALAPPDATA, 'Programs')).join(' '));
  said = install(); check('déjà à jour', said.includes('déjà à jour'), said.trim());

  console.log('— Ouverture');
  // Sur un compte administrateur, WebView2 ignore la variable d'environnement : le port de débogage passe aussi par le registre de cette machine d'essai.
  ps(`foreach ($r in 'HKLM:', 'HKCU:') { $k = "$r\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments"; New-Item -Path $k -Force | Out-Null; New-ItemProperty -Path $k -Name 'Maxxed.exe' -Value '--remote-debugging-port=${CDP}' -Force | Out-Null }`);
  // Le menu Démarrer s'ouvre tout seul sur une machine neuve. Fermé avant de lancer : une touche de plus ôterait à Maxxed le droit de passer devant.
  hand('touches', 'echap'); await wait(1000);
  // Machines d'essai en anglais. D'abord sans aucune donnée, comme chez qui l'installe : l'app doit suivre Windows. Puis la démo, déjà en français, qui doit le rester.
  const lang = (q) => q.js('document.documentElement.lang'), DATA = join(LOCALAPPDATA, 'Maxxed'), KEPT = `${DATA}-demo`, move = (a, b) => until(() => { renameSync(a, b); return true; }, 20_000, 500);
  check('démo mise de côté', await move(DATA, KEPT)); open();
  { const q = await until(() => page('/'), 60_000); check('première ouverture : la page est là', q);
    if (q) { await until(async () => /API rates|Maxxed reads your/.test(await text(q)), 40_000); await wait(1500); check('première ouverture : la langue de Windows', await lang(q) === 'en', await lang(q)); shot('premiere-ouverture');
      const said = await text(q); check('première ouverture : ni « Mac » ni ⌘', !/\bMac\b|macOS|⌘/.test(said), said.slice(0, 300).replaceAll('\n', ' / ')); q.close(); }
    await until(() => alive('node'), 8000); ps('Stop-Process -Name Maxxed -Force'); await until(() => !alive('node'), 10_000); await wait(2500);
    check('démo remise en place', await move(DATA, `${DATA}-neuf`) && await move(KEPT, DATA)); }
  open();
  check('la fenêtre s’ouvre', await until(main, 30_000)); await wait(300); shot('ouverture');
  let p = await until(() => page('/'), 40_000); check('la page est là', p);
  if (!p) {
    console.log('  port de débogage :', await fetch(`http://127.0.0.1:${CDP}/json`).then((r) => r.text(), (e) => `${e.message} ${e.cause?.code ?? ''}`));
    console.log('  navigateur :', ps("Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | Where-Object { $_.CommandLine -notlike '*--type=*' } | ForEach-Object { $_.CommandLine }"));
    console.log('  ports :', ps(`Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in ${CDP}, 4747, 4748 } | ForEach-Object { "$($_.LocalAddress):$($_.LocalPort) $($_.OwningProcess)" }`));
    throw new Error('pas de page à lire');
  }
  check('le widget est prêt', await until(() => page('/widget.html'), 20_000));
  await until(() => p.js("document.readyState === 'complete' && Boolean(document.body?.innerText.trim())"), 30_000);
  check('une base déjà là garde sa langue', await lang(p) === 'fr', await lang(p));
  const speak = (l) => p.js(`void fetch('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"language":"${l}"}' }).then(() => location.reload())`);
  await speak('en'); check('passage en anglais', await until(async () => await lang(p).catch(() => '') === 'en' && (await text(p)).includes('API rates'), 40_000)); await wait(1500); shot('en-anglais');
  check('l’anglais ne dit ni « Mac » ni ⌘', !/\bMac\b|macOS|⌘/.test(await text(p)), (await text(p)).slice(0, 160).replaceAll('\n', ' / '));
  await speak('fr'); check('puis en français', await until(async () => await lang(p).catch(() => '') === 'fr', 15_000)); await wait(1500);
  const ready = async () => until(async () => (await text(p)).includes('au tarif API'), 60_000);
  if (await p.js("document.body.innerText.includes('Passer') || document.body.innerText.includes('Commencer')")) { shot('accueil'); console.log('  accueil :', (await text(p)).slice(0, 200).replaceAll('\n', ' / ')); for (const l of ['Passer', 'Commencer', 'Voir mon tableau', 'Entrer']) if (await press(p, main, l, 500)) await wait(1500); }
  check('le tableau s’affiche', await ready());
  if (process.env.BOUCLE) { // Ctrl+Q après un changement de taille : a manqué une fois sur Windows 2022
    let ok = 0; const tours = 15;
    for (let i = 1; i <= tours; i++) {
      if (!main()) { open(); await until(main, 20_000); } const q = await until(() => page('/'), 20_000); await until(async () => (await text(q)).includes('au tarif API'), 20_000); clean(); await wait(i % 3 * 700);
      const c = main(); hand('clic', c.x + c.w - Math.round(24 * c.k), c.y + Math.round(16 * c.k)); await until(() => !main(), 4000); await wait(900); open(); await until(main, 6000); await wait(800);
      const b = main(); hand('place', b.id, 60, 40, Math.round(700 * b.k), Math.round(620 * b.k)); await wait(1500);
      const seen = `page active ${await q.js('document.hasFocus()').catch(() => '?')}, sur ${await q.js("(document.activeElement?.tagName ?? '') + ' ' + (document.querySelector('dialog[open]') ? 'fiche' : '')").catch(() => '?')}, devant ${windows(null).find((w) => w.front)?.title || 'rien'}`;
      await q.js("void addEventListener('keydown', (e) => { (globalThis.touches ??= []).push(e.key); }, true)");
      const t = Date.now(); hand('touches', 'ctrl', 'q'); const done = await until(() => !alive('Maxxed') && !alive('node'), 8000); if (done) ok++;
      console.log(`   tour ${i} : ${done ? `quittée en ${Date.now() - t} ms` : 'PAS QUITTÉE'} · ${seen} · touches reçues ${done ? '' : await q.js('String(globalThis.touches)').catch(() => '?')}`);
      if (!done) shot(`boucle-${i}`);
    }
    check(`Ctrl+Q, ${ok} sur ${tours}`, ok === tours); site.kill(); process.exit(bad.length ? 1 : 0);
  }
  const week = () => p.js("Boolean(document.querySelector('dialog[open] .hebdo'))"), sharing = () => p.js("Boolean(document.querySelector('dialog[open] .partage'))"), closed = () => p.js("!document.querySelector('dialog[open]')");
  clean(); await wait(800); if (!main().front) { hand('clic', main().x + 200, main().y + 12); await wait(800); }
  await press(p, main, 'Aperçu'); await wait(2500); shot('tableau');
  check('ni « Mac » ni ⌘ dans la page', !/\bMac\b|macOS|⌘/.test(await text(p)), (await text(p)).match(/.{20}(\bMac\b|macOS|⌘).{20}/)?.[0]);
  const amount = "document.querySelector('.reponse')?.innerText.match(/[\\d\\u202f\\u00a0 ]+\\$/)?.[0]"; check('chiffres de la démo', await p.js(amount), await p.js(amount));
  if (!main().front) { clean(); await wait(600); hand('clic', main().x + 200, main().y + 12); await wait(600); }
  check('fenêtre devant', main().front);
  check('rien ne déborde', await p.js('document.documentElement.scrollWidth <= innerWidth'), await p.js('`${document.documentElement.scrollWidth} / ${innerWidth}`'));

  console.log('— Clé du service');
  const origin = await p.js('location.origin'), code = (path, headers = {}) => fetch(origin + path, { headers, redirect: 'manual' }).then((x) => x.status);
  check('sans clé : refusé', await code('/api/status') === 403); check('mauvaise clé : refusée', await code('/api/status', { 'Maxxed-Cle': 'x' }) === 403 && await code('/?cle=x') === 403);
  check('la page, elle, lit', await p.js("fetch('/api/status').then((r) => r.status)") === 200); check('la clé n’est pas dans l’adresse', !(await p.js('location.href')).includes('cle='));

  console.log('— Réglages');
  hand('touches', 'ctrl', 'virgule'); check('Ctrl+, ouvre les réglages', await until(async () => (await text(p)).includes('Sur ce PC'), 6000)); await wait(600); shot('reglages');
  check('ni « Mac » ni ⌘ dans les réglages', !/\bMac\b|macOS|⌘/.test(await text(p)), (await text(p)).match(/.{20}(\bMac\b|macOS|⌘).{20}/)?.[0]);
  await press(p, main, 'Sombre'); await wait(1500); shot('sombre'); check('thème sombre', await p.js("document.documentElement.dataset.theme === 'sombre'"));
  await press(p, main, 'Comme Windows'); await wait(800); await press(p, main, 'Clair'); await wait(800);
  const start = () => ps("(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -ErrorAction SilentlyContinue).Maxxed");
  await press(p, main, 'Ouvrir Maxxed avec Windows'); check('ouverture avec Windows', await until(() => start().includes('--discret'), 4000), start()); await wait(500); shot('ouverture-avec-windows');
  await press(p, main, 'Ouvrir Maxxed avec Windows'); check('puis coupée', await until(() => !start(), 4000));

  console.log('— Partage');
  hand('touches', 'ctrl', '2'); await wait(800); await press(p, main, 'Aperçu'); await wait(800);
  await press(p, main, 'Partager'); check('la fenêtre de partage', await until(() => p.js("Boolean(document.querySelector('dialog[open]'))"), 8000)); await wait(2500); shot('partage');
  const labels = await p.js("[...document.querySelectorAll('dialog[open] button, dialog[open] label')].map((e) => e.textContent.trim()).join(' | ')"); console.log('  ', labels, '//', (await p.js("document.querySelector('dialog[open]').innerText")).match(/La vidéo demande.*|Ce PC .*/)?.[0] ?? 'vidéo possible');
  const exports = async (set, kinds) => { for (const [kind, ext, head] of kinds) {
    if (!await press(p, main, kind, 3000)) { check(`partage : ${kind}`, false, 'choix absent'); continue; }
    // Un clic peut se perdre quand une autre fenêtre vient de se fermer : le choix est vérifié, et refait.
    const taken = () => p.js(`document.querySelector('[name=partage-fichier]:checked')?.parentElement.textContent.trim() === ${JSON.stringify(kind)}`);
    for (let turn = 0; turn < 3 && !await until(taken, 1500); turn++) await press(p, main, kind, 3000);
    await wait(700);
    if (!await press(p, main, 'Enregistrer', 3000)) await press(p, main, 'Télécharger', 2000);
    const box = await until(() => windows().find((w) => w.cls === '#32770'), 120_000);
    if (!check(`${kind} : Windows demande où l'enregistrer`, box, box?.title)) { shot(`partage-${ext}-absent`); continue; }
    await wait(900); shot(`partage-${ext}`);
    const file = join(USERPROFILE, 'Downloads', `essai${set}.${ext}`); rmSync(file, { force: true });
    // Une machine lente perd parfois une touche : tant que la boîte est là, le nom est retapé.
    let done = false;
    for (let turn = 0; turn < 3 && !done; turn++) {
      if (turn && !windows().some((w) => w.cls === '#32770')) break;
      hand('touches', 'ctrl', 'a'); hand('texte', file); await wait(300 + turn * 700); hand('touches', 'entree');
      done = await until(() => existsSync(file) && statSync(file).size > 1000 && statSync(file).size, 12_000);
    } const bytes = done ? readFileSync(file).subarray(0, 12) : null;
    check(`${kind} : fichier enregistré`, done && (ext === 'mp4' ? bytes.toString('latin1', 4, 8) === 'ftyp' : bytes.toString('hex').startsWith(head)), done && `${Math.round(done / 1024)} ko`); if (done) copyFileSync(file, join(proofs, `carte${set && `-${set}`}.${ext}`));
    await wait(700);
  } };
  const PNG = ['Image', 'png', '89504e47'], GIF = ['GIF', 'gif', '47494638'], MP4 = ['Vidéo', 'mp4', ''];
  await exports('', [PNG, GIF, MP4]);
  const design = () => p.js("document.querySelector('[name=partage-dessin]:checked')?.parentElement.textContent.trim() ?? ''");
  for (let turn = 0; turn < 3 && !await until(async () => (await p.js("[...document.querySelectorAll('dialog[open] label')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()).join('|')")).includes('Arcades'), 1500); turn++) await press(p, main, 'Promethee', 3000);
  for (const c of ['Arcades', 'Balance', 'Constellation', 'Aqueduc']) {
    for (let turn = 0; turn < 3 && !await until(async () => (await design()).includes(c), 1500); turn++) await press(p, main, c, 3000);
    await wait(5000); check(`carte ${c}`, (await design()).includes(c), await design()); shot(`carte-${c}`);
    check(`carte ${c} : dessinée`, await p.js("(() => { const c = [...document.querySelectorAll('dialog[open] canvas')].sort((a, b) => b.width - a.width)[0], k = document.createElement('canvas'); k.width = k.height = 64; const g = k.getContext('2d'); g.drawImage(c, 0, 0, 64, 64); return new Set(g.getImageData(0, 0, 64, 64).data).size > 24; })()"));
  }
  check('partage : ni « Mac » ni ⌘', !/\bMac\b|⌘/.test(await p.js("document.querySelector('dialog[open]').innerText + ' ' + [...document.querySelectorAll('dialog[open] textarea')].map((e) => e.value).join(' ')")));
  // « Où je poste » : l'aperçu montre ce que Promethee ajoute, et l'image change ; « Partout » remet tout comme avant.
  const lieu = async (label) => { // la même étiquette existe dans les thèmes : celle-ci est cherchée dans son groupe
    const pt = await p.js(`(() => { const e = [...document.querySelectorAll('[name=partage-lieu]')].find((i) => i.parentElement.textContent.trim() === '${label}')?.parentElement; if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    if (!pt) return false; await wait(400); const w = main(); hand('clic', Math.round(w.cx + pt[0] * w.k), Math.round(w.cy + pt[1] * w.k)); await wait(2500); return true;
  };
  const over = () => p.js("(() => { const e = document.querySelector('.habillage'); return !!e && !e.hidden && e.getBoundingClientRect().width > 100; })()");
  check('où je poste : « Partout » au départ', !await over());
  check('où je poste : Promethee', await lieu('Promethee') && await over()); shot('lieu-promethee');
  await exports('promethee', [PNG, GIF, MP4]);
  check('où je poste : retour à Partout', await lieu('Partout') && !await over()); shot('lieu-partout');
  hand('touches', 'echap'); await wait(800);

  console.log('— Widget');
  hand('touches', 'ctrl', 'alt', 't'); check('Ctrl+Alt+T ouvre le widget', await until(widget, 5000)); await wait(1800); shot('widget');
  let w = widget(); const v = await page('/widget.html'); if (!w) { hand('touches', 'ctrl', 'alt', 't'); await until(widget, 5000); await wait(1200); w = widget(); }
  check('le widget est à sa taille', w && Math.abs(w.h / w.k - await v.js("document.getElementById('widget').getBoundingClientRect().height")) < 3, `${w?.w}×${w?.h}`);
  check('widget : ni « Mac » ni ⌘', !/\bMac\b|⌘/.test(await text(v)), (await text(v)).replaceAll('\n', ' / ').slice(0, 220));
  hand('touches', 'echap'); check('Échap le ferme', await until(() => !widget(), 3000));
  hand('touches', 'ctrl', 'alt', 't'); await until(widget, 5000); await wait(500); const m = main(); hand('clic', m.x + 200, m.y + 14); check('un clic ailleurs le ferme', await until(() => !widget(), 3000));
  const icon = () => hand('cherche', "^(Maxxed )?(Aujourd'hui : |Maxxed$)", 'Shell_TrayWnd|TopLevelWindowForOverflowXamlIsland|NotifyIconOverflowWindow').split('\n').find((l) => /Aujourd|Maxxed/.test(l) && !/fenêtre|window/.test(l))?.split('\t');
  let at = icon(), chevron;
  if (!at || at[6]?.startsWith('True')) { const more = hand('cherche', 'Show Hidden Icons|Hidden Icons|icônes cachées|Notification Chevron', 'Shell_TrayWnd').split('\n')[0]?.split('\t'); if (more?.[2]) { chevron = [+more[2] + more[4] / 2, +more[3] + more[5] / 2]; hand('clic', ...chevron); await wait(1200); shot('icones-cachees'); at = icon(); } }
  if (!at) console.log(hand('cherche', '.', 'Shell_TrayWnd|TopLevelWindowForOverflowXamlIsland|NotifyIconOverflowWindow'));
  if (check('l’icône est près de l’horloge', at, at?.[0])) {
    const [x, y] = [+at[2] + at[4] / 2, +at[3] + at[5] / 2];
    hand('clic', x, y); check('un clic dessus ouvre le widget', await until(widget, 5000)); await wait(900); shot('widget-icone');
    hand('touches', 'echap'); await wait(400);
    let menus = 0;
    for (let i = 0; i < 4; i++) { // la palette des icônes cachées se referme parfois : elle est rouverte
      const again = icon(); if (!again) { if (chevron) { hand('clic', ...chevron); await wait(1200); } continue; }
      hand('droit', +again[2] + again[4] / 2, +again[3] + again[5] / 2); await wait(900); shot(`menu-icone-${i + 1}`); if (hand('cherche', 'Quitter Maxxed').includes('Quitter')) menus++; hand('touches', 'echap'); await wait(700);
    }
    check('le clic droit ouvre le menu', menus >= 2, `${menus} fois sur 4`); hand('touches', 'echap'); await wait(400);
  }
  if (!widget()) hand('touches', 'ctrl', 'alt', 't'); await until(widget, 5000); await wait(900);
  await press(v, widget, 'Partager ma journée'); check('partager ma journée', await until(() => p.js("Boolean(document.querySelector('dialog[open]'))"), 6000) && !widget()); await wait(1500); shot('partager-ma-journee'); hand('touches', 'echap'); await wait(800);

  console.log('— Alerte de quota');
  {
  console.log('  ', execFileSync(process.execPath, [join(import.meta.dirname, 'quota-haut.mjs'), USERPROFILE], { encoding: 'utf8' }).trim());
  await p.js("fetch('/api/rescan', { method: 'POST' }).then(() => 0)");
  const waiting = async () => (await p.js("fetch('/api/alertes').then((r) => r.json())"));
  const alert = await until(async () => (await waiting())[0], 40_000); check('alerte : le service la donne', alert, alert && `${alert.title} · ${alert.text}`);
  // La bulle ne reste que quelques secondes : une rafale de captures, et le centre de notifications de Windows pour preuve.
  const kept = () => { try { return ['wpndatabase.db', 'wpndatabase.db-wal'].map((f) => join(LOCALAPPDATA, 'Microsoft/Windows/Notifications', f)).some((f) => existsSync(f) && readFileSync(f).toString('latin1').includes('de ta semaine')); } catch (e) { console.log('  ', e.message); return false; } };
  let there = '', done = 0;
  for (const end = Date.now() + 80_000; Date.now() < end && done < 6;) { shot('alerte'); there ||= hand('cherche', '83.{1,3}de ta semaine').split('\n').find((l) => /83.{1,3}de ta semaine/.test(l)) ?? ''; if (!(await waiting()).length) done++; await wait(300); }
  console.log('   vue à l’écran par son texte :', there || 'non'); check('alerte : Windows l’a reçue', await until(kept, 10_000)); check('alerte : dite une seule fois', !(await waiting()).length); await wait(1000);
  }

  console.log('— Fermer, rouvrir');
  const c = main(); hand('clic', c.x + c.w - Math.round(24 * c.k), c.y + Math.round(16 * c.k)); check('la croix cache la fenêtre', await until(() => !main(), 4000)); await wait(900); shot('fermee'); check('l’app reste là', alive('Maxxed') && alive('node'));
  open(); check('la rouvrir montre la même', await until(main, 6000) && windows().filter((x) => x.title === 'Maxxed').length === 1);
  await wait(800); const before = main(); hand('place', before.id, 60, 40, Math.round(700 * before.k), Math.round(620 * before.k)); await wait(1500); shot('petite'); check('petite fenêtre : rien ne déborde', await p.js('document.documentElement.scrollWidth <= innerWidth'), await p.js('`${document.documentElement.scrollWidth} / ${innerWidth}`'));
  hand('touches', 'ctrl', 'q'); const gone = () => !alive('Maxxed') && !alive('node'); if (!await until(gone, 8000) && main()) { open(); await wait(1500); hand('touches', 'ctrl', 'q'); } check('Ctrl+Q quitte, le moteur aussi', await until(gone, 8000));
  open(); await until(main, 20_000); const kept = main(); check('elle se rouvre à sa place', kept && Math.abs(kept.w - Math.round(700 * before.k)) < 4, `${kept?.x},${kept?.y} ${kept?.w}×${kept?.h}`);
  await until(() => alive('node'), 8000); ps("Stop-Process -Name Maxxed -Force"); check('app tuée net : le moteur s’arrête aussi', await until(() => !alive('node'), 8000));
  open('--discret'); await until(() => alive('node'), 15_000); await wait(3000); check('ouverte avec Windows : pas de fenêtre', alive('Maxxed') && !main());
  hand('touches', 'ctrl', 'alt', 't'); check('mais le widget répond', await until(widget, 8000)); await wait(900); const v2 = await until(() => page('/widget.html')); await press(v2, widget, 'Ouvrir'); check('et la fenêtre s’ouvre de là', await until(main, 8000));

  console.log('— Mise à jour en un clic');
  await offer(V1); p = await until(() => page('/'), 20_000); await ready(); await wait(1500);
  const look = async (v = V1) => { hand('touches', 'ctrl', 'virgule'); await wait(1200); for (let turn = 1; turn <= 3; turn++) { await press(p, main, 'Mises à jour'); if (await until(() => p.js("/^Mises à jour/.test(document.querySelector('#rubriques [aria-selected=true]')?.textContent.trim() ?? '')"), 1500)) break; console.log(`   rubrique des mises à jour : clic ${turn} sans effet`); await wait(800); } await wait(500); await press(p, main, 'Vérifier les mises à jour'); return until(async () => (await text(p)).includes(`Installer la ${v}`), 12_000); };
  check('nouvelle version vue', await look()); await wait(500); shot('maj-trouvee');
  { // sans rien changer : l'adresse d'essai héritée est ignorée, et la version en ligne, plus ancienne, est refusée
    const was = main().pid; await press(p, main, `Installer la ${V1}`);
    check('ancienne version en ligne : la raison est affichée', await until(async () => /plus ancienne que la tienne/.test(await text(p)), 60_000), (await text(p)).match(/.*plus ancienne.*|La mise à jour n.*/)?.[0]);
    check('ancienne version en ligne : l’app est restée ouverte, inchangée', main()?.pid === was && version() === V0, version()); shot('maj-ancienne'); await wait(500);
  }
  aim(); check('nouvelle version encore vue', await look());
  const held = openSync(join(DEST, 'app', 'package.json'), 'r'); // un programme tient un fichier du dossier : Windows refuse de le renommer
  let pid = main().pid; await press(p, main, `Installer la ${V1}`); await wait(700); shot('maj-refusee-1');
  check('refus : l’app se rouvre', await until(() => { const x = main(); return x && x.pid !== pid; }, 60_000)); check('refus : même version', version() === V0, version());
  p = await until(() => page('/'), 30_000); check('refus : la raison est affichée', await until(async () => /Windows refuse/.test(await text(p)), 20_000), (await text(p)).match(/La mise à jour n.*|Windows refuse.*/)?.[0]); await wait(500); shot('maj-refusee-2');
  closeSync(held); await ready(); await wait(1000);
  pid = main().pid; if (!await press(p, main, 'Réessayer', 4000)) { await look(); await press(p, main, `Installer la ${V1}`); }
  let seen = ''; for (let i = 0; i < 20; i++) { try { seen = (await p.js("document.querySelector('.pose')?.innerText ?? ''")) || seen; if (seen && i > 1) break; } catch { break; } await wait(150); } shot('maj-pose');
  check('progression à l’écran', seen.includes('Installation de Maxxed'), seen.replaceAll('\n', ' / '));
  check('mise à jour : l’app s’est fermée puis rouverte', await until(() => { const x = main(); return x && x.pid !== pid; }, 90_000)); check('mise à jour : la bonne version', version() === V1, version());
  p = await until(() => page('/'), 30_000); check('mise à jour : annoncée', await until(async () => (await text(p)).includes(`Maxxed ${V1} est installé`), 20_000)); await wait(1200); shot('maj-faite');
  check('aucun reste à côté de l’app', await until(() => !readdirSync(join(LOCALAPPDATA, 'Programs')).some((x) => x.startsWith('.Maxxed')), 8000), readdirSync(join(LOCALAPPDATA, 'Programs')).join(' '));

  console.log('— Désinstallation');
  const bye = ps("(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Maxxed').UninstallString");
  try { console.log('  ', execFileSync('cmd.exe', ['/c', bye], { encoding: 'utf8', windowsVerbatimArguments: true }).trim()); } catch (e) { console.log('  ', e.stdout, e.stderr); }
  check('désinstallée', !existsSync(EXE) && !existsSync(link)); check('les données restent', existsSync(join(LOCALAPPDATA, 'Maxxed', 'data.db')));

  console.log(`— De version en version : ${[...CHAIN, V0].join(', ')}`);
  await offer(CHAIN[0]); console.log('  ', install().trim().split('\n').at(-1)); check(`${CHAIN[0]} installée`, version() === CHAIN[0], version());
  open(); await until(main, 30_000); p = await until(() => page('/'), 40_000); await ready();
  for (const next of [...CHAIN.slice(1), V0]) {
    await wait(1500); await offer(next); if (!main()?.front) { hand('clic', main().x + 200, main().y + 12); await wait(800); }
    check(`${next} proposée`, await look(next)); if (version().startsWith('1.21.')) aim(); const was = main().pid; await press(p, main, `Installer la ${next}`);
    check(`${next} : fermée puis rouverte`, await until(() => { const x = main(); return x && x.pid !== was; }, 90_000)); check(`${next} : la bonne version`, version() === next, version());
    p = await until(() => page('/'), 40_000); check(`${next} : les chiffres sont là`, await ready() && /\d/.test(await p.js(amount) ?? ''), await p.js(amount)); check(`${next} : sans clé, refusé`, await fetch(`${await p.js('location.origin')}/api/status`).then((x) => x.status) === 403);
    await wait(1200); shot(`chaine-${next}`);
    hand('touches', 'ctrl', 'alt', 't'); check(`${next} : le widget s’ouvre avec ses chiffres`, await until(widget, 6000) && await until(async () => /\d.*\$/.test(await text(await page('/widget.html'))), 8000)); await wait(900); shot(`chaine-${next}-widget`); hand('touches', 'echap'); await wait(700);
  }
  hand('touches', 'ctrl', 'q'); check('Ctrl+Q quitte', await until(() => !alive('Maxxed') && !alive('node'), 10_000));
  check('aucune erreur dans les pages', !errors.length, errors.slice(0, 5).join(' | '));
} catch (e) { console.log('ARRÊT', e.stack); bad.push('arrêt en route'); shot('arret'); }
site.kill();
console.log(`${good} bons, ${bad.length} mauvais ${JSON.stringify(bad)}`);
writeFileSync(join(proofs, 'fenetres.txt'), hand('fenetres'));
process.exit(bad.length ? 1 : 0);
