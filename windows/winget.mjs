// Les fichiers que demande winget pour une version publiée : node windows/winget.mjs 1.18.0 [dossier] [--base adresse des versions]
// À lancer une fois la version en ligne : la somme SHA-256 est lue dans son SHA256SUMS. Il ne fait qu'écrire des fichiers.
// Les envoyer à microsoft/winget-pkgs est une publication, faite à part et avec l'accord de la personne.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const { values: opt, positionals: [version, out = 'dist/winget'] } = parseArgs({ allowPositionals: true, options: { base: { type: 'string', default: 'https://github.com/KillermyB/maxxed/releases' } } });
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error('Quelle version ? node windows/winget.mjs 1.18.0');

const ID = 'KillermyB.Maxxed', SCHEMA = '1.28.0', REPO = 'https://github.com/KillermyB/maxxed', SITE = 'https://maxxed-app.vercel.app';
const from = `${opt.base}/download/v${version}`, zip = `Maxxed-${version}-win-x64.zip`;
const answer = await fetch(`${from}/SHA256SUMS`);
if (!answer.ok) throw new Error(`${from}/SHA256SUMS : ${answer.status}`);
const sum = (await answer.text()).split(/\r?\n/).find((l) => l.endsWith(`  ${zip}`))?.slice(0, 64);
if (!/^[0-9a-f]{64}$/.test(sum ?? '')) throw new Error(`${zip} absent de SHA256SUMS.`);

const file = (type, body) => `# yaml-language-server: $schema=https://aka.ms/winget-manifest.${type}.${SCHEMA}.schema.json

PackageIdentifier: ${ID}
PackageVersion: ${version}
${body.trim()}
ManifestType: ${type}
ManifestVersion: ${SCHEMA}
`;

// L'archive est celle de l'installation habituelle. « --installer » range l'app au même endroit, avec la même fiche dans Paramètres :
// winget reconnaît donc aussi une copie posée par install.ps1 ou mise à jour depuis l'app.
const installer = file('installer', `
Platform:
- Windows.Desktop
MinimumOSVersion: 10.0.18362.0
InstallerType: zip
NestedInstallerType: exe
NestedInstallerFiles:
- RelativeFilePath: Maxxed\\Maxxed.exe
Scope: user
InstallModes:
- silent
- silentWithProgress
InstallerSwitches:
  Silent: --installer
  SilentWithProgress: --installer
UpgradeBehavior: install
ProductCode: Maxxed
AppsAndFeaturesEntries:
- DisplayName: Maxxed
  Publisher: Maxxed
  ProductCode: Maxxed
Dependencies:
  PackageDependencies:
  - PackageIdentifier: Microsoft.EdgeWebView2Runtime
Installers:
- Architecture: x64
  InstallerUrl: ${from}/${zip}
  InstallerSha256: ${sum.toUpperCase()}
`);

const english = file('defaultLocale', `
PackageLocale: en-US
Publisher: Killermy
PublisherUrl: https://github.com/KillermyB
PublisherSupportUrl: ${REPO}/issues
PackageName: Maxxed
PackageUrl: ${SITE}/en
License: MIT
LicenseUrl: ${REPO}/blob/main/LICENSE
ShortDescription: Prices your Claude Code and Codex usage at API rates and tells you how many times over your AI plans have paid for themselves.
Description: Maxxed reads the logs your coding agents already keep on your PC, prices them at API rates and compares the total with what you pay for your plans. Everything stays on your computer.
Tags:
- ai
- claude
- codex
- cost
- tokens
- usage
ReleaseNotesUrl: ${REPO}/releases/tag/v${version}
`);

const french = file('locale', `
PackageLocale: fr-FR
PackageUrl: ${SITE}/
ShortDescription: Chiffre ton usage de Claude Code et de Codex au tarif API, et te dit combien de fois tu as rentabilisé tes abonnements IA.
Description: Maxxed lit les journaux que tes agents de code gardent déjà sur ton PC, les chiffre au tarif API et compare le total au prix de tes abonnements. Tout reste sur ton ordinateur.
`);

const dir = join(out, 'manifests', 'k', 'KillermyB', 'Maxxed', version);
mkdirSync(dir, { recursive: true });
const write = (name, text) => writeFileSync(join(dir, `${ID}${name}.yaml`), text);
write('', file('version', 'DefaultLocale: en-US'));
write('.installer', installer);
write('.locale.en-US', english);
write('.locale.fr-FR', french);
console.log(dir);
