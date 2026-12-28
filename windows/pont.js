// Posé avant la page : elle parle à l'app Windows avec les mêmes mots qu'à l'app Mac.
(() => {
  const app = window.chrome?.webview;
  if (!app || window !== top) return;
  const waits = new Map(), widget = location.pathname === '/widget.html';
  let n = 0;
  app.addEventListener('message', ({ data }) => { const [ok, ko] = waits.get(data.id) ?? []; waits.delete(data.id); if (data.error) ko?.(new Error(data.error)); else ok?.(data.state); });
  const say = (to) => ({ postMessage: (body) => { app.postMessage({ to, body }); } });
  const ask = { postMessage: (body) => new Promise((...wait) => { waits.set(++n, wait); app.postMessage({ to: 'mac', id: n, body }); }) };
  window.webkit = { messageHandlers: widget ? { widget: say('widget') } : { mac: ask, theme: say('theme') } };
  // Ce que font les menus de l'app Mac.
  const keys = widget ? {} : { ',': 'reglages', Digit2: 'analyse', Digit3: 'widget', r: 'recharger', w: 'fermer', q: 'quitter' };
  addEventListener('keydown', (e) => {
    const key = widget && e.key === 'Escape' ? 'fermer' : e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey ? keys[e.code] ?? keys[e.key.toLowerCase()] : e.key === 'F5' && !widget ? 'recharger' : null;
    if (!key) return;
    e.preventDefault();
    app.postMessage({ to: widget ? 'widget' : 'touche', body: key });
  });
})();
