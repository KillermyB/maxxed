/* Le mail reçu quand quelqu'un écrit depuis le site ou depuis l'app : son texte en grand, et chaque mot devenu une barre, comme sur la page.
   Tout est en tableaux et en styles sur place, pour Gmail, Apple Mail et Outlook. Le tiret bas du nom de fichier évite que Vercel en fasse une page. */
const SITE = "https://maxxed-app.vercel.app", BARS = 32, TALL = 6;
export const KINDS = { idee: ["Idée", "#d0ff41", "#171714"], probleme: ["Problème", "#d97757", "#171714"], autre: ["Message", "#f2f0e9", "#171714"] };
const FONT = "font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;";
/* Dans un lien mailto, « ? » et « & » ajouteraient un destinataire ou un texte : seule l'arobase reste telle quelle. */
const link = (email) => email.split("@").map(encodeURIComponent).join("@").replace(/'/g, "%27");
const safe = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Les derniers mots, un par barre : plus le mot est long, plus la barre est haute. La dernière est lime. */
function bars(words) {
  const last = words.slice(-BARS).map((w) => Math.min(TALL, Math.max(1, Math.ceil([...w].length / 2))));
  const row = (r) => `<tr>${Array.from({ length: BARS }, (_, i) => `<td height="7" bgcolor="${last[i] >= r ? (i === last.length - 1 ? "#d0ff41" : "#f2f0e9") : "#2b2b2b"}" style="height:7px;border-radius:2px;font-size:0;line-height:0">&nbsp;</td>`).join("")}</tr>`;
  return `<table role="presentation" aria-hidden="true" width="100%" cellpadding="0" cellspacing="3" border="0" style="table-layout:fixed;border-collapse:separate;border-spacing:3px">${Array.from({ length: TALL }, (_, i) => row(TALL - i)).join("")}</table>`;
}

/** app : { version, system } quand le message vient de l'app, sinon null. */
export function mail({ kind, text, email, lang, app = null }) {
  const [name, color, ink] = KINDS[kind], words = text.split(/\s+/).filter(Boolean), title = words.join(" ");
  const short = title.length > 70 ? `${title.slice(0, 69).trimEnd()}…` : title;
  const size = text.length < 140 ? "28px;line-height:34px;letter-spacing:-.8px" : text.length < 420 ? "21px;line-height:29px;letter-spacing:-.4px" : "17px;line-height:26px;letter-spacing:-.1px";
  const count = `${words.length} mot${words.length > 1 ? "s" : ""}`, facts = app ? [["App", `Maxxed ${app.version}`], ...(app.system ? [["Système", app.system]] : []), ["Langue", lang === "en" ? "Anglais" : "Français"]] : [];
  const from = app ? `Envoyé depuis l’app, ${count}.` : `Écrit depuis la page ${lang === "en" ? "anglaise" : "française"} de Maxxed, ${count}.`;
  const sheet = facts.length ? `<tr><td colspan="2" style="padding-bottom:18px"><table role="presentation" cellpadding="0" cellspacing="0" border="0">${facts.map(([k, v]) => `<tr><td class="doux" style="${FONT}padding:2px 22px 2px 0;font-size:16px;line-height:23px;color:#6e6d66">${k}</td><td class="lien" style="${FONT}padding:2px 0;font-size:16px;line-height:23px;font-weight:600;color:#171714;word-break:break-word">${safe(v)}</td></tr>`).join("")}</table></td></tr>` : "";
  const answer = email
    ? `<td class="qui" style="${FONT}font-size:16px;line-height:23px;color:#171714;word-break:break-word"><span class="doux" style="color:#6e6d66">Une réponse est attendue à</span><br><a href="mailto:${link(email)}" class="lien" style="color:#171714;font-weight:600;text-decoration:none">${safe(email)}</a></td>
          <td class="bouton" align="right" width="130"><a href="mailto:${link(email)}?subject=${encodeURIComponent(lang === "en" ? "Re: your message about Maxxed" : "Re: ton message sur Maxxed")}" style="${FONT}display:inline-block;padding:12px 22px;border-radius:99px;background:#d0ff41;color:#171714;font-size:15px;line-height:20px;font-weight:600;text-decoration:none">Répondre</a></td>`
    : `<td class="qui" style="${FONT}font-size:16px;line-height:23px;color:#171714"><span class="doux" style="color:#6e6d66">Aucune adresse laissée, donc pas de réponse possible.</span></td>`;
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${safe(short)}</title>
<style>:root{color-scheme:light dark}@media(prefers-color-scheme:dark){.fond{background:#0a0a0a!important}.bas{background:#1c1c1c!important}.lien{color:#f2f0e9!important}.doux{color:#9b9b99!important}}@media(max-width:480px){.marge{padding:24px 20px!important}.cote{padding:12px 10px!important}.qui,.bouton{display:block!important;width:auto!important;text-align:left!important}.bouton{padding-top:16px!important}}</style></head>
<body class="fond" style="margin:0;padding:0;background:#f2f0e9">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${safe(title.slice(0, 140))}</div>
<table role="presentation" class="fond" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f2f0e9"><tr><td class="cote" align="center" style="padding:36px 16px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">
    <tr><td class="marge" bgcolor="#141414" style="padding:32px;border-radius:20px;background:#141414">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td><a href="${SITE}" style="${FONT}color:#f2f0e9;font-size:26px;font-weight:800;text-decoration:none"><img src="${SITE}/assets/mail-maxxed.png" width="138" alt="maxxed" style="display:block;border:0;width:138px;height:auto"></a></td>
        <td align="right" valign="bottom"><span style="${FONT}display:inline-block;padding:5px 13px;border-radius:99px;background:${color};color:${ink};font-size:14px;line-height:20px;font-weight:600">${name}</span></td>
      </tr></table>
      <div style="${FONT}padding:38px 0 34px;color:#f2f0e9;font-weight:500;font-size:${size};word-break:break-word">${safe(text).replace(/\n/g, "<br>")}</div>
      <div style="margin:0 -3px">${bars(words)}</div>
    </td></tr>
    <tr><td height="10" style="font-size:0;line-height:0">&nbsp;</td></tr>
    <tr><td class="marge bas" style="padding:22px 32px;border-radius:20px;background:#ffffff"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${sheet}<tr>${answer}</tr></table></td></tr>
    <tr><td class="doux" align="center" style="${FONT}padding:20px 12px 0;color:#6e6d66;font-size:14px;line-height:21px">${from}</td></tr>
  </table>
</td></tr></table></body></html>`;
  return { subject: `Maxxed${app ? ` ${app.version}` : ""} · ${name} : ${short}`, html, text: `${text}\n\n--\n${email ? `Réponds à ce mail pour écrire à ${email}.` : "Aucune adresse laissée, donc pas de réponse possible."}\n${from}${facts.map(([k, v]) => `\n${k} : ${v}`).join("")}` };
}
