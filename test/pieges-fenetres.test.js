// Les fenêtres natives ne se lancent pas dans les tests : ces lignes sont leurs seules défenses, et leur disparition doit se voir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('fenêtre Mac : seule la page de Maxxed s’affiche et commande, et seuls les liens https sortent', () => {
  const swift = read('macos/main.swift');
  assert.match(swift, /if let url, url\.scheme == "https" \{ NSWorkspace\.shared\.open\(url\) \}/);
  assert.match(swift, /url\.host != base\?\.host \|\| url\.port != base\?\.port,[\s\S]{0,120}openExternal\(url\)\s+decisionHandler\(\.cancel\)/);
  assert.match(swift, /createWebViewWith[\s\S]{0,200}openExternal\(a\.request\.url\); return nil/);
  assert.match(swift, /guard m\.frameInfo\.isMainFrame, from\.host == base\?\.host, from\.port == base\?\.port/);
  // Aucune adresse venue de la page n'est ouverte telle quelle
  const opened = [...swift.matchAll(/NSWorkspace\.shared\.open\(([^\n]*)/g)].map((m) => m[1]);
  assert.ok(opened.every((o) => /^url\) \}/.test(o) || /^URL\(string: "x-apple\.systempreferences:/.test(o)), opened.join('\n'));
  assert.doesNotMatch(swift, /developerExtrasEnabled|isInspectable = true|allowFileAccess|allowUniversalAccess/);
  assert.match(read('macos/build.sh'), /<key>NSAppTransportSecurity<\/key><dict><key>NSAllowsLocalNetworking<\/key><true\/><\/dict>/);
});

test('fenêtre Windows : mêmes règles, et aucun droit accordé à part lire le presse-papiers', () => {
  const cs = read('windows/Maxxed.cs');
  assert.match(cs, /WebMessageReceived \+= \(_, e\) => \{ if \(Ours\(e\.Source\)\) Heard/);
  assert.match(cs, /NavigationStarting \+= \(_, e\) => \{ if \(!Ours\(e\.Uri\) && e\.Uri != "about:blank"\) \{ e\.Cancel = true; External/);
  assert.match(cs, /NewWindowRequested \+= \(_, e\) => \{ e\.Handled = true; External/);
  assert.match(cs, /u\.Scheme == "https"\) Process\.Start/);
  assert.match(cs, /Ours\(e\.Uri\) && e\.PermissionKind == CoreWebView2PermissionKind\.ClipboardRead \? CoreWebView2PermissionState\.Allow : CoreWebView2PermissionState\.Deny/);
  assert.match(cs, /AreDevToolsEnabled, [^)]*\) = \(false, false, false, false, false, false, false, false\)/);
  assert.doesNotMatch(cs, /AddHostObjectToScript|--disable-web-security|--remote-debugging/);
  assert.match(read('windows/pont.js'), /if \(!app \|\| window !== top\) return;/);
});

test('fenêtre Windows : quitter va toujours au bout, sans attendre le moteur à l’écran', () => {
  const cs = read('windows/Maxxed.cs'), quit = cs.match(/public void Quit\(\)[\s\S]*?\n        \}/)[0], stop = cs.match(/public void Stop\(\)[\s\S]*?\n        \}/)[0];
  assert.match(cs, /case "quitter": Later\(Quit\)/); // la page ne se détruit pas depuis son propre événement
  assert.ok(quit.indexOf('Hide();') < quit.indexOf('engine.Stop()'), 'la fenêtre se cache avant d’attendre');
  assert.match(quit, /finally \{ Application\.Exit\(\); \}/);
  assert.match(stop, /e is System\.ComponentModel\.Win32Exception/); // un moteur en train de finir refuse d'être arrêté
});
