// Le multiple : un carré vaut le prix des abonnements. La caméra part du premier, le seul payé, et recule pour montrer tous les autres.
import * as f from '../format.js';
import { PIC, bell, clamp, flash, inout, mix, out, pace, reach, seg, spring } from './toile.js';
import { note, spaced } from './son.js';

/** Colonnes et rangées pour n cellules, au format allongé de l'égaliseur. */
export function grid(n, w, h) {
  let best = null;
  for (let c = 1; c <= Math.max(1, n); c++) {
    const r = Math.ceil(n / c), score = Math.abs(Math.log((w / c / (h / r)) / 2)) + (1.4 * (c * r - n)) / n;
    if (!best || score < best.score) best = { c, r, score };
  }
  return best;
}
/** Répartit n cellules selon des parts, sans en perdre. */
export function split(parts, n) {
  const all = parts.reduce((s, p) => s + p.v, 0) || 1; let sum = 0;
  return parts.map((p) => { const a = Math.round((sum / all) * n); sum += p.v; return { ...p, a, z: Math.round((sum / all) * n) }; });
}
/** Une unité ronde qui donne de 24 à 240 carrés. */
export const unitOf = (tokens) => { let u = 1; for (let i = 0; tokens / u > 240; i++) u *= [2, 2.5, 2][i % 3]; return u; };

/** Trois histoires selon ce qui est connu : le multiple, la part remboursée, ou les tokens. */
function story(F) {
  if (F.ratio >= 1) {
    const each = F.ratio > 1500 ? 10 : 1, n = Math.max(1, Math.ceil(F.ratio / each - 0.001));
    return { kind: 'x', n, last: F.ratio / each - (n - 1), hero: f.times(F.ratio), caption: 'le prix de mes abonnements', shares: split(F.subs.map((x) => ({ ...x, v: x.cost })), n), note: each > 1 ? '1 case = 10 fois mes abonnements' : null };
  }
  if (F.ratio > 0) { const lit = Math.round(F.ratio * 100); return { kind: 'part', n: 100, last: 1, hero: f.pct(F.ratio), caption: 'de mes abonnements', shares: split(F.subs.map((x) => ({ ...x, v: x.cost })), Math.max(1, lit)), note: '1 case = 1 % de ce que je paie' }; }
  const u = unitOf(F.rawTokens), n = Math.max(1, Math.ceil(F.rawTokens / u));
  return { kind: 'tokens', n, last: 1, hero: F.tokens, caption: `tokens avec ${F.names || 'mes agents'}`, shares: split(F.share.map((x) => ({ ...x, v: x.tokens })), n), note: `1 case = ${f.tokens(u)}${u < 1e6 ? '' : ' de'} tokens` };
}

/** Le compteur et les cases montent ensemble : chacune se pose quand le nombre l'atteint. */
const RISE = 2;
export default {
  id: 'multiple', theme: 'total', name: 'Multiple', pitch: 'Combien de fois je rembourse mes abonnements', length: 7, ready: 3.4,
  /** Chaque case posée joue une note, de plus en plus haut ; le nombre arrive sur un accord, et la lueur les recompte tout bas. */
  sons(F, k) {
    const S = story(F), lit = S.kind === 'part' ? S.shares.at(-1)?.z || 1 : S.n, end = 0.34 + reach(1 - 0.5 / lit, RISE), rows = Array.from({ length: Math.max(0, lit - 1) }, (_, i) => i + 1), big = S.kind !== 'part';
    k.bloc(0.24, { f: 146, gain: 0.12 }); k.lame(0.24, { f: note(-5), gain: 0.06, fall: 0.3 });
    for (const [at, j] of spaced(rows.map((i) => 0.2 + reach((i + 0.5) / lit, RISE)))) { const u = rows[j] / lit, o = { f: note(Math.round(mix(-3, 9, u))), pan: mix(-0.1, 0.6, u) }; k.lame(at, { ...o, gain: mix(0.034, 0.056, u), fall: 0.16, wet: 0.3 }); k.carreau(at, { ...o, f: o.f * 1.5, gain: mix(0.014, 0.024, u) }); }
    if (lit < 5) k.nombre(0.05, RISE, { gain: 0.03, pan: -0.3 });
    k.nappe(0.3, end + 1.1, [-10, -5, -2].map((x) => note(x)), { gain: 0.045, env: (x) => { const z = (end - 0.3) / (end + 1.1); return x < z ? (x / z) ** 2 : (1 - (x - z) / (1 - z)) ** 2; } });
    k.elan(end, Math.min(1.1, end - 0.25), { gain: 0.07, pan: 0.2 }); k.arrivee(end, big ? [-5, 0, 3, 5, 7] : [-5, 0, 3], { gain: 0.055, sol: big ? 1.1 : 0.7 });
    if (S.kind === 'x' && S.n > 1) k.verre(end + 0.42, { f: note(12), gain: 0.03, fall: 0.4, pan: 0.5 });
    k.souffle(2.5, 1, { f: (x) => mix(500, 2200, x), gain: 0.04, pan: [-0.1, 0.6] });
    for (const [at, i] of spaced(Array.from({ length: lit }, (_, i) => 4.2 + 1.15 * (i / S.n)), 0.09)) k.verre(at, { f: note(Math.round(mix(5, 14, i / lit))), gain: 0.012, fall: 0.14, pan: mix(0, 0.6, i / lit) });
  },
  draw(s, F, t) {
    const { w, h, C, wide, format, g } = s, S = (F.story ??= story(F));
    const R = { large: { x: 668, y: 122, w: 556, h: 482 }, carre: { x: 72, y: 668, w: 936, h: 274 }, haut: { x: 72, y: 930, w: 936, h: 740 } }[format];
    if (S.note && !wide) { const room = format === 'haut' ? 52 : 40; R.y += room; R.h -= room; }
    const G = (S[format] ??= grid(S.n, R.w, R.h)), cw = R.w / G.c, ch = R.h / G.r, gap = Math.min(cw * 0.1, ch * 0.2, 12), r = Math.min(14, ch * 0.2, cw * 0.2);
    const zoom = Math.exp(mix(Math.log(Math.max(1, Math.min(R.w / cw, R.h / ch))), 0, inout(seg(t, 0.06, RISE * 0.86)))), from = seg(t, 2.45, 3.4) * 1.25, lit = S.kind === 'part' ? S.shares.at(-1)?.z || 1 : S.n, last = 0.2 + reach(1 - 0.5 / lit, RISE);
    const lists = {}, off = [], glows = []; let tip = null;
    for (let k = 0; k < G.c * G.r; k++) {
      const c = Math.floor(k / G.r), row = k % G.r, x = c * cw, y = -(row + 1) * ch;
      const on = k < S.n && (S.kind !== 'part' || k < S.shares.at(-1)?.z), q = k === 0 ? 1 : spring(t - 0.2 - reach((k + 0.5) / lit, RISE));
      // L'onde de l'app repart du premier carré et traverse tous les autres.
      const far = Math.hypot((c + 0.5) / G.c, (row + 0.5) / G.r), band = from > 0 && from < 1.25 ? Math.max(0, 1 - Math.abs(far - from * 1.2) / 0.16) : 0, z = (on ? mix(0.3, 1, q) : 1) * (1 - 0.16 * band);
      if (on && q <= 0) continue;
      const part = k === S.n - 1 && S.kind === 'x' ? clamp(S.last, 0.12, 1) : 1, bw = (cw - gap) * z, bh = (ch - gap) * z * part;
      const cell = [x + (cw - bw) / 2, y + ch - gap / 2 - bh - ((ch - gap) * (1 - z)) / 2, bw, bh];
      if (!on) { off.push(cell); continue; }
      const color = S.kind === 'x' && k === 0 ? C.encre : s.ink[S.shares.find((p) => k >= p.a && k < p.z)?.cls] ?? C.encre;
      (lists[color] ??= []).push(cell);
      // Plus tard, une lueur saute de case en case, dans l'ordre : on les compte.
      const glow = flash(t, 4.2 + 1.15 * (k / S.n)); if (glow > 0.02) glows.push([cell, glow]);
      if (k === S.n - 1) tip = cell;
    }
    g.save(); g.beginPath(); g.rect(R.x - 4, wide ? 0 : R.y - 30, w - R.x + 4, R.y + R.h + 4 - (wide ? 0 : R.y - 30)); g.clip();
    g.translate(R.x, R.y + R.h); g.scale(zoom, zoom);
    g.globalAlpha = out(seg(t, 0.3, 0.8)); s.cells(C.eteint, off, r); g.globalAlpha = 1;
    for (const [color, list] of Object.entries(lists)) s.cells(color, list, r);
    for (const [cell, glow] of glows) { g.globalAlpha = 0.7 * glow; s.cells('#ffffff', [cell], r); } g.globalAlpha = 1;
    // La touche citron : une crête posée sur le dernier carré.
    if (tip && S.kind === 'x' && S.n > 1) { const q = t - last - 0.25, high = Math.max(4, Math.min(12, ch * 0.16)); if (q > 0) { g.globalAlpha = clamp(q / 0.1); s.box(tip[0], tip[1] - gap * 0.7 - high - 70 * (1 - spring(q)) ** 2, tip[2], high, high * 0.4, PIC); g.globalAlpha = 1; } }
    g.restore();

    s.head(F.period, t, { from: 0.55 });
    const L = { large: { x: 56, y: 398, size: 290, max: 560, cap: 34 }, carre: { x: 72, y: 424, size: 276, max: 936, cap: 40 }, haut: { x: 72, y: s.place ? 630 : 604, size: 400, max: 936, cap: 50 } }[format];
    const o = { size: L.size, weight: 600, tight: -0.045 }, boxed = S.kind === 'x', size = Math.min(L.size, Math.floor((L.size * L.max) / (s.width(S.hero, o) + (boxed ? 0.36 * L.size : 0))));
    if (boxed) s.mark(S.hero, L.x, L.y, t + 0.12, { size, pad: 0.18, rise: (x) => pace(x - 0.27, RISE) }); else s.count(S.hero, L.x - size * 0.04, L.y, t - 0.05, { ...o, size, tight: -0.045, over: RISE });
    const y1 = L.y + size * 0.2 + L.cap * 1.15 + (boxed ? 0 : s.dip(S.hero, size) - size * 0.08);
    s.text(S.caption, L.x, y1, { size: L.cap, weight: 600, tight: -0.02, part: seg(t, 0.3, 0.85), max: L.max });
    const small = { large: 23, carre: 29, haut: 37 }[format], detail = S.kind === 'tokens' ? (F.amounts ? `${F.hero} au tarif API` : null) : F.amounts ? `${f.cost(F.covered)}${F.guessed ? ' estimés' : ''} au tarif API pour ${f.cost(F.paid)}${F.guessed ? '' : ' payés'}` : `${F.tokens} tokens`;
    if (detail) s.text(detail, L.x, y1 + small * 1.75, { size: small, color: C.sourd, part: seg(t, 1.1, 1.7), max: L.max });
    const items = [S.kind === 'x' && { name: 'ce que je paie', color: C.encre }, ...(S.kind === 'tokens' ? F.who.map((x) => ({ name: x.name, color: s.ink[x.cls] })) : F.subs.map((x) => ({ name: S.kind === 'x' ? `${x.name} ${f.times(x.ratio)}` : x.name, color: s.ink[x.cls] })))].filter(Boolean);
    const ly = wide ? R.y + R.h - 4 : y1 + small * 3.7;
    if (S.note) s.text(S.note, L.x, wide ? ly - small * 1.8 : ly + small * 1.8, { size: small * 0.86, color: C.sourd, mono: true, part: seg(t, 1.7, 2.2) });
    s.legend(items, L.x, ly, t - 1.4, { size: small, max: L.max });
    s.foot(t, Math.sin(Math.PI * seg(t, last + 0.25, last + 0.8)));
  },
};
