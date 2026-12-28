const SVG = new Set(['clipPath', 'svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'text', 'defs', 'pattern']);

/** Quelqu'un regarde cette page. L'app Mac tient window.regarde à jour : une fenêtre cachée ou sur un autre bureau n'est pas « hidden ». */
export const watched = () => !document.hidden && window.regarde !== false;

// Tout texte passe par des nœuds texte : aucune donnée n'est interprétée comme du HTML.
export function h(tag, props, ...children) {
  const el = SVG.has(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'vars') for (const [n, x] of Object.entries(v)) el.style.setProperty(n, x);
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

const heard = new Map(); // événement de la fenêtre → élément → ce qu'il fait
/** Suit un événement de la fenêtre tant que l'élément est à l'écran. Rien ne retient un écran quitté : sans cela, chaque passage dans les réglages restait en mémoire. */
export function follow(type, el, fn) {
  let told = heard.get(type);
  if (!told) {
    heard.set(type, told = new WeakMap());
    addEventListener(type, () => { for (const e of document.querySelectorAll(`[data-suit="${type}"]`)) told.get(e)?.(); });
  }
  told.set(el, fn); el.dataset.suit = type;
}

export const $ = (id) => document.getElementById(id);

// Remplace le contenu en gardant le focus clavier sur l'élément équivalent (data-fk).
export function fill(host, ...children) {
  const active = document.activeElement;
  const fk = host.contains(active) ? active.dataset.fk : null;
  host.replaceChildren(...children.flat(Infinity).filter((c) => c != null && c !== false));
  if (fk) host.querySelector(`[data-fk="${CSS.escape(fk)}"]`)?.focus({ preventScroll: true });
}

export function safeUrl(url) {
  try { const u = new URL(url); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null; } catch { return null; }
}

export const link = (url, label, cls) => {
  const href = safeUrl(url);
  return href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer', class: cls ?? 'lien', title: 'S’ouvre dans ton navigateur' }, label) : h('span', null, label);
};

const bulle = $('bulle');
export function showTip(x, y, content, under = false) {
  if (!bulle) return;
  bulle.replaceChildren(...content);
  bulle.hidden = false;
  const { width, height } = bulle.getBoundingClientRect();
  const left = x + 16 + width > innerWidth - 8 ? x - width - 16 : x + 16;
  bulle.style.transform = `translate(${Math.max(8, left)}px, ${Math.max(8, Math.min(innerHeight - height - 8, under ? y + 8 : y - height - 8))}px)`;
}
export const hideTip = () => { if (bulle) bulle.hidden = true; };
/** Une bulle au survol comme au clavier, sur un bouton. */
export const telling = (content, under = false) => {
  const tell = (e) => { const b = e.currentTarget.getBoundingClientRect(); showTip(b.left - 16, under ? b.bottom : b.top, content().filter(Boolean), under); };
  return { onpointerenter: (e) => { if (e.pointerType === 'mouse') tell(e); }, onpointerleave: hideTip, onfocus: (e) => { if (e.currentTarget.matches(':focus-visible')) tell(e); }, onblur: hideTip };
};
/** Un mot du pied de colonne : l'essentiel à l'écran, le détail dans la bulle. */
export const brief = (seen, title, detail, onclick) => h('button', { type: 'button', class: 'bref', 'data-fk': 'pied-' + title, 'aria-label': [title, detail].filter(Boolean).join(', '), onclick,
  ...telling(() => [h('strong', null, title), detail && h('span', { class: 'bulle-date' }, detail)]) }, seen);
/** Quelques mots dans une phrase, l'explication dans la bulle, et de quoi agir au clic. */
export const hint = (seen, detail, onclick) => h('button', { type: 'button', class: 'lien', 'data-fk': 'mots-' + detail, 'aria-label': `${seen}. ${detail}`, onclick: () => { hideTip(); onclick(); }, ...telling(() => [h('span', null, detail)]) }, seen);

// Largeur réelle du conteneur : le graphique est redessiné quand elle change.
const sizes = new ResizeObserver((entries) => { for (const e of entries) e.target.redraw?.(e.contentRect.width); });
export function onWidth(el, draw) {
  let last = 0;
  el.redraw = (w) => { if (w && Math.abs(w - last) > 1) { last = w; draw(w); } };
  el.again = () => { if (last) draw(last); };
  sizes.observe(el);
}
