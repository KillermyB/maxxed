/* Reçoit une idée ou un problème, depuis le site ou depuis l'app, et l'envoie par mail avec Resend. Rien n'est gardé ici.
   Variables à régler dans Vercel : RESEND_API_KEY, FEEDBACK_FROM (expéditeur, sur un domaine vérifié dans Resend), FEEDBACK_TO (destinataire). */
import { createHmac, randomUUID } from "node:crypto";
import { KINDS, mail } from "./_mail.mjs";

const MAX_BYTES = 20_000, MAX_TEXT = 3000, MIN_TEXT = 10, WINDOW = 10 * 60_000, DAY = 24 * 3600_000, PER_PERSON = 3, PER_WINDOW = 30, PER_DAY = 90;
/* Une seule adresse, sans nom ni retour à la ligne : elle part dans l'en-tête de réponse du mail. */
const EMAIL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

/* Ce que l'app dit d'elle, dans le corps : « app » : { version, system }. */
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[a-z0-9.]{1,20})?$/i;

const answer = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const tidy = (v, max) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max) : "");

/* Freins en mémoire : ils valent pour une instance, ce qui suffit à arrêter une rafale. */
const seen = new Map();
/* Le site et l'app ont chacun leur total : une rafale d'un côté ne ferme pas l'autre. */
const bursts = { site: [], app: [] };
function tooMany(who, from, now) {
  const burst = bursts[from] = bursts[from].filter((t) => now - t < DAY);
  for (const [k, times] of seen) { const fresh = times.filter((t) => now - t < WINDOW); if (fresh.length) seen.set(k, fresh); else seen.delete(k); }
  const mine = seen.get(who) ?? [];
  if (mine.length >= PER_PERSON || burst.length >= PER_DAY || burst.filter((t) => now - t < WINDOW).length >= PER_WINDOW) return true;
  seen.set(who, [...mine, now]); burst.push(now);
  return false;
}

export async function POST(request) {
  /* Un navigateur dit toujours d'où il écrit : seul le site lui-même est accepté. L'app envoie depuis son serveur local, sans origine, et dit sa version.
     N'importe quel programme peut l'imiter : « app » ne sert qu'à écrire le mail, ce sont les freins qui protègent. */
  const origin = request.headers.get("origin"), host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  let same = false;
  try { same = new URL(origin).host === host; } catch { /* sans origine */ }
  if (!same && origin !== null) return answer(403, { ok: false, code: "origine" });
  if (!request.headers.get("content-type")?.startsWith("application/json")) return answer(415, { ok: false, code: "format" });

  let input;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw) > MAX_BYTES) return answer(413, { ok: false, code: "long" });
    input = JSON.parse(raw);
  } catch { return answer(400, { ok: false, code: "format" }); }
  if (!input || typeof input !== "object" || Array.isArray(input)) return answer(400, { ok: false, code: "format" });
  const version = tidy(input.app?.version, 40), app = !same && VERSION.test(version);
  if (!same && !app) return answer(403, { ok: false, code: "origine" });

  /* Un robot remplit le champ caché ou répond en moins de deux secondes : on lui dit oui, sans rien envoyer. */
  if (tidy(input.site, 200) || (Number.isFinite(input.elapsed) && input.elapsed < 2000)) return answer(200, { ok: true });

  const kind = typeof input.kind === "string" && Object.hasOwn(KINDS, input.kind) ? input.kind : "autre", text = tidy(input.message, MAX_TEXT), email = tidy(input.email, 254).toLowerCase(), lang = input.lang === "en" ? "en" : "fr";
  if (text.length < MIN_TEXT) return answer(400, { ok: false, code: "court" });
  if (email && !EMAIL.test(email)) return answer(400, { ok: false, code: "email" });

  const about = app ? { version, system: tidy(input.app.system, 60).replace(/\s+/g, " ") } : null;

  /* Dans les journaux : l'événement et le code d'erreur, jamais le message ni l'adresse. */
  const id = randomUUID(), log = (level, event, more = {}) => console[level](JSON.stringify({ service: "retour", event, id, ...more }));
  const key = process.env.RESEND_API_KEY?.trim(), from = process.env.FEEDBACK_FROM?.trim(), to = process.env.FEEDBACK_TO?.trim();
  if (!key || !from || !to) { log("error", "reglage_manquant", { cle: !!key, expediteur: !!from, destinataire: !!to }); return answer(503, { ok: false, code: "reglage" }); }
  /* Un essai va jusqu'ici, sans mail ni compte dans les freins. */
  if (app && input.essai === true) return answer(200, { ok: true, essai: true });
  if (tooMany(request.headers.get("x-real-ip") ?? "inconnu", app ? "app" : "site", Date.now())) return answer(429, { ok: false, code: "trop" });

  const body = JSON.stringify({ from, to: [to], ...(email && { reply_to: email }), ...mail({ kind, text, email, lang, app: about }) });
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
  if (status !== 200 || typeof result?.id !== "string") { log("error", "resend_refus", { status, code: typeof result?.name === "string" && /^[a-z_]{1,60}$/.test(result.name) ? result.name : "inconnu" }); return answer(502, { ok: false, code: "envoi" }); }
  log("info", "envoye", { mail: result.id, genre: kind, depuis: app ? "app" : "site" });
  return answer(200, { ok: true });
}
