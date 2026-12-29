// Écrit nouveautes.html (français) et whats-new.html (anglais) à partir de versions.mjs, avec l'en-tête et la signature de index.html. À relancer après chaque version : node site/build-nouveautes.mjs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { versions } from "./versions.mjs";

const file = (name) => new URL(name, import.meta.url);
const home = readFileSync(file("index.html"), "utf8");
const take = (from, to, start = 0) => {
  const a = home.indexOf(from, start), b = home.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`Introuvable dans index.html : ${from}`);
  return home.slice(a, b + to.length);
};
const moon = take('<svg class="moon"', "</svg>"), sun = take('<svg class="sun"', "</svg>");
const word = take("<svg", "</svg>", home.indexOf('<h1 class="logo">')).replaceAll(/ id="[^"]*"/g, "");
const myrak = take('<a class="myrak"', "</a>");
const early = take("<script>\n(function(){var h=document.documentElement", "</script>");

const SITE = "https://maxxed.ch", REPO = "https://github.com/KillermyB/maxxed";
const PATH = { fr: "/nouveautes", en: "/whats-new" };
const T = {
  fr: {
    title: "Nouveautés de Maxxed", desc: "Chaque version de Maxxed, l’app gratuite qui chiffre ton usage de l’IA au tarif API, et ce qu’elle change pour toi.", locale: "fr_CH", other: "en_US", og: "og.png",
    h1: "Nouveautés", home: "Retour à l’accueil", theme: "Changer de thème", list: "Versions", full: "Tout le détail sur GitHub", ex: "Chiffres d’exemple",
    before: "avant", after: "après", compare: "Glisser entre l’ancienne et la nouvelle version", shot: "Capture de Maxxed", ai: "IA lues", fresh: "nouvelles", update: "Mettre à jour", ready: "À jour", scheme: "Schéma",
    fin: "Déjà installée&nbsp;?", finp: "Une nouvelle version s’annonce dans l’app, et s’installe en un clic.", cta: "Installer Maxxed", ctaHref: "/#installer",
    g1: "Maxxed est un projet indépendant. Il n’est ni affilié à Anthropic, à OpenAI, à Promethee ou aux autres éditeurs cités, ni approuvé par eux. Les noms et les marques appartiennent à leurs propriétaires.",
    g2: "Les montants sont des estimations au tarif API public, pas des factures. Les chiffres de cette page sont des exemples.", g3: " · Gratuit, licence MIT",
    designs: { rang: "Rang", ville: "Ville", carte: "Carte", romans: "Romans", duel: "Duel", cadran: "Cadran", modeles: "Modèles", multiple: "Multiple", ticket: "Ticket", resume: "Résumé", jours: "Jours", egaliseur: "Égaliseur", focus: "Focus", arcades: "Arcades", balance: "Balance", constellation: "Constellation", aqueduc: "Aqueduc", sablier: "Sablier" },
  },
  en: {
    title: "What’s new in Maxxed", desc: "Every version of Maxxed, the free app that prices your AI usage at API rates, and what each one changes for you.", locale: "en_US", other: "fr_CH", og: "og-en.png",
    h1: "What’s new", home: "Back to the home page", theme: "Change theme", list: "Versions", full: "Full notes on GitHub", ex: "Sample figures",
    before: "before", after: "after", compare: "Drag between the old and the new version", shot: "Screenshot of Maxxed", ai: "AI tools", fresh: "new", update: "Update", ready: "Up to date", scheme: "Diagram",
    fin: "Already installed?", finp: "A new version shows up in the app, and installs in one click.", cta: "Install Maxxed", ctaHref: "/en#installer",
    g1: "Maxxed is an independent project. It isn’t affiliated with or endorsed by Anthropic, OpenAI, Promethee or the other companies mentioned. Names and trademarks belong to their owners.",
    g2: "Amounts are estimates at public API rates, not bills. The figures on this page are examples.", g3: " · Free, MIT license",
    designs: { rang: "Rank", ville: "City", carte: "Card", romans: "Novels", duel: "Duel", cadran: "Clock", modeles: "Models", multiple: "Multiple", ticket: "Receipt", resume: "Summary", jours: "Days", egaliseur: "Equalizer", focus: "Focus", arcades: "Arches", balance: "Scales", constellation: "Constellation", aqueduc: "Aqueduct", sablier: "Hourglass" },
  },
};

const need = (path) => { if (!existsSync(file(path))) throw new Error(`Image absente : ${path}`); return path; };
const rich = (text) => text.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\[(.+?)\]\((https:.+?)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/« /g, "«\u00a0").replace(/ ([»:?!;])/g, "\u00a0$1");
/* La date se lit à l'heure de Genève. nouveautes.js la remet à l'heure de la personne. */
const day = (iso, lang) => new Intl.DateTimeFormat(lang === "fr" ? "fr-CH" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Zurich" }).format(new Date(iso));
const shot = (src, alt, cls = "") => `<img${cls && ` class="${cls}"`} src="${need(src)}" width="1660" height="1115" loading="lazy" decoding="async" alt="${alt}">`;

const VISUEL = {
  capture: ({ nom }, t, lang) => {
    const base = `assets/versions/${nom}${lang === "en" && existsSync(file(`assets/versions/${nom}-en-clair.webp`)) ? "-en" : ""}`;
    return `<div class="tile nv-image">${shot(`${base}-clair.webp`, `${t.shot} ${nom}`, "nv-clair")}${shot(`${base}-sombre.webp`, `${t.shot} ${nom}`, "nv-sombre")}</div>`;
  },
  compare: ({ nom, avant, apres }, t) => `<div class="tile nv-image nv-compare">${shot(`assets/versions/${nom}-apres.webp`, `${t.shot} ${apres}`)}${shot(`assets/versions/${nom}-avant.webp`, `${t.shot} ${avant}`, "nv-dessus")}<span class="nv-mot nv-mot-g">${avant}</span><span class="nv-mot nv-mot-d">${apres}</span><span class="nv-trait" aria-hidden="true"><i></i></span><input type="range" min="0" max="100" value="21" aria-label="${t.compare}"></div>`,
  dessins: ({ ids }, t, lang) => `<div class="tile nv-dessins">${ids.map((id) => {
    const base = `assets/partage-4${lang === "en" ? "-en" : ""}/${id}`;
    return `<video width="1280" height="720" muted loop playsinline preload="none" poster="${need(`${base}.webp`)}" data-debut="${need(`${base}-debut.webp`)}" aria-label="${t.designs[id]}"><source src="${need(`${base}.mp4`)}" type="video/mp4"></video>`;
  }).join("")}</div>`,
  ia: ({ avant, plus }, t) => `<div class="tile nv-ia" data-avant="${avant.length}" data-total="${avant.length + plus.length}"><div class="nv-ia-haut"><p><b>${avant.length + plus.length}</b> ${t.ai}</p><span class="nv-plus">+ ${plus.length} ${t.fresh}</span></div><ul>${avant.map((n) => `<li>${n}</li>`).join("")}${plus.map((n, i) => `<li class="neuve" style="--i:${i}">${n}</li>`).join("")}</ul></div>`,
  maj: ({ de, a }, t) => `<div class="tile nv-maj" data-de="${de}" data-a="${a}"><p class="nv-roule" aria-hidden="true">${a}</p><div class="nv-barre" aria-hidden="true">${"<i></i>".repeat(40)}</div><button class="xb" type="button" data-pret="${t.ready}">${t.update}</button></div>`,
};
const EXEMPLE = new Set(["capture", "compare", "dessins"]);

const page = (lang) => {
  const t = T[lang], [first] = versions;
  const cards = versions.map((v) => {
    const { titre, points } = v[lang], kind = v.visuel?.genre, note = EXEMPLE.has(kind) ? t.ex : kind === "maj" ? t.scheme : "";
    return `  <section class="card nv-card" id="${v.v}" data-v="${v.v}" data-date="${v.date}" data-enter>
    <p class="nv-num">${v.v}</p>
    ${v.visuel ? VISUEL[kind](v.visuel, t, lang) : ""}
    <div class="nv-texte"><div><h2><span class="sr">${v.v}, </span>${titre}</h2><p class="nv-quand"><time datetime="${v.date}">${day(v.date, lang)}</time>${note && `<span>${note}</span>`}</p></div><div><ul>${points.map((p) => `<li>${rich(p)}</li>`).join("")}</ul><a href="${REPO}/releases/tag/v${v.v}" target="_blank" rel="noopener">${t.full}</a></div></div>
  </section>`;
  }).join("\n");
  const langs = (cls) => ["fr", "en"].map((l) => `<a href="${PATH[l]}" lang="${l}" hreflang="${l}" data-lang="${l}"${l === lang ? ' aria-current="page"' : ""}>${cls(l)}</a>`).join("");
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<!-- Écrit par build-nouveautes.mjs : modifier versions.mjs, pas ce fichier. -->
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t.title}</title>
<meta name="description" content="${t.desc}">
<meta property="og:title" content="${t.title}">
<meta property="og:site_name" content="Maxxed">
<meta property="og:description" content="${t.desc}">
<meta property="og:type" content="website">
<meta property="og:url" content="${SITE}${PATH[lang]}">
<meta property="og:image" content="${SITE}/assets/${t.og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Maxxed">
<meta property="og:locale" content="${t.locale}">
<meta property="og:locale:alternate" content="${t.other}">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${SITE}${PATH[lang]}">
<link rel="alternate" hreflang="fr" href="${SITE}${PATH.fr}">
<link rel="alternate" hreflang="en" href="${SITE}${PATH.en}">
<link rel="alternate" hreflang="x-default" href="${SITE}${PATH.en}">
<link rel="icon" href="favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="manifest" href="site.webmanifest">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0a0a0a" media="(prefers-color-scheme: dark)">
<link rel="preload" href="assets/geist.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="nouveautes.css">
${early}
</head>
<body class="nv">
<header class="nv-haut">
  <a class="nv-logo" href="${lang === "fr" ? "/" : "/en"}" aria-label="${t.home}">${word}</a>
  <div class="controls">
    <nav class="lang" aria-label="Langue / Language" style="--on:${lang === "fr" ? 0 : 1}"><span class="lang-thumb" aria-hidden="true"></span>${langs((l) => `<span class="long">${l === "fr" ? "Français" : "English"}</span><span class="court" aria-hidden="true">${l.toUpperCase()}</span>`)}</nav>
    <button class="theme" id="theme" type="button" aria-label="${t.theme}"><span class="theme-face" aria-hidden="true">${moon}${sun}</span></button>
  </div>
</header>

<div class="split">
<aside class="aside nv-aside">
  <h1>${t.h1}</h1>
  <div class="nv-geant" aria-hidden="true"><p class="nv-roule" id="geant">${first.v}</p><p class="nv-jour"><time id="jour" datetime="${first.date}">${day(first.date, lang)}</time></p></div>
  <nav class="nv-liste" aria-label="${t.list}">${versions.map((v, i) => `<a href="#${v.v}"${i ? "" : ' aria-current="true"'}><b>${v.v}</b><span>${v[lang].titre}</span></a>`).join("")}</nav>
</aside>
<main class="main">
${cards}
</main>
</div>

<section class="fin nv-fin">
  <div class="fin-haut" data-enter><p class="titre">${t.fin}</p><p class="nv-finp">${t.finp}</p><a class="xb" href="${t.ctaHref}">${t.cta}</a></div>
  <footer class="foot">
    <p>${t.g1}</p>
    <p>${t.g2}</p>
    <div class="signe">
      <p>© 2026 Maxxed<span class="licence">${t.g3}</span><a href="${REPO}" target="_blank" rel="noopener">GitHub</a></p>
      <div class="langues">${langs((l) => (l === "fr" ? "Français" : "English"))}</div>
      ${myrak}
    </div>
  </footer>
</section>
<script type="module" src="nouveautes.js"></script>
</body>
</html>
`;
};

writeFileSync(file("nouveautes.html"), page("fr"));
writeFileSync(file("whats-new.html"), page("en"));
console.log(`${versions.length} versions, la dernière : ${versions[0].v}`);
