{
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* sans stockage */ } } };

/* ---------------------------------------------------------------- Langue */
const EN = {
  b1: "Mac app", b2: "Free", cta: "Install", free: "Free", mit: "MIT license", open: "Open source",
  fin: "And you,<br>what’s your number?",
  fil1: "At $100 a month, already", fil2: "since you got here", q: "How much do you get<br>out of your AI plan?",
  p1: "Every month, you pay the same price. Behind it, each request to Claude Code or Codex burns tokens, and those tokens have a public rate.",
  p2: "Maxxed reads that usage on your Mac, prices it at API rates and gives you one number: how many times over your plans have paid for themselves.",
  s1: "How it works", s2: "The multiple", s3: "Menu bar", s4: "Quotas and sharing", s5: "Analysis", s6: "Install", s7: "Questions", s8: "First launch",
  l1: "Find", l2: "Choose", l3: "Know", found: "found", l1n: "New, not yet checked with someone who uses them: Gemini CLI, OpenCode, Qwen Code and Pi.", photo: "With your photo<br>or your avatar", c10: "First launch",
  f6: "Which agents does it read?", f6a: "Claude Code and Codex, checked against real logs. Gemini CLI, OpenCode, Qwen Code and Pi just arrived: reading them hasn’t been checked yet with someone who uses them.",
  m1: "1 month", m3: "3 months", m6: "6 months", api: "at API rates", abo: "in plans", renta: "paid back",
  ex: "Sample figures",
  w1: "Read.", w2: "Price.", w3: "Compare.",
  n1: "Claude Code and Codex already log their usage on your Mac. Maxxed reads those logs, nothing to connect.",
  n2: "Every token is counted at the public API rate of the model you used.",
  n3: "The total is set against the price of your plans, prorated to the days tracked.",
  c2: "How it works", c2b: "Three steps, all on your Mac. Tap a word to read its step.", c4: "The multiple", c4b: "Each column is worth your plan’s price once. Drag to try.",
  today: "Today", send: "Read the logs again", c5: "In your menu bar",
  c6: "Weekly quotas", c6b: "The line marks time elapsed. Go past it and you’re burning faster than the week.", c7: "Share without telling all", c7b: "One switch, and your project names disappear.", anon: "Anonymous mode",
  pr1: "Online store", pr2: "Recipe app", pr3: "Club website",
  a1: "Most expensive day", a1v: "Wednesday 14", a2: "Busiest slot", a2v: "Sunday, 9 pm", a3: "Cache reads", a3v: "44% of cost", a4: "Heaviest project", a4v: "Online store", a5: "Month end, at this pace",
  c8: "Where your tokens go", s10: "With Promethee", c12: "The price of an hour of focus", c12b: "Connect Promethee over MCP: Maxxed counts the tokens spent while you concentrate, day by day, then hour by hour.",
  pf0: "New", pf1: "per hour of focus", pf2: "The cost of each session", pf3: "Redo the home page", pf4: "Fix the payment flow", pf5: "Write the tests", pf3m: "1h 20m", pf4m: "1h 05m", pf5m: "45m", pf6: "A recap in your daily note", pf7: "Add the recap",
  pf8: "Optional. In Maxxed, it all happens in the “Promethee” tab: “Relier mon compte” sends you to sign in from your browser, through Promethee’s MCP server.", pf9: "The sessions it reads stay on your Mac. Unlink your account whenever you like: they get deleted.",
  pf10: "Once your account is linked, you can share your focus and tokens as an image, with no task or project names.", pf11: "Maxxed isn’t an official Promethee product.",
  i1: "One line in the Terminal and it’s installed.", copy: "Copy",
  i2: "Nothing else to set up: everything is in the app.",
  i3: "Maxxed isn’t notarized by Apple, which is why it installs from the Terminal. The code is open, so you can read it first.",
  c9: "For Apple Silicon and Intel Macs", ver: "Latest version on GitHub",
  f1: "Am I really saving that money?", f1a: "No, it’s a comparison. Maxxed estimates what the same usage would have cost at public API rates. It isn’t a bill.",
  f7: "Can I share my number?", f7a: "Yes, as an MP4 video, a GIF or an image, with five designs, three formats, light or dark. A sixth one, “Focus”, appears once you link Promethee. It’s all made on your Mac. Your project names never appear, and you choose whether amounts are visible. A short sentence written with your figures comes with it, ready to copy.",
  f2: "What about my Claude cloud projects?", f2a: `<p>Yes, by hand: a cloud project leaves nothing on your Mac, but Claude gives you a usage report to paste into Maxxed.</p><ol><li>Open your project, in the Code tab of the Claude app or at claude.ai/code. <a href="https://claude.ai/code/projects/browse" target="_blank" rel="noopener">See my projects</a></li><li>Click the gear icon at the top of the project.</li><li>Go to “Usage” and copy the whole report. It starts with “Project usage report”.</li><li>In Maxxed, click “Les ajouter” in the overview and paste it. You can paste several in a row, one per project.</li></ol><p>Each project is added to your totals and marked as an estimate. The report has no dates: a new project counts in “Tout” (all time), not in the last 30 days. For fresh figures, paste it again and it replaces the old one.</p>`,
  f8: "What isn’t counted?", f8a: "Codex cloud sessions, because there’s no report to copy. For claude.ai and ChatGPT, Maxxed makes an estimate from their official export, always labelled as such.",
  f5: "Where do the quotas come from?", f5a: "Claude’s needs the Claude desktop app on your Mac. ChatGPT’s dates from your last Codex use. Maxxed reads both locally, with no internet request.",
  f4: "What leaves my Mac?", f4a: "Nothing about your usage, your name or your projects. Your logs, database and profile picture stay on your Mac. At launch, then once a day, Maxxed reads two public files on GitHub: the prices and the latest version number. GitHub then sees your IP address, as with any visit. You can turn this off in the settings. A new version only downloads if you click “Installer”. If you link your own Promethee account, Maxxed reads your focus sessions there. If you also turn on the Promethee recap, off by default, it writes your focus time and some amounts in your own daily note. Maxxed isn’t an official Promethee product.",
  f3: "What about Windows, Linux or English?", f3a: "Maxxed only exists on Mac, and its interface is in French.",
  g1: "Maxxed is an independent project. It isn’t affiliated with or endorsed by Anthropic, OpenAI or the other companies mentioned. Names and trademarks belong to their owners.",
  g2: "Amounts are estimates at public API rates, not bills. The figures on this page are examples.", g3: " · Free, MIT license",
  c11: "Maxxed in 30 seconds", c11b: "From the line you copy to the image you share. The video is in French, this line translates it.", vs: "Turn sound on",
  s9: "Got an idea?", r1: "Idea", r2: "Problem", r3: "Other", r4: "Your message", r5: "Your email, if you’d like a reply", r6: "Send", r7: "Sent. Thank you!", r8: "Write something else",
  r9: "An idea, a problem?", r9b: "Say it here, it goes straight to Myrak. Only your text and your email, if you leave one, are sent.",
  c0: "All your usage, at a glance",
  c5b: "Today’s cost climbs while your agents work. You can show tokens, your quota or just the icon instead, and open Maxxed with your Mac.",
  c8b: "The day, the hour and the project that weigh the most, and your month end at this pace.",
  c10b: "Maxxed finds your agents, you pick your plans, and your multiple shows up.",
  c9b: "macOS 13.5 or later. Tried on macOS 15 and 26.",
  i4: "The script checks the downloaded file and never uses sudo.",
  i5: "After that, the app updates itself in one click and leaves your data alone. The same line works too.",
};
const FR = { cta: "Installer" };
const readFR = (page) => page.querySelectorAll("[data-t]").forEach((el) => { FR[el.dataset.t] ??= el.innerHTML; });
if (root.lang !== "en") readFR(document);
const UI = {
  fr: { day: "Activité par jour", ok: "À jour", now: "à l’instant", copied: "Copié", at: "au tarif API", plan: "d’abonnement", theme: ["Passer au thème sombre", "Passer au thème clair"], days: ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"], ini: "LMMJVSD", w: "semaine", s: "S", d: "Jour", ds: "J", by: ["Par semaine · ChatGPT en bas, Claude au-dessus", "Par jour · ChatGPT en bas, Claude au-dessus"], sub: "Abonnements", anon: "Projet", son: ["Activer le son", "Couper le son"], ask: { idee: "J’aimerais que Maxxed…", probleme: "Ce qui s’est passé, et ce que tu attendais…", autre: "Dis-nous tout…" }, wordsOf: (n) => `${n} mot${n > 1 ? "s" : ""}`, sending: "Envoi…", why: { court: "Écris encore quelques mots, qu’on comprenne bien.", email: "Cette adresse e-mail semble incomplète.", trop: "Tu as déjà envoyé plusieurs messages. Ton texte reste ici, réessaie dans dix minutes.", reseau: "Pas de connexion. Ton texte reste ici, réessaie quand elle revient.", envoi: "L’envoi n’a pas marché. Ton texte reste ici : réessaie, ou <a href=\"https://github.com/KillermyB/maxxed/issues/new\" target=\"_blank\" rel=\"noopener\">ouvre un ticket public sur GitHub</a>." }, focus: (h, c) => `${h} de focus, ${c} de tokens`, noFocus: "pas de focus", recapOff: "Éteint par défaut : Maxxed n’écrit rien dans Promethee.", recap: (h, c, r, all) => `Maxxed : ${h} de focus, ${c} de tokens pendant ce temps (${r}/h), ${all} sur la journée.`, film: ["Lire la vidéo", "Mettre la vidéo en pause", "Revoir la vidéo"], mul: (n) => `${n} fois le prix de l’abonnement` },
  en: { day: "Activity by day", ok: "Up to date", now: "just now", copied: "Copied", at: "at API rates", plan: "plan", theme: ["Switch to dark theme", "Switch to light theme"], days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], ini: "MTWTFSS", w: "week", s: "W", d: "Day", ds: "D", by: ["By week · ChatGPT below, Claude on top", "By day · ChatGPT below, Claude on top"], sub: "Plans", anon: "Project", son: ["Turn sound on", "Turn sound off"], ask: { idee: "I’d like Maxxed to…", probleme: "What happened, and what you expected…", autre: "Tell us everything…" }, wordsOf: (n) => `${n} word${n === 1 ? "" : "s"}`, sending: "Sending…", why: { court: "Write a few more words so we get it right.", email: "That email address looks incomplete.", trop: "You’ve already sent several messages. Your text stays here, try again in ten minutes.", reseau: "No connection. Your text stays here, try again when it’s back.", envoi: "It didn’t go through. Your text stays here: try again, or <a href=\"https://github.com/KillermyB/maxxed/issues/new\" target=\"_blank\" rel=\"noopener\">open a public issue on GitHub</a>." }, focus: (h, c) => `${h} of focus, ${c} of tokens`, noFocus: "no focus", recapOff: "Off by default: Maxxed writes nothing in Promethee.", recap: (h, c, r, all) => `Maxxed: ${h} of focus, ${c} of tokens during that time (${r}/h), ${all} over the day.`, film: ["Play the video", "Pause the video", "Watch again"], mul: (n) => `${n} times the price of the plan` },
};
let lang = root.lang === "en" ? "en" : "fr";
const t = () => UI[lang];
const num = (v, d = 0) => v.toLocaleString(lang === "fr" ? "fr-CH" : "en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/['’\u202f]/g, "\u202f");
const dec = (v, d) => (lang === "fr" ? num(v, d).replace(".", ",") : num(v, d));
const usd = (v, d = 0) => (lang === "fr" ? `${dec(v, d)}\u00a0$` : `$${dec(v, d)}`);
const big = (v, d = 0) => (lang === "fr" ? `${dec(v, d)}<small>$</small>` : `<small>$</small>${dec(v, d)}`);
const times = (x) => `×\u2009${x < 10 ? dec(x, 1) : num(Math.round(x))}`;

/* ---------------------------------------------------------------- Son, éteint par défaut. Les timbres sont dans son.js, chargé au premier allumage. */
const sound = $("#son");
let audio = null, band = null, loud = store.get("maxxed-son") === "1";
/** Joue un son de la famille, si le son est allumé. */
const play = (name, ...args) => { if (loud && band && audio.state === "running") band[name](...args); };
/** Place le son là où le geste a lieu : -1 à gauche, 1 à droite. */
const side = (x) => (x / innerWidth) * 1.4 - 0.7;
const middle = (el) => { const b = el.getBoundingClientRect(); return side(b.left + b.width / 2); };
function hear() { sound.setAttribute("aria-pressed", loud); sound.setAttribute("aria-label", t().son[+loud]); }
/* Le navigateur n'accepte de jouer qu'après un geste : on ouvre la sortie dans le geste, puis on charge les timbres. */
async function tune(first) {
  audio ||= new AudioContext();
  audio.resume().catch(() => {});
  try { band ||= (await import("./son.js")).kit(audio); } catch { loud = false; hear(); return; }
  if (!loud) return;
  if (first) band.on(); else band.wake();
  filmState();
}
sound.addEventListener("click", () => {
  loud = !loud; store.set("maxxed-son", loud ? "1" : "0"); hear();
  if (loud) return tune(true);
  band?.off();
  setTimeout(() => { if (!loud) audio?.suspend(); }, 700);
});
sound.addEventListener("pointerenter", () => { import("./son.js").catch(() => {}); }, { once: true });
/* Son laissé allumé la dernière fois : il revient au premier geste. */
if (loud) for (const n of ["pointerup", "keydown"]) addEventListener(n, (e) => { if (loud && !audio && !sound.contains(e.target)) tune(); }, { capture: true });
document.addEventListener("visibilitychange", () => { if (!audio) return; if (document.hidden) audio.suspend(); else if (loud) audio.resume().catch(() => {}); });

/* ---------------------------------------------------------------- Outils */
/** Fait courir une valeur jusqu'à sa cible, et repart de là où elle en est. */
function runner(draw, ms = 700) {
  let value = 0, frame = 0;
  const run = (to, instant) => {
    cancelAnimationFrame(frame);
    const from = value, start = performance.now();
    if (instant || still) { value = to; draw(value); return; }
    frame = requestAnimationFrame(function tick(now) {
      const p = Math.min(1, Math.max(0, (now - start) / ms));
      value = p === 1 ? to : from + (to - from) * (1 - (1 - p) ** 4);
      draw(value);
      if (p < 1) frame = requestAnimationFrame(tick);
    });
  };
  run.redraw = () => draw(value);
  return run;
}
const once = (el, fn, threshold = 0.35) => {
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); fn(); } }, { threshold });
  io.observe(el);
};
const watch = (el, fn) => new IntersectionObserver(([e]) => fn(e.isIntersecting), { threshold: 0.4 }).observe(el);
function segment(group, onPick) {
  const buttons = $$("button", group);
  const pick = (i) => { group.style.setProperty("--on", i); buttons.forEach((b, k) => b.setAttribute("aria-pressed", k === i)); };
  buttons.forEach((b, i) => { b.addEventListener("click", () => { pick(i); play("pick", i, middle(b)); onPick(b); }); if (b.getAttribute("aria-pressed") === "true") pick(i); });
}

/* ---------------------------------------------------------------- 1. Aperçu */
const WEEKS = [[14, 0], [22, 0], [31, 6], [26, 18], [40, 12], [18, 30], [52, 24], [61, 38], [44, 55], [70, 42], [58, 80], [36, 96], [82, 74], [90, 110], [64, 132], [48, 168], [77, 150], [102, 196], [85, 240], [60, 215], [94, 288], [120, 264], [88, 330], [72, 386], [110, 402], [96, 468]];
const cols = $("#cols"), tip = $("#tip"), ROWS = 20;
/* Sur un mois, l'app montre les jours : chaque semaine se répartit sur sept jours, au dollar près. */
const SHARE = [0.16, 0.12, 0.22, 0.09, 0.18, 0.05, 0.18];
const DAYS = WEEKS.slice(-4).flatMap((pair, w) => {
  const days = SHARE.map((_, i) => pair.map((v) => Math.floor(v * SHARE[(i + w * 3) % 7])));
  pair.forEach((v, k) => { days[2][k] += v - days.reduce((s, x) => s + x[k], 0); });
  return days;
});
let shown = WEEKS;
const daily = () => shown === DAYS;
const drawApi = runner((v) => { $("#v-api").innerHTML = big(Math.round(v)); });
const drawAbo = runner((v) => { $("#v-abo").innerHTML = big(Math.round(v)); });
const drawX = runner((v) => { $("#v-x").textContent = times(v); });
function preview(n, instant) {
  shown = n === 4 ? DAYS : WEEKS.slice(-n);
  const max = Math.max(...shown.map(([g, c]) => g + c)), unit = max / ROWS;
  const total = shown.reduce((s, [g, c]) => s + g + c, 0), abo = { 4: 120, 13: 360, 26: 720 }[n];
  if (n === 13) cols.style.setProperty("--gap", "8px"); else cols.style.removeProperty("--gap");
  cols.replaceChildren(...shown.map(([g, c], k) => {
    const col = document.createElement("div"); col.className = "col";
    const lit = Math.max(1, Math.round((g + c) / unit)), green = Math.min(lit, Math.max(g ? 1 : 0, Math.round(g / unit)));
    for (let r = 0; r < ROWS; r++) {
      const cell = document.createElement("i");
      cell.dataset.k = r < green ? "g" : r < lit ? "c" : "";
      cell.style.setProperty("--d", still ? 0 : k * (320 / shown.length) + r * 16);
      col.append(cell);
    }
    return col;
  }));
  const light = () => $$("i", cols).forEach((c) => { if (c.dataset.k) c.classList.add(c.dataset.k); });
  if (still) light(); else requestAnimationFrame(() => requestAnimationFrame(light));
  setTimeout(() => $$("i", cols).forEach((c) => c.style.setProperty("--d", 0)), 1000);
  axis(); plans();
  if (!instant) play("chart", shown.map(([g, c]) => (g + c) / max));
  drawApi(total, instant); drawAbo(abo, instant); drawX(total / abo, instant);
}
/* Exemple : 100 $ de Claude et 20 $ de ChatGPT par mois. */
function plans() {
  const months = daily() ? 1 : shown.length / 13 * 3;
  $("#plans").innerHTML = [["c", "Claude", 1, 100], ["g", "ChatGPT", 0, 20]].map(([k, name, i, price]) => {
    const value = shown.reduce((s, p) => s + p[i], 0), paid = price * months;
    return `<li><i class="${k}"></i>${name}<u></u><span>${lang === "fr" ? `${usd(value)} pour ${usd(paid)}` : `${usd(value)} for ${usd(paid)}`}</span><b>${times(value / paid)}</b></li>`;
  }).join("");
}
function axis() {
  const marks = daily() ? [1, 7, 14, 21, 28] : shown.length > 20 ? [1, 7, 13, 20, 26] : [14, 18, 22, 26];
  $("#c1").textContent = t().by[+daily()];
  $("#axe").replaceChildren(...marks.map((m) => Object.assign(document.createElement("span"), { textContent: `${daily() ? t().ds : t().s}${m}` })));
}
let hot = -1;
function point(e) {
  const box = cols.getBoundingClientRect();
  const i = Math.max(0, Math.min(shown.length - 1, Math.floor(((e.clientX - box.left) / box.width) * shown.length)));
  if (i === hot) return;
  hot = i;
  play("value", (shown[i][0] + shown[i][1]) / Math.max(...shown.map(([g, c]) => g + c)), side(e.clientX));
  cols.classList.add("hot");
  [...cols.children].forEach((c, k) => c.classList.toggle("hot", k === i));
  const [g, c] = shown[i], when = daily() ? `${t().d} ${i + 1}` : `${t().w[0].toUpperCase() + t().w.slice(1)} ${26 - shown.length + i + 1}`;
  tip.innerHTML = `<b>${usd(g + c)}</b><em>${when}</em><p><i class="c"></i>Claude<span>${usd(c)}</span></p><p><i class="g"></i>ChatGPT<span>${usd(g)}</span></p>`;
  const x = ((i + 0.5) / shown.length) * box.width;
  tip.style.setProperty("--tx", `${Math.max(0, Math.min(box.width - 172, x < box.width / 2 ? x + 16 : x - 188))}px`);
  tip.classList.add("on");
}
function unpoint() { hot = -1; cols.classList.remove("hot"); tip.classList.remove("on"); }
cols.addEventListener("pointermove", point);
cols.addEventListener("pointerdown", point);
cols.addEventListener("pointerleave", unpoint);
segment($("#periodes"), (b) => { unpoint(); preview(+b.dataset.n); });

/* ---------------------------------------------------------------- La vidéo : muette au départ, chargée seulement à son approche */
const film = $("#film-v"), filmGo = $("#film-go"), filmSon = $("#film-son"), filmRange = $("#film-range"), LAST = 29;
/* Les textes de la vidéo sont en français : sur la page anglaise, la légende les traduit au fil des scènes. */
const CUES = [[0, "How much do you get out of your AI plan?"], [3, "One line to copy from the site."], [5.4, "It’s installed."], [6.4, "Maxxed finds your agents on its own."], [9.9, "Pick what you pay."], [12.4, "And at API rates?"], [14.9, "Your plans give you 11 times their price back."], [17.3, "Five ways to show it."], [20.3, "As a video, a GIF or an image."], [22.4, "Connect Promethee over MCP."], [24.2, "What an hour of focus costs."], [27.8, "Free, on Mac."]];
/* La vidéo part seule quand elle arrive à l'écran, sauf mouvement réduit, économie de données ou pause demandée. */
let rolls = !still && !navigator.connection?.saveData, second = -1;
$("#film-cells").append(...Array.from({ length: LAST + 1 }, () => document.createElement("i")));
function filmFrame() {
  const now = film.ended ? LAST : Math.min(LAST, Math.floor(film.currentTime));
  if (lang === "en" && (film.currentTime > 0.2 || !film.paused)) $("#film-mot").textContent = CUES.findLast(([at]) => film.currentTime >= at)[1];
  if (now === second) return;
  second = now; filmRange.value = now; filmRange.setAttribute("aria-valuetext", `${now} s`);
  $("#film-sec").textContent = `0:${String(now).padStart(2, "0")}`;
  [...$("#film-cells").children].forEach((c, k) => { c.className = k < now ? "vu" : k === now ? "tete" : ""; });
}
function filmState() {
  const on = !film.paused && !film.ended;
  filmGo.classList.toggle("joue", on);
  filmGo.setAttribute("aria-label", t().film[on ? 1 : film.ended ? 2 : 0]);
  filmSon.setAttribute("aria-pressed", !film.muted); $(".film-son-mot").textContent = t().son[+!film.muted];
  play("calm", on && !film.muted);
}
const filmStart = () => film.play().catch(() => {});
const filmToggle = () => { if (film.paused || film.ended) { rolls = true; filmStart(); } else { rolls = false; film.pause(); } play("press", 0); };
film.muted = true;
new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); film.poster = "assets/film-v6.webp"; } }, { rootMargin: "900px 0px" }).observe(film);
new IntersectionObserver(([e]) => { if (document.fullscreenElement) return; if (e.isIntersecting) { if (rolls) filmStart(); } else film.pause(); }, { threshold: 0.45 }).observe(film);
for (const n of ["play", "pause", "ended", "volumechange"]) film.addEventListener(n, filmState);
film.addEventListener("ended", () => { rolls = false; });
for (const n of ["timeupdate", "seeked", "ended"]) film.addEventListener(n, filmFrame);
film.addEventListener("click", filmToggle); filmGo.addEventListener("click", filmToggle);
/* Activer le son relance aussi la vidéo si elle est arrêtée ou finie. */
filmSon.addEventListener("click", () => { film.muted = !film.muted; if (!film.muted && (film.paused || film.ended)) { rolls = true; filmStart(); } });
filmRange.addEventListener("input", () => { film.currentTime = +filmRange.value; play("value", filmRange.value / LAST, side(filmRange.getBoundingClientRect().left + filmRange.offsetWidth * filmRange.value / LAST)); filmFrame(); });
$("#film-plein").addEventListener("click", () => { if (film.requestFullscreen) film.requestFullscreen().catch(() => {}); else film.webkitEnterFullscreen?.(); });
document.addEventListener("fullscreenchange", () => { film.controls = document.fullscreenElement === film; });
filmFrame();

/* ---------------------------------------------------------------- 2. Méthode */
const words = $$(".words button"), notes = $$(".note p"), mark = $(".mark");
let step = 0, held = false, forms = null;
function say(i) {
  step = i;
  words.forEach((w, k) => { w.setAttribute("aria-checked", k === i); w.tabIndex = k === i ? 0 : -1; });
  notes.forEach((n, k) => { n.dataset.on = k === i; n.setAttribute("aria-hidden", k !== i); });
  forms?.go(i);
  const w = words[i];
  for (const [k, v] of [["--w", w.offsetWidth], ["--h", w.offsetHeight], ["--mx", w.offsetLeft], ["--my", w.offsetTop]]) mark.style.setProperty(k, `${v}px`);
}
/** Change de mot, en le faisant entendre ; plus doucement quand la page tourne seule. */
const turnTo = (i, v) => { if (i !== step) play("method", i, v); say(i); };
words.forEach((w, i) => {
  w.addEventListener("click", () => { held = true; turnTo(i); });
  if (fine) w.addEventListener("pointerenter", () => { held = true; turnTo(i); });
  w.addEventListener("keydown", (e) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault(); held = true; turnTo((i + d + 3) % 3); words[step].focus();
  });
});
new ResizeObserver(() => say(step)).observe($(".words"));
let methodSeen = false;
watch($("#methode"), (v) => { methodSeen = v; });
if (!still) setInterval(() => { if (methodSeen && !held && !document.hidden) turnTo((step + 1) % 3, 0.4); }, 3600);

/* ---------------------------------------------------------------- 3. Multiple */
const grid = $("#mul-grid"), range = $("#mul-range"), N = 24, SPLIT = 0.36;
let price = 100, mult = 0;
for (let c = 0; c <= N; c++) {
  const col = document.createElement("div");
  for (let r = 0; r < 10; r++) { const i = document.createElement("i"); i.style.setProperty("--r", 9 - r); col.append(i); }
  grid.append(col);
}
const drawMul = runner((v) => { $("#mul-api").innerHTML = `≈ <b>${usd(Math.round(v))}</b> ${t().at}`; }, 420);
function multiple(n, instant) {
  mult = n; range.value = n; range.setAttribute("aria-valuetext", t().mul(n));
  const green = Math.max(1, Math.round(n * SPLIT));
  [...grid.children].forEach((c, k) => { if (k) c.className = k <= green && k <= n ? "g" : k <= n ? "c" : ""; if (k === n) c.classList.add("cur"); });
  $("#mul-x").textContent = `×\u2009${n}`;
  $("#mul-abo").textContent = lang === "fr" ? `pour ${usd(price)} d’abonnement` : `for a ${usd(price)} plan`;
  drawMul(n * price, instant);
}
let dragging = false, touched = false;
const slide = (e) => {
  const a = grid.children[1].getBoundingClientRect(), b = grid.children[N].getBoundingClientRect();
  const n = Math.max(1, Math.min(N, Math.ceil(((e.clientX - a.left) / (b.right - a.left)) * N)));
  touched = true;
  if (n !== mult) { multiple(n); play("value", n / N, side(e.clientX)); }
};
grid.addEventListener("pointerdown", (e) => { dragging = true; if (e.pointerType === "mouse") grid.setPointerCapture(e.pointerId); slide(e); });
grid.addEventListener("pointermove", (e) => { if (dragging || e.pointerType === "mouse") slide(e); });
for (const n of ["pointerup", "pointercancel"]) grid.addEventListener(n, () => { dragging = false; });
range.addEventListener("input", () => { touched = true; multiple(+range.value); play("value", mult / N, side(grid.children[mult].getBoundingClientRect().left)); });
segment($("#prix"), (b) => { price = +b.dataset.p; multiple(mult); });
multiple(1, true);
once($("#multiple"), () => {
  if (still) return multiple(14, true);
  let n = 1;
  const id = setInterval(() => { if (touched || n >= 14) return clearInterval(id); multiple(++n); play("value", n / N, side(grid.children[n].getBoundingClientRect().left), 0.35); }, 65);
});

/* ---------------------------------------------------------------- Premier lancement */
/* Même mois d'exemple que l'aperçu : seul le prix des abonnements change. */
const MONTH = 5484 / 6;
const abo = { c: 100, g: 20 };
const drawL = runner((v) => { $("#l-x").textContent = times(v); }, 500);
const launch = (instant) => drawL(MONTH / (abo.c + abo.g), instant);
for (const k of ["c", "g"]) segment($(`#abo-${k}`), (b) => { abo[k] = +b.dataset.p; launch(); play("result", MONTH / (abo.c + abo.g) / 45); });
once($("#lancement"), () => { $("#lancement").classList.add("in"); launch(); }, 0.3);
/* La photo choisie reste dans la page : elle n'est ni envoyée ni gardée. */
let photo = "";
$("#photo").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  URL.revokeObjectURL(photo);
  photo = URL.createObjectURL(file);
  const img = new Image(); img.alt = ""; img.src = photo;
  $("#rond").replaceChildren(img);
  play("photo");
});

/* ---------------------------------------------------------------- 4. Barre des menus */
const day = { g: 11.42, c: 18.96 };
const drawDay = runner((v) => { $("#w-total").innerHTML = big(v, 2); $("#mb-total").textContent = usd(v, 2); }, 900);
const week = [[3, 0], [0, 2], [2, 3], [1, 0], [4, 3], [1, 5]];
let last = 0;
function paintDay(instant) {
  $("#w-g").style.flexGrow = day.g; $("#w-c").style.flexGrow = day.c;
  $("#w-gv").textContent = usd(day.g, 2); $("#w-cv").textContent = usd(day.c, 2);
  drawDay(day.g + day.c, instant);
  const today = [Math.round(day.g / 5), Math.round(day.c / 5)];
  while (today[0] + today[1] > 10) today[today[0] > today[1] ? 0 : 1]--;
  $("#w-days").innerHTML = [...week, today].map(([g, c], k) => `<div>${Array.from({ length: 10 }, (_, r) => `<i class="${r < g ? "g" : r < g + c ? "c" : ""}"></i>`).join("")}<span>${t().ini[k]}</span></div>`).join("");
}
$("#w-days").style.setProperty("--n", 7);
function earn(asking) {
  const kind = Math.random() < 0.4 ? "g" : "c", gain = Math.round((0.18 + Math.random() * 1.7) * 100) / 100;
  if (day.g + day.c > 62) { day.g = 11.42; day.c = 18.96; }
  day[kind] += gain; last = gain;
  asked.push([kind, asked.at(-1)[1] + 1]); log();
  paintDay();
  $("#w-live").textContent = `+${usd(gain, 2)} ${t().now}`;
  play("coins", gain, kind, asking ? 1 : 0.45);
  if (still) return;
  const plus = $("#plus");
  plus.textContent = `+${usd(gain, 2)}`;
  plus.classList.remove("go"); void plus.offsetWidth; plus.classList.add("go");
  for (let i = 0; i < 9; i++) {
    const coin = document.createElement("span"), a = Math.PI * (0.95 + (i / 8) * 1.1);
    coin.className = "coin"; coin.textContent = "$"; coin.style.color = `var(--${kind === "g" ? "gpt" : "claude"})`;
    coin.style.left = "120px"; coin.style.top = "18px";
    for (const [k, v] of [["--sx", `${Math.cos(a) * (90 + (i % 3) * 22)}px`], ["--sy", `${Math.sin(a) * (54 + (i % 4) * 12) - 10}px`], ["--ro", `${(i - 4) * 14}deg`], ["--del", `${i * 35}ms`]]) coin.style.setProperty(k, v);
    coin.addEventListener("animationend", () => coin.remove());
    $(".w-total").append(coin);
  }
}
/* Fenêtre de terminal : chaque demande y laisse une ligne. */
const ASKS = { fr: ["corrige le menu mobile", "ajoute le mode sombre", "écris les tests du panier", "range les composants", "traduis la page d’accueil", "trouve la fuite mémoire"], en: ["fix the mobile menu", "add dark mode", "write the cart tests", "tidy up the components", "translate the home page", "find the memory leak"] };
const asked = [["c", 0], ["g", 1], ["c", 2], ["c", 3], ["g", 4]];
const log = () => { $("#journal").innerHTML = asked.slice(-7).map(([k, i]) => `<li><b class="${k}">${k === "g" ? "codex " : "claude"}</b><span>${ASKS[lang][i % 6]}</span></li>`).join(""); };
let turn = 0, deskSeen = false, nextGain = 0;
$("#prompt").addEventListener("click", (e) => { e.currentTarget.style.setProperty("--rot", `${++turn * 360}deg`); nextGain = Date.now() + 5200; play("press", middle(e.currentTarget)); earn(true); });
watch($("#bureau"), (v) => { deskSeen = v; if (v) nextGain = Date.now() + 900; });
const clock = () => { $("#heure").textContent = new Date().toLocaleTimeString(lang === "fr" ? "fr-CH" : "en-US", { hour: "2-digit", minute: "2-digit" }); };
setInterval(() => { clock(); if (!still && deskSeen && !document.hidden && Date.now() > nextGain) { nextGain = Date.now() + 5200; earn(); } }, 500);

/* ---------------------------------------------------------------- 5. Quotas, mode anonyme */
$$(".q-bar").forEach((bar) => {
  const q = +bar.dataset.q;
  for (let i = 0; i < 30; i++) { const c = document.createElement("i"); c.style.setProperty("--i", i); if (i < Math.round(q * 0.3)) c.dataset.f = ""; bar.append(c); }
  const line = document.createElement("u"); line.style.left = `${bar.dataset.now}%`; bar.append(line);
});
const drawQ = $$(".q-val").map((el) => [runner((v) => { el.textContent = `${Math.round(v)}${lang === "fr" ? "\u00a0" : ""}%`; }, 800), +el.dataset.q]);
drawQ.forEach(([run]) => run(0, true));
once($("#quotas"), () => { $("#quotas").classList.add("in"); play("fill", drawQ.map(([, v]) => v / 100)); drawQ.forEach(([run, v]) => run(v)); });

let hidden = false;
const project = (el, i) => (hidden ? `${t().anon} ${i + 1}` : (lang === "fr" ? FR : EN)[el.dataset.t]);
$("#anon-btn").addEventListener("click", (e) => {
  hidden = !hidden;
  e.currentTarget.setAttribute("aria-checked", hidden); play("veil", hidden);
  $$(".nom").forEach((el, i) => {
    el.classList.add("mue");
    setTimeout(() => { el.textContent = project(el, i); el.classList.remove("mue"); }, still ? 0 : 200 + i * 50);
  });
});

/* ---------------------------------------------------------------- 6. Analyse */
const rows = $$(".index li");
const heat = (li, quiet) => { if (!quiet && !li.classList.contains("hot")) play("row", rows.indexOf(li), hidden); rows.forEach((r) => r.classList.toggle("hot", r === li)); };
rows.forEach((li) => { li.addEventListener("pointerenter", () => heat(li)); li.addEventListener("click", () => heat(li)); });
once($(".index"), () => heat(rows[0], true));

/* ---------------------------------------------------------------- Promethee : ce que coûte une heure de focus */
/* Exemple sur 28 jours, 26 h et 1 170 $ en tout : [minutes de focus, dollars]. Une case vaut 30 minutes. Le dernier jour est celui des trois sessions. */
const FOCUS = [[60, 38], [0, 0], [90, 71], [30, 19], [120, 66], [0, 0], [0, 0], [60, 52], [120, 104], [30, 17], [0, 0], [90, 58], [0, 0], [0, 0], [50, 44], [60, 31], [150, 128], [60, 49], [90, 80], [0, 0], [0, 0], [120, 77], [90, 62], [0, 0], [150, 132], [0, 0], [0, 0], [190, 142]];
const focusDays = $("#focus-jours"), focusRange = $("#focus-range"), FOCUS_ROWS = 7;
const FOCUS_ALL = FOCUS.reduce(([m, c], d) => [m + d[0], c + d[1]], [0, 0]);
const drawFocus = runner((v) => { $("#focus-h").innerHTML = big(Math.round(v)); }, 420);
const span = (m) => (lang === "en" ? `${m >= 60 ? `${Math.floor(m / 60)}h` : ""}${m % 60 ? `\u00a0${m % 60}m` : ""}`.trim() : m < 60 ? `${m}\u00a0min` : `${Math.floor(m / 60)}\u00a0h${m % 60 ? `\u00a0${String(m % 60).padStart(2, "0")}` : ""}`);
let focusDay = -1, recap = false;
focusDays.append(...FOCUS.map(([m], k) => {
  const col = document.createElement("div");
  for (let r = 0; r < FOCUS_ROWS; r++) { const c = document.createElement("i"); if (r < Math.round(m / 30)) c.dataset.f = ""; c.style.setProperty("--d", k * 14 + r * 26); col.append(c); }
  return col;
}));
function focusSay(instant) {
  const [m, c] = FOCUS[focusDay] ?? FOCUS_ALL, when = focusDay < 0 ? "" : `${t().d} ${focusDay + 1} · `;
  $("#focus-dit").textContent = when + (m ? t().focus(span(m), usd(c)) : t().noFocus);
  focusRange.setAttribute("aria-valuetext", $("#focus-dit").textContent);
  if (m) drawFocus(c / (m / 60), instant);
}
function focusOn(i, pan) {
  if (i === focusDay) return;
  focusDay = i; focusDays.classList.toggle("vise", i >= 0);
  [...focusDays.children].forEach((c, k) => c.classList.toggle("ici", k === i));
  if (i >= 0) { focusRange.value = i + 1; play("value", FOCUS[i][0] / 190, pan); }
  focusSay();
}
const focusAt = (e) => { const b = focusDays.getBoundingClientRect(); focusOn(Math.max(0, Math.min(FOCUS.length - 1, Math.floor(((e.clientX - b.left) / b.width) * FOCUS.length))), side(e.clientX)); };
for (const n of ["pointermove", "pointerdown"]) focusDays.addEventListener(n, focusAt);
focusDays.addEventListener("pointerleave", () => focusOn(-1));
focusRange.addEventListener("input", () => focusOn(focusRange.value - 1, middle(focusDays.children[focusRange.value - 1])));
focusRange.addEventListener("blur", () => focusOn(-1));
/** Le bilan tel que l'app l'écrit, mot après mot ; éteint, rien ne part. */
function recapSay(quiet) {
  const box = $("#focus-bilan"), text = recap ? t().recap(span(190), usd(142), usd(45), usd(180)) : t().recapOff;
  box.classList.toggle("ecrit", recap);
  box.replaceChildren(...text.split(" ").flatMap((w, i) => { const s = document.createElement("span"); s.textContent = w; s.style.setProperty("--i", quiet || !recap ? 0 : i); return [s, " "]; }));
}
$("#focus-note").addEventListener("click", (e) => { recap = !recap; e.currentTarget.setAttribute("aria-checked", recap); play("veil", !recap); recapSay(); });
drawFocus(0, true);
once($("#promethee"), () => { $("#promethee").classList.add("in"); focusSay(); play("chart", FOCUS.map(([m]) => m / 190)); }, 0.25);

/* ---------------------------------------------------------------- 7. Installer */
$("#copier").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText($("#commande").textContent); } catch { getSelection().selectAllChildren($("#commande")); return; }
  b.classList.add("ok"); b.textContent = t().copied; play("copied");
  setTimeout(() => { b.classList.remove("ok"); b.innerHTML = (lang === "fr" ? FR : EN).copy; }, 1800);
});

$$(".faq summary").forEach((el) => el.addEventListener("click", () => play("fold", !el.parentElement.open)));

/* ---------------------------------------------------------------- Retours : une idée ou un problème, envoyé par mail */
const note = $("#retour-form"), noteText = $("#retour-texte"), noteMail = $("#retour-email"), noteSend = $("#retour-envoi"), noteState = $("#retour-etat"), noteThanks = $("#retour-merci"), noteBars = $("#retour-barres"), BARS = 40, TALL = 6;
let noteKind = "idee", noteWhy = "", noteCount = 0, noteBusy = false;
noteBars.append(...Array.from({ length: BARS }, (_, i) => { const bar = document.createElement("span"); bar.style.setProperty("--i", i); bar.append(...Array.from({ length: TALL }, () => document.createElement("i"))); return bar; }));
/** Les derniers mots, un par barre : un mot de deux lettres fait une cellule, un mot long les six. */
function noteDraw() {
  const words = noteText.value.trim().split(/\s+/).filter(Boolean), room = innerWidth > 600 ? BARS : 24, last = words.slice(-room);
  [...noteBars.children].forEach((bar, i) => {
    const tall = last[i] ? clamp(Math.ceil(last[i].length / 2), 1, TALL) : 0;
    bar.className = i === last.length - 1 ? "ici" : "";
    [...bar.children].forEach((c, k) => { c.className = k < tall ? "on" : ""; });
  });
  if (words.length > noteCount) play("value", clamp(words.at(-1).length / 12), (last.length / room) * 0.8 - 0.4, 0.4);
  noteCount = words.length;
  $("#retour-mots").textContent = noteCount ? t().wordsOf(noteCount) : "";
}
function noteSay(why = "") {
  noteWhy = why; noteState.innerHTML = why ? t().why[why] : ""; noteState.classList.toggle("non", !!why);
  noteText.setAttribute("aria-invalid", why === "court"); noteMail.setAttribute("aria-invalid", why === "email");
}
function noteLabels() {
  noteText.placeholder = t().ask[noteKind];
  $("span", noteSend).textContent = noteBusy ? t().sending : (lang === "fr" ? FR : EN).r6;
  if (noteWhy) noteSay(noteWhy);
  $("#retour-mots").textContent = noteCount ? t().wordsOf(noteCount) : "";
}
segment($("#retour-genre"), (b) => { noteKind = b.dataset.k; noteLabels(); });
noteText.addEventListener("input", () => { if (noteWhy === "court") noteSay(); noteDraw(); });
noteMail.addEventListener("input", () => { if (noteWhy === "email") noteSay(); });
/* ⌘ + Entrée envoie, comme dans une messagerie. */
note.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); note.requestSubmit(); } });
note.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (noteBusy) return;
  const refuse = (why, field) => { noteSay(why); play("fold", false); field?.focus(); };
  if (noteText.value.trim().length < 10) return refuse("court", noteText);
  if (noteMail.value.trim() && !noteMail.validity.valid) return refuse("email", noteMail);
  noteBusy = true; noteSay(); noteSend.setAttribute("aria-disabled", "true"); noteLabels();
  let why = "envoi";
  try {
    const res = await fetch("/api/retour", { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(15000), body: JSON.stringify({ kind: noteKind, message: noteText.value, email: noteMail.value.trim(), lang, site: $("#retour-site").value, elapsed: Math.round(performance.now()) }) });
    const out = await res.json().catch(() => null);
    why = res.ok && out?.ok ? "" : t().why[out?.code] ? out.code : "envoi";
  } catch { if (!navigator.onLine) why = "reseau"; }
  noteBusy = false; noteSend.removeAttribute("aria-disabled"); noteLabels();
  if (why) return refuse(why);
  play("sent"); note.classList.add("part");
  setTimeout(() => {
    noteText.value = ""; noteDraw(); note.classList.remove("part");
    noteThanks.hidden = false; $(".big", noteThanks).focus({ preventScroll: true });
  }, still ? 0 : 700);
});
$("#retour-encore").addEventListener("click", () => { noteThanks.hidden = true; play("press", 0); noteText.focus({ preventScroll: true }); });

/* ---------------------------------------------------------------- Grille de points */
const canvas = $("#points"), ctx = canvas.getContext("2d");
let dots = [], W = 0, H = 0, ink = [23, 23, 20], dark = false, seenDots = false, born = 0;
const mouse = { x: -1e4, y: -1e4, i: -1 }, DW = 40;
const seed = (n) => { const x = Math.sin(n * 91.7) * 43758.5; return x - Math.floor(x); };
const LEVELS = Array.from({ length: DW * 7 }, (_, i) => {
  const c = Math.floor(i / 7), r = i % 7, trend = c / DW, v = seed(i + 3) * (0.35 + trend) * (r > 4 ? 0.6 : 1);
  return v < 0.16 ? 0 : v < 0.34 ? 1 : v < 0.55 ? 2 : v < 0.82 ? 3 : 4;
});
function size() {
  const b = canvas.getBoundingClientRect(), q = Math.min(2, devicePixelRatio || 1);
  W = b.width - 16; H = b.height - 8;
  canvas.width = b.width * q; canvas.height = b.height * q; ctx.setTransform(q, 0, 0, q, 8 * q, 4 * q);
  dots = LEVELS.map((l, i) => { const ox = (Math.floor(i / 7) / (DW - 1)) * W, oy = ((i % 7 + 0.5) / 7) * H; return { l, ox, oy, x: ox, y: oy, vx: 0, vy: 0, e: 0 }; });
  if (still) paint(performance.now());
}
function paint(now) {
  ctx.clearRect(-8, -8, W + 24, H + 24);
  born ||= now;
  const intro = still ? 1 : Math.min(1, (now - born) / 1200);
  dots.forEach((d, i) => {
    const dx = d.ox - mouse.x, dy = d.oy - mouse.y, dist = Math.hypot(dx, dy) || 1;
    let fx = 0, fy = 0;
    if (dist < 48) { const k = 1 - dist / 48; fx = (dx / dist) * k * k * 5; fy = (dy / dist) * k * k * 5; d.e = Math.max(d.e, k * 0.4); }
    d.vx = (d.vx + (d.ox + fx - d.x) * 0.16) * 0.72; d.vy = (d.vy + (d.oy + fy - d.y) * 0.16) * 0.72; d.x += d.vx; d.y += d.vy;
    d.e *= 0.93;
    const breathe = still ? 0 : Math.max(0, Math.sin(d.ox * 0.012 - d.oy * 0.03 - now / 770)) ** 8 * 0.22, e = Math.max(d.e, breathe), on = i === mouse.i;
    const appear = Math.max(0, Math.min(1, (intro * (DW + 8) - Math.floor(i / 7)) / 8));
    const mix = dark ? Math.min(1, e * 0.9 + (on ? 1 : 0)) : 0, rgb = ink.map((v, k) => Math.round(v + ([208, 255, 65][k] - v) * mix));
    ctx.fillStyle = `rgba(${rgb},${Math.min(1, [0.2, 0.4, 0.58, 0.76, 0.92][d.l] + e * 0.5 + (on ? 1 : 0)) * appear})`;
    ctx.beginPath(); ctx.arc(d.x, d.y, ([1, 1.5, 2, 2.6, 3.3][d.l] * (1 + e * 0.6) + (on ? 1.6 : 0)) * appear, 0, 7); ctx.fill();
  });
}
let running = false;
function loop(now) { if (!seenDots || document.hidden) { running = false; return; } paint(now); requestAnimationFrame(loop); }
function wake() { if (!still && !running && seenDots && !document.hidden) { running = true; requestAnimationFrame(loop); } }
new IntersectionObserver(([e]) => { seenDots = e.isIntersecting; wake(); }).observe(canvas);
document.addEventListener("visibilitychange", wake);
new ResizeObserver(size).observe(canvas);
canvas.addEventListener("pointermove", (e) => {
  const b = canvas.getBoundingClientRect(); mouse.x = e.clientX - b.left - 8; mouse.y = e.clientY - b.top - 4;
  const c = Math.max(0, Math.min(DW - 1, Math.round((mouse.x / W) * (DW - 1)))), r = Math.max(0, Math.min(6, Math.floor((mouse.y / H) * 7)));
  if (mouse.i !== c * 7 + r && LEVELS[c * 7 + r]) play("dot", LEVELS[c * 7 + r], r, side(e.clientX));
  mouse.i = c * 7 + r;
  $("#dots-jour").textContent = `${t().days[r]}, ${t().w} ${c + 1}`;
  $("#dots-val").textContent = usd([0, 4, 11, 23, 41][LEVELS[mouse.i]] + (LEVELS[mouse.i] ? Math.floor(seed(mouse.i) * 6) : 0));
  if (still) paint(performance.now());
});
const dotsRest = () => { mouse.x = mouse.y = -1e4; mouse.i = -1; $("#dots-jour").textContent = t().day; $("#dots-val").textContent = (lang === "fr" ? FR : EN).ex; };
canvas.addEventListener("pointerleave", dotsRest);

/* ---------------------------------------------------------------- Thème */
const themeBtn = $("#theme");
const readTheme = () => { dark = root.dataset.theme === "dark"; ink = dark ? [242, 240, 233] : [23, 23, 20]; themeBtn.setAttribute("aria-label", t().theme[+dark]); if (still && W) paint(performance.now()); };
themeBtn.addEventListener("click", () => {
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  play("theme", next === "dark");
  const commit = () => { root.dataset.theme = next; root.style.colorScheme = next; store.set("maxxed-theme", next); readTheme(); forms?.tint(); };
  if (!document.startViewTransition || still) return commit();
  const b = themeBtn.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
  root.style.setProperty("--tx", `${x}px`); root.style.setProperty("--ty", `${y}px`);
  root.style.setProperty("--tr", `${Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))) + 8}px`);
  const v = document.startViewTransition(() => { root.classList.add("swap"); commit(); });
  const end = () => root.classList.remove("swap");
  v.ready.catch(() => {}); v.finished.then(end, end);
});

/* ---------------------------------------------------------------- Boutons */
const pill = $(".sp"), ctas = $$(".xb");
function roll() {
  const label = (lang === "fr" ? FR : EN).cta;
  ctas.filter((cta) => cta.dataset.roll).forEach((cta) => {
    cta.setAttribute("aria-label", label);
    cta.innerHTML = `<span class="roll" data-inner aria-hidden="true">${[...label].map((c, i) => `<span style="--i:${i}">${c}</span>`).join("")}</span>`;
  });
}
function hug() { const s = $(".sp-swap"), [a, b] = s.children; s.style.setProperty("--w0", `${Math.ceil(a.scrollWidth)}px`); s.style.setProperty("--w1", `${Math.ceil(b.scrollWidth)}px`); }
ctas.forEach((cta) => {
  const from = (e) => { const r = cta.getBoundingClientRect(); cta.style.setProperty("--x", `${e.clientX - r.left}px`); cta.style.setProperty("--y", `${e.clientY - r.top}px`); };
  if (fine) {
    cta.addEventListener("pointerenter", (e) => { from(e); cta.classList.add("on"); play("breath", side(e.clientX)); });
    cta.addEventListener("pointerleave", (e) => { from(e); cta.classList.remove("on"); });
  }
  cta.addEventListener("pointerdown", (e) => { play("press", side(e.clientX)); if (still) return; const r = cta.getBoundingClientRect(), d = document.createElement("i"); d.className = "ripple"; d.style.left = `${e.clientX - r.left}px`; d.style.top = `${e.clientY - r.top}px`; cta.append(d); d.addEventListener("animationend", () => d.remove()); });
});
if (fine) {
  pill.addEventListener("pointerenter", () => { pill.classList.add("on"); play("breath", middle(pill)); });
  pill.addEventListener("pointerleave", () => pill.classList.remove("on"));
} else pill.addEventListener("click", () => pill.classList.toggle("on"));
pill.addEventListener("pointerdown", () => play("press", middle(pill)));
for (const b of [...ctas, pill]) { b.addEventListener("focus", () => { if (b.matches(":focus-visible")) b.classList.add("on"); }); b.addEventListener("blur", () => b.classList.remove("on")); }
/* Contenu aimanté : le bouton ne bouge pas, son libellé frémit vers le pointeur. */
if (fine && !still) $$("[data-magnetic]").forEach((el) => {
  const c = (v) => Math.max(-2.5, Math.min(2.5, v)), f = el.dataset.magnetic * 0.5;
  el.addEventListener("pointermove", (e) => {
    const r = el.getBoundingClientRect(), inner = $("[data-inner]", el);
    inner.style.transition = "translate 260ms cubic-bezier(.23,1,.32,1), width .42s cubic-bezier(.23,1,.32,1)";
    inner.style.translate = `${c((e.clientX - r.left - r.width / 2) * f)}px ${c((e.clientY - r.top - r.height / 2) * f)}px`;
  }, { passive: true });
  el.addEventListener("pointerleave", () => { $("[data-inner]", el).style.translate = ""; });
});

const token = $("#icone"), jeton = $(".jeton-svg");
const dance = () => { jeton.classList.remove("dance"); void jeton.getBoundingClientRect(); jeton.classList.add("dance"); play("dance", middle(token)); };
token.addEventListener("click", dance);
if (fine) token.addEventListener("pointerenter", dance);

/* ---------------------------------------------------------------- Moteur : une seule boucle, qui s'arrête quand tout est posé */
const acts = new Set();
let beat = 0, before = 0;
function pulse(now) {
  const dt = Math.min(0.032, (now - before) / 1000 || 0.016); before = now;
  acts.forEach((fn) => { if (!fn(now, dt)) acts.delete(fn); });
  beat = acts.size && !document.hidden ? requestAnimationFrame(pulse) : 0;
}
const act = (fn) => { acts.add(fn); if (!beat && !document.hidden) { before = performance.now(); beat = requestAnimationFrame(pulse); } };
document.addEventListener("visibilitychange", () => { if (!document.hidden && acts.size && !beat) { before = performance.now(); beat = requestAnimationFrame(pulse); } });
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const spring = (o, to, k, c, dt) => { o.v += ((to - o.s) * k - o.v * c) * dt; o.s += o.v * dt; return Math.abs(to - o.s) > 0.0008 || Math.abs(o.v) > 0.004; };

/* ---------------------------------------------------------------- Le mot : chaque lettre est une barre sur ressort, en haut comme en bas de page */
const logo = $(".logo"), hero = $(".logo svg"), endHost = $("#affiche-fin");
{
  const copy = hero.cloneNode(true);
  $$("[id]", copy).forEach((el) => el.removeAttribute("id"));
  endHost.prepend(copy);
}
const VIEW = { x: 6, w: 1959.64 }, BASE = 612;
/* Quand on tire le d, les autres lettres suivent de moins en moins, de droite à gauche. */
const REACH = [0.05, 0.09, 0.16, 0.28, 0.52, 1];

/** Anime un mot. `rest(i, now)` donne la hauteur de repos de la lettre i, ou null tant qu'elle attend son tour. `melt` : le mot fond, voir plus bas. */
function wordmark(host, from, rest, melt) {
  const svg = $("svg", host), handle = $(".tire", host), label = $(".haut", host), title = $(".titre", host.parentElement);
  const bars = [...$$(".lettres > .lettre", svg), $(".envol", svg)].map((el, i) => ({ el, i, s: from, v: 0, x: 0, w: 1 }));
  /* Le bas d'une lettre qui fond bouge : on l'étire alors depuis la ligne de base, pas depuis le bas de son contour. */
  const d = bars[5], set = (l) => { const s = `scaleY(${Math.max(0.01, l.s).toFixed(4)})`; l.el.style.transform = melt ? `translateY(${BASE}px) ${s} translateY(${-BASE}px)` : s; };
  let box = { left: 0, top: 0, width: 1, height: 1 }, near = null, pull = 0, y0 = 0, under = -1, held = false, tried = false, speaks = false;
  bars.forEach(set);
  if (still) return () => {};
  function measure() {
    const b = svg.getBoundingClientRect(), u = b.width / VIEW.w;
    box = { left: b.left, top: b.top + scrollY, width: b.width, height: b.height };
    bars.forEach((l) => { const g = l.el.getBBox(); l.x = b.left + (g.x + VIEW.x + g.width / 2) * u; l.w = g.width * u; });
  }
  function move(now, dt) {
    let busy = held;
    bars.forEach((l) => {
      const base = rest(l.i, now, box);
      if (base === null) { busy = true; return; }
      const k = near === null ? 0 : Math.max(0, 1 - Math.abs(near - l.x) / (l.w * 1.7)), to = base + base * (k * k * 0.09 + pull * REACH[l.i]);
      if (spring(l, to, held ? 520 : 190, held ? 34 : 11, dt)) busy = true; else { l.s = to; l.v = 0; }
      set(l);
    });
    /* Le multiple n'apparaît que pendant qu'on tire. */
    if (speaks) {
      label.style.translate = `0 ${((1 - d.s) * box.height).toFixed(1)}px`;
      label.textContent = times((MONTH / 120) * Math.max(0.1, d.s) ** 3);
      if (!busy) { speaks = false; label.classList.remove("on"); }
    }
    return busy;
  }
  const go = () => act(move);
  if (melt) { melt.heat = (x) => (near === null ? 0 : clamp(1 - Math.abs(near - box.left - (x + VIEW.x) * (box.width / VIEW.w)) / (box.width * 0.16))); melt.height = (i) => bars[i].s; melt.kick = (i, v) => { bars[i].v += v; go(); }; }
  /* Chaque lettre a sa note : passer sur le mot, c'est jouer du xylophone. */
  const ring = (x) => {
    const i = bars.findIndex((l) => Math.abs(x - l.x) < l.w / 2);
    if (i >= 0 && i !== under) play("letter", i, side(x));
    if (i >= 0) under = i;
  };
  new ResizeObserver(() => { measure(); go(); }).observe(svg);
  if (fine) {
    host.addEventListener("pointerenter", measure);
    host.addEventListener("pointermove", (e) => { near = e.clientX; if (!held) ring(e.clientX); go(); }, { passive: true });
    host.addEventListener("pointerleave", () => { near = null; under = -1; go(); });
  }
  host.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse" || e.target === handle) return; measure(); under = -1; ring(e.clientX); });
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault(); handle.setPointerCapture(e.pointerId); measure();
    y0 = e.clientY; held = tried = speaks = true; label.classList.add("on"); go();
  });
  handle.addEventListener("pointermove", (e) => {
    if (!held) return;
    /* Plus on tire, plus ça résiste, et jamais sur le titre ni au-delà du haut de la section. */
    const t = title.getBoundingClientRect(), sky = host.closest(".hero, .fin").getBoundingClientRect().top + scrollY + 64;
    const roof = t.right > innerWidth * 0.8 ? t.bottom + scrollY + 14 : sky, room = clamp((box.top - roof) / box.height, 0.14, 0.6), raw = (y0 - e.clientY) / box.height;
    const next = raw > 0 ? room * (1 - Math.exp(-raw / room)) : -0.4 * (1 - Math.exp(raw / 0.4));
    if (next !== pull) play("pull", next, side(d.x));
    pull = next; go();
  });
  const drop = () => {
    if (!held) return;
    held = false; play("release", pull, side(d.x));
    if (pull > 0.08) { melt?.shake(); spray(box.left + box.width * 0.97, box.top - scrollY + box.height * (1 - d.s) + 30, clamp(box.width / 80, 7, 16)); }
    pull = 0; go();
  };
  handle.addEventListener("pointerup", drop); handle.addEventListener("pointercancel", drop);
  /* Un petit sursaut de temps en temps, tant que personne n'a essayé. */
  const nudge = setInterval(() => {
    if (tried) return clearInterval(nudge);
    const b = svg.getBoundingClientRect();
    if (document.hidden || near !== null || b.top < 0 || b.bottom > innerHeight) return;
    d.v += 1.1; bars[4].v += 0.4; go();
  }, 5200);
  measure(); go();
  return go;
}

/* Quelques cellules lime sautent quand on lâche la pointe. */
const sky = $("#eclats"), pen = sky.getContext("2d");
let sparks = [];
function spray(x, y, w) {
  const q = Math.min(2, devicePixelRatio || 1);
  sky.hidden = false; sky.width = innerWidth * q; sky.height = innerHeight * q; pen.setTransform(q, 0, 0, q, 0, 0);
  for (let i = 0; i < 18; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.62) * 2.2, f = 320 + Math.random() * 460;
    sparks.push({ x, y, a, w: w * (0.5 + Math.random() * 0.7), vx: Math.cos(a) * f, vy: Math.sin(a) * f, va: (Math.random() - 0.5) * 14, life: 0.75 + Math.random() * 0.5 });
  }
  act(fall);
}
function fall(now, dt) {
  pen.clearRect(0, 0, innerWidth, innerHeight); pen.fillStyle = "#d0ff41";
  for (const k of sparks) {
    k.vy += 1500 * dt; k.x += k.vx * dt; k.y += k.vy * dt; k.a += k.va * dt; k.life -= dt;
    pen.globalAlpha = clamp(k.life * 1.6); pen.save(); pen.translate(k.x, k.y); pen.rotate(k.a); pen.fillRect(-k.w / 2, -k.w / 3, k.w, k.w * 0.66); pen.restore();
  }
  sparks = sparks.filter((k) => k.life > 0);
  sky.hidden = !sparks.length;
  return sparks.length > 0;
}

/* En haut, les lettres montent l'une après l'autre au chargement. */
let birth = 0;
wordmark($("#affiche"), still ? 1 : 0.04, (i, now) => { birth ||= now; return now - birth < 120 + i * 65 ? null : 1; });
logo.classList.add("pret");
/* Le prix d'un abonnement à 100 $, au fil des secondes passées sur la page. */
const tally = () => { $("#fil").textContent = usd((100 / (30.44 * 86400)) * (performance.now() / 1000), 4); };
setInterval(() => { if (!document.hidden && scrollY < innerHeight * 1.5) tally(); }, 200);
/* En bas, elles repoussent au défilement. Puis le mot fond : ses pieds coulent, les gouttes tombent sur la tablette lime, et les flaques remontent le reformer. */
const melting = still ? undefined : (() => {
  const NS = "http://www.w3.org/2000/svg", svg = $("svg", endHost), GAP = 132, SHELF = BASE + GAP;
  const node = (name, cls) => { const el = document.createElementNS(NS, name); el.setAttribute("class", cls); svg.append(el); return el; };
  /* Rien ne coule sous la tablette. */
  svg.insertAdjacentHTML("afterbegin", `<clipPath id="au-dessus"><path d="M-200 -900H2200V${SHELF + 1}H-200Z"/></clipPath>`);
  const wet = node("path", "fonte"), shelf = node("rect", "tablette");
  wet.setAttribute("clip-path", "url(#au-dessus)");
  for (const [k, v] of Object.entries({ x: 0, y: SHELF, width: 1948, height: 15, rx: 6 })) shelf.setAttribute(k, v);
  /* Les pieds de chaque lettre : c'est par là qu'elle coule. */
  const FEET = [[56, 196, 332], [478, 622], [790, 946], [1108, 1278], [1462, 1578], [1748, 1884]];
  /* De combien chaque pied s'affaisse, ou remonte quand il a déjà coulé. */
  const SAG = [-58, 30, 12, 26, -30, 22, -44, 34, 8, -26, 30, 20, -36], ORDER = [4, 1, 7, 0, 9, 3, 11, 5, 12, 2, 8, 6, 10];
  const soft = (v) => { const p = clamp(v); return p * p * (3 - 2 * p); }, r1 = (v) => Math.round(v * 10) / 10;
  const melt = { heat: () => 0, height: () => 1, kick: () => {}, shake };
  let drips = [], letters = null, drops = [], phase = "whole", clock = 0, seen = false, nap = 0, fat = 1;

  /* Chaque contour devient une suite de points. Ceux du haut ne bougent pas, ceux du bas suivent leur pied. */
  function trace() {
    const step = svg.getBoundingClientRect().width < 700 ? 11 : 5;
    drips = []; letters = $$(".lettre", svg).map((el, i) => {
      const whole = el.getAttribute("d"), runs = whole.split(/(?=M)/).map((d) => {
        /* Les contours n'ont que des droites et des courbes : les calculer va cent fois plus vite que de les mesurer. */
        const out = []; let a = null;
        for (const [, c, nums] of d.matchAll(/([MLC])([^MLCZ]*)/g)) {
          const v = nums.match(/-?[\d.]+/g).map(Number), z = v.slice(-2), [b, e] = c === "C" ? [v.slice(0, 2), v.slice(2, 4)] : [a, z];
          if (a) {
            const n = Math.max(1, Math.ceil((Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(e[0] - b[0], e[1] - b[1]) + Math.hypot(z[0] - e[0], z[1] - e[1])) / step));
            for (let k = 0; k < n; k++) { const t = k / n, u = 1 - t; out.push(c === "C" ? [0, 1].map((i) => u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * e[i] + t ** 3 * z[i]) : [0, 1].map((i) => a[i] + (z[i] - a[i]) * t)); }
          }
          a = z;
        }
        return out;
      });
      const top = Math.min(...runs.flat().map((p) => p[1])), feet = FEET[i].map((x) => {
        const under = (at) => Math.max(...runs.flat().filter((p) => Math.abs(p[0] - at) < 12).map((p) => p[1]));
        const f = { i, x, y: under(x), yl: under(x - 40), yr: under(x + 40), sag: SAG[drips.length], n: ORDER[drips.length], a: 0, v: 0, len: 0, p: 0, left: 0, wait: 0, stub: 0, stubV: 0, vol: 0, wide: 0, wideV: 0, peak: 0, rise: -1 };
        drips.push(f); return f;
      });
      const wide = Math.min(84, (feet[1].x - feet[0].x) * 0.56);
      feet.forEach((f) => { f.near = feet.map((o) => [o, Math.exp(-(((f.x - 40 - o.x) / wide) ** 2)), Math.exp(-(((f.x + 40 - o.x) / wide) ** 2))]); });
      /* Une suite de morceaux fixes et de points mobiles : on ne réécrit que ce qui bouge. */
      const parts = []; let fixed = "";
      runs.forEach((run) => { run.forEach(([x, y], k) => {
        const deep = soft((y - top - (BASE - top) * 0.42) / ((BASE - top) * 0.5)), pull = feet.map((f) => deep * Math.exp(-(((x - f.x) / wide) ** 2)));
        fixed += `${k ? "L" : "M"}${r1(x)} `;
        if (Math.max(...pull) < 0.012) fixed += r1(y); else { parts.push([fixed, y, pull]); fixed = ""; }
      }); fixed += "Z"; });
      return { el, whole, feet, parts, end: fixed, bent: false };
    });
  }
  function bend() {
    for (const l of letters) {
      if (l.feet.every((f) => Math.abs(f.a) < 0.15)) { if (l.bent) { l.el.setAttribute("d", l.whole); l.bent = false; } continue; }
      let d = "";
      for (const [before, y, pull] of l.parts) { let to = y; for (let k = 0; k < pull.length; k++) to += l.feet[k].a * pull[k]; d += before + r1(to); }
      l.el.setAttribute("d", d + l.end); l.bent = true;
    }
  }
  const foot = (f) => BASE + (f.y + f.a - BASE) * melt.height(f.i);
  /* Le dessous de la lettre de part et d'autre du pied : la goutte s'y raccorde, même en pente. */
  const flank = (f, k) => BASE + ((k === 1 ? f.yl : f.yr) + f.near.reduce((s, o) => s + o[0].a * o[k], 0) - BASE) * melt.height(f.i);
  /* Une goutte qui pend : large contre la lettre, un cou qui s'amincit, un ventre rond. */
  function hang(f, len, r, neck, full) {
    const x = f.x, y = foot(f), base = 40 * full, b = y + len, c = r1(x), left = y + (flank(f, 1) - y) * full - 4, right = y + (flank(f, 2) - y) * full - 4;
    return `M${r1(x - base)} ${r1(left)}C${r1(x - base * 0.5)} ${r1((left + y) / 2 + 2)} ${r1(x - neck)} ${r1(y + len * 0.02)} ${r1(x - neck)} ${r1(y + len * 0.42)}C${r1(x - neck)} ${r1(y + len * 0.72)} ${r1(x - r)} ${r1(b - r * 0.7)} ${r1(x - r)} ${r1(b)}A${r1(r)} ${r1(r)} 0 0 0 ${r1(x + r)} ${r1(b)}C${r1(x + r)} ${r1(b - r * 0.7)} ${r1(x + neck)} ${r1(y + len * 0.72)} ${r1(x + neck)} ${r1(y + len * 0.42)}C${r1(x + neck)} ${r1(y + len * 0.02)} ${r1(x + base * 0.5)} ${r1((right + y) / 2 + 2)} ${r1(x + base)} ${r1(right)}L${c} ${r1(Math.min(left, right, y) - 12)}Z`;
  }
  /* Une goutte en l'air : plus elle va vite, plus sa queue s'allonge. `up` la retourne quand elle remonte. */
  function tear(x, y, r, tail, up = 1) {
    const h = up * r * (1.25 + tail), k = up * r;
    return `M${r1(x)} ${r1(y - h)}C${r1(x + k * 0.34)} ${r1(y - h)} ${r1(x + k)} ${r1(y - k * 0.7)} ${r1(x + k)} ${r1(y)}A${r1(r)} ${r1(r)} 0 0 1 ${r1(x - k)} ${r1(y)}C${r1(x - k)} ${r1(y - k * 0.7)} ${r1(x - k * 0.34)} ${r1(y - h)} ${r1(x)} ${r1(y - h)}Z`;
  }
  function pool(f) {
    const w = f.wide, h = Math.min(30, (7 + f.vol * 6) * Math.sqrt(fat)) + f.peak * 13, x = f.x;
    return `M${r1(x - w)} ${SHELF + 1}C${r1(x - w * 1.02)} ${r1(SHELF - h * 0.75)} ${r1(x - w * 0.42)} ${r1(SHELF - h * (1 - f.peak * 0.4))} ${r1(x)} ${r1(SHELF - h)}C${r1(x + w * 0.42)} ${r1(SHELF - h * (1 - f.peak * 0.4))} ${r1(x + w * 1.02)} ${r1(SHELF - h * 0.75)} ${r1(x + w)} ${SHELF + 1}Z`;
  }
  const pan = (f) => side(svg.getBoundingClientRect().left + ((f.x + VIEW.x) / VIEW.w) * svg.getBoundingClientRect().width);
  function begin() {
    if (!seen || phase !== "whole" || grown.filter(Boolean).length < 6) return;
    if (!letters) trace();
    fat = svg.getBoundingClientRect().width < 700 ? 1.25 : 1;
    phase = "melt"; clock = 0; drops = []; shelf.classList.add("la");
    drips.forEach((f) => Object.assign(f, { p: 0, len: 0, left: 1 + (f.n % 3 > 0), wait: 0.7 + f.n * 0.17, stub: 0, stubV: 0, vol: 0, wide: 0, wideV: 0, peak: 0, rise: -1 }));
    act(frame);
  }
  function rest(ms) { clearTimeout(nap); nap = setTimeout(begin, ms); }
  /* Le d lâché secoue le mot : toutes les gouttes prêtes tombent d'un coup. */
  function shake() { if (phase === "whole") { clearTimeout(nap); begin(); drips.forEach((f) => { f.wait *= 0.25; }); } else if (phase === "melt") drips.forEach((f) => { if (f.p > 0.25) f.p = 1; }); }
  function lift() { phase = "lift"; clock = 0; drips.forEach((f) => { f.rise = 0; f.wait = f.x / 1948 * 0.55; }); }
  function fallen(f, r) {
    f.vol += 1; f.wideV += 420; f.peak = 1;
    play("drip", f.n, pan(f), clamp(r / 40));
  }
  function frame(now, dt) {
    clock += dt;
    const leaving = !seen;
    let d = "", alive = false;
    for (const f of drips) {
      const r0 = (21 + (f.n % 3) * 3) * fat, hot = 1 + melt.heat(f.x) * 1.8;
      const to = phase === "melt" ? f.sag * soft((clock - 0.5 - f.n * 0.12) / 4.5) : f.rise < 1 && phase === "lift" ? f.a : 0;
      f.v += ((to - f.a) * (phase === "melt" ? 60 : 210) - f.v * (phase === "melt" ? 14 : 13)) * dt; f.a += f.v * dt;
      if (phase === "melt") {
        if (leaving) f.left = 0;
        if (f.wait > 0) f.wait -= dt * hot;
        else if (f.left > 0 || f.p > 0) {
          f.p += (dt * hot) / (1.7 + (f.n % 4) * 0.22);
          const y = foot(f), q = Math.min(1, f.p), len = 62 * fat * q ** 2.4, r = r0 * (0.35 + 0.65 * q), neck = (q < 0.6 ? r * 1.2 - (r * 1.2 - r0 * 0.5) * (q / 0.6) : r0 * 0.5 * (1 - (q - 0.6) / 0.4) ** 0.7) + 0.6;
          if (q < 1 && y + len + r < SHELF - 12) d += hang(f, len - r * (1 - q) * 0.6, r, neck, Math.min(1, q * 2.4));
          else { drops.push({ f, r: r0, y: y + len, v: 90 }); f.p = 0; f.left--; f.wait = 0.55 + (f.n % 3) * 0.3; f.stub = 24 * fat; f.stubV = 0; }
          alive = true;
        }
      }
      /* Le reste de goutte remonte dans la lettre après la chute. */
      f.stubV += (-f.stub * 160 - f.stubV * 13) * dt; f.stub += f.stubV * dt;
      if (f.stub > 1 && !f.p) d += hang(f, f.stub * 0.5, 9 * fat, 12 * fat, 0.8);
      if (phase === "lift" && f.rise < 1) {
        if (f.wait > 0) f.wait -= dt;
        else {
          const was = f.rise; f.rise = Math.min(1, f.rise + dt / 0.62);
          const e = f.rise < 0.22 ? 0 : soft((f.rise - 0.22) / 0.78), y = SHELF - 14 + (foot(f) - SHELF + 14) * e;
          if (f.vol) d += tear(f.x, y, r0 * (0.4 + 0.75 * soft(f.rise / 0.3)) * (1 - 0.35 * e), 2.4 * Math.sin(Math.PI * e), -1);
          if (was < 1 && f.rise === 1) { f.vol = 0; f.v -= f.a * 6 + 60; melt.kick(f.i, 0.55); play("letter", f.i, pan(f), 0.35); }
        }
        alive = true;
      }
      const goal = f.vol ? (26 + 24 * Math.sqrt(f.vol)) * Math.sqrt(fat) * (phase === "lift" ? 1 - soft(f.rise / 0.45) : 1) : 0;
      f.wideV += ((goal - f.wide) * 150 - f.wideV * 15) * dt; f.wide = Math.max(0, f.wide + f.wideV * dt); f.peak *= Math.exp(-dt * 7);
      if (f.vol && f.wide > 4 && !(phase === "lift" && f.rise > 0.5)) d += pool(f);
      if (Math.abs(f.a) > 0.3 || Math.abs(f.v) > 3) alive = true;
    }
    drops = drops.filter((o) => {
      o.v += 1500 * dt; o.y += o.v * dt;
      if (o.y + o.r * 0.6 >= SHELF) { fallen(o.f, o.r); return false; }
      d += tear(o.f.x, o.y, o.r, clamp(o.v / 620) * 0.9); return true;
    });
    wet.setAttribute("d", d); bend();
    melt.level = phase === "melt" ? soft(clock / 6) : melt.level * Math.exp(-dt * 5); melt.kick(0, 0);
    if (phase === "melt" && !drops.length && drips.every((f) => !f.left && !f.p)) { f0 += dt; if (f0 > (leaving ? 0 : 0.9)) { f0 = 0; lift(); } } else f0 = 0;
    if (phase === "lift" && drips.every((f) => f.rise === 1)) { phase = "calm"; shelf.classList.remove("la"); }
    if (phase === "calm" && !alive) {
      drips.forEach((f) => { f.a = f.v = 0; }); bend(); wet.setAttribute("d", ""); melt.level = 0; phase = "whole"; if (seen) rest(5200);
      return false;
    }
    return true;
  }
  let f0 = 0;
  melt.level = 0;
  new IntersectionObserver(([e]) => { seen = e.intersectionRatio >= 0.55; if (seen && phase === "whole") rest(1500); }, { threshold: [0, 0.55] }).observe(svg);
  let across = 0;
  new ResizeObserver(([e]) => { const w = e.contentRect.width < 700; if (across !== w && phase === "whole") letters = null; across = w; }).observe(svg);
  return melt;
})();
const grown = [];
const regrow = wordmark(endHost, still ? 1 : 0.03, (i, now, box) => {
  const h = clamp(clamp((innerHeight + scrollY - box.top - box.height * 0.3) / (box.height * 0.75)) * 1.5 - i * 0.1, 0.03, 1);
  if (h > 0.7 && !grown[i]) play("letter", i, side(box.left + (box.width * (i + 0.5)) / 6), 0.45);
  grown[i] = h > (grown[i] ? 0.3 : 0.7);
  return h * (1 - 0.07 * (melting?.level ?? 0));
}, melting);
let growing = 0;
new IntersectionObserver(([e]) => { growing = e.isIntersecting; regrow(); }, { rootMargin: "200px" }).observe(endHost);
addEventListener("scroll", () => { if (growing) regrow(); }, { passive: true });

/* ---------------------------------------------------------------- Lire, chiffrer, comparer : les mêmes 64 cellules, trois formes */
forms = (() => {
  const cv = $("#formes"), g = cv.getContext("2d"), N = 64;
  let w = 0, h = 0, q = 1, mode = 0, seen = false, tone = {}, lines = [], since = 0;
  const cells = Array.from({ length: N }, (_, i) => ({ i, x: 0, y: 0, vx: 0, vy: 0, w: 8, h: 8, tx: 0, ty: 0, tw: 8, th: 8, c: 0, k: "ink", a: 1 }));
  /* 1 : des lignes de journal. */
  const LINE = [[3, 2, 4], [2, 5], [4, 1, 2], [6], [2, 3, 3], [5, 2], [3, 4, 2], [2, 2, 1], [6, 2]];
  const spots = LINE.flatMap((parts, r) => { let x = 0; return parts.flatMap((n) => { const out = Array.from({ length: n }, (_, k) => ({ r, x: x + k })); x += n + 0.8; return out; }); }).slice(0, N);
  const HEIGHTS = [3, 4, 6, 5, 8, 9, 7, 10, 12];
  function place() {
    const u = w / 11, v = h / 12;
    cells.forEach((c, i) => {
      if (mode === 0) { const s = spots[i] || spots[i % spots.length]; Object.assign(c, { tx: s.x * u, ty: s.r * (h / 9), tw: u * 0.98, th: Math.min(5, h / 26), k: "ink", row: s.r }); }
      if (mode === 1) {
        let n = i, k = 0; while (k < HEIGHTS.length - 1 && n >= HEIGHTS[k]) n -= HEIGHTS[k++];
        const cw = w / HEIGHTS.length; Object.assign(c, { tx: k * cw, ty: h - (n + 1) * v, tw: cw - 4, th: v - 3, k: n < HEIGHTS[k] * 0.35 ? "g" : "c" });
      }
      if (mode === 2) {
        const k = Math.floor(i / 8), n = i % 8, cw = w / 8.7, hh = h / 8; Object.assign(c, { tx: k * cw + (k ? cw * 0.7 : 0), ty: h - (n + 1) * hh, tw: cw - 4, th: hh - 4, k: k === 0 ? "ink" : k < 3 ? "g" : "c" });
      }
    });
  }
  function tint() { const css = getComputedStyle(root); tone = { ink: css.getPropertyValue("--ink"), g: css.getPropertyValue("--gpt"), c: css.getPropertyValue("--claude"), lime: css.getPropertyValue("--signal") }; if (still) paintForms(); else act(run); }
  function paintForms(now = 0) {
    g.setTransform(q, 0, 0, q, 0, 0); g.clearRect(0, 0, w, h);
    const head = ((now - since) / 170) % 14;
    cells.forEach((c) => {
      let a = 1;
      if (mode === 0 && !still) { const d = head - c.row; a = d >= 0 && d < 1 ? 1 : 0.22 + 0.5 * clamp(d / 3) * clamp(3.4 - d / 3); if (d >= 0 && d < 1) { g.globalAlpha = 1; g.fillStyle = tone.lime; g.fillRect(c.x - 2, c.y - 4, c.w + 4, c.h + 8); } }
      g.globalAlpha = clamp(a, 0.2, 1); g.fillStyle = mode === 0 && a === 1 ? (dark ? "#171714" : tone.ink) : tone[c.k];
      g.beginPath(); g.roundRect(c.x, c.y, Math.max(1, c.w), Math.max(1, c.h), Math.min(2.5, c.h / 2)); g.fill();
    });
    g.globalAlpha = 1;
  }
  function run(now, dt) {
    if (!seen) return false;
    let busy = mode === 0;
    cells.forEach((c) => {
      if (now < since + (c.i % 16) * 14) { busy = true; return; }
      c.vx += ((c.tx - c.x) * 150 - c.vx * 17) * dt; c.vy += ((c.ty - c.y) * 150 - c.vy * 17) * dt; c.x += c.vx * dt; c.y += c.vy * dt;
      const e = 1 - Math.exp(-dt * 11); c.w += (c.tw - c.w) * e; c.h += (c.th - c.h) * e;
      if (Math.abs(c.vx) + Math.abs(c.vy) + Math.abs(c.tx - c.x) + Math.abs(c.th - c.h) > 0.2) busy = true;
    });
    paintForms(now);
    return busy;
  }
  function fit() {
    const b = cv.getBoundingClientRect(); if (!b.width) return;
    q = Math.min(2, devicePixelRatio || 1); w = b.width; h = b.height; cv.width = w * q; cv.height = h * q;
    place(); cells.forEach((c) => Object.assign(c, { x: c.tx, y: c.ty, w: c.tw, h: c.th, vx: 0, vy: 0 })); paintForms(performance.now());
  }
  new ResizeObserver(fit).observe(cv);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen && !still) act(run); }).observe(cv);
  tint();
  return { tint, go(i) { if (i === mode && w) return; mode = i; since = performance.now(); if (!w) return; place(); if (still) { cells.forEach((c) => Object.assign(c, { x: c.tx, y: c.ty, w: c.tw, h: c.th })); paintForms(); } else act(run); } };
})();

/* ---------------------------------------------------------------- Signature : le logo Myrak vit comme dans le pied de page de myrak.ch */
{
  const link = $(".myrak"), mark = $("svg", link), dot = $(".point", mark);
  const glyphs = $$("path", mark).filter((p) => p !== dot).map((el) => ({ el, b: el.getBBox(), lift: 0, tilt: 0 })).sort((a, b) => a.b.x - b.b.x);
  const o = dot.getBBox(), home = { x: o.x + o.width / 2, y: o.y + o.height / 2 }, r = o.width / 2, lag = { x: 0, y: 0, s: 1 };
  let at = null, hopping = false;
  if (still) link.classList.add("la");
  else {
    /* Au survol : une vague, puis chaque lettre se penche vers le pointeur et le point le suit avec un peu de retard. */
    const lean = (now, dt) => {
      const e = 1 - Math.exp(-dt * 10.5), f = 1 - Math.exp(-dt * 8);
      let busy = false;
      const ease = (s, k, to, by) => { s[k] += (to - s[k]) * by; if (Math.abs(to - s[k]) > 0.01) busy = true; else s[k] = to; };
      for (const g of glyphs) {
        const d = at ? (at.x - g.b.x - g.b.width / 2) / 286 : 0, pull = at ? Math.exp(-((d / 0.11) ** 2)) : 0;
        ease(g, "lift", pull * 11, e); ease(g, "tilt", clamp(d * 9, -1, 1) * pull * 7, e);
        g.el.style.translate = `0 ${(-g.lift).toFixed(2)}px`; g.el.style.rotate = `${g.tilt.toFixed(2)}deg`;
      }
      if (!hopping) {
        const near = at ? Math.exp(-((Math.hypot(at.x - home.x, at.y - home.y) / 40) ** 2)) : 0;
        ease(lag, "x", at ? clamp((at.x - home.x) * 0.05, -7, 5) : 0, f); ease(lag, "y", at ? clamp((at.y - home.y) * 0.12, -9, 3) : 0, f); ease(lag, "s", 1 + near * 0.08, f);
        dot.style.translate = `${lag.x.toFixed(2)}px ${lag.y.toFixed(2)}px`; dot.style.scale = lag.s.toFixed(3);
      }
      return busy;
    };
    const wave = () => glyphs.forEach((g, i) => g.el.animate([
      { transform: "translateY(0) scale(1, 1)" }, { transform: "translateY(-12px) scale(.94, 1.08)", offset: 0.38 },
      { transform: "translateY(1px) scale(1.06, .92)", offset: 0.7 }, { transform: "translateY(0) scale(1, 1)" },
    ], { duration: 620, delay: i * 70, easing: "cubic-bezier(.3, .7, .4, 1)" }));
    /* Le point saute de lettre en lettre, k a r y m, puis revient d'un grand bond à sa place. */
    const hop = () => {
      if (hopping) return;
      hopping = true;
      lag.x = lag.y = 0; lag.s = 1; dot.style.translate = dot.style.scale = "";
      const stops = [{ x: 0, y: 0 }, ...[...glyphs].reverse().map((g) => ({ x: g.b.x + g.b.width / 2 - home.x, y: g.b.y - r - home.y, ms: 340, lift: 14, g })), { x: 0, y: 0, ms: 760, lift: 30 }];
      const total = stops.reduce((s, p) => s + (p.ms || 0), 0), xs = [], ys = [];
      let t = 0;
      stops.slice(1).forEach((to, i) => {
        const was = stops[i], a = t / total, b = (t + to.ms) / total;
        t += to.ms;
        xs.push({ offset: a, transform: `translateX(${was.x.toFixed(2)}px)` });
        ys.push({ offset: a, transform: `translateY(${was.y.toFixed(2)}px)`, easing: "cubic-bezier(.25, .6, .45, 1)" }, { offset: (a + b) / 2, transform: `translateY(${(Math.min(was.y, to.y) - to.lift).toFixed(2)}px)`, easing: "cubic-bezier(.55, 0, .75, .4)" });
        setTimeout(play, t - 8, "hop", i, !to.g);
        if (to.g) to.g.el.animate([{ transform: "scale(1, 1)" }, { transform: "scale(1.05, .9)", offset: 0.3 }, { transform: "scale(1, 1)" }], { duration: 320, delay: t - 10, easing: "cubic-bezier(.3, .7, .4, 1)" });
      });
      xs.push({ offset: 1, transform: "translateX(0px)" }); ys.push({ offset: 1, transform: "translateY(0px)" });
      dot.animate(xs, { duration: total });
      dot.animate(ys, { duration: total, composite: "add" }).finished.catch(() => {}).then(() => {
        dot.animate([{ transform: "scale(1.25, .75)" }, { transform: "scale(.94, 1.06)", offset: 0.45 }, { transform: "scale(1, 1)" }], { duration: 300, easing: "ease-out" });
        hopping = false; act(lean);
      });
    };
    const units = (e) => { const b = mark.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * 286, y: ((e.clientY - b.top) / b.height) * 87 }; };
    if (fine) {
      link.addEventListener("pointerenter", (e) => { at = units(e); wave(); if (!hopping) play("wave"); setTimeout(hop, 480); act(lean); });
      link.addEventListener("pointermove", (e) => { at = units(e); act(lean); }, { passive: true });
      link.addEventListener("pointerleave", () => { at = null; act(lean); });
    }
    link.addEventListener("focus", () => { if (link.matches(":focus-visible")) hop(); });
    /* À l'arrivée : les lettres montent une à une, le point tombe en dernier, puis fait son tour. */
    once(link, () => {
      link.classList.add("la"); play("rise");
      const rise = { duration: 900, easing: "cubic-bezier(.34, 1.4, .64, 1)", fill: "backwards" };
      mark.animate([{ clipPath: "inset(-60% -10% 0 -10%)" }, { clipPath: "inset(-60% -10% 0 -10%)" }], { duration: 1300 });
      glyphs.forEach((g, i) => g.el.animate([{ translate: "0 150%" }, { translate: "0 0" }], { ...rise, delay: i * 90 }));
      dot.animate([{ translate: "0 -240%", opacity: 0 }, { opacity: 1, offset: 0.2 }, { translate: "0 0", opacity: 1 }], { duration: 700, delay: 620, easing: "cubic-bezier(.3, 1.7, .55, 1)", fill: "backwards" });
      setTimeout(hop, 1700);
    }, 0.6);
  }
}

/* Sommaire : le lime suit la tuile en cours de lecture. */
const links = $$("#sommaire a"), targets = links.map((a) => $(a.getAttribute("href")));
let ticking = 0, here = -1;
const follow = () => {
  ticking = 0;
  let now = 0;
  targets.forEach((el, i) => { if (el.getBoundingClientRect().top < innerHeight * 0.45) now = i; });
  if (scrollY + innerHeight > root.scrollHeight - 4) now = targets.length - 1;
  if (now !== here && here >= 0) play("section", now);
  here = now;
  links.forEach((a, i) => { if (i === now) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
};
addEventListener("scroll", () => { ticking ||= requestAnimationFrame(follow); }, { passive: true });
follow();

/* ---------------------------------------------------------------- Appliquer la langue */
function speak(next, first) {
  lang = next; root.lang = next;
  const dict = next === "fr" ? FR : EN;
  $$("[data-t]").forEach((el) => { el.innerHTML = dict[el.dataset.t] ?? el.innerHTML; });
  $(".lang").style.setProperty("--on", next === "fr" ? 0 : 1);
  $$("[data-lang-set]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.langSet === next));
  if (!first) { document.body.classList.remove("lang-fade"); void document.body.offsetWidth; document.body.classList.add("lang-fade"); }
  [drawApi, drawAbo, drawX, drawMul, drawDay, drawFocus].forEach((r) => r.redraw()); drawQ.forEach(([r]) => r.redraw());
  $$("#prix button, #lancement .seg button").forEach((b) => { b.textContent = usd(+b.dataset.p); });
  $$("[data-usd]").forEach((b) => { b.textContent = usd(+b.dataset.usd); });
  $("#a5v").textContent = usd(1180);
  $$(".nom").forEach((el, i) => { el.textContent = project(el, i); });
  $("#w-live").textContent = last ? `+${usd(last, 2)} ${t().now}` : t().ok;
  multiple(mult, true); paintDay(true); log(); axis(); plans(); unpoint(); dotsRest(); roll(); hug(); clock(); readTheme(); say(step); hear(); filmState(); filmFrame(); noteLabels(); tally(); focusSay(!$("#promethee").classList.contains("in")); recapSay(true);
}
/* Arrivée sur un lien direct comme /#film : la page bouge encore pendant qu'elle se met en place, on garde la section en haut tant que personne ne défile. */
const goal = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
if (goal) {
  const hold = new ResizeObserver(() => goal.scrollIntoView({ behavior: "instant" })), leave = () => hold.disconnect();
  hold.observe(document.body);
  for (const n of ["wheel", "touchstart", "pointerdown", "keydown", "hashchange"]) addEventListener(n, leave, { once: true, passive: true });
  addEventListener("load", () => document.fonts.ready.then(() => setTimeout(leave, 2500)));
}
/* Une page par langue, pour les liens et les moteurs de recherche. Ici, le changement se fait sur place et l'adresse suit. */
const TITLE = { fr: "Maxxed · Ton abonnement IA, tu en tires combien\u00a0?", en: "Maxxed · How much do you get out of your AI plan?" };
const online = $("link[rel=canonical]")?.href.startsWith(`${location.origin}/`);
$$("[data-lang-set]").forEach((b) => b.addEventListener("click", async () => {
  const next = b.dataset.langSet, path = next === "en" ? "/en" : "/";
  if (next === lang) return;
  if (online) document.cookie = `maxxed-lang=${next}; path=/; max-age=31536000; samesite=lax`;
  if (next === "fr" && !FR.q) {
    try { readFR(new DOMParser().parseFromString(await (await fetch("/")).text(), "text/html")); } catch { /* hors ligne */ }
    if (!FR.q) { location.href = path; return; }
  }
  play("lang", next === "en");
  speak(next);
  document.title = TITLE[next];
  if (online) history.replaceState(null, "", path + location.hash);
}));

/* ---------------------------------------------------------------- Départ */
speak(lang, true);
document.fonts?.ready.then(() => { hug(); say(step); });
let batch = 0, timer = 0;
const enter = new IntersectionObserver((list) => list.forEach((e) => {
  if (!e.isIntersecting) return;
  enter.unobserve(e.target);
  e.target.style.setProperty("--k", batch++); e.target.classList.add("in");
  clearTimeout(timer); timer = setTimeout(() => { batch = 0; }, 120);
}), { rootMargin: "0px 0px -6% 0px" });
$$("[data-enter]").forEach((el) => enter.observe(el));
once($("#demo"), () => preview(26), 0.15);
}
