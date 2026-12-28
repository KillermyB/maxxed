// L'anglais se fait à la sortie : le code reste écrit en français, et la page servie voit ses textes remplacés par ceux de anglais.js.
// Une phrase sans traduction reste en français ; test/anglais.test.js la signale.
import { EN } from './anglais.js';

const NAME = /[\w$.]/;
const cook = (s) => s.replace(/\\(?:u\{([\da-f]+)\}|u([\da-f]{4})|x([\da-f]{2})|(\r?\n)|([^]))/gi, (_, a, b, c, nl, o) => (a || b || c ? String.fromCodePoint(parseInt(a ?? b ?? c, 16)) : nl ? '' : { n: '\n', t: '\t', r: '\r', 0: '\0' }[o] ?? o));

/** Les chaînes et les gabarits d'un fichier JavaScript, sans les commentaires ni les expressions régulières. « Il reste ${n} jours » se lit « Il reste {0} jours ».
 *  Rend [{ text, start, end, holes: [[début, fin]…], call, prop, after }] : call est la fonction qui reçoit la chaîne, prop le nom de la propriété, after ce qui précède. */
export function literals(code) {
  const out = [], calls = [];
  let i = 0;
  const wordBefore = (at) => { let k = at; while (k > 0 && NAME.test(code[k - 1])) k--; return code.slice(k, at); };
  const note = (start) => { const left = code.slice(Math.max(0, start - 40), start).trimEnd(); return { start, call: calls.at(-1) ?? '', prop: /([\w$-]+)['"]?\s*:$/.exec(left)?.[1] ?? '', after: left.slice(-4) }; };
  function string(q) {
    const own = note(i++);
    while (code[i] !== q) i += code[i] === '\\' ? 2 : 1;
    out.push({ ...own, text: cook(code.slice(own.start + 1, i)), end: ++i, holes: [] });
  }
  function template() {
    const own = { ...note(i++), text: '', holes: [] };
    out.push(own);
    let from = i;
    while (code[i] !== '`') {
      if (code[i] === '\\') i += 2;
      else if (code[i] === '$' && code[i + 1] === '{') {
        own.text += cook(code.slice(from, i)) + `{${own.holes.length}}`;
        const hole = [i + 2, 0]; own.holes.push(hole);
        i += 2; calls.push(''); walk(true); calls.pop(); hole[1] = i; from = ++i;
      } else i++;
    }
    own.text += cook(code.slice(from, i)); own.end = ++i;
  }
  /** Une barre ouvre une expression régulière là où une valeur est attendue. */
  const wantsValue = (last) => !last || /[(,=:[!&|?{};+\-*%~^<>]$/.test(last) || /(^|[^\w$.])(return|typeof|case|of|in|delete|void|throw|new|await|yield|else)$/.test(last);
  function walk(inside) {
    let depth = 0, last = '';
    while (i < code.length) {
      const c = code[i], next = code[i + 1];
      if (c === '/' && next === '/') { while (i < code.length && code[i] !== '\n') i++; continue; }
      if (c === '/' && next === '*') { i = code.indexOf('*/', i) + 2; continue; }
      if (c === "'" || c === '"') { string(c); last = '"'; continue; }
      if (c === '`') { template(); last = '"'; continue; }
      if (c === '/' && wantsValue(last.trimEnd())) {
        for (let set = false; code[++i] !== '/' || set;) { if (code[i] === '\\') i++; else if (code[i] === '[') set = true; else if (code[i] === ']') set = false; }
        i++; last = '"'; continue;
      }
      if (c === '(') calls.push(wordBefore(i)); else if (c === ')') calls.pop();
      if (c === '{') depth++;
      if (c === '}' && !depth--) { if (inside) return; depth = 0; }
      last = (/\s/.test(c) ? last.trimEnd() + ' ' : last.endsWith(' ') && !/[\w$] $/.test(last) ? last.trimEnd() + c : last + c).slice(-16);
      i++;
    }
  }
  walk(false);
  return out;
}

const own = (o, k) => (o && Object.hasOwn(o, k) ? o[k] : undefined);
/** La traduction d'une chaîne : celle de son fichier, celle de la fonction qui la reçoit (« plural>jour »), puis celle de tous. Un identifiant n'en a jamais. */
const IDS = new Set(['id', 'class', 'data-fk', 'kind', 'theme', 'type', 'role']);
export const englishFor = ({ text, call, prop = '' }, file = '') => (IDS.has(prop) ? undefined : own(EN.fichiers[file], text) ?? own(EN.textes, `${call.split('.').at(-1)}>${text}`) ?? own(EN.textes, text));

const HOLE = /\{(\d)(?:\|([^|}]*)\|([^|}]*))?\}/g;
const quoted = (s) => s.replace(/[\\`]|\$\{/g, '\\$&').replace(/\n/g, '\\n');
/** Un fichier de la page, ses textes en anglais. file : son chemin sous public, « js/views.js ». */
export function traduireJs(code, file) {
  const list = literals(code);
  let k = 0;
  const range = (from, to) => {
    let out = '', at = from;
    while (k < list.length && list[k].start < to) {
      const l = list[k++], said = englishFor(l, file), holes = l.holes.map(([a, z]) => range(a, z));
      out += code.slice(at, l.start); at = l.end;
      if (said === undefined) { let from0 = l.start; l.holes.forEach(([a, z], n) => { out += code.slice(from0, a) + holes[n]; from0 = z; }); out += code.slice(from0, l.end); continue; }
      // Une clé d'objet garde des guillemets simples ; un gabarit reprend ses valeurs, dans l'ordre de la phrase anglaise. {0|day|days} suit le nombre.
      if (!holes.length) { out += JSON.stringify(said); continue; }
      let text = '', from1 = 0;
      for (const m of said.matchAll(HOLE)) { text += quoted(said.slice(from1, m.index)) + '${' + (m[2] === undefined ? holes[m[1]] : `Number(${holes[m[1]]}) === 1 ? ${JSON.stringify(m[2])} : ${JSON.stringify(m[3])}`) + '}'; from1 = m.index + m[0].length; }
      out += '`' + text + quoted(said.slice(from1)) + '`';
    }
    return out + code.slice(at, to);
  };
  return range(0, code.length);
}

/** Une page : sa langue, ses textes et ce qu'en lit un lecteur d'écran. */
export function traduireHtml(html, file) {
  const say = (s) => own(EN.fichiers[file], s) ?? own(EN.textes, s) ?? dire(s);
  return html.replace(/<html lang="fr"/, '<html lang="en"').replace(/<(script|style)\b[^]*?<\/\1>|<[^>]*>|[^<]+/g, (part, raw) => (raw ? part
    : part[0] === '<' ? part.replace(/ (aria-label|title|placeholder|alt)="([^"]*)"/g, (_, k, v) => ` ${k}="${say(v)}"`) : part.replace(/\S(?:[^]*\S)?/, say)));
}

/* Les messages du service sont écrits en français, parfois gardés tels quels dans la base : ils sont traduits au moment de partir vers la page. */

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const ENGLISH_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const day = /^(\d{1,2})(?:er|\.)? (\p{L}+)$/u, count = /^\d{1,3}(?:[\s\u00a0\u202f]\d{3})*$/;
let patterns = null;
/** Les phrases à trous du dictionnaire, de la plus précise à la plus vague. */
const service = () => (patterns ??= Object.entries(EN.service).filter(([k]) => /\{\d\}/.test(k)).map(([k, said]) => {
  const order = [...k.matchAll(/\{(\d)\}/g)].map((m) => m[1]);
  return { said, order, weight: k.replace(/\{\d\}/g, '').length, shape: new RegExp('^' + k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d\}/g, '([^]+?)') + '$') };
}).sort((a, b) => b.weight - a.weight));

/** Un message du service en anglais. Ce qui n'est pas dans le dictionnaire, un nom de projet par exemple, passe tel quel. */
export function dire(text) {
  if (typeof text !== 'string' || !text) return text;
  const exact = own(EN.service, text);
  if (exact !== undefined) return exact;
  // Le journal d'une analyse : « codex : message ; opencode : message ».
  if (/^[\w-]+ : /.test(text)) return text.split(' ; ').map((s) => { const [who, ...said] = s.split(' : '); return said.length ? `${who}: ${dire(said.join(' : '))}` : s; }).join('; ');
  if (count.test(text)) return text.replace(/\D/g, ',');
  const date = day.exec(text), month = date ? MONTHS.indexOf(date[2]) : -1;
  if (month >= 0) return `${ENGLISH_MONTHS[month]} ${date[1]}`;
  const time = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (time) return `${time[1] % 12 || 12}${time[2] === '00' ? '' : `:${time[2]}`}\u00a0${time[1] < 12 ? 'AM' : 'PM'}`;
  // Phrase par phrase : le dictionnaire n'en connaît qu'une à la fois.
  const parts = text.split(/(?<=[.!?]) (?=[\p{Lu}«]|conversations\.json)/u);
  if (parts.length > 1) return parts.map(dire).join(' ');
  for (const { said, order, shape } of service()) {
    const m = shape.exec(text);
    if (m) return said.replace(HOLE, (_, n, one, many) => { const got = m[order.indexOf(n) + 1]; return one === undefined ? dire(got) : got.replace(/\D/g, '') === '1' ? one : many; });
  }
  return text;
}

const label = (x) => ({ ...x, label: dire(x.label) });
/** Les champs écrits par Maxxed dans chaque réponse. Le reste vient de la personne ou de ses outils et n'est jamais touché. */
const FIELDS = {
  '/api/overview': (o) => ({ ...o, ...(o.byKind && { byKind: o.byKind.map(label) }) }),
  '/api/coverage': (o) => ({ ...o, items: o.items.map((i) => ({ ...label(i), detail: dire(i.detail), action: i.action && label(i.action) })) }),
  '/api/limits': (l) => l.map(label),
  '/api/alertes': (l) => (Array.isArray(l) ? l.map((a) => ({ ...a, title: dire(a.title), text: dire(a.text) })) : l),
  '/api/pricing': (p) => ({ ...p, models: p.models.map((m) => (m.note ? { ...m, note: dire(m.note) } : m)) }),
  '/api/updates': (u) => ({ ...u, error: dire(u.error), pricing: { ...u.pricing, error: dire(u.pricing.error) } }),
};
export function traduireReponse(path, out) {
  // Un refus n'a que son message. Les mises à jour, elles, peuvent en porter deux à la fois.
  if (out && typeof out.error === 'string' && !out.pricing) return { ...out, error: dire(out.error) };
  return Object.hasOwn(FIELDS, path) ? FIELDS[path](out) : out;
}
