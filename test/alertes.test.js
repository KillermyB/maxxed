// Alertes de quota : une fois par seuil et par semaine, jamais sur un relevé périmé, et une prévision qui se tait quand elle ne sait pas.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alerts, note, paced, told } from '../src/alertes.js';
import { dire } from '../src/traduire.js';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const START = new Date(2026, 11, 7, 9).getTime(), RESET = new Date(2026, 11, 14, 9).getTime(); // du lundi au lundi
const read = (at, used, more) => ({ provider: 'anthropic', minutes: 10080, used, resetsAt: RESET, at, ...more });
const flat = (s) => s.replace(/\u00a0/g, ' ');
/** Une app ouverte : chaque relevé est noté, ce qui doit être dit est dit puis confirmé. Rend les alertes, avec leur heure. */
function live(rows, state = {}) {
  const said = [];
  for (const l of rows) {
    state = note(state, [l], l.at);
    for (const a of alerts(state, [l], l.at)) { said.push({ at: l.at, ...a, raw: a.title, title: flat(a.title) }); state = told(state, a.id); }
  }
  return { said, state, titles: said.map((a) => a.title) };
}
/** Des relevés toutes les demi-heures, de from à to, où used suit une fonction du temps passé en jours. */
const every = (from, to, used, more) => Array.from({ length: Math.floor((to - from) / (30 * MIN)) + 1 }, (_, i) => from + i * 30 * MIN).map((at) => read(at, used((at - START) / DAY), more));

test('80 % puis 95 %, une fois chacun', () => {
  const { said, titles, state } = live([[5, 60], [5.1, 79.9], [5.2, 81], [5.3, 84], [5.4, 95], [5.5, 99], [5.6, 100]].map(([d, u]) => read(START + d * DAY, u)));
  assert.deepEqual(titles, ['Claude : 81 % de ta semaine', 'Claude : 95 % de ta semaine']);
  assert.equal(said[1].text, 'Remise à zéro lundi à 09:00.');
  assert.deepEqual(Object.values(state)[0].said.toSorted(), [80, 95]);
});
test('au-dessus de 95 % dès le premier relevé : une seule alerte, pas deux', () => {
  assert.deepEqual(live([97, 98].map((u, i) => read(START + (4 + i / 10) * DAY, u))).titles, ['Claude : 97 % de ta semaine']);
});
test('sans confirmation, l’alerte reste à dire ; confirmée, elle se tait', () => {
  const l = read(START + 4 * DAY, 82), state = note({}, [l], l.at), [a] = alerts(state, [l], l.at);
  assert.deepEqual(alerts(state, [l], l.at + 5 * MIN).map((x) => x.id), [a.id]);
  assert.deepEqual(alerts(told(state, a.id), [l], l.at), []);
  for (const odd of ['', 'x', '80/1/anthropic:', a.id.replace('anthropic', 'autre'), '80/1/__proto__', 'undefined']) assert.equal(told(state, odd), null, odd);
});
test('un relevé périmé ne prévient jamais', () => {
  const say = (l, now) => alerts(note({}, [l], now), [l], now).length, at = START + 4 * DAY;
  assert.deepEqual([say(read(at, 90), at + 59 * MIN), say(read(at, 90), at + 61 * MIN)], [1, 0]);
  assert.equal(say(read(RESET - 10 * MIN, 90), RESET + 1), 0); // la semaine a fini depuis
  assert.deepEqual([say(read(at, 90, { resetsAt: null }), at + 10 * MIN), say(read(at, 90, { resetsAt: null }), at + 20 * MIN)], [1, 0]);
  assert.equal(say(read(at + HOUR, 90), at), 0); // une horloge en avance
  assert.equal(say(read(at, 90, { minutes: 300 }), at), 0); // les cinq heures ne préviennent pas
});
test('une nouvelle semaine prévient à nouveau, même à quelques secondes de décalage', () => {
  const next = RESET + 7 * DAY;
  assert.deepEqual(live([read(START + 6 * DAY, 85), read(START + 6.1 * DAY, 86, { resetsAt: RESET - 900 }), read(RESET + 5 * DAY, 88, { resetsAt: next })]).titles, ['Claude : 85 % de ta semaine', 'Claude : 88 % de ta semaine']);
  // Remise à zéro avancée par le fournisseur.
  assert.equal(live([read(START + 3 * DAY, 85), read(START + 4 * DAY, 2, { resetsAt: START + 11 * DAY }), read(START + 6 * DAY, 81, { resetsAt: START + 11 * DAY })]).said.length, 2);
});
test('deux comptes lus tour à tour, ou une remise à zéro qui glisse : pas d’alerte en boucle', () => {
  const at = (i) => START + 3 * DAY + i * 30 * MIN;
  assert.equal(live(Array.from({ length: 20 }, (_, i) => (i % 2 ? read(at(i), 10, { resetsAt: RESET + 2 * DAY }) : read(at(i), 85)))).said.length, 1);
  assert.equal(live(Array.from({ length: 40 }, (_, i) => read(at(i), 85, { resetsAt: at(i) + 7 * DAY }))).said.length, 1);
  assert.equal(live(Array.from({ length: 20 }, (_, i) => read(at(i), 85, { resetsAt: i % 2 ? null : RESET }))).said.length, 1);
});
test('chaque quota a les siens, avec son nom', () => {
  const at = START + 4 * DAY, list = [read(at, 82), read(at, 96, { model: 'Opus' }), read(at, 81, { provider: 'openai' }), read(at, 99, { provider: 'google', model: 'Claude et GPT', label: 'Antigravity, Claude et GPT' })], state = note({}, list, at);
  assert.deepEqual(alerts(state, list, at).map((a) => flat(a.title)), ['Claude : 82 % de ta semaine', 'Claude Opus : 96 % de ta semaine', 'ChatGPT : 81 % de ta semaine', 'Antigravity, Claude et GPT : 99 % de ta semaine']);
});

test('à court avant la remise à zéro : dit une fois, à la moitié du quota, avec le jour', () => {
  const { said } = live(every(START, START + 3.5 * DAY, (d) => Math.round(d * 25)));
  assert.deepEqual(said.map((a) => a.title), ['Claude : à court avant la remise à zéro', 'Claude : 80 % de ta semaine']);
  assert.equal(said[0].at, START + 2 * DAY);
  assert.match(said[0].text, /^À ce rythme, ton quota sera plein vendredi vers (09|10|11):00\. Remise à zéro lundi à 09:00\.$/);
  assert.match(said[1].text, /^À ce rythme, ton quota sera plein (demain|aujourd’hui) vers /);
});
test('prévision : un rythme tenable, un pic isolé ou un manque de dernière minute ne disent rien', () => {
  assert.deepEqual(live(every(START, START + 6 * DAY, (d) => Math.round(d * 13))).said, []);
  // Une grosse matinée au début, puis presque rien.
  assert.deepEqual(live(every(START + 2.5 * DAY, START + 6 * DAY, (d) => 55 + Math.round(d))).said, []);
  assert.deepEqual(live(every(START, START + 5 * DAY, (d) => d * 14.6)).said, []); // plein trois heures avant la fin
});
test('prévision : elle se tait quand les relevés sont trop rares', () => {
  const rare = [[0.1, 1], [1.6, 30], [2.4, 55], [2.5, 60]].map(([d, u]) => read(START + d * DAY, u));
  assert.deepEqual(live(rare).said, []);
  assert.equal(paced(live(rare).state, [rare.at(-1)])[0].full, undefined);
  assert.deepEqual(live(every(START + 2 * DAY, START + 2.9 * DAY, (d) => Math.round(d * 25))).said, []); // moins d'un jour de recul
  assert.deepEqual(live(every(START, START + 3 * DAY, (d) => Math.round(d * 25), { resetsAt: null })).said, []); // remise à zéro inconnue
});
test('la page reçoit la même prévision que l’alerte', () => {
  const rows = every(START, START + 2 * DAY, (d) => Math.round(d * 25)), { state } = live(rows), [l] = paced(state, [rows.at(-1)]);
  assert.equal(l.full, START + 4 * DAY);
  const calm = every(START + 2 * DAY, START + 4.5 * DAY, () => 60);
  assert.equal(paced(live(calm).state, [calm.at(-1)])[0].full, null);
  assert.deepEqual(paced({}, [rows[0]]), [rows[0]]);
});
test('l’historique reste court, et un relevé déjà vu ne change rien', () => {
  const { state } = live(every(START, RESET - HOUR, (d) => Math.round(d * 9) / 1)), [q] = Object.values(state);
  assert.ok(q.seen.length < 150, String(q.seen.length));
  assert.equal(note(state, [read(q.at, q.used)], q.at), state);
});

test('en anglais, avec les jours et les heures', () => {
  const { said } = live(every(START, START + 3.5 * DAY, (d) => Math.round(d * 25)));
  assert.equal(flat(dire(said[1].raw)), 'Claude: 80% of your week');
  assert.equal(flat(dire(said[0].raw)), 'Claude: running out before the reset');
  assert.match(flat(dire(said[0].text)), /^At this pace, your quota will be full Friday around \d+ AM\. Resets Monday at 9 AM\.$/);
  assert.equal(flat(dire('Remise à zéro demain à 14:30.')), 'Resets tomorrow at 2:30 PM.');
  assert.equal(dire('Remise à zéro inconnue.'), 'Reset time unknown.');
});
test('fuseaux à la demi-heure : l’heure annoncée est une heure pleine d’ici', () => {
  const was = process.env.TZ;
  try {
    for (const zone of ['Asia/Kolkata', 'Asia/Kathmandu', 'Australia/Lord_Howe']) {
      process.env.TZ = zone;
      const from = +new Date(2026, 11, 7, 9), reset = +new Date(2026, 11, 14, 9), rows = every(from, from + 3 * DAY, () => 0).map((l) => ({ ...l, resetsAt: reset, used: Math.round(((l.at - from) / DAY) * 25) }));
      assert.match(live(rows).said[0].text, /vers \d\d:00\. Remise à zéro lundi à 09:00\.$/, zone);
    }
  } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
});
