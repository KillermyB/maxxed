/* Reçoit une idée ou un problème depuis le site et l'envoie par mail avec Resend. Rien n'est gardé ici.
   Variables à régler dans Vercel : RESEND_API_KEY, FEEDBACK_FROM (expéditeur, sur un domaine vérifié dans Resend), FEEDBACK_TO (destinataire). */
import { createHmac, randomUUID } from "node:crypto";

const KINDS = { idee: "Idée", probleme: "Problème", autre: "Message" };
const MAX_BYTES = 20_000, MAX_TEXT = 3000, MIN_TEXT = 10, WINDOW = 10 * 60_000, PER_PERSON = 3, PER_WINDOW = 30;
/* Une seule adresse, sans nom ni retour à la ligne : elle part dans l'en-tête de réponse du mail. */
const EMAIL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

const answer = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const escape = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const tidy = (v, max) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max) : "");

/* Freins en mémoire : ils valent pour une instance, ce qui suffit à arrêter une rafale. */
const seen = new Map();
let burst = [];
function tooMany(who, now) {
  burst = burst.filter((t) => now - t < WINDOW);
  for (const [k, times] of seen) { const fresh = times.filter((t) => now - t < WINDOW); if (fresh.length) seen.set(k, fresh); else seen.delete(k); }
  const mine = seen.get(who) ?? [];
  if (mine.length >= PER_PERSON || burst.length >= PER_WINDOW) return true;
  seen.set(who, [...mine, now]); burst.push(now);
  return false;
}

export async function POST(request) {
  /* Le formulaire n'est accepté que depuis le site lui-même. */
  const origin = request.headers.get("origin"), host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  let same = false;
  try { same = new URL(origin).host === host; } catch { /* sans origine */ }
  if (!same) return answer(403, { ok: false, code: "origine" });
  if (!request.headers.get("content-type")?.startsWith("application/json")) return answer(415, { ok: false, code: "format" });

  let input;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw) > MAX_BYTES) return answer(413, { ok: false, code: "long" });
    input = JSON.parse(raw);
  } catch { return answer(400, { ok: false, code: "format" }); }
  if (!input || typeof input !== "object" || Array.isArray(input)) return answer(400, { ok: false, code: "format" });

  /* Un robot remplit le champ caché ou répond en moins de deux secondes : on lui dit oui, sans rien envoyer. */
  if (tidy(input.site, 200) || (Number.isFinite(input.elapsed) && input.elapsed < 2000)) return answer(200, { ok: true });

  const kind = Object.hasOwn(KINDS, input.kind) ? input.kind : "autre", text = tidy(input.message, MAX_TEXT), email = tidy(input.email, 254).toLowerCase(), lang = input.lang === "en" ? "en" : "fr";
  if (text.length < MIN_TEXT) return answer(400, { ok: false, code: "court" });
  if (email && !EMAIL.test(email)) return answer(400, { ok: false, code: "email" });

  /* Dans les journaux : l'événement et le code d'erreur, jamais le message ni l'adresse. */
  const id = randomUUID(), log = (level, event, more = {}) => console[level](JSON.stringify({ service: "retour", event, id, ...more }));
  const key = process.env.RESEND_API_KEY?.trim(), from = process.env.FEEDBACK_FROM?.trim(), to = process.env.FEEDBACK_TO?.trim();
  if (!key || !from || !to) { log("error", "reglage_manquant", { cle: !!key, expediteur: !!from, destinataire: !!to }); return answer(503, { ok: false, code: "reglage" }); }
  if (tooMany(request.headers.get("x-real-ip") ?? "inconnu", Date.now())) return answer(429, { ok: false, code: "trop" });

  const title = text.replace(/\s+/g, " "), short = title.length > 70 ? `${title.slice(0, 69).trimEnd()}…` : title;
  const foot = `${email ? `Réponds à ce mail pour écrire à ${email}.` : "Pas d’adresse laissée : impossible de répondre."} Envoyé depuis la page ${lang === "en" ? "anglaise" : "française"} de Maxxed.`;
  const body = JSON.stringify({
    from, to: [to], subject: `Maxxed · ${KINDS[kind]} : ${short}`, ...(email && { reply_to: email }),
    text: `${text}\n\n--\n${foot}`,
    html: `<div style="max-width:600px;font:16px/1.6 -apple-system,Segoe UI,Arial,sans-serif;color:#171714"><p style="margin:0 0 20px"><span style="padding:4px 10px;border-radius:99px;background:#d0ff41;font-size:13px;font-weight:600">${KINDS[kind]}</span></p><p style="margin:0;white-space:pre-wrap">${escape(text)}</p><p style="margin:28px 0 0;padding-top:14px;border-top:1px solid #e8e8e6;font-size:13px;color:#6e6d66">${escape(foot)}</p></div>`,
  });
  let status = 0, result = null;
  try {
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      /* Le même message renvoyé après une coupure n'arrive qu'une fois. */
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "User-Agent": "Maxxed-Site/1.0", "Idempotency-Key": `retour-${createHmac("sha256", key).update(body).digest("hex")}` },
      body, signal: AbortSignal.timeout(8000),
    });
    status = sent.status; result = await sent.json().catch(() => null);
  } catch (error) { log("error", "resend_injoignable", { raison: error?.name === "TimeoutError" ? "delai" : "reseau" }); return answer(502, { ok: false, code: "envoi" }); }
  if (status !== 200 || typeof result?.id !== "string") { log("error", "resend_refus", { status, code: /^[a-z_]{1,60}$/.test(result?.name) ? result.name : "inconnu" }); return answer(502, { ok: false, code: "envoi" }); }
  log("info", "envoye", { mail: result.id, genre: kind });
  return answer(200, { ok: true });
}
