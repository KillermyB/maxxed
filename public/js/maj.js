// Mises à jour : vérifier, installer depuis GitHub sans quitter l'app, et dire en toutes lettres ce qui est lu sur Internet.
import { h, fill, link } from './dom.js';
import * as f from './format.js';
import * as api from './api.js';
import { inWindows, mac, needsConsent, openConsent } from './mac.js';

const CASES = 32, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DOING = { recherche: 'Recherche de la dernière version', pose: 'Fichier vérifié. Maxxed se ferme et se rouvre tout seul.' };

/** La page « Nouveautés » du site, dans la langue de l'app. */
export const newsLink = () => link(`https://maxxed-app.vercel.app/${f.english ? 'whats-new' : 'nouveautes'}`, 'Voir les nouveautés');

/** Ce qu'un autre endroit de l'app a demandé : « verifier » ou « installer ». Le bloc des réglages s'en charge dès qu'il est là. */
let wanted = null, box = null;
export function ask(what) { wanted = what; if (box?.host.isConnected) box.serve(); }

/** La version vue la fois d'avant : si elle a changé, l'app vient d'être mise à jour. */
export function justUpdated(version) {
  try {
    const before = localStorage.getItem('maxxed.version');
    if (before === version) return false;
    if (!before) localStorage.setItem('maxxed.version', version);
    return Boolean(before);
  } catch { return false; }
}
/** « Plus tard » : cette version ne se repropose pas en haut de la page, elle reste en bas de la colonne et dans les réglages. */
export function later(version, now = false) {
  try { if (now) localStorage.setItem('maxxed.plus-tard', version); return localStorage.getItem('maxxed.plus-tard') === version; } catch { return now; }
}
export const seenUpdate = (version) => { try { localStorage.setItem('maxxed.version', version); } catch { /* navigation privée */ } };

export function updateBox({ ctx }) {
  const host = h('div', { class: 'formulaire' }), msg = h('p', { class: 'message', role: 'status' });
  let shell = null, busy = false, stuck = false;
  const say = (text, bad) => { if (bad) msg.dataset.erreur = ''; else delete msg.dataset.erreur; msg.textContent = text; };

  const check = async () => {
    say('Lecture de la dernière version sur GitHub');
    try { const u = await api.checkUpdates(); draw(u); say(u.error ?? (u.newer ? '' : `Tu as la dernière version, la ${u.version}.`), u.error); }
    catch (e) { draw(ctx.updates); say(e.message, true); }
  };

  /** L'app Mac fait le travail ; la page regarde où elle en est jusqu'à ce que tout se ferme. */
  const install = async (again = false) => {
    if (busy) return;
    busy = true; say('');
    const cells = Array.from({ length: CASES }, () => h('i')), told = h('p', { class: 'note', role: 'status' }, DOING.recherche);
    fill(host, h('div', { class: 'pose' }, h('p', null, h('b', null, again ? `Réinstallation de Maxxed ${ctx.updates.version}` : `Installation de Maxxed ${ctx.updates.latest}`)), h('div', { class: 'pose-barre', 'aria-hidden': 'true' }, cells), told));
    let failed = null;
    try {
      shell = await mac('installer', { encore: again });
      while (shell.occupe) {
        cells.forEach((c, i) => c.toggleAttribute('data-plein', i < Math.round(shell.part * CASES)));
        const text = DOING[shell.etape] ?? `Téléchargement depuis GitHub, ${f.pct(shell.part)}`;
        if (told.textContent !== text) told.textContent = text;
        await wait(250);
        shell = await mac();
      }
      failed = shell.echec || null;
    } catch (e) { failed = e.message ?? String(e); }
    busy = false; stuck = Boolean(failed);
    draw(ctx.updates); say(failed ?? 'Maxxed est déjà à jour.', failed);
  };

  const draw = (u) => {
    ctx.onUpdates(u);
    if (busy) return;
    const code = h('code', { tabindex: 0 }, u.command), line = (k, v) => h('div', null, h('dt', null, k), h('dd', null, v)), able = shell?.installe;
    const copy = async () => {
      try { await navigator.clipboard.writeText(u.command); say('Copiée. Colle-la dans le Terminal, puis Entrée.'); }
      catch { getSelection().selectAllChildren(code); say('La ligne est sélectionnée : copie-la avec ⌘C.'); }
    };
    const command = u.command && h('div', { class: 'commande' }, code, h('button', { type: 'button', class: able && !stuck ? 'pilule' : 'pilule pleine', 'data-fk': 'copier', onclick: copy }, 'Copier la ligne'));
    fill(host,
      u.newer && h('div', { class: 'nouveaute' },
        h('p', null, h('b', null, `Maxxed ${u.latest} est sorti.`), able ? ' Le fichier vient de GitHub et il est vérifié avant d’être posé. L’app se ferme et se rouvre toute seule, tes données restent.' : ' Colle cette ligne dans le Terminal : l’app est remplacée, tes données restent.'),
        able && h('div', { class: 'actions' }, h('button', { type: 'button', class: 'pilule pleine', 'data-fk': 'installer', onclick: () => install() }, `Installer la ${u.latest}`), stuck && needsConsent(shell.echec) && h('button', { type: 'button', class: 'pilule', onclick: openConsent }, 'Ouvrir les réglages du Mac'), u.url && newsLink()),
        able && stuck && h('p', { class: 'note' }, 'Tu peux aussi coller cette ligne dans le Terminal.'),
        (!able || stuck) && command, !able && u.url && newsLink()),
      u.repo && h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'pilule', 'data-fk': 'verifier', onclick: (e) => { e.currentTarget.disabled = true; check(); } }, 'Vérifier les mises à jour'),
        able && u.latest === u.version && h('button', { type: 'button', class: 'pilule nue', 'data-fk': 'encore', onclick: () => { if (confirm(`Réinstaller Maxxed ${u.version} depuis GitHub ? L’app se ferme et se rouvre, tes données restent.`)) install(true); } }, 'Réinstaller'), msg),
      h('dl', { class: 'faits' }, line('Version de Maxxed', u.version), line('Tarifs relevés le', f.dayYear(u.pricing.checkedAt)), u.repo && line('Dernière vérification', u.pricing.lastCheck ? f.stamp(u.pricing.lastCheck) : 'jamais')),
      h('label', { class: 'bascule' }, h('input', { type: 'checkbox', role: 'switch', checked: u.enabled, 'data-fk': 'maj', onchange: async (e) => {
        try { ctx.settings = await api.saveSettings({ updates: e.target.checked }); draw(await api.updates()); say(''); } catch (x) { draw(ctx.updates); say(x.message, true); }
      } }), h('span', null, 'Vérifier tout seul, une fois par jour')),
      h('p', { class: 'note' }, u.repo ? 'Maxxed lit alors sur GitHub un fichier public de tarifs et le numéro de la dernière version. Ces deux lectures n’envoient rien sur toi.' : 'Cette copie n’est liée à aucun dépôt : elle garde les tarifs livrés avec elle et ne vérifie rien en ligne.'),
      u.repo && u.enabled && u.pricing.error && h('p', { class: 'note' }, `${u.pricing.error} Maxxed garde les tarifs qu’il a et réessaiera tout seul.`),
      !u.repo && msg);
  };

  const serve = () => { const what = wanted; wanted = null; if (what === 'installer' && ctx.updates?.newer && shell?.installe) install(); else if (what === 'verifier') check(); };
  box = { host, serve };
  Promise.all([api.updates(), mac().catch(() => null)]).then(([u, m]) => {
    shell = m; stuck = Boolean(m?.echec);
    draw(u); if (stuck) say(m.echec, true);
    serve();
  }, (e) => { say(e.message, true); host.append(msg); });
  return host;
}

const BAR = [['cout', 'Coût du jour'], ['tokens', 'Tokens du jour'], ['quota', 'Quota'], ['icone', 'Icône seule']];
/** Seulement dans l'app : l'ouverture avec le Mac et ce que montre la barre des menus. */
export function macForm({ ctx }) {
  const msg = h('p', { class: 'message', role: 'status' }), more = h('div', { class: 'actions' });
  const say = (text, bad) => { if (bad) msg.dataset.erreur = ''; else delete msg.dataset.erreur; msg.textContent = text; };
  const start = h('input', { type: 'checkbox', role: 'switch', onchange: async () => { say(''); try { draw(await mac('ouverture', { oui: start.checked })); } catch (e) { start.checked = !start.checked; say(`macOS a refusé : ${e.message ?? e}`, true); } } });
  const draw = (m) => {
    start.checked = m?.ouverture !== 'non';
    fill(more, m?.ouverture === 'attente' && [h('p', { class: 'note' }, 'macOS attend ton accord dans Réglages Système, Ouverture.'), h('button', { type: 'button', class: 'pilule', onclick: () => mac('reglages') }, 'Ouvrir les réglages du Mac')]);
  };
  const pick = h('div', { class: 'segment', role: 'radiogroup', 'aria-label': 'Dans la barre des menus' }, BAR.map(([v, l]) => h('label', null, h('input', { type: 'radio', name: 'barre', value: v, checked: (ctx.settings.menuBar ?? 'cout') === v, onchange: async () => {
    try { ctx.settings = await api.saveSettings({ menuBar: v }); await mac('barre'); say(v === 'quota' && !ctx.limits.length ? 'Aucun quota relevé pour l’instant : le coût du jour reste affiché.' : ''); } catch (e) { say(e.message ?? String(e), true); }
  } }), h('span', null, l))));
  mac().then(draw, () => {});
  return h('div', { class: 'formulaire' }, !inWindows && h('div', { class: 'reglage-mac' }, h('p', null, 'Dans la barre des menus'), pick),
    h('label', { class: 'bascule' }, start, h('span', null, 'Ouvrir Maxxed avec le Mac')), h('p', { class: 'note' }, 'Il attend alors dans la barre des menus, sans ouvrir sa fenêtre. ⌃⌥T affiche le widget depuis n’importe quelle app.'), more, msg);
}
