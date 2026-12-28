// Dans la page : clique sur tout ce qui se clique, vue par vue, et note ce qui cloche. Lancé par outils/parcours.mjs, dans Chrome comme dans la fenêtre du Mac.
// Rend dans window.clics : { fini, vus, soucis: [« quoi | où »] }.
window.clics = { fini: false, vus: 0, soucis: [], ou: '' };
(async () => {
  const C = window.clics, wait = (ms) => new Promise((r) => setTimeout(r, ms)), noted = new Set(), done = new Set(), { langue = 'fr', max = 700, vues = ['apercu', 'analyse', 'records', 'sessions', 'promethee', 'couverture', 'reglages'], periodes = ['30j'] } = window.clicsOptions ?? {};
  const note = (what, where = C.ou) => { const key = what.replace(/\d+/g, '0'); if (noted.has(key)) return; noted.add(key); C.soucis.push(`${what} | ${where}`); };
  addEventListener('error', (e) => { if (!/ResizeObserver loop/.test(e.message)) note(`erreur : ${e.message} ${(e.error?.stack ?? '').split('\n')[1] ?? ''}`); });
  addEventListener('unhandledrejection', (e) => note(`promesse : ${e.reason?.message ?? e.reason} ${(e.reason?.stack ?? '').split('\n')[1] ?? ''}`));
  const said = console.error; console.error = (...a) => { note(`console : ${a.join(' ').slice(0, 200)}`); said(...a); };
  // Rien ne sort : ni signalement, ni lien ouvert, ni changement de langue en route.
  const real = window.fetch;
  window.fetch = async (url, o) => {
    if (/\/api\/retour$/.test(url) && o?.method === 'POST') return new Response('{"error":"coupé pour l’essai"}', { status: 503 });
    if (/\/api\/settings$/.test(url) && o?.method === 'PUT' && /"language"/.test(o.body)) o = { ...o, body: JSON.stringify({ ...JSON.parse(o.body), language: undefined }) };
    const r = await real(url, o);
    if (r.status > 400 && !/promethee\/connect/.test(url)) note(`réponse ${r.status} : ${o?.method ?? 'GET'} ${String(url).replace(/=[^&]*/g, '=…')} ${(await r.clone().text()).slice(0, 120)}`);
    return r;
  };
  window.open = () => null; window.confirm = () => true; window.alert = window.prompt = () => null; // une boîte du navigateur figerait la page
  // Un geste simulé n'a pas de pointeur à capturer.
  Element.prototype.setPointerCapture = Element.prototype.releasePointerCapture = () => {};
  addEventListener('click', (e) => { if (e.target.closest?.('a[href]')) e.preventDefault(); if (e.target.type === 'file') e.preventDefault(); }, true);

  const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden], [inert]');
  /** Le cadre de chaque morceau de texte : les carreaux qui débordent exprès d'un bouton ne comptent pas. */
  const words = (e) => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), out = []; while (w.nextNode()) if (w.currentNode.data.trim()) { const r = document.createRange(); r.selectNodeContents(w.currentNode); out.push(r.getBoundingClientRect()); } return out; };
  const name = (e) => (e.getAttribute('aria-label') || e.textContent || e.placeholder || e.name || e.title || e.id || e.className || e.tagName).toString().replace(/\s+/g, ' ').trim().slice(0, 60);
  const BAD = /\bNaN\b|\bundefined\b|\[object |\bInfinity\b|\bnull\b|Invalid Date|∞/;
  // Des mots français qui n'ont rien à faire dans la page anglaise ; les titres inventés de la démo sont écartés.
  const FRENCH = /(^|[\s(«“])(à|du|et|pas|qui|que|les|des|une|pour|avec|dans|sur|tes|ton|ce|cette|aucune?|jours?|semaines?|mois|abonnements?|réglages|aujourd’hui|depuis|hier|données|coût|dépenses?)(?=[\s.,;:)»”]|$)/i;
  function check() {
    const text = document.body.innerText, hit = BAD.exec(text);
    if (hit) note(`texte « ${text.slice(Math.max(0, hit.index - 40), hit.index + 30).replace(/\s+/g, ' ')} »`);
    for (const e of document.querySelectorAll('[aria-label], [title]')) for (const k of ['aria-label', 'title']) { const v = e.getAttribute(k); if (v && BAD.test(v)) note(`${k} « ${v.slice(0, 90)} »`); }
    if (document.documentElement.scrollWidth > innerWidth + 1) { const wide = [...document.body.querySelectorAll('*')].filter((e) => shown(e) && e.getBoundingClientRect().right > innerWidth + 1).at(-1); note(`déborde de ${document.documentElement.scrollWidth - innerWidth} px : ${wide?.tagName}.${wide?.getAttribute('class')} dans ${wide?.parentElement?.getAttribute('class')}, ${wide?.closest('[class]:not(i):not(span)')?.parentElement?.getAttribute('class')} « ${name(wide ?? document.body)} »`); }
    for (const e of document.querySelectorAll('.phrase .jeton')) if (shown(e) && e.getBoundingClientRect().height > 30) note(`étiquette étirée dans une phrase : « ${name(e)} »`);
    const box = document.querySelector('dialog[open]');
    if (box && box.scrollWidth > box.clientWidth + 1 && getComputedStyle(box).overflowX !== 'visible') { const wide = [...box.querySelectorAll('*')].filter((e) => shown(e) && e.getBoundingClientRect().right > box.getBoundingClientRect().right + 1).at(-1); note(`la fenêtre déborde de ${box.scrollWidth - box.clientWidth} px : ${wide?.tagName}.${wide?.getAttribute('class')} « ${name(box)} »`); }
    for (const e of document.querySelectorAll('button, .pilule, th, td, dt, dd, h1, h2, h3, label')) if (shown(e) && e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0) { const s = getComputedStyle(e), edge = e.getBoundingClientRect().right + 2; if (['hidden', 'clip'].includes(s.overflowX) && s.textOverflow !== 'ellipsis' && words(e).some((r) => r.right > edge)) note(`texte coupé : ${e.tagName}.${e.className} « ${name(e)} »`); }
    if (langue === 'en') for (const line of text.split('\n')) if (FRENCH.test(line) && !window.clicsTitres?.some((t) => line.includes(t))) note(`français dans la page anglaise : « ${line.trim().slice(0, 110)} »`);
    const alert = document.querySelector('#alerte .alerte p')?.textContent; if (alert) note(`alerte : ${alert}`);
  }
  const SEL = 'button, a[href], select, input:not([type=file]), textarea, summary, [role=button], [role=tab], [tabindex="0"]';
  const zone = () => document.querySelector('dialog[open]') ?? document.body;
  const list = () => [...zone().querySelectorAll(SEL)].filter((e) => shown(e) && !e.disabled);
  const keyOf = (e) => `${document.querySelector('dialog[open]') ? 'fiche' : new URLSearchParams(location.search).get('vue') ?? 'apercu'}/${e.tagName}.${String(e.getAttribute('class')).split(' ')[0]}/${name(e).replace(/\d+/g, '0')}`;
  const settle = async () => { for (let i = 0; i < 40 && (document.querySelector('#cadre')?.hasAttribute('data-charge')); i++) await wait(50); await wait(70); };
  async function touch(e) {
    e.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', clientX: 5, clientY: 5 }));
    const b = e.getBoundingClientRect(), at = { bubbles: true, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2, pointerType: 'mouse' };
    e.dispatchEvent(new PointerEvent('pointermove', at)); check();
    if (e.tagName === 'SELECT') { for (const o of [...e.options].slice(0, 6)) { e.value = o.value; e.dispatchEvent(new Event('change', { bubbles: true })); await settle(); check(); if (!e.isConnected) break; } }
    else if (e.matches('textarea, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=date])')) { e.focus(); for (const v of ['', '-1', '1e9', 'é<b>x</b>'.repeat(20), '12,5']) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); await wait(20); check(); if (!e.isConnected) break; } }
    else if (e.type === 'date') { for (const v of ['0002-01-01', '2026-02-10', '2026-01-10']) { e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); await settle(); check(); if (!e.isConnected) break; } }
    else if (e.type === 'range') { for (const v of [e.min, e.max]) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); await wait(20); check(); } }
    else { e.dispatchEvent(new PointerEvent('pointerdown', at)); e.dispatchEvent(new PointerEvent('pointerup', at)); e.click ? e.click() : e.dispatchEvent(new MouseEvent('click', at)); for (const key of e.tabIndex === 0 && !e.click ? ['ArrowRight', 'ArrowDown', 'Enter', 'Escape'] : []) e.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); }
    await settle(); check();
  }
  const go = async (search) => { document.querySelector('dialog[open]')?.close(); history.pushState(null, '', '/?' + search); dispatchEvent(new PopStateEvent('popstate')); await settle(); await wait(250); };
  try {
    for (let i = 0; i < 200 && document.getElementById('cadre')?.hidden !== false && !document.querySelector('#plein button'); i++) await wait(50);
    await wait(900); check();
    // Premier lancement, écran d'attente ou de panne : ses boutons d'abord, sans dépasser vingt pas.
    for (let i = 0; i < 40 && !document.getElementById('plein').hidden; i++) { const e = list().filter((x) => !done.has(keyOf(x)))[0] ?? list().at(-1); if (!e) break; C.ou = `accueil › ${name(e)}`; done.add(keyOf(e)); C.vus++; await touch(e); await wait(200); }
    const stuck = !document.getElementById('plein').hidden; // aucun usage trouvé : cet écran reste, il n'y a pas de vue derrière
    for (const vue of stuck ? [] : vues) for (const periode of periodes) {
      const home = `vue=${vue}&periode=${periode}`; C.ou = home; await go(home); check();
      if (new URLSearchParams(location.search).get('vue') !== vue && vue !== 'apercu') continue;
      for (let miss = 0, trail = []; C.vus < max;) {
        const e = list().find((x) => !done.has(periodes.length > 1 ? periode + keyOf(x) : keyOf(x)));
        if (!e) { // Rien de neuf ici : on revient au départ de la vue, puis on passe à la suivante.
          if (document.querySelector('dialog[open]')) { document.querySelector('dialog[open]').close(); await settle(); trail = []; continue; }
          if (miss++) break; await go(home); trail = []; continue;
        }
        done.add(periodes.length > 1 ? periode + keyOf(e) : keyOf(e)); trail.push(name(e)); C.ou = `${home} › ${trail.slice(-4).join(' › ')}`; C.vus++;
        await touch(e);
        if (!document.getElementById('plein').hidden) { for (let i = 0; i < 30 && !document.getElementById('plein').hidden; i++) { const b = list().at(-1); if (!b) break; await touch(b); await wait(150); } }
        const now = new URLSearchParams(location.search).get('vue') ?? 'apercu';
        if (!document.querySelector('dialog[open]') && (now !== vue || trail.length > 12)) { await go(home); trail = []; }
      }
    }
  } catch (e) { note(`le parcours s’est arrêté : ${e.stack}`); }
  C.fini = true;
})();
