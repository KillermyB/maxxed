// La toile commune aux dessins à partager. Tout dépend du temps donné, jamais de l'horloge : chaque image se recalcule à l'identique.
import { h } from '../dom.js';
import { dessineAvatar } from '../avatar.js';
import { CARREAUX, PEAK } from '../logo.js';
import { zones } from './habillage.js';
import { clamp, mix } from './nombres.js';
import { english } from '../format.js';

export const TAILLES = { large: [1280, 720], carre: [1080, 1080], haut: [1080, 1920] };
export const PIC = '#d0ff41', SUR_PIC = '#171714', LIEN = 'maxxed.ch';
export const NUIT = { fond: '#0a0a0a', encre: '#f2f0e9', sourd: '#9b9b99', eteint: '#1a1a1a', puce: '#1c1c1c', barre: '#525252' };
export const JOUR = { fond: '#ffffff', encre: '#171714', sourd: '#6e6d66', eteint: '#f0f0ed', puce: '#f2f2f0', barre: '#c9c7bf' };

export { clamp, mix };
/** Avancement de a à z, en secondes. */
export const seg = (t, a, z) => clamp((t - a) / (z - a));
export const out = (x) => 1 - (1 - x) ** 4;
export const inout = (x) => (x < 0.5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2);
/** Le ressort de climb() : les mêmes rebonds que dans l'app. */
export const spring = (s) => (s <= 0 ? 0 : s > 0.9 ? 1 : 1 - Math.exp(-7.5 * s) * (Math.cos(9 * s) + (7.5 / 9) * Math.sin(9 * s)));
const smooth = (x) => x * x * (3 - 2 * x);
const DOUX = 1.2;
/** L'allure d'un compteur, de 0 à 1 en over secondes : il part doucement, file, puis se pose. */
export const pace = (t, over) => smooth(1 - (1 - clamp(t / over)) ** DOUX);
/** L'instant où cette allure atteint p : ce qui se pose pendant la montée arrive en même temps que son chiffre. */
export const reach = (p, over) => over * (1 - clamp(0.5 + Math.sin(Math.asin(1 - 2 * clamp(p)) / 3)) ** (1 / DOUX));
/** Une montée menée par la scène : chaque poids s'ajoute à son instant, en span secondes. */
export const tally = (weights, at, span = 0.3) => { const all = weights.reduce((n, v) => n + v, 0) || 1; return (t) => { let n = 0; weights.forEach((v, i) => { if (v > 0) n += v * smooth(seg(t, at(i), at(i) + span)); }); return n / all > 0.9999 ? 1 : n / all; }; };
/** Une cloche : 0, 1, puis 0, entre a et z. */
export const bell = (t, a, z) => Math.sin(Math.PI * seg(t, a, z));
/** Une lueur qui passe à l'instant at : elle s'allume d'un coup et s'éteint doucement. */
export const flash = (t, at) => { const x = t - at; return x <= 0 || x >= 0.9 ? 0 : Math.min(1, x / 0.05) * (1 - x / 0.9) ** 3; };
/** Hasard qui ne change jamais pour un même rang. */
export const chance = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** Couleurs des sources : celles de la feuille de style, dans le thème de l'image et non dans celui de l'écran. */
export function inks(light, classes) {
  const root = h('div', { 'data-couleurs': light ? 'clair' : 'sombre', hidden: true }), of = {};
  document.body.append(root);
  for (const c of classes) { const el = h('i', { class: c }); root.append(el); of[c] = getComputedStyle(el).color; }
  root.remove();
  return of;
}

let word = null;
/** Le logo texte est celui de l'en-tête de la page : une seule source, déjà validée. */
const letters = () => (word ??= [...document.querySelectorAll('.mot-maxxed path')].map((p) => ({ path: new Path2D(p.getAttribute('d')), last: !!p.closest('.envol'), pic: p.matches('.pic') })));

const widths = new Map();
/** Place de chaque lettre. L'interlettrage du canvas n'existe que depuis Safari 18.4 : il est calculé ici, pareil partout. */
function measure(g, s, font, tight) {
  const key = `${font}|${tight}|${s}`;
  if (!widths.has(key)) {
    if (widths.size > 1500) widths.clear();
    g.font = font;
    // Entre les milliers, l'espace fine garde sa place même quand les lettres se serrent.
    const xs = [0], size = parseFloat(font.slice(4)); let more = 0, loose = false;
    for (let i = 1; i <= s.length; i++) {
      const thin = s[i - 1] === '\u202f', x = g.measureText(s.slice(0, i)).width;
      if (thin) { const own = x + more - xs[i - 1], want = Math.max(own, size * 0.17); more += want - own; loose ||= want > own; } else if (s[i] !== ',' && s[i - 1] !== ',') more += tight;
      xs.push(x + more);
    }
    widths.set(key, { xs, w: s.length ? xs.at(-1) - tight : 0, loose });
  }
  return widths.get(key);
}

/** Les nombres d'un texte : la place de chaque chiffre, combien suivent la virgule, et la valeur sans elle. Dans « 24 sur 30 », seul le premier se compte. */
const NOMBRE = english ? /\d{1,3}(?:,\d{3}(?!\d))+(?:\.\d+)?|\d+(?:\.\d+)?/g : /\d{1,3}(?:[\u202f\u00a0 ]\d{3}(?!\d))+(?:,\d+)?|\d+(?:,\d+)?/g, POINT = english ? '.' : ',', read = new Map();
export function runs(text) {
  if (!read.has(text)) {
    if (read.size > 500) read.clear();
    const list = []; let end = 0;
    for (const { 0: s, index } of text.matchAll(NOMBRE)) {
      if (!(list.length && /^ \p{L}+ $/u.test(text.slice(end, index)))) { const at = [...s].flatMap((c, i) => (c >= '0' && c <= '9' ? [index + i] : [])), cut = s.indexOf(POINT); list.push({ at, dec: cut < 0 ? 0 : s.length - cut - 1, goal: +s.replace(/\D/g, '') }); }
      end = index + s.length;
    }
    read.set(text, list);
  }
  return read.get(text);
}

/** Un chiffre tourne en passant son cap : un quart juste avant, le reste juste après. Tous partagent cet instant, le nombre se lit donc juste. */
const ROULE = [0.045, 0.085];
/** Le chiffre du moment et ce qu'on voit déjà du suivant. value(t) : la valeur, en unités de ce chiffre. rate : combien il en passe par seconde. */
export function turning(value, t, rate) {
  const low = Math.floor(value(t) + 1e-9), slow = Math.min(1, 3 / Math.max(1e-9, rate));
  // Un chiffre qui file ne roule plus : il saute, sinon l'œil n'y lit qu'un tremblement.
  if (rate > 18) return { low, part: 0 };
  const [before, after] = ROULE.map((v) => v * slow), cross = (goal, a, b) => { for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (value(m) < goal - 1e-9) a = m; else b = m; } return b; };
  if (low >= 1 && value(t - after) < low - 1e-9) return { low: low - 1, part: mix(0.25, 1, 1 - (1 - clamp((t - cross(low, t - after, t)) / after)) ** 2) };
  if (value(t + before) >= low + 1 - 1e-9) return { low, part: 0.25 * smooth(clamp(1 - (cross(low + 1, t, t + before) - t) / before)) };
  return { low, part: 0 };
}

/** La police des cartes Promethee, à côté de celles de l'app. */
const POLICES = { titre: '"DM Sans"' };

/** place : l'image sera postée sur Promethee, on lui laisse ses trois zones (habillage.js). */
export function toile({ format, light, ink, avatar, name, palette, place = false }) {
  const [w, hh] = TAILLES[format], C = palette ?? (light ? JOUR : NUIT), wide = format === 'large', mx = wide ? 56 : 72, my = { large: 44, carre: 64, haut: 132 }[format];
  const Z = zones(w, hh), lead = Math.round(Z.bandeau.x + Z.bandeau.w + (wide ? 22 : 30)), line = Z.rapport.y + Z.rapport.h / 2;
  const layers = new Map();
  let g;
  const face = (size, weight, mono, font) => `${weight} ${size}px ${font ? `${POLICES[font]}, Arial, sans-serif` : mono ? '"Geist Mono", ui-monospace, monospace' : 'Geist, Arial, sans-serif'}`;
  const s = {
    w, h: hh, C, ink, format, wide, light, mx, my, place, Z, lead, line, named: !!(avatar || name), avatar, name, use(ctx, k) { g = s.g = ctx; s.k = k; },
    box(x, y, bw, bh, r, color) { if (!(bw > 0 && bh > 0)) return; g.fillStyle = color; g.beginPath(); g.roundRect(x, y, bw, bh, Math.min(r, bw / 2, bh / 2)); g.fill(); },
    /** Beaucoup de cellules d'une même couleur, en un seul remplissage. */
    cells(color, list, r) { if (!list.length) return; g.fillStyle = color; g.beginPath(); for (const [x, y, bw, bh] of list) if (r > 1.2) g.roundRect(x, y, bw, bh, Math.min(r, bw / 2, bh / 2)); else g.rect(x, y, bw, bh); g.fill(); },
    /** Ce qui ne bouge pas est dessiné une fois : des centaines de cellules éteintes coûteraient plus que tout le reste. */
    layer(key, draw) {
      if (layers.get(key)?.k !== s.k) { const c = document.createElement('canvas'), was = g; c.width = Math.round(w * s.k); c.height = Math.round(hh * s.k); g = s.g = c.getContext('2d'); g.setTransform(s.k, 0, 0, s.k, 0, 0); draw(); layers.set(key, { k: s.k, c }); g = s.g = was; }
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(layers.get(key).c, 0, 0); g.restore();
    },
    width: (text, { size, weight = 500, mono = false, tight = 0, font }) => measure(g, text, face(size, weight, mono, font), tight * size).w,
    /** La plus grande taille qui tient dans max. */
    fit(text, max, o) { const width = s.width(text, o); return width > max ? Math.floor((o.size * max) / width) : o.size; },
    /** Place à laisser sous un nombre : la virgule descend sous la ligne. */
    dip: (text, size) => (text.includes(',') ? size * 0.09 : 0),
    /** part : les lettres montent l'une après l'autre. tight : en fraction de la taille. max : coupe avec « … ». */
    text(text, x, y, { size = 24, weight = 500, color = C.encre, align = 'left', mono = false, tight = 0, max, part = 1, alpha = 1, font: police } = {}) {
      const font = face(size, weight, mono, police);
      let m = measure(g, text, font, tight * size);
      if (max && m.w > max) { let cut = text; while (cut.length > 1 && measure(g, cut + '…', font, tight * size).w > max) cut = cut.slice(0, -1); text = cut.trimEnd() + '…'; m = measure(g, text, font, tight * size); }
      const x0 = x - (align === 'right' ? m.w : align === 'center' ? m.w / 2 : 0);
      if (part <= 0) return m.w;
      g.font = font; g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      if (part >= 1 && !tight && !m.loose) { g.globalAlpha = alpha; g.fillText(text, x0, y); }
      else for (let i = 0; i < text.length; i++) {
        const k = part >= 1 ? 1 : out(clamp(part * (1 + 0.5) - (0.5 * i) / text.length));
        if (text[i].trim() && k > 0) { g.globalAlpha = alpha * k; g.fillText(text[i], x0 + m.xs[i], y + (1 - k) * size * 0.45); }
      }
      g.globalAlpha = 1;
      return m.w;
    },
    /** Compteur : il part de zéro et grimpe jusqu'au nombre écrit, comme un compteur kilométrique ; les chiffres de gauche n'arrivent qu'à leur tour. over : la durée de la montée. rise(t) : son avancée, quand la scène la mène. before : [largeur, dessin] de ce qui reste collé devant. Renvoie la largeur du moment. */
    count(text, x, y, t, { size, weight = 600, color = C.encre, align = 'left', tight = -0.05, font: police, over = 1.9, rise = (q) => pace(q - 0.15, over), before } = {}) {
      const font = face(size, weight, false, police), pull = tight * size, m = measure(g, text, font, pull), lead = before?.[0] ?? 0, p = t <= 0 ? 0 : clamp(rise(t)), high = size * 0.8;
      const wide = (c) => measure(g, c, font, 0).w, slots = [...text].map((c, i) => ({ c, adv: m.xs[i + 1] - m.xs[i], open: 1 }));
      const done = (u) => (u <= 0 ? 0 : clamp(rise(u)));
      if (p < 1 || done(t - ROULE[1]) < 1) {
        const speed = 60 * (p - done(t - 1 / 60)), tab = wide('0') + pull, settle = smooth(seg(p, 0.82, 1));
        for (const run of runs(text)) {
          const v = run.goal * p, fast = run.goal * speed;
          run.at.forEach((i, n) => {
            const place = run.at.length - 1 - n, unit = 10 ** place, turns = v / unit, rate = fast / unit, o = slots[i], roll = turning((u) => (run.goal * done(u)) / unit, t, rate); let { low, part } = roll;
            // Un chiffre de tête ne se lit jamais avant son tour : sa place s'ouvre un peu avant, vide, et il y monte quand les autres repassent à zéro.
            o.head = low < 1 && place > run.dec; o.open = 1;
            if (o.head && turns < 1 - 1e-9) { const next = (run.goal * done(t + 0.1)) / unit; o.open = next > 1 ? smooth(clamp((next - 1) / Math.max(1e-9, next - turns))) : 0; part = 0; }
            o.low = low; o.part = part; // Lent, un chiffre prend sa propre largeur, pour qu'un 0 ne morde jamais sur un 1 ; rapide, une largeur égale, pour que le nombre ne tremble pas.
            const own = mix(wide(String(low % 10)), wide(String((low + 1) % 10)), o.head ? 1 : part) + pull;
            o.adv = mix(mix(own, tab, smooth(seg(rate, 2, 9))), o.adv, settle * (low % 10 === +o.c ? 1 - part : (low + 1) % 10 === +o.c ? part : 0)) * o.open;
            if (n && run.at[n - 1] < i - 1 && place >= run.dec) { slots[i - 1].open = slots[run.at[n - 1]].open; slots[i - 1].adv *= slots[i - 1].open; }
          });
        }
      }
      const all = lead + slots.reduce((n, o) => n + o.adv, 0) - pull, z = all > 0 ? clamp(((before ? 1.35 : 1.03) * (lead + m.w)) / all, 0.5) : 1; let at = x - (align === 'right' ? all : align === 'center' ? all / 2 : 0);
      if (t <= 0) return all * z;
      const shown = out(seg(t, 0, 0.3));
      // En route, des chiffres larges peuvent dépasser la place du nombre fini : le tout se resserre un peu.
      g.save(); g.translate(x, y); g.scale(z, z); g.translate(-x, -y);
      if (before) { before[1](at); at += lead; }
      g.font = font; g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      for (const o of slots) {
        const mid = at + (o.adv - pull * o.open) / 2, put = (c, dy, a) => { if (a <= 0.01) return; g.globalAlpha = a * shown; g.fillText(c, mid - wide(c) / 2, y + dy * high); };
        const rolls = o.low != null && o.part > 0; if (rolls) { g.save(); g.beginPath(); g.rect(at - size, y - size * 0.77, o.adv + 2 * size, size * 0.8); g.clip(); }
        if (o.low == null) { if (o.c.trim() && o.open > 0) { g.globalAlpha = o.open * shown; g.fillText(o.c, at, y); } }
        else if (o.open > 0) { if (!o.head) put(String(o.low % 10), -o.part, 1 - o.part * o.part); if (o.part > 0) put(String((o.low + 1) % 10), 1 - o.part, (1 - (1 - o.part) ** 2) * (o.head ? smooth(seg(o.part, 0.48, 0.72)) : 1)); }
        if (rolls) g.restore();
        at += o.adv;
      }
      g.restore(); g.globalAlpha = 1;
      return all * z;
    },
    /** Mot surligné de l'app : l'encre s'ouvre de gauche à droite, le mot est dessus. Renvoie sa largeur. */
    mark(text, x, y, t, { size, align = 'left', pad = 0.2, roll = true, over = 1.6, rise } = {}) {
      const o = { size, weight: 600, tight: -0.04 }, tw = s.width(text, o), bw = tw + 2 * pad * size, bh = size * 1.12, left = x - (align === 'right' ? bw : align === 'center' ? bw / 2 : 0), k = out(seg(t, 0, 0.4));
      if (k <= 0) return bw;
      s.box(left, y - size * 0.92, bw * k, bh, size * 0.09, C.encre);
      g.save(); g.beginPath(); g.rect(left, y - size * 0.92, bw * k, bh); g.clip();
      if (roll) s.count(text, left + bw / 2, y, t - 0.05, { ...o, color: C.fond, align: 'center', over, rise }); else s.text(text, left + pad * size, y, { ...o, color: C.fond });
      g.restore();
      return bw;
    },
    /** Étiquette citron, réservée au sommet et à ce qui vient de tomber. */
    pill(text, x, y, t, { size = 24, align = 'center', turn = 0 } = {}) {
      const k = spring(t); if (k <= 0) return 0;
      const bw = s.width(text, { size, weight: 600, tight: -0.02 }) + size * 0.9, bh = size * 1.55, cx = align === 'center' ? x : align === 'right' ? x - bw / 2 : x + bw / 2;
      g.save(); g.translate(cx, y); g.rotate(turn * (2 - k)); g.scale(mix(0.4, 1, k), mix(0.4, 1, k)); g.globalAlpha = clamp(t / 0.08);
      s.box(-bw / 2, -bh / 2, bw, bh, bh * 0.3, PIC); g.restore();
      { g.save(); g.translate(cx, y); g.rotate(turn * (2 - k)); g.scale(mix(0.4, 1, k), mix(0.4, 1, k)); s.text(text, 0, size * 0.35, { size, weight: 600, tight: -0.02, color: SUR_PIC, align: 'center', alpha: clamp(t / 0.08) }); g.restore(); }
      return bw;
    },
    /** Jeton du logo : une encre, et la colonne du sommet en lime. */
    token(x, y, side, t) {
      g.save(); g.translate(x, y); g.scale(side / 612, side / 612); g.beginPath(); g.arc(306, 306, 306, 0, 7); g.clip();
      const on = [], peak = [], off = [];
      for (const k of CARREAUX) (k.on && spring(t - k.c * 0.03) * 9 > k.r ? (k.c === PEAK ? peak : on) : off).push([k.x, k.y, k.w, k.h]);
      s.cells(C.encre, on, 11); s.cells(PIC, peak, 11); g.globalAlpha = 0.16; s.cells(C.encre, off, 11);
      g.restore();
    },
    /** Le nom : les lettres poussent, le bout du d touche le plafond. pull : le d s'étire. */
    word(x, base, high, t, { color = C.encre, align = 'left', pull = 0 } = {}) {
      const k = high / 612, ww = 2017.58 * k; let i = 0;
      const left = align === 'center' ? x - ww / 2 : align === 'right' ? x - ww : x;
      for (const l of letters()) {
        const up = spring(t - (l.last ? 5 : i++) * 0.045) * (l.last ? 1 + pull * 0.16 : 1); if (up <= 0) continue;
        g.save(); g.translate(left, base); g.scale(k, k * up); g.translate(0, -612); g.fillStyle = l.pic ? PIC : color; g.fill(l.path, 'evenodd'); g.restore();
      }
      return ww;
    },
    /** Haut : qui, et quelle période. Pour Promethee, tout se lit à droite du bandeau. */
    head(period, t, { side: where = 'right', from = 0, edge = w - mx } = {}) {
      const side = wide ? (place ? 64 : 52) : 88, y = place ? { large: 54, carre: 86, haut: 142 }[format] - side / 2 : my, x0 = place ? lead : mx, size = wide ? 24 : 32, k = out(seg(t, 0, 0.4));
      if (avatar) {
        const blink = [1.35, 1.6, 4.4].reduce((n, at) => Math.min(n, Math.abs(t - at) < 0.09 ? Math.abs(t - at) / 0.09 : 1), 1);
        g.save(); g.translate(x0 + side / 2, y + side / 2); g.scale(mix(0.7, 1, spring(t + 0.1)), mix(0.7, 1, spring(t + 0.1)));
        dessineAvatar(g, -side / 2, -side / 2, side, { theme: light ? 'clair' : 'sombre', part: clamp(spring(t), 0, 1.08), yeux: blink }); g.restore();
      }
      const base = y + side / 2 + size * 0.35;
      let x = x0 + (avatar ? side + size * 0.7 : 0);
      const left = place || where === 'left' || (!avatar && !name);
      if (name) x += s.text(name, x, base, { size: size * 1.08, weight: 600, tight: -0.02, max: Math.min(w * 0.4, left ? edge - x - size * 0.6 - s.width(period, { size }) : w), alpha: k }) + size * 0.6;
      s.text(period, left ? x : w - mx, base, { size, color: C.sourd, align: left ? 'left' : 'right', max: left ? edge - x : w * 0.42, alpha: out(seg(t, from, from + 0.4)) });
    },
    /** Le salut : juste avant la fin, le bout du d s'étire une dernière fois. */
    bye: (t) => (s.end ? bell(t, s.end - 1.45, s.end - 0.75) : 0),
    /** Bas : la signature. */
    foot(t, pull = 0) {
      pull += s.bye(t);
      // Pour Promethee, elle se range de part et d'autre du rapport, sur sa ligne ; en vertical il prend toute la largeur, elle passe au-dessus.
      const beside = place && format !== 'haut', high = wide ? 30 : beside ? 36 : 42, size = wide ? 22 : 30, base = beside ? line + high * 0.42 : hh - my - (place ? 12 : 0);
      s.token(mx, base - high * 0.84, high * 0.84, t); s.word(mx + high * 1.12, base, high, t, { pull });
      s.text(LIEN, w - mx, beside ? line + size * 0.35 : base - 1, { size, mono: true, color: C.sourd, align: 'right', alpha: out(seg(t, 0.1, 0.5)) });
    },
    legend(items, x, y, t, { size = 22, align = 'left', gap = 1.3, max = w, font } = {}) {
      const full = items.reduce((n, i) => n + size * 1.09 + s.width(i.name, { size, font }), (items.length - 1) * size * gap); if (full > max) size *= max / full;
      const dot = size * 0.64, each = items.map((i) => dot + size * 0.45 + s.width(i.name, { size, font })), all = each.reduce((n, v) => n + v, 0) + (items.length - 1) * size * gap;
      let at = x - (align === 'right' ? all : align === 'center' ? all / 2 : 0);
      items.forEach((it, i) => {
        const k = seg(t, i * 0.09, i * 0.09 + 0.35); if (k > 0) { const z = spring(k * 0.9); s.box(at + (dot * (1 - z)) / 2, y - dot + (dot * (1 - z)) / 2, dot * z, dot * z, dot * 0.24, it.color); s.text(it.name, at + dot + size * 0.45, y, { size, color: C.sourd, part: k, font }); }
        at += each[i] + size * gap;
      });
      return all;
    },
  };
  return s;
}
