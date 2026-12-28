// Le bilan de la semaine finie, du lundi au dimanche : il se présente une fois, à la première ouverture qui suit, puis reste au bas de la colonne.
import { $, watched } from './dom.js';
import * as f from './format.js';
import * as api from './api.js';

/** La dernière semaine entière, et l'instant où elle s'est terminée. */
export function lastWeek(now = new Date()) {
  const monday = f.addDays(f.iso(now), -((now.getDay() + 6) % 7));
  return { from: f.addDays(monday, -7), to: f.addDays(monday, -1), end: +f.parseDay(monday) };
}
export const weekName = ({ from, to }) => `${f.dayShort(from)} au ${f.dayYear(to)}`;
/** Une semaine ne se présente qu'une fois, et seulement si les journaux ont été relus depuis sa fin. */
export const due = (week, { seen, status }) => !(seen >= week.from) && !status?.scanning && status?.lastScan >= week.end;

const get = ({ from, to }) => api.overview({ from, to });
let asked = null, known = null;
/** Y a-t-il quelque chose à revoir ? Une semaine vide est redemandée quand les données changent : un rapport cloud peut la remplir. */
export async function weekKnown(version) {
  const week = lastWeek(), key = `${week.from} ${version}`;
  if (known !== week.from && asked !== key) { asked = key; known = (await get(week).catch(() => { asked = null; }))?.totals.tokens > 0 ? week.from : null; }
  return known === week.from ? week : null;
}

let came = 0;
/** La fenêtre s'ouvre ou revient à l'écran. Passé une minute, la personne travaille : le bilan attendra la prochaine fois. */
export const arrive = () => { came = Date.now(); };
export const stay = () => { came = 0; };
export async function markSeen(ctx) {
  const { from } = lastWeek();
  ctx.settings = { ...ctx.settings, semaineVue: from };
  await api.saveSettings({ semaineVue: from }).catch(() => {}); // disque plein : il reviendra à la prochaine ouverture
}
export async function offerWeek(ctx) {
  if (!came || !watched()) return;
  if (Date.now() - came > 60_000 || $('fiche').open) return stay();
  const week = lastWeek();
  if (ctx.settings.semaineVue >= week.from) return stay();
  if (!due(week, { seen: ctx.settings.semaineVue, status: ctx.status })) return;
  stay();
  // Une autre fenêtre l'a peut-être déjà montré. La page finit d'arriver avant d'être couverte.
  const [now, main] = await Promise.all([api.settings(), get(week), import('./partage/bilan.js'), new Promise((r) => setTimeout(r, 800))]).catch(() => []);
  if (!main || now.semaineVue >= week.from || !(main.totals.tokens > 0) || $('fiche').open || !watched()) return;
  if (await openWeek(ctx)) markSeen(ctx);
}

/** La fenêtre du bilan et ses dessins ne sont chargés qu'à ce moment-là. Rend vrai si elle s'est ouverte. */
export async function openWeek(ctx) {
  const [main, { showWeek }] = await Promise.all([get(lastWeek()), import('./partage/bilan.js')]);
  return main.totals.tokens > 0 && showWeek(main, ctx);
}
