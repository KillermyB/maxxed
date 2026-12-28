// Écrit en.html à partir de index.html et du dictionnaire EN de app.js. À relancer après chaque changement de texte : node site/build-en.mjs
import { readFileSync, writeFileSync } from "node:fs";

const file = (name) => new URL(name, import.meta.url);
const app = readFileSync(file("app.js"), "utf8");
const EN = Function(`return {${app.split("const EN = {")[1].split("\n};")[0]}}`)();
let page = readFileSync(file("index.html"), "utf8");

const missing = [], french = {};
page = page.replace(/(<(\w+)[^>]*\sdata-t="(\w+)"[^>]*>)(.*?)(<\/\2>)/g, (all, open, tag, key, text, close) => {
  if (!(key in EN)) { missing.push(key); return all; }
  if ((french[key] ??= text) !== text) throw new Error(`Deux textes pour la clé ${key} : « ${french[key]} » et « ${text} »`);
  return open + EN[key] + close;
});
if (missing.length) throw new Error(`Sans traduction : ${missing.join(", ")}`);

const swap = (from, to) => {
  if (!page.includes(from)) throw new Error(`Introuvable dans index.html : ${from}`);
  page = page.replaceAll(from, to);
};
const meta = {
  title: ["Maxxed · Ton abonnement IA, tu en tires combien\u00a0?", "Maxxed · How much do you get out of your AI plan?"],
  og: ['og:title" content="Ton abonnement IA, tu en tires combien\u00a0?', 'og:title" content="How much do you get out of your AI plan?'],
};
Object.values(meta).forEach(([from, to]) => swap(from, to));
page = page
  .replace(/(<meta name="description" content=")[^"]*/, "$1Free app for Mac and Windows that prices your Claude Code and Codex usage at API rates and tells you how many times over your AI plans have paid for themselves.")
  .replace(/(<meta property="og:description" content=")[^"]*/, "$1Maxxed reads your Claude Code and Codex usage on your Mac or PC and tells you how many times over your plans have paid for themselves. Free.")
  .replace(/("description": ")[^"]*/, "$1Free app for Mac and Windows that prices your Claude Code and Codex usage at API rates and compares it with what you pay for your plans.");
swap('<html lang="fr">', '<html lang="en">');
swap('<link rel="canonical" href="https://maxxed-app.vercel.app/">', '<link rel="canonical" href="https://maxxed-app.vercel.app/en">');
swap('og:url" content="https://maxxed-app.vercel.app/"', 'og:url" content="https://maxxed-app.vercel.app/en"');
swap("assets/og.png", "assets/og-en.png");
swap('"name": "Maxxed en 30 secondes"', '"name": "Maxxed in 30 seconds"');
swap("De la ligne à copier jusqu’à l’image à partager : l’app Mac et Windows qui chiffre ton usage de Claude Code et de Codex au tarif API.", "From the line you copy to the image you share: the Mac and Windows app that prices your Claude Code and Codex usage at API rates.");
swap('og:locale" content="fr_CH"', 'og:locale" content="en_US"');
swap('og:locale:alternate" content="en_US"', 'og:locale:alternate" content="fr_CH"');
swap('data-lang-set="fr" aria-pressed="true"', 'data-lang-set="fr" aria-pressed="false"');
swap('data-lang-set="en" aria-pressed="false"', 'data-lang-set="en" aria-pressed="true"');
for (const [from, to] of [["Ton ordinateur", "Your computer"], ["Activer le son", "Turn sound on"], ["Changer de thème", "Change theme"], ["Jour de focus", "Focus day"], ["Période", "Period"], ["Faire danser l’icône", "Make the icon dance"], ["Thème des dessins", "Design theme"], ["Lire les dessins", "Play the designs"], ["Dessins", "Designs"], ["Sommaire", "Contents"], ["Comment ça marche", "How it works"], ["Prix de l’abonnement", "Plan price"], ["Type de message", "Type of message"], ["Lire la vidéo", "Play the video"], ["Position dans la vidéo", "Position in the video"], ["Plein écran", "Full screen"]])
  swap(`aria-label="${from}"`, `aria-label="${to}"`);
for (const [from, to] of [["Par semaine · ChatGPT en bas, Claude au-dessus", "By week · ChatGPT below, Claude on top"], ["Activité par jour", "Activity by day"], ["À jour", "Up to date"], ["0,0000\u00a0$", "$0.0000"]])
  swap(`>${from}<`, `>${to}<`);
swap('placeholder="J’aimerais que Maxxed…"', 'placeholder="I’d like Maxxed to…"');
swap("data-roll=\"cta\">Installer<", "data-roll=\"cta\">Install<");
writeFileSync(file("en.html"), page);
