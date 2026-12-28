// Le formulaire de retours, sans rien envoyer : node --test site/test/retour.test.mjs
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

let calls = [], reply, POST, n = 0;
globalThis.fetch = async (url, init) => { calls.push({ url, ...init, body: JSON.parse(init.body) }); return reply(); };
console.info = console.error = () => {};
const ok = () => Response.json({ id: "49a3999c-0ce1-4ea6" });
const send = (body, { ip = "1.1.1.1", ...headers } = {}) => POST(new Request("https://exemple.test/api/retour", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { host: "exemple.test", origin: "https://exemple.test", "content-type": "application/json", "x-real-ip": ip, ...headers } }));
const idea = { kind: "idee", message: "J’aimerais un export en CSV.", email: "camille@exemple.test", lang: "fr", site: "", elapsed: 9000 };
beforeEach(async () => { calls = []; reply = ok; Object.assign(process.env, { RESEND_API_KEY: "re_test", FEEDBACK_FROM: "Maxxed <site@exemple.test>", FEEDBACK_TO: "equipe@exemple.test" }); ({ POST } = await import(`../api/retour.mjs?${n++}`)); });

test("une idée part par Resend, avec l'adresse de réponse", async () => {
  assert.equal((await send(idea)).status, 200);
  const [{ url, headers, body }] = calls;
  assert.equal(url, "https://api.resend.com/emails"); assert.equal(headers.Authorization, "Bearer re_test");
  assert.deepEqual([body.from, body.to, body.reply_to, body.subject], ["Maxxed <site@exemple.test>", ["equipe@exemple.test"], "camille@exemple.test", "Maxxed · Idée : J’aimerais un export en CSV."]);
});
test("sans adresse, pas de champ de réponse", async () => { await send({ ...idea, email: "" }); assert.equal("reply_to" in calls[0].body, false); });
test("le texte est échappé et le sujet tient sur une ligne", async () => {
  await send({ ...idea, message: "<img src=x onerror=1>\r\nBcc: a@b.ch\n" + "a".repeat(90) });
  assert.ok(!calls[0].body.html.includes("<img src=x")); assert.ok(!/[\r\n]/.test(calls[0].body.subject)); assert.ok(calls[0].body.subject.length < 100);
});
test("les robots reçoivent un oui et rien ne part", async () => {
  for (const x of [{ site: "http://spam" }, { elapsed: 300 }]) assert.equal((await send({ ...idea, ...x })).status, 200);
  assert.equal(calls.length, 0);
});
test("les demandes mal formées sont refusées", async () => {
  for (const [body, headers, code] of [[idea, { origin: "https://ailleurs.test" }, 403], [idea, { origin: "null" }, 403], [idea, { "content-type": "text/plain" }, 415], ["{", {}, 400], ["[]", {}, 400], ["null", {}, 400], [{ ...idea, message: "court" }, {}, 400], [{ ...idea, message: 12 }, {}, 400], [{ ...idea, email: "a@b.ch\nBcc: c@d.ch" }, {}, 400], [{ ...idea, email: "a@b.ch, c@d.ch" }, {}, 400], [{ ...idea, message: "é".repeat(20000) }, {}, 413]]) assert.equal((await send(body, headers)).status, code);
  assert.equal(calls.length, 0);
});
test("trois messages par personne en dix minutes, les autres passent", async () => {
  const codes = []; for (let i = 0; i < 4; i++) codes.push((await send(idea)).status);
  assert.deepEqual(codes, [200, 200, 200, 429]); assert.equal((await send(idea, { ip: "2.2.2.2" })).status, 200);
});
test("un réglage absent ou une panne de Resend se voient", async () => {
  for (const f of [() => Response.json({ name: "invalid_api_key" }, { status: 401 }), () => { throw new TypeError("coupé"); }, () => Response.json({})]) { reply = f; assert.equal((await send(idea, { ip: String(Math.random()) })).status, 502); }
  delete process.env.RESEND_API_KEY; assert.deepEqual([(await send(idea)).status, (await (await send(idea)).json()).code], [503, "reglage"]);
});
test("renvoyer le même message garde la même clé", async () => { await send(idea); await send(idea); assert.equal(calls[0].headers["Idempotency-Key"], calls[1].headers["Idempotency-Key"]); });

const bug = { kind: "probleme", message: "Le graphique reste vide après la mise à jour.", email: "", lang: "fr", app: { version: "1.17.0", system: "macOS 26.2" } };
const fromApp = (body, { ip = "9.9.9.9", ...headers } = {}) => POST(new Request("https://exemple.test/api/retour", { method: "POST", body: JSON.stringify(body), headers: { host: "exemple.test", "content-type": "application/json", "user-agent": "Maxxed", "x-real-ip": ip, ...headers } }));
test("l'app envoie sans origine, et le mail dit d'où il vient", async () => {
  assert.equal((await fromApp(bug)).status, 200);
  const { body } = calls[0];
  assert.equal(body.subject, "Maxxed 1.17.0 · Problème : Le graphique reste vide après la mise à jour.");
  for (const x of ["Maxxed 1.17.0", "macOS 26.2", "Envoyé depuis l’app"]) { assert.ok(body.html.includes(x), x); assert.ok(body.text.includes(x), x); }
});
test("l'app sans système passe aussi, et le site ne se dit pas app", async () => {
  assert.equal((await fromApp({ ...bug, app: { version: "1.17.0" } })).status, 200); assert.ok(!calls[0].body.html.includes("Système"));
  assert.equal((await send({ ...idea, app: bug.app })).status, 200); assert.ok(calls[1].body.html.includes("Écrit depuis la page"));
});
test("le système annoncé est échappé, court et sur une ligne", async () => {
  await fromApp({ ...bug, app: { version: "1.17.0", system: "<b>x</b>\n" + "y".repeat(200) } });
  assert.ok(!calls[0].body.html.includes("<b>x")); assert.ok(!calls[0].body.html.includes("y".repeat(61)));
});
test("sans origine, il faut la version de l'app ; une autre page reste refusée", async () => {
  for (const [body, headers] of [[bug, { origin: "https://ailleurs.test" }], [bug, { origin: "null" }], [bug, { origin: "" }], [idea, {}], ...["", "x", "1.17.0 <b>", 1, {}].map((version) => [{ ...bug, app: { version } }, {}]), [{ ...bug, app: null }, {}], [{ ...bug, app: "1.17.0" }, {}]]) assert.equal((await fromApp(body, headers)).status, 403);
  assert.equal(calls.length, 0);
});
test("un essai de l'app vérifie tout sans envoyer", async () => {
  for (let i = 0; i < 5; i++) assert.deepEqual(await (await fromApp({ ...bug, essai: true })).json(), { ok: true, essai: true });
  assert.equal((await fromApp({ ...bug, message: "court", essai: true })).status, 400); assert.equal(calls.length, 0);
});
test("un essai depuis le site n'envoie rien non plus, et une autre page reste refusée", async () => {
  for (let i = 0; i < 5; i++) assert.deepEqual(await (await send({ ...idea, essai: true })).json(), { ok: true, essai: true });
  assert.equal((await send({ ...idea, message: "court", essai: true })).status, 400); assert.equal((await send({ ...idea, essai: true }, { origin: "https://ailleurs.test" })).status, 403); assert.equal(calls.length, 0);
  assert.equal((await send({ ...idea, essai: "true" })).status, 200); assert.equal(calls.length, 1);
});
test("l'app a les mêmes freins, à part de ceux du site, et un total par jour", async (t) => {
  const codes = []; for (let i = 0; i < 4; i++) codes.push((await fromApp(bug)).status);
  assert.deepEqual(codes, [200, 200, 200, 429]);
  let clock = Date.now(), n = 0; t.mock.method(Date, "now", () => clock);
  const flood = async () => { for (let i = 0; i < 40; i++) await fromApp(bug, { ip: `8.8.${n++}.1` }); };
  await flood(); assert.equal(calls.length, 30); assert.equal((await send(idea, { ip: "6.6.6.6" })).status, 200);
  for (let k = 0; k < 5; k++) { clock += 11 * 60_000; await flood(); }
  assert.equal(calls.length, 91); clock += 24 * 3600_000; assert.equal((await fromApp(bug, { ip: "5.5.5.5" })).status, 200);
});
