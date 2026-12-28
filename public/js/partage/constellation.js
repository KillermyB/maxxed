// La constellation : une étoile par jour, d'autant plus haute et plus vive qu'il a compté. Les jours qui se suivent sont reliés.
import * as f from '../format.js';
import { sourceClass } from '../sources.js';
import { clamp, mix, out, seg, spring } from './toile.js';
import { bottom, DA, fbm, FIGURE, finesse, glow, ivoire, label, lamp, labelFit, noir, paint, since, sky, smooth, title, top } from './atmosphere.js';

const LAYOUT = {
  large: { x: 110, a: 184, z: 384, sea: 452, base: 590, size: 150, cap: 17, r: 5.4, tag: 17, max: 62 },
  carre: { x: 110, a: 292, z: 606, sea: 690, base: 850, size: 206, cap: 23, r: 7.4, tag: 25, max: 46 },
  haut: { x: 120, a: 440, z: 1010, sea: 1180, base: 1520, size: 360, cap: 32, r: 9.6, tag: 34, max: 32 },
};
const many = { jour: 'jours avec mes agents', semaine: 'semaines avec mes agents', heure: 'heures avec mes agents' }, one = { jour: 'jour avec mes agents', semaine: 'semaine avec mes agents', heure: 'heure avec mes agents' };

export default {
  id: 'constellation', theme: 'promethee', palette: DA, name: 'Constellation', pitch: 'Mes journées, reliées comme des étoiles', length: 8, ready: 3.8,
  says: (F) => `${f.int(F.rhythm.active)} ${many[F.rhythm.unit]}`,
  draw(s, F, t) {
    const { w, h, wide, format, g } = s, L = LAYOUT[format], beat = F.rhythm;
    g.drawImage(paint(`nuit ${format}`, w, h, finesse(s, 0.5), (x, y, px) => {
      // En haut la nuit, puis une mer de nuages que la lune éclaire par la gauche.
      const k = clamp(y / L.sea), wash = fbm(x / 340, y / 200, 4) - 0.5, deep = smooth(L.sea - 40, h, y), flat = 1 + deep * 2.6;
      const lump = fbm(x / (150 * flat), (y - L.sea) / (26 * flat) + fbm(x / 120, y / 60, 3) * 1.7, 5), shade = fbm(x / (150 * flat) + 0.16, (y - L.sea) / (26 * flat) + 0.34 + fbm(x / 120, y / 60, 3) * 1.7, 5);
      const cloud = smooth(-22, 34, y - L.sea - (fbm(x / 130, 4, 4) - 0.5) * 90), near = Math.exp(-(((x - w * 0.3) / (w * 0.62)) ** 2)), rim = clamp(0.34 + (lump - shade) * 4.2) * mix(1.05, 0.22, deep) * mix(0.5, 1, near);
      const r = mix(5, 38, k ** 2.2) + wash * 16 * k, v = mix(7, 48, k ** 2.2) + wash * 18 * k, b = mix(12, 66, k ** 2) + wash * 24 * k;
      px[0] = mix(r + 40 * near * k ** 6, 20 + 172 * rim, cloud); px[1] = mix(v + 42 * near * k ** 6, 25 + 176 * rim, cloud); px[2] = mix(b + 40 * near * k ** 6, 36 + 178 * rim, cloud); px[3] = 255;
    }), 0, 0, w, h);
    sky(s, wide ? 150 : 210, t, { top: 0, bottom: L.sea - 30, alpha: 0.55 });
    const dusk = g.createLinearGradient(0, L.sea - 30, 0, h); dusk.addColorStop(0, noir(0)); dusk.addColorStop(0.42, noir(0.62)); dusk.addColorStop(1, noir(0.94)); g.fillStyle = dusk; g.fillRect(0, L.sea - 30, w, h);

    const sum = (b) => Object.values(b.by).reduce((m, v) => m + v.cost, 0), list = F.oneDay ? F.bars(L.max) : since(F.bars(L.max), (b) => sum(b) > 0), n = list.length, cost = list.map(sum), most = Math.max(...cost) || 1, best = cost.indexOf(most), step = n > 1 ? (w - 2 * L.x) / (n - 1) : 0;
    const born = (i) => 0.35 + (1.9 * i) / Math.max(1, n - 1), place = (i) => [n > 1 ? L.x + step * i : w / 2, mix(L.z, L.a, (cost[i] / most) ** 0.7) + (cost[i] > 0 ? (fbm(i * 1.7, 2.2, 2) - 0.5) * (L.z - L.a) * 0.14 : 0)];
    // Le trait court d'une étoile à la suivante, à la vitesse du temps qui passe.
    g.lineWidth = wide ? 1.3 : 1.9; g.strokeStyle = ivoire(0.42); g.beginPath();
    for (let i = 1; i < n; i++) { if (!(cost[i] > 0 && cost[i - 1] > 0)) continue; const q = seg(t, born(i - 1), born(i)); if (q <= 0) break; const [x, y] = place(i - 1), [X, Y] = place(i); g.moveTo(x, y); g.lineTo(mix(x, X, q), mix(y, Y, q)); }
    g.stroke();
    const small = Math.min(1, Math.max(0.5, step / (L.r * 5.2) || 1));
    list.forEach((b, i) => {
      const q = Math.min(1.25, spring(t - born(i))); if (q <= 0) return;
      const [x, y] = place(i), part = Math.sqrt(cost[i] / most);
      if (!(cost[i] > 0)) { g.fillStyle = ivoire(0.28 * clamp(q)); g.beginPath(); g.arc(x, y, L.r * 0.3, 0, 7); g.fill(); return; }
      const [lead] = Object.entries(b.by).sort((a, z) => z[1].cost - a[1].cost)[0], r = L.r * small * mix(0.5, 1.15, part) * q, color = s.ink[sourceClass(lead)] ?? DA.encre;
      lamp(g, color, x, y, r * 5.4, 0.55 + 0.4 * part);
      g.fillStyle = color; g.beginPath(); g.arc(x, y, r * 1.15, 0, 7); g.fill(); g.fillStyle = '#fffdf6'; g.beginPath(); g.arc(x, y, r * 0.72, 0, 7); g.fill();
    });
    // La plus belle étoile prend quatre branches, et dit son jour.
    if (cost[best] > 0) {
      const [x, y] = place(best), q = seg(t, 2.4, 3), k = out(q); if (q > 0) {
        glow(g, x, y, L.r * 13 * k, 0.5); g.strokeStyle = ivoire(0.85 * k); g.lineWidth = wide ? 1.4 : 2; g.beginPath(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x + dx * L.r * 2, y + dy * L.r * 2); g.lineTo(x + dx * L.r * (dy ? 6.4 : 5) * k, y + dy * L.r * (dy ? 6.4 : 5) * k); } g.stroke();
        const day = list[best].from ? (list[best].to !== list[best].from ? `${f.dayShort(list[best].from)} au ${f.dayShort(list[best].to)}` : f.dayShort(list[best].from)) : f.hour(best), said = F.amounts ? `${day}\u2002${f.cost(most)}` : day, o = { font: 'titre', weight: 500, tight: -0.01, size: L.tag };
        const bw = s.width(said, o) + L.tag * 1.8, bh = L.tag * 2.1, left = clamp(x - bw / 2, s.mx, w - s.mx - bw), by = y - L.r * 8 - bh;
        g.globalAlpha = k; s.box(left, by + (1 - k) * 10, bw, bh, bh / 2, noir(0.78)); g.strokeStyle = ivoire(0.2); g.lineWidth = 1; g.beginPath(); g.roundRect(left + 0.5, by + 0.5 + (1 - k) * 10, bw - 1, bh - 1, bh / 2); g.stroke(); g.globalAlpha = 1;
        title(s, said, left + bw / 2, by + bh / 2 + L.tag * 0.35 + (1 - k) * 10, { ...o, align: 'center', alpha: k });
      }
    }

    top(s, F, t);
    const of = beat.unit === 'heure' ? 24 : beat.of, figure = beat.active < of ? `${f.int(beat.active)}/${f.int(of)}` : f.int(beat.active), size = s.fit(figure, w * 0.8, { ...FIGURE, size: L.size });
    s.count(figure, w / 2, L.base, t - 0.1, { ...FIGURE, size, align: 'center' });
    const cap = beat.apart ? 'jours mesurés, hors cloud' : (figure === '1' ? one : many)[beat.unit];
    label(s, cap, w / 2, L.base + L.cap * 2.3, { size: labelFit(s, cap, w - 2 * s.mx, L.cap), color: DA.encre, part: seg(t, 0.45, 1.05) });
    if (F.who.length > 1 && !wide) s.legend(F.who.map((x) => ({ name: x.name, color: s.ink[x.cls] })), w / 2, L.base + L.cap * 4.7, t - 1.2, { size: L.tag, align: 'center', max: w - 2 * s.mx, font: 'titre' });
    else if (F.who.length > 1) s.legend(F.who.map((x) => ({ name: x.name, color: s.ink[x.cls] })), w - s.mx, h - s.my + 8, t - 1.2, { size: L.tag, align: 'right', max: w * 0.3, font: 'titre' });
    bottom(s, F, t);
  },
};
