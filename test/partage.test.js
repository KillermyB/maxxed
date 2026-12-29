import { test } from 'node:test';
import assert from 'node:assert/strict';

// Ce que les modules de la page demandent au navigateur, réduit au strict nécessaire.
const said = [];
const bad = (args) => args.some((v) => typeof v === 'number' && !Number.isFinite(v));
/** Un tracé : il ne retient rien, mais refuse un nombre impossible. */
class Tracé {}
for (const k of ['moveTo', 'lineTo', 'arc', 'closePath', 'roundRect', 'rect', 'quadraticCurveTo', 'bezierCurveTo']) Tracé.prototype[k] = (...args) => { if (bad(args)) assert.fail(`${k}(${args})`); };
function context() {
  const shade = () => ({ addColorStop(at, color) { assert.ok(at >= 0 && at <= 1 && !/NaN|undefined/.test(color), `${at} ${color}`); } });
  const special = { createLinearGradient: (...a) => (assert.ok(!bad(a), `dégradé ${a}`), shade()), createRadialGradient: (...a) => (assert.ok(!bad(a) && a[2] >= 0 && a[5] >= 0, `lueur ${a}`), shade()), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), measureText: (s) => ({ width: [...s].length * 9 }), fillText(s, x, y) { assert.ok(!bad([x, y]), `texte « ${s} » mal placé`); if (this.globalAlpha > 0) said.push(s); } };
  return new Proxy(special, { get: (t, k) => (k in t ? t[k] : (...args) => assert.ok(!bad(args), `${String(k)}(${args})`)), set: (t, k, v) => { assert.ok(!bad([v]), String(k)); t[k] = v; return true; } });
}
const element = (tag) => ({ tag, append() {}, remove() {}, setAttribute() {}, addEventListener() {}, style: { setProperty() {} }, getContext: context });
const store = new Map();
Object.assign(globalThis, {
  document: { createElement: element, createElementNS: (_, tag) => element(tag), getElementById: (id) => (id === 'fiche' ? element('dialog') : null), querySelectorAll: () => [], addEventListener() {}, body: element('body'), documentElement: element('html') },
  window: { theme: { dark: false } }, getComputedStyle: () => ({ color: 'rgb(1, 2, 3)' }), matchMedia: () => ({ matches: false, addEventListener() {} }), Path2D: Tracé,
  ResizeObserver: class { observe() {} }, IntersectionObserver: class { observe() {} unobserve() {} }, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
});
const { DESSINS, designs, filmTime, loopLength, loopTime, scene, START, THEMES } = await import('../public/js/partage/dessins.js');
const { slices } = await import('../public/js/partage/focus.js');
const { facts, fileName, rhythm, streak } = await import('../public/js/partage/faits.js');
const { phrases } = await import('../public/js/partage/phrases.js');
const { grid, place } = await import('../public/js/partage/jours.js');
const { pace: climb, reach, runs, tally, TAILLES, toile } = await import('../public/js/partage/toile.js');
const { boxes: places } = await import('../public/js/partage/rang.js');
const { BILANS, ofWeek, rank } = await import('../public/js/partage/semaine.js');
const { due, lastWeek } = await import('../public/js/semaine.js');
const { pace } = await import('../public/js/partage/bilan.js');
const { peak } = await import('../public/js/partage/cadran.js');
const { duel } = await import('../public/js/partage/duel.js');
const { perBook, shelve, ROMAN } = await import('../public/js/partage/romans.js');
const { zones } = await import('../public/js/partage/habillage.js');
const { png } = await import('../public/js/partage/png.js');
const { atelier, bande, bandeDouce, loudness, note, RATE, spaced } = await import('../public/js/partage/son.js');
const { bare, sizeOf } = await import('../public/js/partage/fabrique.js');
const { amorce, mp4, undate } = await import('../public/js/partage/mp4.js');
const { gif, lzw, palette } = await import('../public/js/partage/gif.js');
const { setOn } = await import('../public/js/anon.js');
const { state } = await import('../public/js/state.js');

const SECRETS = ['Coffre-Zebulon', 'client-mirabelle'];
const day = (n) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10);
/** Un résumé inventé, de la même forme que GET /api/overview. */
function usage({ days = 30, k = 1, paid = [20, 100], only = false } = {}) {
  const daily = Array.from({ length: days }, (_, i) => { const a = i % 4 === 3 ? 0 : k * (1.37 + (i % 7)), b = only || i % 3 ? 0 : k * 0.83; return { date: day(i), cost: a + b, tokens: (a + b) * 1e6, bySource: { ...(a && { 'claude-code': { cost: a, tokens: a * 1e6 } }), ...(b && { codex: { cost: b, tokens: b * 1e6 } }) } }; });
  const total = (key) => daily.reduce((n, d) => n + (d.bySource[key]?.cost ?? 0), 0), claude = total('claude-code'), codex = total('codex'), cost = claude + codex;
  const sub = (provider, monthlyUsd, apiCost) => ({ provider, monthlyUsd, periodUsd: monthlyUsd && (monthlyUsd * days) / 30, apiCost, ratio: monthlyUsd ? apiCost / ((monthlyUsd * days) / 30) : null });
  const main = {
    range: { from: day(0), to: day(days - 1), days }, totals: { cost, tokens: cost * 1e6, calls: 420 }, daily, heatmap: [[1, 9, cost * 0.5], [2, 9, cost * 0.1], [3, 14, cost * 0.3], [4, 23, cost * 0.1]], cloud: { included: false, cost: 0 },
    bySource: [{ key: 'claude-code', label: 'Claude Code', cost: claude, tokens: claude * 1e6 }, ...(codex ? [{ key: 'codex', label: 'Codex', cost: codex, tokens: codex * 1e6 }] : [])],
    byModel: [{ label: 'Claude Opus 5.5', cost: claude, provider: 'anthropic' }, { label: 'GPT-6 Astra', cost: codex, provider: 'openai' }], byProject: SECRETS.map((s) => ({ key: s, label: s, cost: cost / 2 })),
    subscriptions: [sub('openai', paid[0], codex), sub('anthropic', paid[1], claude)],
  };
  return { main, base: main };
}
/** Le bilan du lundi. weekly : du cloud daté à la semaine, étalé sur les sept jours ; timed : du cloud daté à l'heure, le mardi. */
function weekly({ weekly = 0, timed = 0, ...o } = {}) {
  const { main } = usage({ days: 7, ...o });
  main.daily.forEach((d, i) => { const v = weekly / 7 + (i === 1 ? timed : 0); if (v) { d.bySource['claude-cloud'] = { cost: v, tokens: v * 1e6 }; d.cost += v; } });
  if (weekly + timed) { main.totals.cost += weekly + timed; main.totals.estimatedCost = weekly + timed; main.cloud = { included: true, cost: weekly + timed, weekly, timed, loose: 0 }; main.bySource.push({ key: 'claude-cloud', label: 'Claude cloud', cost: weekly + timed, tokens: (weekly + timed) * 1e6 }); }
  return { main, base: main, semaine: true };
}
/** Un record demandé depuis l'onglet Records : tout l'historique, et un palier choisi. */
const badge = (o, palier = {}) => ({ ...usage(o), palier });
const CASES = { records: badge({ days: 90, k: 9 }), 'premier palier': badge({ days: 9, k: 3 }, { famille: 'jour', niveau: 1 }), 'tous les paliers': badge({ days: 420, k: 90000 }), bilan: weekly(), 'bilan et cloud': weekly({ weekly: 900, k: 0.2 }), 'bilan énorme': weekly({ k: 90000, weekly: 5 }), 'bilan sans abonnement': weekly({ paid: [null, null] }), mois: usage(), jour: usage({ days: 1 }), semaine: usage({ days: 7 }), trimestre: usage({ days: 90 }), annee: usage({ days: 365 }), 'montants énormes': usage({ k: 90000 }), 'sous le prix payé': usage({ k: 0.2 }), 'sans abonnement': usage({ paid: [null, null] }), 'un seul fournisseur': usage({ only: true, paid: [null, 100] }), 'presque rien': usage({ days: 1, k: 0.0004 }) };
const spoken = (paint) => { said.length = 0; paint(); return said.join('').replace(/\s/g, ''); };
const every = (fn, data = CASES.mois) => { for (const d of designs(data)) for (const format in TAILLES) for (const light of [true, false]) fn(d, { format, light }, `${d.id}, ${format}, ${light ? 'clair' : 'sombre'}`); };

test('dessins : chaque cas limite se dessine, à tout instant, sans nombre impossible', () => {
  for (const [name, data] of Object.entries(CASES)) every((d, o, label) => {
    const s = scene(d, data, { ...o, name: 'Camille' });
    for (const t of [0, START, 0.5, 1, 1.7, 3, d.ready, d.length]) assert.doesNotThrow(() => s.paint(context(), t), `${name} : ${label} à ${t} s`);
  }, data);
});

test('vie privée : aucun vrai nom de projet, aucun montant masqué, prénom seulement si voulu', () => {
  for (const anonymous of [false, true]) {
    setOn(anonymous);
    for (const data of [CASES.mois, CASES.records, CASES.bilan, CASES['bilan et cloud']]) every((d, o, label) => {
      const shown = scene(d, data, { ...o, name: 'Camille' }), hidden = scene(d, data, { ...o, amounts: false, name: null });
      for (const t of [1, 2.5, d.length]) {
        const a = spoken(() => shown.paint(context(), t)), b = spoken(() => hidden.paint(context(), t));
        for (const s of SECRETS) for (const x of [a, b]) assert.ok(!x.toLowerCase().includes(s.toLowerCase()), `${label} montre un projet`);
        assert.ok(!/[$€]|CHF|£/.test(b), `${label} montre un montant : ${b}`);
        assert.ok(a.includes('Camille') && !b.includes('Camille'), label);
        assert.ok(a.includes('maxxed.ch'), label);
      }
    }, data);
    assert.ok(!SECRETS.some((s) => JSON.stringify(facts(CASES.mois).projects).includes(s)));
  }
  setOn(false);
});

test('dessins : le même instant donne la même image', () => {
  for (const data of [CASES.mois, CASES.records, CASES.bilan]) every((d, o, label) => { const s = scene(d, data, o); s.paint(context(), 1); /* ce qui ne bouge pas n'est écrit qu'une fois */ const a = spoken(() => s.paint(context(), 1)); s.paint(context(), 5); assert.equal(spoken(() => s.paint(context(), 1)), a, label); }, data);
});

test('durées : la vidéo tient entre 6 et 10 s avec une fin posée, et la boucle du GIF se referme', () => {
  for (const d of DESSINS) {
    assert.ok(d.length >= 6 && d.length <= 10 && d.length - d.ready >= 2, d.id);
    assert.deepEqual([0, 1, 60].map((i) => filmTime(d, i / 60)), [START, START + 1 / 60, START + 1], 'la vidéo commence au début, pas sur l’image finie');
    const end = loopLength(d);
    assert.equal(loopTime(d, 0), START); assert.equal(loopTime(d, d.length - START + 0.5), d.length); assert.ok(loopTime(d, end - 0.01) - START < 0.011, `${d.id} : la boucle se referme sur sa première image`);
    for (let t = 0; t < end; t += 0.04) assert.ok(loopTime(d, t) >= START - 1e-9 && loopTime(d, t) <= d.length);
  }
});

test('le compteur : il part de zéro, ne redescend jamais, et finit sur le nombre exact', () => {
  assert.deepEqual(runs('1\u202f473\u00a0$').map((r) => [r.goal, r.dec]), [[1473, 0]]); assert.deepEqual(runs('4,11\u00a0$').map((r) => [r.goal, r.dec]), [[411, 2]]);
  assert.deepEqual(runs('24 sur 30').map((r) => r.goal), [24], 'le total ne se compte pas'); assert.deepEqual(runs('115h 25m').map((r) => r.goal), [115, 25]);
  for (const over of [0.8, 2, 2.7]) for (let p = 0; p <= 1.0001; p += 0.02) { assert.ok(Math.abs(climb(reach(p, over), over) - Math.min(1, p)) < 1e-6); assert.ok(climb(p * over, over) <= climb(p * over + 0.02, over)); }
  const rise = tally([3, 0, 5], (i) => 0.4 + i); assert.deepEqual([rise(0.4), rise(1.2), rise(3)], [0, 0.375, 1]);
  // La première image d'un film ne donne jamais le nombre final.
  for (const d of designs(CASES.mois)) for (const format in TAILLES) { const s = scene(d, CASES.mois, { format }), hero = d.id === 'multiple' ? s.F.story?.hero : s.F.hero, first = spoken(() => s.paint(context(), START)); if (hero && d.id !== 'ticket') assert.ok(!first.includes(hero.replace(/\s/g, '')), `${d.id} ${format} : il commence par la fin`); }
});

test('le compteur : à 10, 100 et 1 000, le premier chiffre ne se lit jamais avant son tour', () => {
  const s = toile({ format: 'large', light: false, ink: {} }); let marks = [];
  const g = new Proxy(context(), { get: (t, k) => (k === 'fillText' ? (c, x, y) => { if (/\d/.test(c)) marks.push({ c, x, y, a: t.globalAlpha }); } : t[k]), set: (t, k, v) => { t[k] = v; return true; } });
  s.use(g, 1);
  const stars = tally(Array(14).fill(1), (i) => 0.4 + i * 0.17, 0.12);
  for (const [text, over, rise] of [['×\u00a011', 2], ['104', 1.9], ['1\u202f559\u00a0$', 1.9], ['1\u202f000\u00a0$', 2.4], ['19\u202f155', 2.2], ['1\u202f234\u202f567', 1.6], ['14', 2, stars], ['2', 1.9]]) {
    const goal = runs(text)[0].goal, value = (t) => goal * (rise ?? ((q) => climb(q - 0.15, over)))(t);
    for (let t = 0.32; t < 3.4; t += 1 / 120) {
      marks = []; s.count(text, 100, 200, t, { size: 100, tight: 0, over, ...(rise && { rise }) });
      // Ce que l'œil lit : à chaque place, le chiffre le plus net.
      const v = value(t) + 1e-6, places = new Map(); for (const m of marks) { const at = [...places.keys()].find((x) => Math.abs(x - m.x) < 4) ?? m.x; if (!(places.get(at)?.a >= m.a)) places.set(at, m); }
      const seen = [...places].sort((a, b) => a[0] - b[0]).map(([, m]) => m.c).join(''), label = `« ${text} » à ${t.toFixed(3)} s : on lit ${seen}, il vaut ${v.toFixed(2)}`;
      assert.ok(seen.length <= String(Math.floor(v)).length, label); assert.ok(+seen <= v, label);
      if (value(t - 0.1) >= goal) assert.equal(+seen, goal, label);
    }
  }
});

const strokes = (s, t) => { const list = [], blank = context(); s.paint(new Proxy(blank, { get: (g, k) => (['measureText', 'getTransform'].includes(k) || k.startsWith?.('create') ? g[k] : (...args) => { list.push([String(k), ...args.map((v) => (typeof v === 'number' ? Math.round(v * 1e2) / 1e2 + 0 : ''))].join(' ')); }), set: () => true }), t); return list.join('|'); };
test('chaque film a un second mouvement une fois tout posé, et finit sur une image calme', () => {
  for (const data of [CASES.mois, CASES.records, CASES.bilan]) for (const d of designs(data)) for (const format in TAILLES) {
    const s = scene(d, data, { format, name: 'Camille' }), end = strokes(s, d.length), seen = Array.from({ length: 30 }, (_, i) => strokes(s, d.ready + 0.4 + ((d.length - d.ready - 1.1) * i) / 29));
    assert.ok(seen.filter((x) => x !== end).length >= 8, `${d.id} ${format} : il se fige trop tôt`);
    // Le feu, les villes et la carte vivent jusqu'au bout ; les autres se posent.
    if (!d.palette && !['rang', 'ville', 'carte', 'ticket'].includes(d.id)) assert.equal(strokes(s, d.length - 0.5), end, `${d.id} ${format} : la fin bouge encore`);
  }
});
test('la vidéo large sort en 1080p', () => {
  assert.deepEqual(['large', 'carre', 'haut'].map((format) => sizeOf('video', { format })), [[1920, 1080], [1080, 1080], [1080, 1920]]);
  assert.deepEqual(sizeOf('image', { format: 'large' }), [2560, 1440]);
});

test('chaque dessin a son thème, et un thème tient sur une ligne : quatre vignettes, cinq pour Promethee', () => {
  const known = THEMES.map(([k]) => k);
  for (const d of DESSINS) assert.ok(known.includes(d.theme), d.id);
  for (const k of known) { const n = DESSINS.filter((d) => d.theme === k).length; assert.ok(n > 0 && n <= (k === 'promethee' ? 5 : 4), `${k} : ${n}`); }
});

test('nom du fichier : le dessin et la période, rien d’autre', () => {
  const name = (periode, data) => { state.periode = periode; const n = fileName('ticket', facts(data)); state.periode = '30j'; return n; };
  assert.equal(name('30j', CASES.mois), 'maxxed-ticket-30-jours');
  assert.equal(name('mois', CASES.mois), 'maxxed-ticket-2026-01');
  assert.equal(name('dates', CASES.semaine), 'maxxed-ticket-2026-01-01-au-2026-01-07');
  assert.equal(name('dates', CASES.jour), 'maxxed-ticket-2026-01-01');
  assert.equal(fileName('ticket', facts(CASES.jour), true), `${fileName('ticket', facts(CASES.jour))}-promethee`);
});

test('plus longue série', () => {
  const list = (s) => [...s].map((c) => ({ cost: +c }));
  assert.deepEqual(streak(list('1101110')), { from: 3, n: 3 });
  assert.deepEqual(streak(list('000')), { from: 0, n: 0 });
});

test('régularité : le cloud, daté à la semaine, ne fait jamais un jour actif', () => {
  const make = (marks, cloud) => [...marks].map((m, i) => ({ date: day(i), by: { ...(m === '1' && { codex: { cost: 2 + i } }), ...(cloud && { 'claude-cloud': { cost: 50 } }) }, cost: (m === '1' ? 2 + i : 0) + (cloud ? 50 : 0) }));
  const alone = rhythm(make('1101110', false)), both = rhythm(make('1101110', true));
  assert.deepEqual([alone.unit, alone.active, alone.of, alone.streak, alone.apart, alone.best.from], ['jour', 5, 7, 3, false, 5]);
  assert.deepEqual([both.unit, both.active, both.of, both.streak, both.apart, both.best.cost], ['jour', 5, 7, 3, true, 7]);
  // Du 1er janvier 2026, un jeudi, sur 25 jours : le premier bout de semaine n'est connu que par le cloud, il ne compte pas.
  const only = rhythm(make('0'.repeat(25), true));
  assert.deepEqual([only.unit, only.active, only.of, only.best.to - only.best.from], ['semaine', 3, 3, 6]);
  assert.equal(rhythm(make('000', false)).best, null);
});

test('jours : la chaîne passe par toutes les places, et deux jours qui se suivent sont voisins', () => {
  for (const n of [1, 2, 3, 7, 24, 28, 30, 31, 92, 365, 1100]) for (const by of [1, 7]) {
    const { cols, rows } = grid(n, 676, 454, by), seen = new Set();
    for (let i = 0; i < n; i++) {
      const [c, r] = place(i, cols); assert.ok(c >= 0 && c < cols && r < rows); seen.add(`${c}/${r}`);
      if (i) { const [a, b] = place(i - 1, cols); assert.equal(Math.abs(a - c) + Math.abs(b - r), 1); }
    }
    assert.equal(seen.size, n);
  }
});

const join = (parts) => new Uint8Array(Buffer.concat(parts));
/** Toutes les boîtes d'un MP4 : { type: [{ at, size, body }] }. */
function boxes(bytes, from = 0, end = bytes.length, out = {}) {
  const v = new DataView(bytes.buffer, bytes.byteOffset);
  for (let at = from; at < end;) {
    const size = v.getUint32(at), type = String.fromCharCode(...bytes.subarray(at + 4, at + 8)); assert.ok(size >= 8 && at + size <= end, `boîte ${type}`);
    (out[type] ??= []).push({ at, size, body: new DataView(bytes.buffer, bytes.byteOffset + at + 8, size - 8) });
    if (['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'dinf'].includes(type)) boxes(bytes, at + 8, at + size, out);
    at += size;
  }
  return out;
}
const film = (order) => ({ width: 1280, height: 720, fps: 60, avcC: Uint8Array.of(1, 100, 0, 32), color: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: true }, samples: order.map((frame, i) => ({ frame, key: i === 0, data: new Uint8Array(5 + i).fill(i + 1) })) });

test('MP4 : index avant les images, tailles et positions justes, ni date ni auteur', () => {
  const m = film([0, 1, 2, 3]), bytes = join(mp4(m)), b = boxes(bytes);
  assert.ok(b.moov[0].at < b.mdat[0].at);
  assert.equal(b.stco[0].body.getUint32(8), b.mdat[0].at + 8);
  assert.deepEqual(m.samples.map((_, i) => b.stsz[0].body.getUint32(12 + 4 * i)), [5, 6, 7, 8]);
  assert.equal(b.mdat[0].size, 8 + 5 + 6 + 7 + 8);
  assert.equal(b.mdhd[0].body.getUint32(16) / b.mdhd[0].body.getUint32(12), 4 / 60);
  assert.deepEqual([b.tkhd[0].body.getUint32(76) >> 16, b.tkhd[0].body.getUint32(80) >> 16], [1280, 720]);
  for (const type of ['mvhd', 'tkhd', 'mdhd']) assert.deepEqual([b[type][0].body.getUint32(4), b[type][0].body.getUint32(8)], [0, 0], type);
  for (const type of ['udta', 'meta', 'uuid', 'ctts', 'elst', 'soun']) assert.equal(b[type], undefined, type);
  assert.ok(Buffer.from(bytes).includes(Buffer.from('avcC')) && Buffer.from(bytes).includes(Buffer.from([...'nclx'].map((c) => c.charCodeAt(0)).concat(0, 1, 0, 1, 0, 1, 0))), 'plage vidéo');
});

test('son : chaque carte a sa partition, juste dans tous les cas limites', () => {
  assert.deepEqual(DESSINS.filter((d) => !d.sons).map((d) => d.id), []);
  const concentrated = { ...CASES.mois, focus: { totals: { seconds: 9e4, cost: 40, tokens: 4e7, perHour: 1.6, estimated: 0 }, daily: CASES.mois.main.daily.map((_, i) => ({ seconds: i % 3 ? 3600 : 0 })) } };
  for (const [name, data] of Object.entries({ ...CASES, concentrated })) for (const d of designs(data)) for (const format in TAILLES) for (const amounts of [true, false]) {
    const label = `${name} : ${d.id}, ${format}`, k = atelier(d.length, START); d.sons(scene(d, data, { format, amounts }).F, k, format);
    assert.ok(k.tasks.length > 12 && k.tasks.length < 900, `${label} : ${k.tasks.length} bruits`);
    for (const x of k.tasks) assert.ok([x.from, x.size, x.gain, x.wet, x.a].every(Number.isFinite) && x.size > 0 && x.gain >= 0 && x.from < d.length * RATE, `${label} : ${JSON.stringify(x)}`);
    // Le film ne s'ouvre pas sur un silence, et tout le premier mouvement s'entend.
    assert.ok(k.tasks.some((x) => x.from < 0.15 * RATE) && k.tasks.some((x) => x.from > 1.4 * RATE), label);
  }
});

test('son : toutes les cartes au même volume, sans saturer, et une fin qui s’éteint', () => {
  const done = new Set();
  for (const data of [CASES.mois, CASES.records, CASES.bilan]) for (const d of designs(data)) {
    if (done.has(d.id)) continue; done.add(d.id);
    const heard = bande(d, scene(d, data, {}).F, START), force = loudness(heard); let peak = 0;
    for (const c of heard) { assert.equal(c.length, Math.ceil(d.length * RATE), d.id); for (const v of c) { if (!(Math.abs(v) <= 0.705)) assert.fail(`${d.id} : ${v}`); peak = Math.max(peak, Math.abs(v)); } assert.ok(Math.abs(c[0]) < 1e-6 && Math.abs(c.at(-1)) < 1e-6, d.id); }
    assert.ok(Math.abs(force + 20) < 0.6 && peak > 0.2, `${d.id} : ${force.toFixed(1)} LUFS, pointe ${peak.toFixed(2)}`);
  }
});

test('son : le même film rend le même son, d’un trait ou par petits morceaux', async () => {
  const d = DESSINS.find((x) => x.id === 'balance'), { F } = scene(d, CASES.mois, {}), a = bande(d, F, START);
  assert.deepEqual(await bandeDouce(d, F, START), a);
  assert.equal(await bandeDouce(d, F, START, 'large', () => false), null);
  assert.deepEqual([0, 5, -5].map((n) => Math.round(note(n))), [294, 587, 147]); assert.deepEqual(spaced([0.3, 0.1, 0.12, 0.2], 0.05), [[0.1, 1], [0.2, 3], [0.3, 0]]);
});

test('MP4 : le son a sa piste, ses paquets et la place de son amorce', () => {
  const m = film([0, 1, 2, 3]), packets = [3, 4, 5].map((n) => new Uint8Array(n).fill(n)), bytes = join(mp4({ ...m, sound: { rate: 48000, length: 3200, early: 2112, packets } })), b = boxes(bytes);
  assert.deepEqual([b.trak.length, b.hdlr.length, b.elst.length], [2, 2, 1]);
  assert.equal(b.elst[0].body.getInt32(12), 2112); assert.deepEqual([0, 1, 2].map((i) => b.stsz[1].body.getUint32(12 + 4 * i)), [3, 4, 5]);
  const at = b.stco[1].body.getUint32(8), images = b.stco[0].body.getUint32(8); assert.deepEqual([...bytes.subarray(at, at + 4)], [3, 3, 3, 4]); assert.equal(images, at + 12); assert.equal(bytes[images], 1);
  // L'encodeur de Windows n'ajoute rien devant : sauter 2112 échantillons y avançait le son de 44 ms.
  assert.deepEqual(['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/148.0', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'].map(amorce), [0, 2112]);
  assert.equal(boxes(join(mp4({ ...m, sound: { rate: 48000, length: 3000, early: 0, packets } }))).elst[0].body.getInt32(12), 0);
  for (const type of ['tkhd', 'mdhd']) for (const x of b[type]) assert.deepEqual([x.body.getUint32(4), x.body.getUint32(8)], [0, 0], type);
});

test('MP4 : des images rendues dans le désordre gardent leur heure', () => {
  const b = boxes(join(mp4(film([0, 3, 1, 2])))), v = b.ctts[0].body, shift = [];
  for (let i = 0; i < v.getUint32(4); i++) for (let n = v.getUint32(8 + 8 * i); n > 0; n--) shift.push(v.getUint32(12 + 8 * i) / 512);
  assert.deepEqual(shift.map((s, i) => s + i - b.elst[0].body.getUint32(12) / 512), [0, 3, 1, 2]);
});

test('MP4 enregistré : les dates sont effacées, le reste ne bouge pas', () => {
  const bytes = join(mp4(film([0, 1]))), dated = bytes.slice(), b = boxes(dated);
  for (const type of ['mvhd', 'tkhd', 'mdhd']) b[type][0].body.setUint32(4, 0xdeadbeef);
  assert.notDeepEqual(dated, bytes); assert.deepEqual(undate(dated), bytes);
});

test('PNG : seuls les pixels et leur espace de couleur restent', async () => {
  const chunk = (type, n) => { const b = Buffer.alloc(12 + n, 7); b.writeUInt32BE(n); b.write(type, 4, 'latin1'); return b; }, sign = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const out = Buffer.from(await bare(new Uint8Array(Buffer.concat([sign, chunk('IHDR', 13), chunk('eXIf', 30), chunk('sRGB', 1), chunk('tEXt', 9), chunk('IDAT', 40), chunk('IEND', 0)]))).arrayBuffer());
  assert.deepEqual(out, Buffer.concat([sign, chunk('IHDR', 13), chunk('sRGB', 1), chunk('IDAT', 40), chunk('IEND', 0)]));
});

test('PNG à palette : les aplats sont exacts, une photo est refusée', async () => {
  const { inflateSync, crc32 } = await import('node:zlib'), W = 300, H = 80, flat = [[217, 119, 87], [16, 163, 127], [19, 19, 17]], px = picture(W, H, (x, y) => flat[(x >> 5) + (y >> 4) & 1 ? 2 : x > 150 ? 1 : 0]);
  const out = Buffer.concat(await png(px, W, H)), parts = {};
  for (let at = 8; at < out.length;) { const n = out.readUInt32BE(at), type = out.toString('latin1', at + 4, at + 8); assert.equal(out.readUInt32BE(at + 8 + n), crc32(out.subarray(at + 4, at + 8 + n)), type); parts[type] = out.subarray(at + 8, at + 8 + n); at += 12 + n; }
  assert.deepEqual(Object.keys(parts), ['IHDR', 'sRGB', 'PLTE', 'IDAT', 'IEND']); assert.deepEqual([parts.IHDR.readUInt32BE(0), parts.IHDR.readUInt32BE(4), parts.IHDR[8], parts.IHDR[9]], [W, H, 8, 3]);
  const raw = inflateSync(parts.IDAT);
  for (let y = 0; y < H; y++) { assert.equal(raw[y * (W + 1)], 0); for (let x = 0; x < W; x++) { const c = raw[y * (W + 1) + 1 + x] * 3, i = (y * W + x) * 4; assert.deepEqual([...parts.PLTE.subarray(c, c + 3)], [px[i], px[i + 1], px[i + 2]]); } }
  let s = 7; const noise = picture(256, 128, () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return [s >> 8 & 255, s >> 16 & 255, s >> 20 & 255]; });
  assert.equal(await png(noise, 256, 128), null);
});

test('cadran, duel et romans : les chiffres annoncés sont ceux des données', () => {
  const F = facts(CASES.mois), p = peak(F.clock);
  assert.equal(p.best.hour, 9); assert.ok(Math.abs(p.share - 0.6) < 1e-9 && Math.abs(p.night - 0.1) < 1e-9);
  const d = duel(F, 40), all = d.rows.reduce((n, r) => n + r.a + r.b, 0);
  assert.equal(d.a.name, 'Claude'); assert.ok(d.part > 50 && Math.abs(all - F.total) < 1e-6); assert.equal(duel(F, 40).rows.length, 30);
  assert.deepEqual([...F.models[0]].slice(0, 1).concat(F.models.map((m) => m[2])), ['Claude Opus 5.5', 's-claude', 's-codex']);
  for (const n of [10, 91, 250, 18844, 5e6]) assert.ok(n / perBook(n) <= 90 && (n < 90 || n / perBook(n) >= 24), `${n}`);
  for (const [n, shelves] of [[1, 1], [7, 2], [38, 3], [90, 3]]) for (const b of shelve(n, shelves, 584)) assert.ok(b.shelf < shelves && b.x >= 0 && b.x + b.w <= 584 + 1e-6 && b.w > 0);
  const ids = (data) => designs(data).map((x) => x.id);
  assert.ok(!ids(CASES['un seul fournisseur']).includes('duel') && !ids(CASES['presque rien']).includes('romans') && ids(CASES.mois).includes('romans'));
  assert.ok(spoken(() => scene(DESSINS.find((x) => x.id === 'romans'), CASES.mois).paint(context(), 6)).includes(Math.round(F.rawTokens / ROMAN).toLocaleString('fr-FR').replace(/\s/g, '')));
});

test('une couche fixe se dessine sur son propre canvas', () => {
  // Sinon elle n'apparaît que sur la première image du film.
  every((d, o, label) => { const s = scene(d, CASES.mois, o); let n = 0; const count = () => { n = 0; const g = context(); return new Proxy(g, { get: (t, k) => (k === 'fill' ? () => { n++; } : t[k]), set: (t, k, v) => { t[k] = v; return true; } }); }; s.paint(count(), 5); const first = n; s.paint(count(), 5); assert.equal(n, first, label); });
});

function unlzw(data, min = 8) {
  const out = []; let size = min + 1, bits = 0, held = 0, table, before = null; const reset = () => { table = Array.from({ length: 258 }, (_, i) => (i < 256 ? [i] : [])); size = 9; before = null; }; reset();
  for (const byte of data) { held |= byte << bits; bits += 8;
    while (bits >= size) { const code = held & ((1 << size) - 1); held >>>= size; bits -= size;
      if (code === 256) { reset(); continue; } if (code === 257) return out;
      const run = code < table.length ? table[code] : [...before, before[0]]; assert.ok(run, 'code inconnu'); for (const v of run) out.push(v);
      if (before && table.length < 4096) { table.push([...before, run[0]]); if (table.length === 1 << size && size < 12) size++; } before = run; } }
  assert.fail('fin absente');
}
const blocks = (d, at) => { const out = []; while (d[at]) { out.push(...d.subarray(at + 1, at + 1 + d[at])); at += d[at] + 1; } return [out, at + 1]; };
/** Rejoue un GIF comme un navigateur : la liste des images composées et leur durée. */
function play(d) {
  const w = d[6] | d[7] << 8, h = d[8] | d[9] << 8, colors = d.subarray(13, 13 + 768), screen = new Uint8Array(w * h * 4), frames = []; let at = 781, delay = 0, clear = -1, loop = null;
  for (;;) {
    if (d[at] === 0x3b) return { w, h, frames, loop };
    if (d[at] === 0x21) { const [body, next] = blocks(d, at + 2); if (d[at + 1] === 0xf9) { delay = body[1] | body[2] << 8; clear = body[0] & 1 ? body[3] : -1; } else loop = body.at(-1) | body.at(-2) << 8; at = next; continue; }
    assert.equal(d[at], 0x2c); const [x, y, fw, fh] = [1, 3, 5, 7].map((o) => d[at + o] | d[at + o + 1] << 8), [body, next] = blocks(d, at + 11), px = unlzw(body, d[at + 10]);
    assert.equal(px.length, fw * fh);
    px.forEach((v, i) => { if (v !== clear) screen.set([colors[v * 3], colors[v * 3 + 1], colors[v * 3 + 2], 255], ((y + Math.floor(i / fw)) * w + x + (i % fw)) * 4); });
    frames.push({ px: screen.slice(), delay }); at = next;
  }
}
const picture = (w, h, at) => { const p = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) p.set([...at(i % w, Math.floor(i / w)), 255], i * 4); return p; };

test('GIF : chaque image revient à l’identique, la boucle est sans fin, les images fixes ne coûtent rien', () => {
  const W = 40, H = 30, flat = (n) => picture(W, H, (x, y) => (x >= n && x < n + 8 && y > 5 && y < 20 ? [217, 119, 87] : y > 25 ? [16, 163, 127] : [19, 19, 17]));
  const list = [flat(2), flat(2), flat(9), flat(20)], g = gif({ width: W, height: H, colors: palette(list) });
  for (const p of list) g.add(p.slice(), 4);
  const film = play(join(g.end()));
  assert.equal(film.loop, 0); assert.deepEqual(film.frames.map((f) => f.delay), [8, 4, 4]);
  [list[0], list[2], list[3]].forEach((p, i) => assert.deepEqual(film.frames[i].px, new Uint8Array(p)));
});

test('GIF : au-delà de 255 couleurs, les aplats restent exacts et les dégradés proches', () => {
  const W = 128, H = 96, p = picture(W, H, (x, y) => (y < 48 ? [208, 255, 65] : [x * 2, 255 - x * 2, (y * 5) & 255])), colors = palette([p]), g = gif({ width: W, height: H, colors }); g.add(p.slice(), 4);
  assert.ok(colors.length <= 255); const out = play(join(g.end())).frames[0].px; let off = 0;
  for (let i = 0; i < p.length; i++) { if (i < W * 48 * 4) assert.equal(out[i], p[i]); else off += Math.abs(out[i] - p[i]); }
  assert.ok(off / (W * 48 * 3) < 14, `écart moyen ${off / (W * 48 * 3)}`);
});

test('GIF : la compression tient quand la table de codes déborde', () => {
  let s = 7; const px = Uint8Array.from({ length: 60000 }, () => (s = (s * 1103515245 + 12345) & 0x7fffffff) >> 16 & 255), [body] = blocks(lzw(px), 0);
  assert.deepEqual(Uint8Array.from(unlzw(body)), px);
  assert.deepEqual(unlzw(blocks(lzw(Uint8Array.of(4)), 0)[0]), [4]);
});

test('la phrase à partager : des chiffres de la période, jamais un projet, aucun montant une fois masqués', () => {
  const month = usage(), focus = { totals: { seconds: 11400, cost: 142, tokens: 9e7, perHour: 44.8, dayCost: 180 } };
  state.periode = '30j';
  for (const design of DESSINS.map((x) => x.id)) for (const amounts of [true, false]) {
    const data = BILANS.includes(design) ? weekly({ k: 9 }) : design.startsWith('palier') ? CASES.records : month, days = data.main.range.days;
    const alone = phrases(facts(data, { amounts }), { design, days }), linked = phrases(facts(data, { amounts }), { design, focus, days });
    assert.ok(alone.length >= 8 && linked.length === alone.length + (amounts ? 6 : 2), design);
    assert.equal(new Set(linked).size, linked.length);
    assert.ok(linked.mine > 0, design);
    if (design === 'focus') assert.match(linked[0], /3\sh\s10 de focus/);
    for (const text of [...alone, ...linked]) {
      assert.ok(text.endsWith('\n\nCompté sur mon Mac avec Maxxed : https://maxxed.ch') && !/undefined|NaN|null|Infinity/.test(text), text);
      assert.ok(text.indexOf('\n') < 125, `trop longue : ${text}`);
      assert.ok(!SECRETS.some((s) => text.includes(s)), text);
      if (!amounts) assert.ok(!text.includes('$'), text);
    }
  }
  assert.match(phrases(facts(month), { design: 'ticket', days: 30 })[0], /^L’addition/);
});

test('le bilan : la semaine finie, du lundi au dimanche, une seule fois', () => {
  const at = (...d) => { const { from, to } = lastWeek(new Date(...d)); return `${from} ${to}`; };
  assert.equal(at(2026, 11, 28, 0, 1), '2026-12-21 2026-12-27'); // lundi, à peine commencé
  assert.equal(at(2026, 11, 27, 23, 59), '2026-12-14 2026-12-20'); // dimanche soir : celle-ci n'est pas finie
  assert.equal(at(2027, 0, 1), '2026-12-21 2026-12-27');
  assert.equal(at(2027, 0, 4), '2026-12-28 2027-01-03');
  const week = lastWeek(new Date(2026, 11, 28, 9)), monday = +new Date(2026, 11, 28), status = { scanning: false, lastScan: monday + 1 };
  assert.equal(week.end, monday);
  assert.ok(due(week, { seen: null, status }) && due(week, { seen: '2026-12-14', status }));
  assert.ok(!due(week, { seen: '2026-12-21', status }));
  // Des journaux lus avant minuit, ou en cours de lecture : le montant ne serait pas le bon.
  assert.ok(!due(week, { seen: null, status: { scanning: false, lastScan: monday - 1 } }) && !due(week, { seen: null, status: { ...status, scanning: true } }));
});

test('le bilan : le rang ne suit que le multiple, et les jours actifs sans abonnement', () => {
  const W = facts(weekly()).week, at = (ratio) => { const r = rank({ ratio, week: W }); return r.glyph + (r.plus ? '+' : ''); };
  assert.deepEqual([28, 10, 9.96, 9.94, 5, 4.9, 3, 2.9, 1.5, 1.44, 1, 0.996, 0.99, 0.01, 0.001].map(at), ['S+', 'S+', 'S+', 'S', 'S', 'A', 'A', 'B', 'B', 'C', 'C', 'C', 'D', 'D', 'D']);
  const free = rank(facts(CASES['bilan sans abonnement']));
  assert.deepEqual([free.days, free.glyph], [true, String(W.days.filter((d) => d.cost > 0).length)]);
  assert.ok(rank({ ratio: 28, week: W }).reach > rank({ ratio: 2, week: W }).reach);
  assert.equal(at(null).length, 1);
  assert.deepEqual((({ glyph, plus }) => [glyph, plus])(rank({ ratio: null, week: { days: W.days.map((d) => ({ ...d, cost: 0 })) } })), ['1', true]);
  for (let n = 1; n <= 7; n++) assert.equal(rank({ ratio: null, week: { days: W.days.map((d, i) => ({ ...d, cost: i < n ? 1 : 0 })) } }).glyph, String(n));
});

test('le bilan : il change chaque semaine, et pas le même pour tout le monde', () => {
  const mondays = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 9, 5 + 7 * i)).toISOString().slice(0, 10)), who = Array.from({ length: 300 }, (_, i) => 1.75e12 + i * 86461e3);
  for (const w of who.slice(0, 20)) { const seen = mondays.map((m) => ofWeek(m, w)); assert.ok(seen.every((x, i) => BILANS.includes(x) && x !== seen[i - 1])); assert.deepEqual(new Set(seen.slice(0, 3)), new Set(BILANS)); }
  for (const id of BILANS) { const n = who.filter((w) => ofWeek(mondays[0], w) === id).length; assert.ok(n > 60 && n < 140, `${id} : ${n}`); }
  assert.ok(BILANS.includes(ofWeek(mondays[0], undefined)));
  for (const d of DESSINS.filter((x) => BILANS.includes(x.id))) for (const format in TAILLES) for (const data of [weekly(), weekly({ weekly: 900 })]) {
    const zones = d.zones(format, facts(data)), [w, h] = TAILLES[format];
    assert.deepEqual(zones.map(([k]) => k).filter((k) => k !== 'rang'), data.main.cloud.weekly ? [0, 1, 2, 3, 4, 5, 6, 'cloud'] : [0, 1, 2, 3, 4, 5, 6], d.id);
    for (const [k, b] of zones) assert.ok(b.w > 0 && b.h > 0 && b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= h, `${d.id} ${format} ${k}`);
  }
});

test('le rang : la fin du film est exactement le début du calme, la boucle ne saute pas', () => {
  const rang = DESSINS.find((x) => x.id === 'rang');
  for (const format in TAILLES) {
    const s = scene(rang, weekly({ k: 9 }), { format, name: 'Camille' });
    const drawn = (t) => { const list = [], blank = context(); s.paint(new Proxy(blank, { get: (g, k) => (k === 'measureText' ? g[k] : (...args) => { list.push([String(k), ...args.map((v) => (typeof v === 'number' ? Math.round(v * 1e3) / 1e3 + 0 : ''))].join(' ')); }), set: () => true }), t); return list; };
    assert.deepEqual(drawn(rang.length), drawn(rang.ready), format);
    assert.notDeepEqual(drawn((rang.length + rang.ready) / 2), drawn(rang.ready), format);
  }
});

test('la ville : la hauteur d’une tour est la dépense du jour, et un jour vide n’en a pas', () => {
  const ville = DESSINS.find((d) => d.id === 'ville');
  for (const data of [weekly(), weekly({ weekly: 900 }), weekly({ k: 90000 })]) for (const format in TAILLES) {
    const F = facts(data), { days, best } = F.week, high = ville.zones(format, F).filter(([k]) => typeof k === 'number').map(([, b]) => b.h), top = high[days.indexOf(best)], none = Math.min(...high);
    assert.ok(days.some((d) => !d.cost) || none < top);
    // Le nom du jour est compris dans chaque boîte : l'écart entre deux tours suit l'écart entre leurs dépenses.
    const tall = days.map((d, i) => [d.cost / best.cost, high[i]]).filter(([part]) => part > 0.3), [a, z] = [tall[0], tall.at(-1)], scale = (z[1] - a[1]) / (z[0] - a[0] || 1);
    for (const [part, h] of tall) assert.ok(Math.abs(h - a[1] - scale * (part - a[0])) < 0.01, `${format} ${part}`);
    assert.equal(Math.max(...high), top);
  }
});

test('le bilan : son film part de zéro, ne saute jamais, se pose sur l’image finale, et se rejoue', () => {
  for (const d of DESSINS.filter((x) => BILANS.includes(x.id))) {
    let now = { at: 0, back: 0 }, n = 0;
    const play = () => { while (now.back > 0 || now.at < d.length) { const was = now; now = pace(d, was, 1 / 60); if (!was.back) assert.ok(now.at > was.at && now.at - was.at < 0.017); else assert.ok(now.back < was.back && now.at <= d.ready); assert.ok(n++ < 1500, d.id); } };
    play(); assert.equal(now.at, d.length); assert.ok(n / 60 < d.length + 1.2);
    now = { at: now.at, back: 1 }; n = 0; play(); assert.equal(now.at, d.length);
    for (const format in TAILLES) scene(d, weekly(), { format }).paint(context(), 0);
  }
});

test('le bilan : son meilleur jour, et le cloud sans jour précis à part', () => {
  const plain = facts(weekly()).week, day3 = plain.days.reduce((a, d) => (d.cost > a.cost ? d : a));
  assert.deepEqual([plain.days.length, plain.apart, plain.guess, plain.about, plain.best.date], [7, 0, null, false, day3.date]);
  const loose = facts(weekly({ weekly: 700 })).week, total = (W) => W.days.reduce((n, d) => n + d.cost, 0) + W.apart;
  assert.deepEqual([loose.best.date, Math.round(loose.apart), loose.guess, loose.about], [plain.best.date, 700, 'part', false]);
  assert.ok(Math.abs(total(loose) - total(plain) - 700) < 1e-6);
  const timed = facts(weekly({ timed: 50 })).week;
  assert.deepEqual([timed.best.date, timed.apart, timed.guess, timed.about], [day(1), 0, 'part', true]);
  assert.ok(spoken(() => scene(DESSINS[0], weekly({ timed: 50 })).paint(context(), 7)).includes('meilleurjour:≈'));
  // Il ignore ce que la page affiche, et n'est proposé qu'avec une semaine.
  Object.assign(state, { periode: 'tout', source: 'codex' });
  const F = facts(weekly()); Object.assign(state, { periode: '30j', source: '' });
  assert.ok(!F.filtered && F.ratio > 0 && F.period === F.dates);
  assert.ok(designs(weekly()).some((d) => BILANS.includes(d.id)) && !designs(usage({ days: 7 })).some((d) => BILANS.includes(d.id)));
  for (const format in TAILLES) for (const n of [7, 8]) { const B = places(format, n), z = B.list.at(-1); assert.ok(B.list.length === n && z.x + z.w <= B.x + B.w + 1e-6); }
});

test('l’image focus : seulement avec Promethee, aux bonnes heures, sans titre de tâche', () => {
  const task = 'Appeler le notaire', at = (d, hr) => +new Date(2026, 0, d, hr), totals = { seconds: 11400, cost: 142, tokens: 9e7, perHour: 44.8, dayCost: 180, sessions: 2 };
  const sessions = [{ id: 'b', task, start: at(1, 14), end: at(1, 16), seconds: 6600 }, { id: 'a', task, start: at(1, 9), end: +new Date(2026, 0, 1, 10, 30), seconds: 4800 }];
  const spread = (days) => Array.from({ length: days }, (_, i) => ({ date: '', seconds: i % 3 ? 5000 : 0 }));
  const one = { ...usage({ days: 1 }), focus: { totals, sessions, daily: [{ date: '', seconds: 11400 }] } }, month = { ...usage(), focus: { totals, sessions, daily: spread(30) } };
  const parse = (d) => { d.main.range.from = d.main.range.to = '2026-01-01'; d.main.heatmap = [[3, 9, d.main.totals.cost]]; return d; }; parse(one);
  assert.ok(!designs(usage()).some((d) => d.id === 'focus'));
  assert.ok(!designs({ ...usage(), focus: { totals: { ...totals, seconds: 0 }, sessions: [], daily: spread(30) } }).some((d) => d.id === 'focus'));
  assert.deepEqual(facts(one).focus.spans, [[14, 16], [9, 10.5]]);
  assert.deepEqual([slices(facts(one), 90).a, slices(facts(one), 90).z], [9, 17]);
  assert.equal(slices(facts({ ...usage({ days: 365 }), focus: { totals, sessions, daily: spread(365) } }), 60).list.reduce((n, b) => n + b.seconds, 0), spread(365).reduce((n, d) => n + d.seconds, 0));
  for (const data of [one, month]) {
    const focus = designs(data).find((d) => d.id === 'focus');
    for (const format in TAILLES) for (const amounts of [true, false]) for (const t of [0, START, 0.8, 1.6, 2.6, focus.ready, focus.length]) {
      const text = spoken(() => scene(focus, data, { format, amounts, name: 'Camille' }).paint(context(), t));
      assert.ok(!text.includes(task.replace(/\s/g, '')) && !SECRETS.some((x) => text.includes(x)), text);
      if (!amounts) assert.ok(!text.includes('$'), text);
      if (t === focus.length) assert.ok(text.includes('defocus') && text.includes('3h10') && text.includes('Promethee'), text);
    }
  }
});

test('les cartes Promethee : toujours de nuit, leurs deux noms, et jamais un partenariat annoncé', () => {
  const cards = DESSINS.filter((d) => d.theme === 'promethee'), focus = { totals: { seconds: 11400, cost: 142, tokens: 9e7, perHour: 44.8 }, sessions: [], daily: Array.from({ length: 30 }, (_, i) => ({ date: '', seconds: i % 3 ? 5000 : 0 })) };
  assert.deepEqual(cards.map((d) => d.id), ['arcades', 'balance', 'constellation', 'sablier', 'aqueduc']);
  // Le sablier demande un compte relié ; les quatre autres, non.
  assert.deepEqual([usage(), { ...usage(), focus }].map((data) => designs(data).filter((d) => cards.includes(d)).length), [4, 5]);
  for (const d of cards) for (const format in TAILLES) {
    const shown = [true, false].map((light) => { let ground = null; const g = context(); scene(d, { ...usage(), focus }, { format, light }).paint(new Proxy(g, { get: (t, k) => t[k], set: (t, k, v) => { if (k === 'fillStyle') ground ??= v; t[k] = v; return true; } }), d.length); return ground; });
    assert.deepEqual(shown, [d.palette.fond, d.palette.fond], d.id);
    const text = spoken(() => scene(d, { ...usage(), focus }, { format }).paint(context(), d.length));
    assert.ok(text.includes('Promethee') && !/partenaire|partenariat|officiel|collab|avecPromethee|parPromethee/i.test(text), text);
  }
});

/** Un contexte qui retient où tombe chaque texte, une fois les déplacements comptés. */
function placed(list) {
  let m = [1, 0, 0, 1, 0, 0]; const stack = [], g = context(), by = (a, b, c, d, e, f) => { m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; };
  const own = {
    save: () => stack.push(m), restore: () => { m = stack.pop() ?? m; }, translate: (x, y) => by(1, 0, 0, 1, x, y), scale: (x, y) => by(x, 0, 0, y, 0, 0), rotate: (a) => by(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0),
    setTransform: (a, b, c, d, e, f) => { m = typeof a === 'object' ? [1, 0, 0, 1, 0, 0] : [a, b, c, d, e, f]; },
    fillText: (s, x, y) => { if (!s.trim() || g.globalAlpha === 0) return; const wide = g.measureText(s).width, x0 = x - (g.textAlign === 'center' ? wide / 2 : g.textAlign === 'right' ? wide : 0); list.push({ s, y: m[1] * x + m[3] * y + m[5], a: m[0] * x0 + m[2] * y + m[4], z: m[0] * (x0 + wide) + m[2] * y + m[4] }); },
  };
  return new Proxy(g, { get: (t, k) => own[k] ?? t[k], set: (t, k, v) => { t[k] = v; return true; } });
}
test('postée sur Promethee : aucun texte sous le bandeau, le pseudo ni le rapport, et toujours de nuit', () => {
  const focus = { totals: { seconds: 11400, cost: 142, tokens: 9e7, perHour: 44.8 }, sessions: [], daily: Array.from({ length: 30 }, (_, i) => ({ date: '', seconds: i % 3 ? 5000 : 0 })) };
  for (const data of [{ ...usage(), focus }, CASES.jour, CASES.bilan, CASES['bilan et cloud'], CASES.records]) every((d, o, label) => {
    for (const who of [{ name: 'Camille', avatar: true }, {}]) {
      const s = scene(d, data, { ...o, ...who, place: true }), list = []; s.paint(placed(list), d.length);
      assert.ok(list.length > 2, label);
      for (const [zone, r] of Object.entries(zones(s.w, s.h))) for (const x of list) assert.ok(!(x.z > r.x && x.a < r.x + r.w && x.y > r.y && x.y < r.y + r.h), `${label} : « ${x.s} » sous le ${zone}`);
      const same = (light) => spoken(() => scene(d, data, { ...o, light, place: true }).paint(context(), d.length)); assert.equal(same(true), same(false), label);
    }
  }, data);
  // Les deux noms d'une carte Promethee suivent la flamme du bandeau, avec ou sans le réglage.
  for (const d of DESSINS.filter((x) => x.theme === 'promethee')) for (const format in TAILLES) for (const who of [{ name: 'Camille', avatar: true }, {}]) for (const on of [true, false]) {
    const s = scene(d, { ...usage(), focus }, { format, ...who, place: on }), list = []; s.paint(placed(list), d.length);
    const { bandeau } = zones(s.w, s.h), x = list[list.map((y) => y.s).join('').indexOf('Promethee')]; assert.ok(x.a > bandeau.x + bandeau.w && x.y > bandeau.logo[1] && x.y < bandeau.h, `${d.id}, ${format}`);
  }
  // Ailleurs, rien ne change : l'option absente ou retirée donne la même image.
  every((d, o, label) => { const draw = (more) => { const list = []; scene(d, CASES.mois, { ...o, ...more }).paint(placed(list), d.length); return list; }; assert.deepEqual(draw({ place: false }), draw({}), label); });
});

test('arcades : autant de lumières que la légende en promet, et chaque outil a sa part', () => {
  const arcades = DESSINS.find((d) => d.id === 'arcades');
  for (const format in TAILLES) {
    const film = scene(arcades, usage(), { format }), text = spoken(() => film.paint(context(), arcades.length)), list = film.F.arcades[format], unit = [1, 2, 5].flatMap((k) => Array.from({ length: 13 }, (_, i) => k * 10 ** i)).sort((a, b) => a - b).find((u) => film.F.rawTokens / u <= 1500.2);
    assert.equal(list.length, Math.ceil(film.F.rawTokens / unit), format);
    assert.ok(format === 'carre' || text.includes('1lumière='), text);
    const all = film.F.share.reduce((n, x) => n + x.tokens, 0);
    for (const { cls } of film.F.share) { const want = film.F.share.filter((x) => x.cls === cls).reduce((n, x) => n + x.tokens, 0) / all; assert.ok(Math.abs(list.filter((b) => b.cls === cls).length / list.length - want) < 0.01, `${format} ${cls}`); }
  }
});

test('arcades : l’aperçu n’attend pas son décor, il le demande à côté ; une fabrication l’a toujours en entier', async () => {
  const { default: arcades } = await import('../public/js/partage/arcades.js?neuf'), sent = [], real = globalThis.Worker; let called = 0, worker;
  const images = (o, k) => { const list = [], g = new Proxy(context(), { get: (c, m) => (m === 'drawImage' ? (img) => list.push(img.width) : c[m]), set: (c, m, v) => { c[m] = v; return true; } }); scene(arcades, usage(), o).paint(g, arcades.length, k); return list; };
  globalThis.Worker = class { constructor() { worker = this; } postMessage(m) { sent.push(m); } terminate() { this.closed = true; } };
  try {
    const later = () => { called++; };
    for (let i = 0; i < 2; i++) assert.equal(images({ format: 'haut', later }, 1.31).some((w) => w === 270 || w > 1000), false); // rien de prêt : ni calcul, ni attente
    assert.deepEqual(sent.map((m) => m.name).sort(), ['galerie', 'globe', 'rais']); // demandé une seule fois
    const ready = arcades.prepare('haut', 1.31); let done = false; ready.then(() => { done = true; });
    for (const { id } of sent.slice()) { assert.equal(done, false); worker.onmessage({ data: { id, W: 97, H: 4, data: new Uint8ClampedArray(4 * 97 * 4) } }); await null; }
    await ready;
    assert.deepEqual([called, worker.closed, images({ format: 'haut', later }, 1.31).filter((w) => w === 97).length, sent.length], [3, true, 4, 3]);
    // Pas de worker ici : la page s'en charge, et rien ne reste en attente.
    images({ format: 'carre', later }, 0.31); worker.onerror({ preventDefault() {} });
    assert.ok(images({ format: 'carre', later }, 0.31).includes(432));
    await arcades.prepare('carre', 0.31);
  } finally { globalThis.Worker = real; }
});

test('avatar composé : ses cases, ses colonnes et ses yeux se relisent, le reste retombe sur un jeton', async () => {
  const { EYES, JETONS, jetonOf, tint } = await import('../public/js/jeton.js');
  const cells = Array(91).fill(0); cells[3 * 13 + 4] = 3; cells[3 * 13] = 1;
  const j = jetonOf(`carreaux:${cells.join('')}:3`);
  assert.deepEqual([j.cols, j.eyes], [[0, 0, 0, 5, 0, 0, 0], EYES[3]]);
  assert.deepEqual([[3, 4, 5], [3, 0, 5], [3, 1, 5], [3, 4, 2]].map(([c, r, level]) => tint(j, { c, r }, level)), ['s-claude', 'encre', 'eteinte', 'eteinte']);
  assert.equal(jetonOf('carreaux:12:3'), JETONS[0]);
});

test('quotas : une ligne courte, le détail à part', async () => {
  document.getElementById = element;
  const { quotaText } = await import('../public/js/views.js'), H = 36e5, now = new Date(2026, 11, 28, 12).getTime(), flat = (s) => s.replace(/[\u00a0\u202f]/g, ' ');
  const week = { minutes: 7 * 1440, at: now, used: 20, resetsAt: now + 96 * H };
  assert.equal(flat(quotaText(week, now).short), 'encore 4 jours');
  const fast = quotaText({ ...week, used: 80 }, now);
  assert.match(flat(fast.short), /^plein dans .+, à ce rythme$/);
  assert.deepEqual(fast.rows.map(([k]) => k), ['Remise à zéro', 'À ce rythme', 'Temps passé, le trait', 'Relevé']);
  // Le rythme récent, donné par le service, passe devant la moyenne de la semaine.
  assert.equal(flat(quotaText({ ...week, used: 80, full: null }, now).short), 'encore 4 jours');
  const slow = quotaText({ ...week, used: 60, full: now + 192 * H }, now);
  assert.deepEqual([flat(slow.short), flat(slow.rows[1][1])], ['encore 4 jours', '80 % d’ici là']);
  assert.match(flat(quotaText({ ...week, used: 50, full: now + 48 * H }, now).short), /^plein dans 2 jours/);
  assert.deepEqual([quotaText({ ...week, resetsAt: now - H }, now).short, quotaText({ at: now }, now).short], ['remis à zéro', 'cloud compris']);
});

test('abonnements : un service non lu compte dans ce qu’on paie, pas dans le multiple', async () => {
  const { balance } = await import('../public/js/sources.js');
  const b = balance([{ monthlyUsd: 100, periodUsd: 100, apiCost: 500 }, { monthlyUsd: 20, periodUsd: 20, apiCost: 0, readable: false }, { monthlyUsd: 0, periodUsd: 0, apiCost: 9 }]);
  assert.deepEqual([b.paid, b.covered, b.ratio, b.apart, b.paying.length], [100, 500, 5, 20, 1]);
});

test('pas des graphiques : semaines du lundi, mois du calendrier, le choix tenu quand il a un sens', async () => {
  const { bins, chosen, columnsFor, spanLabel, steps } = await import('../public/js/temps.js'), { state } = await import('../public/js/state.js'), { addDays } = await import('../public/js/format.js');
  const daily = Array.from({ length: 92 }, (_, i) => ({ date: addDays('2026-09-28', i), bySource: { codex: { cost: 1, tokens: 10 } } })), sum = (list) => list.reduce((n, b) => n + b.by.codex.cost, 0);
  const weeks = bins(daily, 20), months = bins(daily, 5);
  assert.deepEqual([weeks.step, weeks.length, weeks[0].from, weeks[0].to, weeks.at(-1).from, sum(weeks)], ['semaine', 14, '2026-09-28', '2026-10-04', '2026-12-28', 92]);
  assert.deepEqual([months.step, months.map((b) => b.from), sum(months), bins(daily, 200).length], ['mois', ['2026-09-28', '2026-10-01', '2026-11-01', '2026-12-01'], 92, 92]);
  assert.deepEqual([bins(daily, 2).length <= 3, sum(bins(daily, 2))], [true, 92], 'rien ne se perd quand même les mois ne tiennent pas');
  assert.deepEqual([spanLabel(months[1]), spanLabel(weeks[0]), spanLabel(daily.map((d) => ({ from: d.date, to: d.date }))[0])], ['octobre 2026', '28 sept. au 4 oct. 2026', 'lundi, 28 septembre 2026']);
  assert.deepEqual([steps(daily).length, steps(daily.slice(-7)).length, steps(daily.slice(-30)).length], [3, 1, 2]);
  try {
    state.pas = 'jour'; assert.equal(columnsFor(daily, 20).length, 92, 'le jour choisi reste, on feuillette');
    state.pas = 'mois'; assert.deepEqual([chosen(daily), chosen(daily.slice(-7))], ['mois', '']);
  } finally { state.pas = ''; }
});
