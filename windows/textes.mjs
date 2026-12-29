// Les phrases qui parlent du Mac, réécrites pour Windows dans la copie livrée : node windows/textes.mjs <dossier de l'app>
// S'arrête si une phrase parle encore du Mac : elle est à ajouter ici.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SAID = [
  ['macOS attend ton accord dans Réglages Système, Ouverture.', 'L’ouverture de Maxxed est coupée dans les réglages de Windows, Applications, Démarrage.'],
  ['macOS a refusé', 'Windows a refusé'],
  ['Ouvrir les réglages du Mac', 'Ouvrir les réglages de Windows'],
  ['Ouvrir Maxxed avec le Mac', 'Ouvrir Maxxed avec Windows'],
  ['Comme le Mac', 'Comme Windows'],
  ['La vidéo demande macOS 13.3 ou plus récent.', 'La vidéo demande un WebView2 plus récent : mets Windows à jour.'],
  ['Le son demande macOS 26 ou plus récent : ici, la vidéo part sans lui.', 'Ce PC ne sait pas écrire le son : la vidéo part sans lui.'],
  ['Barre des menus et ouverture', 'Ouverture et raccourci'],
  ['Il attend alors dans la barre des menus, sans ouvrir sa fenêtre.', 'Il attend alors près de l’horloge, sans ouvrir sa fenêtre.'],
  ['dans le Terminal', 'dans PowerShell'],
  ['~/.codex/sessions.', '.codex\\\\sessions.'],
  ['⌃⌥T', 'Ctrl+Alt+T'],
  [/⌘([A-Z])/g, 'Ctrl+$1'],
  ['\'⌘\'', '\'Ctrl\''],
  // La version anglaise (src/anglais.js) : ses phrases françaises suivent les règles d'au-dessus, ses réponses celles-ci.
  ['macOS is waiting for your approval in System Settings, Login Items.', 'Opening Maxxed is turned off in Windows Settings, Apps, Startup.'],
  ['macOS refused', 'Windows refused'],
  ['Open Mac settings', 'Open Windows settings'],
  ['Open Maxxed with the Mac', 'Open Maxxed with Windows'],
  ['Like the Mac', 'Like Windows'],
  ['Video needs macOS 13.3 or later.', 'Video needs a more recent WebView2: update Windows.'],
  ['Sound needs macOS 26 or later: here, the video goes without it.', 'This PC cannot write sound: the video goes without it.'],
  ['Menu bar and startup', 'Startup and shortcut'],
  ['It then waits in the menu bar without opening its window.', 'It then waits near the clock without opening its window.'],
  ['into Terminal', 'into PowerShell'],
  [/(?<!app )\bMac\b/g, 'PC'],
];
// Ce que seule l'app Mac montre : le choix de la barre des menus, et le refus de macOS pendant une mise à jour.
const LEFT = /⌘|⌥|⌃|Finder|\bMac\b|macOS|Réglages Système|[Bb]arre des menus|le Terminal|System Settings|[Mm]enu bar|into Terminal/, FINE = /reglage-mac|Dans la barre des menus|Choix inconnu pour la barre des menus|needsConsent/;

const files = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.(js|html)$/.test(n) ? [p] : []; });
const left = [];
for (const path of ['public', 'src'].flatMap((d) => files(join(process.argv[2], d)))) {
  const before = readFileSync(path, 'utf8'), after = SAID.reduce((s, [a, b]) => s.replaceAll(a, b), before);
  if (after !== before) writeFileSync(path, after);
  after.split(/\r?\n/).forEach((line, i) => {
    const said = line.replace(/^\s*(\/\/|\/?\*).*$|\s\/\/ .*$|<!--.*?-->/, '');
    if (LEFT.test(said) && !FINE.test(said)) left.push(`${path}:${i + 1} ${said.trim().slice(0, 160)}`);
  });
}
if (left.length) { console.error(`Ces phrases parlent encore du Mac :\n${left.join('\n')}`); process.exit(1); }
