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
