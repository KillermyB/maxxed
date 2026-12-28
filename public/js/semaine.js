// Le bilan de la semaine finie, du lundi au dimanche : il se signale au bas de la colonne jusqu'à ce qu'on l'ouvre, puis y reste, discret.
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
let asked = null, known = null, paid = false;
/** Y a-t-il quelque chose à revoir ? Une semaine vide est redemandée quand les données changent : un rapport cloud peut la remplir. */
export async function weekKnown(version) {
  const week = lastWeek(), key = `${week.from} ${version}`;
  if (known !== week.from && asked !== key) { asked = key; const main = await get(week).catch(() => { asked = null; }); known = main?.totals.tokens > 0 ? week.from : null; paid = !!main?.subscriptions?.some((x) => x.ratio > 0); }
  return known === week.from ? week : null;
}

export async function markSeen(ctx) {
  const { from } = lastWeek();
  ctx.settings = { ...ctx.settings, semaineVue: from };
  await api.saveSettings({ semaineVue: from }).catch(() => {}); // disque plein : il reviendra à la prochaine ouverture
}
let signal = null;
/** Le bilan qui attend se signale au bas de la colonne ; il ne s'ouvre jamais seul. Rend vrai s'il attend. */
export function signalWeek(ctx, week, host, open, done) {
  if (!week || !due(week, { seen: ctx.settings.semaineVue, status: ctx.status })) {
    // Pendant une analyse, un signal déjà là reste en place.
    if (!week || ctx.settings.semaineVue >= week.from) { signal = null; host.replaceChildren(); }
    return !!signal;
  }
  if (signal === week.from) return true;
  signal = week.from;
  // Une autre fenêtre l'a peut-être déjà ouvert.
  Promise.all([import('./signal.js'), api.settings()]).then(([{ weekSignal }, now]) => {
    if (signal !== week.from) return;
    if (now.semaineVue >= week.from) { ctx.settings = { ...ctx.settings, semaineVue: now.semaineVue }; return done(); }
    const { el, play } = weekSignal({ paid, open });
    host.replaceChildren(el); host.rejoue = play; setTimeout(play, 650);
  }).catch(() => { signal = null; });
  return true;
}

/** La fenêtre du bilan et ses dessins ne sont chargés qu'à ce moment-là. Rend vrai si elle s'est ouverte. */
export async function openWeek(ctx) {
  const [main, { showWeek }] = await Promise.all([get(lastWeek()), import('./partage/bilan.js')]);
  const shown = main.totals.tokens > 0 && await showWeek(main, ctx);
  if (shown && !(ctx.settings.semaineVue >= main.range.from)) markSeen(ctx);
  return shown;
}
