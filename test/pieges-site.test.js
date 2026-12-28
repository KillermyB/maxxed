// Le formulaire du site, attaqué sur ce Mac : la vraie fonction, un faux service de mail. Aucun mail ne part.
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { chew, dice, NASTY, twist } from './hasard.js';

const TRIES = (Number(process.env.MAXXED_ESSAIS) || 40) * 25, SEED = process.env.MAXXED_GRAINE ?? 'maxxed', HOST = 'maxxed.test', OWNER = 'proprio@exemple.test', FROM = 'Maxxed <site@exemple.test>';
Object.assign(process.env, { RESEND_API_KEY: 'cle-inventee', FEEDBACK_FROM: FROM, FEEDBACK_TO: OWNER });
const real = { fetch: globalThis.fetch, now: Date.now, info: console.info, error: console.error };
let logs = [], sent = [], n = 0;
afterEach(() => { Object.assign(globalThis, { fetch: real.fetch }); Date.now = real.now; Object.assign(console, { info: real.info, error: real.error }); logs = []; sent = []; });
/** Une instance neuve de la fonction : ses freins sont en mémoire. */
async function form(reply = () => Response.json({ id: 'mail-1' })) {
  console.info = console.error = console.log = (s) => logs.push(String(s));
  globalThis.fetch = async (url, init) => { sent.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) }); return reply(); };
  const { POST } = await import(`../site/api/retour.mjs?essai=${++n}`);
  return (body, headers = {}) => POST(new Request(`https://${HOST}/api/retour`, { method: 'POST', body: typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body), headers: Object.entries({ host: HOST, 'content-type': 'application/json', origin: `https://${HOST}`, 'x-real-ip': '192.0.2.1', ...headers }).filter(([, v]) => v !== undefined) }));
}
const good = { kind: 'idee', message: 'Un message inventé, assez long.', email: 'lea@exemple.test', lang: 'fr', elapsed: 9000 };
const out = console.log;

test(`${TRIES} envois au hasard : jamais une panne, et le mail ne part que vers son propriétaire`, async () => {
  let clock = Date.parse('2026-12-01T00:00:00Z');
  const post = await form();
  Date.now = () => clock;
  for (let i = 0; i < TRIES; i++) {
    const d = dice(`${SEED}-site-${i}`), ip = `198.51.100.${i % 250}`;
    clock += 3600_000; // les freins ont leur propre test
    const app = d.int(2);
    let body = JSON.stringify(twist(app ? { ...good, app: { version: '1.20.0', system: 'macOS 26.2' } } : good, d)) ?? '';
    if (d.int(5) === 0) body = chew(Buffer.from(body), d);
    const res = await post(body, { 'x-real-ip': ip, ...(app && { origin: undefined }) }), what = `${SEED} ${i} : ${String(body).slice(0, 300)}`;
    assert.ok([200, 400, 403, 413].includes(res.status), `${res.status} ${what}`);
    assert.deepEqual(Object.keys(await res.json()).filter((k) => !['ok', 'code'].includes(k)), [], what);
  }
  console.log = out;
  assert.ok(sent.length > TRIES / 10, String(sent.length));
  for (const { url, body: m } of sent) {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.deepEqual([m.to, m.from, Object.keys(m).filter((k) => !['from', 'to', 'reply_to', 'subject', 'html', 'text'].includes(k))], [[OWNER], FROM, []]);
    assert.ok(!/[\r\n]/.test(m.subject) && m.subject.length < 200, m.subject);
    assert.ok(m.reply_to === undefined || (/^[^\s,;<>"@]+@[^\s,;<>"@]+$/.test(m.reply_to)), m.reply_to);
    assert.ok(!/<script|<img src=x|onerror=alert\(1\)>/.test(m.html), m.html.slice(0, 300));
  }
  assert.ok(!logs.some((l) => /inventé|exemple\.test|cle-inventee/.test(l)), 'le journal ne garde ni message, ni adresse, ni clé');
});

test('le texte reçu reste du texte dans le mail', async () => {
  const post = await form();
  for (const [i, message] of ['<script>alert(1)</script> bonjour', '"><img src=x onerror=alert(1)> bonjour', '</td></table><h1>Faux message de Vercel</h1>', '<a href="https://pirate.example">clique</a> ici', '&#60;script&#62;alert(1)&#60;/script&#62;', ...NASTY.filter((x) => typeof x === 'string').map((x) => `Bonjour à toi ${x}`)].entries()) {
    await post({ ...good, message }, { 'x-real-ip': `203.0.113.${i}` });
    if (i % 20 === 19) { const t = Date.now(); Date.now = () => t + 86_400_001; }
  }
  console.log = out;
  assert.ok(sent.length > 20);
  for (const { body: { html } } of sent) assert.ok(!/<script|<h1|<img src=x|href="https:\/\/pirate/.test(html), html.slice(0, 200));
});

test('une adresse e-mail ne peut ni ajouter un destinataire, ni un en-tête, ni remplir la réponse', async () => {
  const post = await form();
  for (const email of ['a@b.fr,c@d.fr', 'a@b.fr\r\nBcc: c@d.fr', 'a@b.fr\nBcc: c@d.fr', '"x" <a@b.fr>', 'a b@c.fr', '<a@b.fr>', 'a@b.fr;c@d.fr', 'a@b', '@b.fr', 'a@@b.fr', `${'a'.repeat(300)}@b.fr`]) assert.equal((await post({ ...good, email })).status, 400, email);
  for (const [i, email] of ['a?bcc=c%40d.fr&x@b.fr', 'a?body=clique&subject=x@b.fr', "a'onclick='x@b.fr"].entries()) assert.equal((await post({ ...good, email }, { 'x-real-ip': `203.0.113.${i}` })).status, 200, email);
  console.log = out;
  // Le bouton « Répondre » n'a qu'un destinataire, et pour seul réglage l'objet que nous avons écrit
  for (const { body: { html, reply_to: to } } of sent) for (const [, raw] of html.matchAll(/href="(mailto:[^"]*)"/g)) {
    const url = new URL(raw.replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)));
    assert.equal(decodeURIComponent(url.pathname), to);
    assert.deepEqual([...url.searchParams.keys()].filter((k) => k !== 'subject'), []);
  }
});

test('un envoi en masse est arrêté, par personne, par moment et par jour', async () => {
  const post = await form(), start = Date.parse('2026-12-01T00:00:00Z');
  let clock = start;
  Date.now = () => clock;
  const codes = async (count, headers, body = good) => { const all = []; for (let i = 0; i < count; i++) all.push((await post(body, headers(i))).status); return all; };
  assert.deepEqual(await codes(5, () => ({ 'x-real-ip': '192.0.2.7' })), [200, 200, 200, 429, 429]);
  // Beaucoup d'adresses différentes : 30 par dix minutes, 90 par jour
  assert.equal((await codes(200, (i) => ({ 'x-real-ip': `192.0.2.7-${i}` }))).filter((s) => s === 200).length, 27);
  for (let k = 0; k < 30; k++) { clock += 11 * 60_000; await codes(40, (i) => ({ 'x-real-ip': `k${k}-${i}` })); }
  assert.equal(sent.length, 90);
  // Une rafale venue du site ne ferme pas l'app, et l'inverse non plus
  assert.equal((await post(good, { 'x-real-ip': '192.0.2.98' })).status, 429);
  assert.equal((await post({ ...good, app: { version: '1.20.0', system: 'macOS' } }, { origin: undefined, 'x-real-ip': '192.0.2.99' })).status, 200);
  clock = start + 86_400_000 + 12 * 36e5;
  assert.equal((await post(good, { 'x-real-ip': '192.0.2.50' })).status, 200);
  console.log = out;
});

test('un autre site ne peut pas se servir du formulaire', async () => {
  const post = await form();
  for (const origin of ['https://pirate.example', 'null', `https://${HOST}.pirate.example`, `https://pirate.example/${HOST}`, `https://${HOST}:444`, 'x', '', 'file://']) assert.equal((await post(good, { origin })).status, 403, origin);
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', '']) assert.equal((await post(good, { 'content-type': type })).status, 415, type);
  assert.equal((await post({ ...good, site: 'https://robot.example' })).status, 200);
  assert.equal((await post({ ...good, elapsed: 100 })).status, 200);
  assert.equal((await post({ ...good, message: 'x'.repeat(30_000) })).status, 413);
  console.log = out;
  assert.equal(sent.length, 0);
});

test('un service de mail en panne ne fait rien fuir', async () => {
  for (const reply of [() => { throw new Error('cle-inventee'); }, () => new Response('cle-inventee', { status: 500 }), () => Response.json({ name: 'cle-inventee <x>', message: 'cle-inventee' }, { status: 422 }), () => Response.json(null), () => Response.json({ id: 5 })]) {
    const post = await form(reply), res = await post(good), text = await res.text();
    assert.equal(res.status, 502);
    assert.ok(!text.includes('cle-inventee') && !logs.join('').includes('cle-inventee'), text + logs.join(''));
  }
  console.log = out;
});
