// Ce qui change d'un système à l'autre : dossiers et chemins. Le reste du service est le même sur Mac et sur Windows.
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const WINDOWS = process.platform === 'win32';
const { APPDATA, LOCALAPPDATA } = process.env;
const local = () => LOCALAPPDATA ?? join(homedir(), 'AppData/Local');

/** Dossiers où Maxxed peut garder ses données : l'ancien nom, puis le nom actuel. */
export const ownDirs = () => (WINDOWS ? [join(local(), 'Maxxed')] : ['TrackMyToken', 'Maxxed'].map((n) => join(homedir(), 'Library/Application Support', n)));

/** Dossier de l'app Claude. Sous Windows, celle du Store range le sien dans un dossier de paquet. */
export function claudeApp() {
  if (!WINDOWS) return join(homedir(), 'Library/Application Support/Claude');
  const plain = join(APPDATA ?? join(homedir(), 'AppData/Roaming'), 'Claude');
  if (existsSync(plain)) return plain;
  let packs = [];
  try { packs = readdirSync(join(local(), 'Packages')).filter((n) => /^(Anthropic\.)?Claude_/i.test(n)); } catch { /* pas d'app du Store */ }
  return packs.map((n) => join(local(), 'Packages', n, 'LocalCache/Roaming/Claude')).find((d) => existsSync(d)) ?? plain;
}

/** Un chemin écrit par un agent, avec une seule sorte de barre et la lettre du disque en majuscule : « c:\Dev\app » et « C:/Dev/app » sont le même projet. */
export const slashed = (path) => (WINDOWS ? path.replaceAll('\\', '/').replace(/^[a-z]:/, (d) => d.toUpperCase()) : path);
