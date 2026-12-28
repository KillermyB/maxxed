/** La langue de la page, posée par le service sur <html>. Les textes arrivent déjà traduits (src/traduire.js) : il ne reste ici que les nombres, les dates et l'ordre des mots. */
export const english = globalThis.document?.documentElement?.lang === 'en';
const money = { currency: 'USD', rate: 1 };
const SYMBOL = { USD: '$', CHF: 'CHF', EUR: '€' };
const nb = (min, max) => new Intl.NumberFormat(english ? 'en-US' : 'fr-FR', { minimumFractionDigits: min, maximumFractionDigits: max });
const n0 = nb(0, 0), n1 = nb(0, 1), n2 = nb(2, 2), n3 = nb(0, 3);
const SP = '\u00a0';

export function setCurrency(settings) {
  money.currency = SYMBOL[settings.displayCurrency] ? settings.displayCurrency : 'USD';
  money.rate = money.currency === 'USD' ? 1 : Number(settings.fxRate) || 1;
}
export const symbol = () => SYMBOL[money.currency];
/** « 25 $ » ou « $25 ». */
const signed = (text, sign = symbol()) => (english ? text.replace(/^([<-]?)/, `$1${sign === 'CHF' ? sign + SP : sign.replace('$', '$$$$')}`) : text + SP + sign);
/** Un montant écrit en deux tailles : [ce qui se lit avant le nombre, le nombre, ce qui se lit après]. */
export const parts = (text) => (english ? [...(/^(<?(?:CHF\u00a0|[$€]))(.*)$/.exec(text)?.slice(1) ?? ['', text]), ''] : ['', ...(/^(.*)(\u00a0[^\u00a0]+)$/.exec(text)?.slice(1) ?? [text, ''])]);
export const toUsd = (v) => v / money.rate;
export const fromUsd = (v) => v * money.rate;

const BILLION = english ? 'B' : 'Md', GAP = english ? '' : SP;
/** Au-delà de dix millions, un montant se lit et se range mieux arrondi : 25,4 Md. */
const compact = (v) => { const [div, unit] = Math.abs(v) >= 999.5e6 ? [1e9, BILLION] : [1e6, 'M'], x = v / div; return (Math.abs(x) >= 100 ? n0 : n1).format(x) + GAP + unit; };
export function amount(usd) {
  const v = (Number(usd) || 0) * money.rate, a = Math.abs(v);
  if (a >= 1e7) return compact(v);
  if (a === 0) return '0';
  if (a < 0.01) return english ? '<0.01' : '< 0,01';
  return (a >= 100 ? n0 : n2).format(v);
}
/** Écart entre deux montants tels qu'ils s'affichent : 1 327 $ moins 118 $ donne 1 209 $, pas 1 208 $. */
export const gap = (a, b) => { const shown = (usd) => { const v = usd * money.rate; return Math.abs(v) < 100 ? Math.round(v * 100) / 100 : Math.round(v); }; return (shown(a) - shown(b)) / money.rate; };
export const cost = (usd) => signed(amount(usd));
export const usd = (v) => signed((Number.isInteger(v) ? n0 : n2).format(v), '$');
export const rate = (v) => n3.format(v);
export function axisCost(v) {
  const x = v * money.rate;
  if (x >= 1e6) return signed(compact(x));
  return signed((x >= 10 || Number.isInteger(Math.round(x * 1e6) / 1e6) ? n0 : n2).format(x));
}

export function tokens(n) {
  n = Number(n) || 0;
  for (const [div, unit] of [[1e9, BILLION], [1e6, 'M'], [1e3, english ? 'K' : 'k']]) {
    if (n >= div * 0.9995) { const v = n / div; return (v >= 100 ? n0 : n1).format(v) + GAP + unit; }
  }
  return n0.format(n);
}
export const int = (n) => n0.format(Number(n) || 0);
export const times = (r) => '×' + GAP + (r >= 10 ? n0 : n1).format(r);
export const pct = (r) => (r > 0 && r < 0.01 ? (english ? '<1' : '< 1') : n0.format(r * 100)) + GAP + '%';
const together = new Intl.ListFormat(english ? 'en-GB' : 'fr', { type: 'conjunction' });
export const list = (names) => together.format(names);
export const plural = (n, one, many = one + 's') => int(n) + SP + ((english ? Math.abs(n) === 1 : Math.abs(n) < 2) ? one : many);

const D = (o) => new Intl.DateTimeFormat(english ? 'en-US' : 'fr-CH', o);
const short = D({ day: 'numeric', month: 'short' }), full = D({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const withYear = D({ day: 'numeric', month: 'short', year: 'numeric' }), month = D({ month: 'short', year: 'numeric' }), monthOnly = D({ month: 'short' }), monthLong = D({ month: 'long', year: 'numeric' });
const time = D({ hour: english ? 'numeric' : '2-digit', minute: '2-digit' });
export const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return iso(d); };
/** « 1er janvier » : Intl écrit « 1 janvier » en français. */
const first = (text) => (english ? text : text.replace(/(^|\D)1(?=[ \u00a0]\p{L})/u, '$11er'));
export const dayShort = (s) => first(short.format(parseDay(s)));
export const dayFull = (s) => first(full.format(parseDay(s)));
export const dayYear = (s) => first(withYear.format(parseDay(s)));
export const monthShort = (s) => monthOnly.format(parseDay(s));
export const monthYear = (s) => month.format(parseDay(s));
export const monthFull = (s) => monthLong.format(parseDay(s));
export const clock = (ms) => time.format(new Date(ms)).replace('\u202f', SP);
/** Ce qu'on relit dans un champ : la virgule en français, le point en anglais. */
export const typed = (v) => (english ? String(v) : String(v).replace('.', ','));
/** « 4,2 », sans le signe : la phrase dit « fois ». */
export const fold = (r) => times(r).replace(/^×\u00a0?/, '');
/** Une heure de la journée : « 14 h », « 2 PM ». */
export const hour = (n) => (english ? `${n % 12 || 12} ${n % 24 < 12 ? 'AM' : 'PM'}` : `${n} h`);
/** « 14 h à 15 h ». */
export const hourSpan = (n) => `${hour(n)} à ${hour(n + 1)}`;
export const stamp = (ms) => `${first(withYear.format(new Date(ms)))}, ${clock(ms)}`;
export function duration(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return 'moins d’une minute';
  if (m < 60) return `${m}${SP}min`;
  if (english && m < 2880) return `${Math.floor(m / 60)}h${m % 60 ? `${SP}${m % 60}m` : ''}`;
  if (m < 2880) return `${Math.floor(m / 60)}${SP}h${SP}${String(m % 60).padStart(2, '0')}`;
  return plural(Math.round(m / 1440), 'jour');
}
/** Un nom de projet donné par Maxxed plutôt que par la personne. */
const GIVEN = [[/^Sans projet$/, 'No project'], [/^Dossier personnel$/, 'Home folder'], [/^Codex \(hors projet\)$/, 'Codex (no project)'], [/^Fils absents du rapport collé$/, 'Threads missing from the pasted report'], [/^Brouillon du (.+)$/, 'Draft from $1']];
export const project = (name) => (english && name ? GIVEN.reduce((s, [fr, en]) => s.replace(fr, en), name) : name);
export const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
