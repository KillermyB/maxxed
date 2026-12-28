// Chargé avant la page pour qu'elle s'ouvre directement dans la bonne couleur. Clair par défaut.
(() => {
  const root = document.documentElement, system = matchMedia('(prefers-color-scheme: dark)');
  let choice = 'clair';
  const read = () => { try { const saved = localStorage.getItem('tmt:theme'); if (['clair', 'sombre', 'auto'].includes(saved)) choice = saved; } catch { /* stockage indisponible : vaut pour cette fenêtre */ } };
  read();
  // La fenêtre Mac suit aussi : en « auto », elle rend la main au système.
  const tellMac = () => window.webkit?.messageHandlers?.theme?.postMessage(choice);
  /** Vrai si la page a changé de couleur. */
  const apply = () => {
    const next = choice === 'auto' ? (system.matches ? 'sombre' : 'clair') : choice;
    if (root.dataset.theme === next) return false;
    root.dataset.theme = next;
    dispatchEvent(new Event('theme'));
    return true;
  };
  window.theme = {
    reread() { read(); tellMac(); apply(); },
    get choice() { return choice; },
    get dark() { return root.dataset.theme === 'sombre'; },
    /** after : une promesse. La fenêtre Mac change après elle, car ce changement fait recalculer toute la page. */
    set(value, after) {
      choice = value;
      try { localStorage.setItem('tmt:theme', value); } catch { /* idem */ }
      if (after) after.then(tellMac, tellMac); else tellMac();
      if (!apply()) dispatchEvent(new Event('theme'));
    },
  };
  system.addEventListener('change', apply);
  tellMac(); apply();
})();
