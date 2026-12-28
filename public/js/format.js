const money = { currency: 'USD', rate: 1 };
const SYMBOL = { USD: '$', CHF: 'CHF', EUR: '€' };
const nb = (min, max) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: min, maximumFractionDigits: max });
const n0 = nb(0, 0), n1 = nb(0, 1), n2 = nb(2, 2), n3 = nb(0, 3);
const SP = '\u00a0';

export function setCurrency(settings) {
  money.currency = SYMBOL[settings.displayCurrency] ? settings.displayCurrency : 'USD';
  money.rate = money.currency === 'USD' ? 1 : Number(settings.fxRate) || 1;
}
export const symbol = () => SYMBOL[money.currency];
export const toUsd = (v) => v / money.rate;
export const fromUsd = (v) => v * money.rate;

/** Au-delà de dix millions, un montant se lit et se range mieux arrondi : 25,4 Md. */
const compact = (v) => { const [div, unit] = Math.abs(v) >= 999.5e6 ? [1e9, 'Md'] : [1e6, 'M'], x = v / div; return (Math.abs(x) >= 100 ? n0 : n1).format(x) + SP + unit; };
export function amount(usd) {
  const v = (Number(usd) || 0) * money.rate, a = Math.abs(v);
  if (a >= 1e7) return compact(v);
  if (a === 0) return '0';
  if (a < 0.01) return '< 0,01';
  return (a >= 100 ? n0 : n2).format(v);
}
/** Écart entre deux montants tels qu'ils s'affichent : 1 327 $ moins 118 $ donne 1 209 $, pas 1 208 $. */
export const gap = (a, b) => { const shown = (usd) => { const v = usd * money.rate; return Math.abs(v) < 100 ? Math.round(v * 100) / 100 : Math.round(v); }; return (shown(a) - shown(b)) / money.rate; };
export const cost = (usd) => amount(usd) + SP + symbol();
export const usd = (v) => (Number.isInteger(v) ? n0 : n2).format(v) + SP + '$';
export const rate = (v) => n3.format(v);
export function axisCost(v) {
  const x = v * money.rate;
  if (x >= 1e6) return compact(x) + SP + symbol();
  return (x >= 10 || Number.isInteger(Math.round(x * 1e6) / 1e6) ? n0 : n2).format(x) + SP + symbol();
}

export function tokens(n) {
  n = Number(n) || 0;
  for (const [div, unit] of [[1e9, 'Md'], [1e6, 'M'], [1e3, 'k']]) {
    if (n >= div * 0.9995) { const v = n / div; return (v >= 100 ? n0 : n1).format(v) + SP + unit; }
  }
  return n0.format(n);
}
export const int = (n) => n0.format(Number(n) || 0);
export const times = (r) => '×' + SP + (r >= 10 ? n0 : n1).format(r);
export const pct = (r) => (r > 0 && r < 0.01 ? '< 1' : n0.format(r * 100)) + SP + '%';
const together = new Intl.ListFormat('fr', { type: 'conjunction' });
export const list = (names) => together.format(names);
export const plural = (n, one, many = one + 's') => int(n) + SP + (Math.abs(n) < 2 ? one : many);

const D = (o) => new Intl.DateTimeFormat('fr-CH', o);
const short = D({ day: 'numeric', month: 'short' }), full = D({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const withYear = D({ day: 'numeric', month: 'short', year: 'numeric' }), month = D({ month: 'short', year: 'numeric' }), monthOnly = D({ month: 'short' }), monthLong = D({ month: 'long', year: 'numeric' });
const time = D({ hour: '2-digit', minute: '2-digit' });
export const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return iso(d); };
export const dayShort = (s) => short.format(parseDay(s));
export const dayFull = (s) => full.format(parseDay(s));
export const dayYear = (s) => withYear.format(parseDay(s));
export const monthShort = (s) => monthOnly.format(parseDay(s));
export const monthYear = (s) => month.format(parseDay(s));
export const monthFull = (s) => monthLong.format(parseDay(s));
export const clock = (ms) => time.format(new Date(ms));
export const stamp = (ms) => `${withYear.format(new Date(ms))}, ${clock(ms)}`;
export function duration(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return 'moins d’une minute';
  if (m < 60) return `${m}${SP}min`;
  if (m < 2880) return `${Math.floor(m / 60)}${SP}h${SP}${String(m % 60).padStart(2, '0')}`;
  return plural(Math.round(m / 1440), 'jour');
}
export const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
