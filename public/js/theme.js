// Chargé avant la page pour qu'elle s'ouvre directement dans la bonne couleur. Clair par défaut.
(() => {
  const root = document.documentElement, system = matchMedia('(prefers-color-scheme: dark)');
  let choice = 'clair';
  const read = () => { try { const saved = localStorage.getItem('tmt:theme'); if (['clair', 'sombre', 'auto'].includes(saved)) choice = saved; } catch { /* stockage indisponible : vaut pour cette fenêtre */ } };
  read();
  const apply = () => {
    // La fenêtre Mac suit aussi : en « auto », elle rend la main au système.
    window.webkit?.messageHandlers?.theme?.postMessage(choice);
    const next = choice === 'auto' ? (system.matches ? 'sombre' : 'clair') : choice;
    if (root.dataset.theme === next) return;
    root.dataset.theme = next;
    dispatchEvent(new Event('theme'));
  };
  window.theme = {
    reread() { read(); apply(); },
    get choice() { return choice; },
    get dark() { return root.dataset.theme === 'sombre'; },
    set(value) { choice = value; try { localStorage.setItem('tmt:theme', value); } catch { /* idem */ } apply(); dispatchEvent(new Event('theme')); },
  };
  system.addEventListener('change', apply);
  apply();
})();
