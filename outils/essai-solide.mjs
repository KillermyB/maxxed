// Windows plus solide : échelles, plusieurs écrans, veille, dossiers accentués, winget. Une partie par lancement, données inventées.
//   node outils/essai-solide.mjs echelle|ecrans|veille|accents|winget <versions servies> <preuves>
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, VERSIONS, app, check, debugPort, displays, env, finish, hand, inside, install, main, offer, page, part, proofs, ps, says, score, screen, shot, text, until, wait, widget, windows } from './essai-outils.mjs';

const { LOCALAPPDATA, APPDATA, USERPROFILE } = process.env;
const DEST = join(LOCALAPPDATA, 'Programs', 'Maxxed'), EXE = join(DEST, 'Maxxed.exe'), LINK = join(APPDATA, 'Microsoft/Windows/Start Menu/Programs/Maxxed.lnk');
const [V0, V1] = VERSIONS;
const fiche = (name) => ps(`(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Maxxed' -ErrorAction SilentlyContinue).${name}`);
const ready = (p) => until(async () => /au tarif API|at API rates/.test(await text(p)), 60_000);
const settled = () => wait(3000); // Windows et la page suivent un changement d'écran
/** Le bilan de la semaine s'ouvre seul le lundi, par-dessus les boutons : il est marqué comme vu. */
const quiet = (p) => p.js(`fetch('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"semaineVue":"${new Date().toLocaleDateString('sv')}"}' }).then((r) => r.status)`);
const noWsl = () => ps("Stop-Process -Name wsl, wslhost, wslsettings -Force -ErrorAction SilentlyContinue; exit 0"); // la machine ARM ouvre d'elle-même une console par-dessus tout
/** Ouvre l'app et rend sa page, tableau affiché. */
async function start(it, ...a) { it.open(...a); const w = await until(main, 40_000); const p = await until(() => page('/'), 40_000); if (p) { await ready(p); await until(async () => await quiet(p) === 200, 5000); } await wait(800); return { w: main() ?? w, p }; }
const front = async () => { if (!main()?.front) { const w = main(); hand('clic', w.x + Math.round(200 * w.k), w.y + Math.round(12 * w.k)); await wait(500); } };
const hide = async () => { const w = main(); hand('clic', w.x + w.w - Math.round(24 * w.k), w.y + Math.round(16 * w.k)); return until(() => !main(), 5000); };
const show = async () => { app(EXE).open(); return until(main, 8000); };

/** Tout ce qui doit être vrai à une échelle donnée. */
async function look(p, name, d, small = false) {
  const w = main();
  check(`${name} : la fenêtre est à l'échelle de l'écran`, w && Math.round(w.k * 100) === d.scale, says(w));
  check(`${name} : elle tient dans l'écran`, w && inside(w, d), `${says(w)} dans ${d.ax},${d.ay} ${d.aw}×${d.ah}`);
  const m = await p.js('({ k: devicePixelRatio, w: innerWidth, h: innerHeight, over: document.documentElement.scrollWidth - innerWidth })');
  check(`${name} : la page est nette et remplit la fenêtre`, Math.abs(m.k * 100 - d.scale) < 1 && Math.abs(m.w * m.k - w.cw) <= 2 && Math.abs(m.h * m.k - w.ch) <= 2, `${m.w}×${m.h} à ${m.k}, fenêtre ${w.cw}×${w.ch}`);
  check(`${name} : rien ne déborde`, m.over <= 0, String(m.over));
  shot(`${name}-fenetre`.replaceAll(/[ ,:%]+/g, '-'));
  if (small) return; noWsl();
  await front(); await p.js("void setTimeout(() => confirm('Supprimer cet abonnement de ta liste ? Son prix ne comptera plus dans le multiple.'), 50)");
  const ask = await until(() => { const m0 = main(); return windows().find((x) => x.title === 'Maxxed' && x.id !== m0.id && x.cls.startsWith('WindowsForms')); }, 5000);
  await wait(500); shot(`${name}-question`.replaceAll(/[ ,:%]+/g, '-'));
  check(`${name} : une question tient dans l'écran`, ask && inside(ask, d) && ask.w > 300 * w.k && ask.w < 560 * w.k, says(ask));
  hand('touches', 'echap'); await wait(500);
}
async function small(name) {
  noWsl(); let ok; for (let i = 0; i < 2 && !ok; i++) { if (i) { shot(`${name}-widget-absent`.replaceAll(/[ ,:%]+/g, '-')); console.log('   deuxième appui'); } hand('touches', 'ctrl', 'alt', 't'); ok = await until(widget, 5000); } await wait(1500);
  const w = widget(), v = await page('/widget.html'), d = displays().find((x) => x.x === 0 && x.y === 0);
  const m = v && await v.js("({ k: devicePixelRatio, w: innerWidth, h: document.getElementById('widget').getBoundingClientRect().height })");
  shot(`${name}-widget`.replaceAll(/[ ,:%]+/g, '-'));
  check(`${name} : le widget est entier, net et dans l'écran`, ok && w && inside(w, d) && Math.abs(m.w - 320) <= 1 && Math.abs(m.k * 100 - d.scale) < 1 && (Math.abs(w.h / w.k - m.h) < 4 || w.h >= d.ah - 40 * w.k), `${says(w)}, page ${JSON.stringify(m)}`);
  hand('touches', 'echap'); await until(() => !widget(), 3000);
}

/** Le menu du clic droit près de l'horloge, à l'échelle lui aussi. */
async function tray(name) {
  const bars = 'Shell_TrayWnd|TopLevelWindowForOverflowXamlIsland|NotifyIconOverflowWindow', icon = () => hand('cherche', "^(Maxxed )?(Aujourd'hui : |Maxxed$)", bars).split('\n').find((l) => /Aujourd|Maxxed/.test(l) && !/fenêtre|window/.test(l))?.split('\t');
  let row; const k = displays().find((d) => d.x === 0 && d.y === 0).scale / 100;
  for (let i = 0; i < 4 && !row; i++) {
    let at = icon(); if (!at || at[6]?.startsWith('True')) { const more = hand('cherche', 'Show Hidden Icons|Hidden Icons|icônes cachées|Notification Chevron', 'Shell_TrayWnd').split('\n')[0]?.split('\t'); if (more?.[2]) { hand('clic', +more[2] + more[4] / 2, +more[3] + more[5] / 2); await wait(1200); at = icon(); } }
    if (!at) continue; hand('droit', +at[2] + at[4] / 2, +at[3] + at[5] / 2); await wait(900); row = hand('cherche', 'Quitter Maxxed').split('\n').find((l) => l.includes('Quitter'))?.split('\t'); if (row) shot(`${name}-menu`.replaceAll(/[ ,:%]+/g, '-')); hand('touches', 'echap'); await wait(600); hand('touches', 'echap'); await wait(300);
  }
  check(`${name} : le menu de l'icône est à l'échelle`, row && row[5] >= 19 * k && row[5] < 30 * k, row?.slice(2, 6).join(' '));
}

const PARTS = {
  async echelle() {
    install(); debugPort(); const it = app(EXE), size = (w, h, s) => { screen('echelle', 1, 100); screen('taille', 1, w, h); return screen('echelle', 1, s); };
    size(1920, 1080, 100); await settled();
    const { p } = await start(it); await look(p, '100 %', displays()[0]); await small('100 %');
    console.log('— Échelle changée, app ouverte');
    for (const s of [125, 150, 175, 100]) { screen('echelle', 1, s); await settled(); await look(p, `passage à ${s} %`, displays()[0], s === 100); await small(`passage à ${s} %`); if (s !== 125) await tray(`passage à ${s} %`); }
    console.log('— Petit portable, 1366 × 768 à 125 %');
    size(1366, 768, 125); await settled(); await look(p, 'petit portable', displays()[0]); await small('petit portable');
    console.log('— Rouverte à une autre échelle');
    for (const [from, to] of [[100, 150], [175, 100]]) {
      size(1920, 1080, from); await settled(); const k = from / 100; hand('place', main().id, Math.round(60 * k), Math.round(30 * k), Math.round(900 * k), Math.round(560 * k) < 600 * k ? Math.round(600 * k) : Math.round(560 * k)); await wait(800);
      const before = main(); await it.quit(); screen('echelle', 1, to); await settled();
      const again = await start(it); await look(again.p, `fermée à ${from} %, rouverte à ${to} %`, displays()[0], true);
      check(`fermée à ${from} %, rouverte à ${to} % : même taille à l'œil`, Math.abs(again.w.w / again.w.k - before.w / before.k) < 20, `${says(before)} puis ${says(again.w)}`);
    }
    console.log('— Cachée pendant le changement');
    size(1920, 1080, 100); await settled(); const w = main(); hand('place', w.id, 500, 60, 1300, 900); await wait(600);
    check('cachée', await hide()); size(1366, 768, 125); await settled(); check('remontrée', await show()); await settled();
    await look(await page('/'), 'remontrée', displays()[0], true);
    await it.quit();
  },

  async ecrans() {
    install(); debugPort(); const it = app(EXE);
    screen('taille', 1, 1920, 1080); await wait(1500);
    const plug = () => ps(`Start-Process cmd '/c "${join(proofs, '..', 'ecran-en-plus.cmd')}"' -WindowStyle Hidden`), unplug = () => ps('Stop-Process -Name IddSampleApp -Force -ErrorAction SilentlyContinue');
    const arrange = async (scale, x = 1920) => { const d = displays().filter((o) => o.name !== '\\\\.\\DISPLAY1')[0]; if (!d) return null; screen('taille', d.name, 1920, 1080); screen('place', d.name, x, 0); screen('echelle', d.name, scale); await settled(); return displays().find((o) => o.name === d.name); };
    plug(); check('un deuxième écran est là', await until(() => displays().length > 1, 40_000), JSON.stringify(displays()));
    let two = await arrange(150); const { p } = await start(it); console.log(JSON.stringify(displays()));
    console.log('— D’un écran à 100 % à un écran à 150 %, à la souris');
    let w = main(); hand('place', w.id, 200, 60, 1000, 700); await wait(800); await front(); w = main();
    screen('tire', w.x + 300, w.y + 14, w.x + 300 + 1920, w.y + 60); await settled(); await look(p, 'glissée à droite', two); await small('fenêtre sur le deuxième écran');
    w = main(); screen('tire', w.x + 300, w.y + 20, w.x + 300 - 1800, w.y + 40); await settled(); await look(p, 'ramenée à gauche', displays().find((d) => d.x === 0));
    console.log('— Rouverte sur le deuxième écran');
    hand('place', main().id, two.ax + 200, 90, 1200, 940); await settled(); const before = main(); await it.quit(); let again = await start(it);
    check('elle revient au même endroit', again.w.x === before.x && again.w.y === before.y && again.w.w === before.w && again.w.h === before.h, `${says(before)} puis ${says(again.w)}`); await look(again.p, 'rouverte à droite', two, true);
    console.log('— Écran débranché');
    const visible = main(); unplug(); check('écran débranché', await until(() => displays().length === 1, 20_000)); await settled(); await look(await page('/'), 'débranché, fenêtre ouverte', displays()[0], true); console.log('  ', says(visible));
    plug(); await until(() => displays().length > 1, 40_000); two = await arrange(150); hand('place', main().id, two.ax + 200, 90, 1200, 940); await settled(); console.log('   sur le deuxième :', says(main()));
    await hide(); unplug(); await until(() => displays().length === 1, 20_000); await settled(); await show(); await settled(); await look(await page('/'), 'débranché, fenêtre cachée', displays()[0], true);
    plug(); await until(() => displays().length > 1, 40_000); two = await arrange(150); hand('place', main().id, two.ax + 200, 90, 1200, 940); await settled(); await it.quit(); unplug(); await until(() => displays().length === 1, 20_000); await settled();
    again = await start(it); await look(again.p, 'débranché, app fermée', displays()[0], true); await it.quit();
    console.log('— Deuxième écran à gauche, moins agrandi que le principal');
    plug(); await until(() => displays().length > 1, 40_000); two = await arrange(100, -1920); screen('echelle', 1, 125); await settled(); again = await start(it);
    hand('place', main().id, -1500, 100, 560, 640); await settled(); const tiny = main(); await look(again.p, 'écran de gauche', displays().find((d) => d.x < 0)); await small('principal à 125 %'); await it.quit();
    again = await start(it); check('la petite fenêtre garde sa taille', Math.abs(again.w.w - tiny.w) < 3 && Math.abs(again.w.h - tiny.h) < 3 && again.w.x === tiny.x, `${says(tiny)} puis ${says(again.w)}`); shot('petite-rouverte');
    await it.quit();
  },

  async veille() {
    install(); debugPort(); const it = app(EXE); let { p } = await start(it);
    const api = async (path) => (await fetch(new URL(path, p.url))).json(), engine = () => ps('(Get-Process node | Where-Object Path -like "*Maxxed*").Id'), all = () => ps("(Get-Process Maxxed, msedgewebview2 -ErrorAction SilentlyContinue).Id -join ' '").split(' ').concat(engine());
    const day = () => new Date().toLocaleDateString('sv');
    async function nap(name, { asleep = 25_000, jump = 0, hidden = false } = {}) {
      console.log(`— ${name}`); if (hidden) await hide();
      const before = { engine: engine(), scan: (await api('/api/status')).lastScan }, ids = all();
      screen('energie', 4); await wait(300); screen('gel', ...ids); await wait(asleep); if (jump) ps(`Set-Date (Get-Date).AddHours(${jump}) | Out-Null`);
      const t = performance.now(); screen('degel', ...ids); screen('energie', 18); screen('energie', 7);
      const back = await until(async () => (await api('/api/status?vue=1')).lastScan > before.scan, 30_000); check(`${name} : la lecture reprend`, back, `${Math.round((performance.now() - t) / 100) / 10} s`);
      check(`${name} : même moteur, même app`, engine() === before.engine && it.running());
      if (hidden) await show(); await wait(1500);
      const s0 = performance.now(); p.close(); p = await until(async () => { const q = await page('/'); return q && typeof await text(q) === 'string' ? q : null; }, 60_000); shot(name.replaceAll(/[ ,:%’]+/g, '-')); console.log('   page relue en', Math.round(performance.now() - s0), 'ms'); if (!p) throw new Error('page muette');
      const said = await text(p); check(`${name} : la page répond`, !/injoignable|unreachable/.test(said) && await p.js("document.readyState === 'complete'"), said.match(/À jour[^\n]*|Service inj[^\n]*/)?.[0]);
      const tip = await until(() => { const l = hand('cherche', "^(Maxxed )?Aujourd'hui : ", 'Shell_TrayWnd|NotifyIconOverflowWindow|TopLevelWindowForOverflowXamlIsland'); return l || null; }, 4000);
      console.log('   infobulle :', tip?.split('\t')[0] ?? 'icône rangée'); await small(name); return tip;
    }
    await nap('courte veille'); await nap('veille, fenêtre cachée', { hidden: true });
    const was = day(); ps("Set-Service w32time -StartupType Disabled -ErrorAction SilentlyContinue; Stop-Service w32time, vmictimesync -Force -ErrorAction SilentlyContinue");
    const back = Math.max(1, 25 - Number(ps("(Get-Date).ToString('HH')")));
    try {
      const tip = await nap('veille d’une nuit', { jump: back }); check('la date a changé pendant la veille', ps("(Get-Date).ToString('yyyy-MM-dd')") !== was);
      const v = await page('/widget.html'); hand('touches', 'ctrl', 'alt', 't'); await until(widget, 5000); await wait(2500); const said = await text(v); check('le widget compte la nouvelle journée', /\n0\s\$/.test(said.slice(0, 60)), said.slice(0, 120).replaceAll('\n', ' / ')); hand('touches', 'echap');
      check('la page aussi', (await p.js("document.querySelector('.reponse')?.innerText"))?.includes(ps("(Get-Date).Day")), (await p.js("document.querySelector('.reponse')?.innerText"))?.slice(0, 160).replaceAll('\n', ' / '));
    } finally { ps(`Set-Date (Get-Date).AddHours(-${back}) | Out-Null; Start-Service vmictimesync -ErrorAction SilentlyContinue`); }
    console.log('— Explorateur relancé'); ps('Stop-Process -Name explorer -Force'); await wait(6000); ps("if (-not (Get-Process explorer -ErrorAction SilentlyContinue)) { Start-Process explorer }"); await wait(4000);
    check('l’app est toujours là', it.running()); await small('après l’Explorateur');
    await it.quit();
  },

  async accents() {
    debugPort(); const kept = { ...process.env };
    for (const [i, name] of ['Éloïse d\'Été (PC)', 'Łukasz 李雷'].entries()) {
      console.log(`— ${name}`); const home = `C:\\Essai é\\${name}`, local = join(home, 'AppData/Local').replaceAll('/', '\\'), dest = `${local}\\Programs\\Maxxed`, exe = `${dest}\\Maxxed.exe`, temp = `${local}\\Temp`;
      for (const d of [temp, `${home}\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs`, `${home}\\Downloads`]) mkdirSync(d, { recursive: true });
      cpSync(join(proofs, '..', 'demo', 'maison'), home, { recursive: true });
      const cwd = `${home}\\Projets\\Été à Genève`, log = join(home, '.claude/projects', cwd.replaceAll(/[^A-Za-z0-9]/g, '-')); mkdirSync(log, { recursive: true }); mkdirSync(join(cwd, '.git'), { recursive: true }); // un dépôt : sans lui, le projet est « Projets », premier dossier de la maison
      const at = new Date(Date.now() - 6e5).toISOString();
      writeFileSync(join(log, 'a1b2c3d4-0000-4000-8000-000000000001.jsonl'), `${JSON.stringify({ type: 'user', uuid: 'u1', sessionId: 's1', timestamp: at, cwd, message: { role: 'user', content: 'Prépare l’été' } })}\n${JSON.stringify({ type: 'assistant', uuid: 'u2', parentUuid: 'u1', sessionId: 's1', requestId: 'r1', timestamp: at, cwd, message: { id: 'm1', role: 'assistant', model: 'claude-sonnet-4-5-20250929', usage: { input_tokens: 1000, output_tokens: 2000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, content: [{ type: 'text', text: 'Oui' }] } })}\n`);
      const short = ps(`(New-Object -ComObject Scripting.FileSystemObject).GetFolder('${temp.replaceAll("'", "''")}').ShortPath`); console.log('   dossier temporaire :', short);
      const mine = { USERPROFILE: home, LOCALAPPDATA: local, APPDATA: `${home}\\AppData\\Roaming`, TEMP: short, TMP: short, HOMEPATH: home.slice(2) }; Object.assign(process.env, mine); Object.assign(env, mine);
      const here = app(exe), said = install(); check(`${name} : installée`, existsSync(exe) && !/s'est arrêtée|stopped/.test(said), said.trim().split('\n').filter((l) => !/^\d+ %/.test(l.trim())).slice(-3).join(' / '));
      const link = ps(`$l = Join-Path ([Environment]::GetFolderPath('Programs')) 'Maxxed.lnk'; if (Test-Path -LiteralPath $l) { "$l > " + (New-Object -ComObject Shell.Application).Namespace((Split-Path $l)).ParseName('Maxxed.lnk').GetLink.Path }`); check(`${name} : le raccourci mène à l'app`, link.endsWith(exe), link);
      check(`${name} : fiche dans Paramètres`, fiche('InstallLocation') === dest, fiche('InstallLocation'));
      await offer(V0); here.open(); const p = await until(() => page('/'), 40_000); check(`${name} : la page est là`, p && await until(async () => (await text(p)).length > 200, 30_000)); if (!p) { shot('sans-page'); console.log(ps('Get-Process Maxxed, node -ErrorAction SilentlyContinue | Format-Table Name, Path | Out-String')); continue; }
      const url = new URL(p.url), api = async (path) => (await fetch(new URL(path, url))).json(); const read = async () => (await api('/api/overview')).byProject.map((x) => x.label), projects = await until(async () => { const l = await read(); return l.includes('Été à Genève') && l; }, 40_000, 1000) || await read(); check(`${name} : journaux lus, projet accentué compris`, projects.includes('Été à Genève'), projects.slice(0, 8).join(', '));
      check(`${name} : données au bon endroit`, existsSync(`${local}\\Maxxed\\data.db`) && existsSync(`${local}\\Maxxed\\WebView2`), readdirSync(`${local}\\Maxxed`).join(' ')); shot(`accents-${i}`);
      await offer(V1); const pid = main()?.pid; await p.js("window.webkit.messageHandlers.mac.postMessage({ action: 'installer', encore: false }).then(() => 1)"); check(`${name} : mise à jour depuis l'app`, await until(() => { const x = main(); return x && x.pid !== pid; }, 90_000) && ps(`(Get-Item -LiteralPath '${exe.replaceAll("'", "''")}').VersionInfo.FileVersion`).startsWith(V1), main() ? 'rouverte' : 'pas rouverte');
      await wait(2500); await here.quit(); const bye = fiche('UninstallString');
      try { execFileSync('cmd.exe', ['/c', bye], { encoding: 'utf8', windowsVerbatimArguments: true }); } catch (e) { console.log(e.stdout, e.stderr); } check(`${name} : désinstallée`, !existsSync(exe), bye); check(`${name} : les données restent`, existsSync(`${local}\\Maxxed\\data.db`));
      Object.assign(process.env, kept); Object.assign(env, kept); await offer(V0);
    }
  },

  /** Les fichiers à envoyer, avec la vraie version en ligne. */
  async public() {
    const wg = (...a) => { console.log(`  $ winget ${a.join(' ')}`); try { return execFileSync('winget', [...a, '--disable-interactivity'], { encoding: 'utf8', timeout: 300_000 }); } catch (e) { return `ÉCHEC ${e.status}\n${e.stdout}${e.stderr}`; } };
    const v = '1.18.0', made = execFileSync(process.execPath, ['windows/winget.mjs', v, join(proofs, 'publics')], { encoding: 'utf8' }).trim(), agree = ['--accept-package-agreements', '--accept-source-agreements'];
    console.log(wg('--version'), wg('settings', '--enable', 'LocalManifestFiles')); let out = wg('validate', '--manifest', made); check('acceptés par winget validate', /succeeded/i.test(out), out.trim());
    ps("$r = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings\\ZoneMap\\Domains\\github.com'; New-Item $r -Force | Out-Null; Set-ItemProperty $r 'https' 2 -Type DWord"); // comme la source publique, que winget tient pour sûre
    const it = app(EXE); out = wg('install', '--manifest', made, '--silent', ...agree); console.log(out); check('installée depuis GitHub', existsSync(EXE) && fiche('DisplayVersion') === v, fiche('DisplayVersion')); check('au menu Démarrer', existsSync(LINK)); shot('apres-installation'); if (!existsSync(EXE)) return;
    debugPort(); const { p } = await start(it); check('elle s’ouvre', p && main()); shot('ouverte'); await it.quit();
    out = wg('list', 'Maxxed', '--accept-source-agreements'); check('winget la retrouve', out.includes(v), out.trim()); out = wg('uninstall', '--manifest', made, '--silent', '--accept-source-agreements'); check('retirée', !existsSync(EXE) && !existsSync(LINK), out.trim().split('\n').at(-1));
  },

  async winget() {
    let limit = 240_000; const wg = (...a) => { console.log(`  $ winget ${a.join(' ')}`); try { return execFileSync('winget', [...a, '--disable-interactivity'], { encoding: 'utf8', timeout: limit }).replaceAll(/[█▒▓░]+[^\n]*\r?|\r(?!\n)[-\\|/ ]*/g, ''); } catch (e) { return `ÉCHEC ${e.status}\n${e.stdout}${e.stderr}`; } };
    const make = (v, base) => execFileSync(process.execPath, ['windows/winget.mjs', v, join(proofs, base ? 'essai' : 'publics'), ...(base ? ['--base', base] : [])], { encoding: 'utf8' }).trim();
    console.log(wg('--version'), wg('settings', '--enable', 'LocalManifestFiles')); debugPort();
    const real = make('1.17.1'), said = wg('validate', '--manifest', real); check('les fichiers publics sont acceptés par winget validate', /succeeded|réussi/i.test(said), said.trim());
    const M0 = make(V0, BASE), M1 = make(V1, BASE), agree = ['--accept-package-agreements', '--accept-source-agreements'];
    // Une fiche locale n'est pas une source sûre : Windows demande une confirmation avant d'ouvrir l'app non signée. La source publique, elle, marque le fichier comme sûr (DownloadFlow.cpp).
    spawn('powershell.exe', ['-NoProfile', '-Command', `Start-Sleep 30; & '${join(proofs, '..', 'essai.exe')}' capture '${join(proofs, 'fiche-locale-non-sure.png')}'`], { stdio: 'ignore', detached: true }).unref();
    limit = 45_000; console.log(wg('install', '--manifest', M0, '--silent', ...agree).trim().split('\n').at(-1)); limit = 240_000; console.log(ps("Get-Process winget, Maxxed, consent, powershell -ErrorAction SilentlyContinue | Format-Table Id, Name, MainWindowTitle, Path | Out-String; exit 0")); ps("Stop-Process -Name winget, WindowsPackageManagerServer, Maxxed, smartscreen -Force -ErrorAction SilentlyContinue; exit 0");
    ps("$r = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings\\ZoneMap\\Ranges\\Range1'; New-Item $r -Force | Out-Null; Set-ItemProperty $r ':Range' '127.0.0.1'; Set-ItemProperty $r 'http' 2 -Type DWord; $a = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\Associations'; New-Item $a -Force | Out-Null; Set-ItemProperty $a LowRiskFileTypes '.exe;.zip'");
    const it = app(EXE); let out = wg('install', '--manifest', M0, '--silent', ...agree); console.log(out);
    check('winget installe', existsSync(EXE) && fiche('DisplayVersion') === V0, fiche('DisplayVersion')); check('au menu Démarrer', existsSync(LINK)); if (!check('sans ouvrir l’app', !it.running()) || !existsSync(EXE)) { shot('winget-bloque'); throw new Error('winget n’a rien installé'); }
    out = wg('list', '--id', 'Maxxed', ...agree.slice(1)); console.log(out); out = wg('list', 'Maxxed', ...agree.slice(1)); check('winget la retrouve', out.includes('Maxxed') && out.includes(V0), out.trim());
    await start(it); const pid = main()?.pid; out = wg('upgrade', '--manifest', M1, '--silent', ...agree); console.log(out);
    check('winget la met à jour, app ouverte', fiche('DisplayVersion') === V1, fiche('DisplayVersion')); check('et l’app se rouvre', await until(() => { const w = main(); return w && w.pid !== pid; }, 20_000)); await wait(4000); shot('winget-mise-a-jour');
    check('une seule fiche', ps("@(Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall' | Get-ItemProperty | Where-Object DisplayName -like '*Maxxed*').Count") === '1');
    await it.quit(); out = wg('uninstall', '--manifest', M1, '--silent', ...agree.slice(1)); console.log(out); check('winget la désinstalle', !existsSync(EXE) && !existsSync(LINK)); check('les données restent', existsSync(join(LOCALAPPDATA, 'Maxxed', 'data.db')));
    install({}, `irm ${BASE}/install.ps1 | iex`); out = wg('upgrade', '--manifest', M1, '--silent', ...agree); check('une app posée par la ligne PowerShell passe à la suivante par winget', fiche('DisplayVersion') === V1, out.trim().split('\n').at(-1)); check('sans la rouvrir pour rien', !it.running());
  },
};
try { await wait(800); await offer(V0); console.log(`Windows ${ps('(Get-CimInstance Win32_OperatingSystem).Caption')}, ${ps('[Environment]::OSVersion.Version.ToString()')}`); await PARTS[part](); }
catch (e) { console.log('ARRÊT', e.stack); score.bad.push('arrêt en route'); shot('arret'); }
finish();
