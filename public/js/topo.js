import { h } from './dom.js';

// Courbes de niveau et tracé d'ascension.
const W = 800, H = 508, N = 80, M = 51;
const HILLS = [[660, 120, 210, 1], [230, 90, 190, 0.62], [420, 420, 230, 0.55], [80, 400, 160, 0.5], [560, 300, 150, 0.35]];
const field = (x, y) => HILLS.reduce((s, [a, b, r, k]) => s + k * Math.exp(-((x - a) ** 2 + (y - b) ** 2 * 1.5) / (r * r)), 0) + 0.035 * Math.sin(x / 37 + y / 61) + 0.025 * Math.cos(y / 23 - x / 71);

function contour(level) {
  let d = '';
  const sx = W / (N - 1), sy = H / (M - 1);
  for (let j = 0; j < M - 1; j++) for (let i = 0; i < N - 1; i++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => [a * sx, b * sy, field(a * sx, b * sy) - level]);
    const pts = [];
    for (let e = 0; e < 4; e++) {
      const p = c[e], q = c[(e + 1) % 4];
      if (p[2] > 0 !== q[2] > 0) { const t = p[2] / (p[2] - q[2]); pts.push(`${(p[0] + t * (q[0] - p[0])).toFixed(1)} ${(p[1] + t * (q[1] - p[1])).toFixed(1)}`); }
    }
    for (let e = 0; e + 1 < pts.length; e += 2) d += `M${pts[e]}L${pts[e + 1]}`;
  }
  return d;
}

const ROUTE = 'M150 452l14-22 8-26 21-11-6-31 17-24 30-9 24 6 26-19 19-30 31-8 22-25 34-6 28-29 13-31 37-12 25 8 32-22 40-9 26-17 33-3 36-15';

export function topo() {
  const lines = [];
  for (let i = 1; i < 17; i++) lines.push(h('path', { class: i % 4 ? 'courbe' : 'courbe maitresse', d: contour(i * 0.062) }));
  const track = (cls) => h('path', { class: cls, d: ROUTE, pathLength: 1 });
  const under = track('trace-ombre'), over = track('trace'), here = h('circle', { class: 'trace-ici', r: 7 });
  const svg = h('svg', { class: 'topo', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' }, lines, track('trace-reste'), under, over, h('circle', { class: 'trace-depart', cx: 150, cy: 452, r: 5 }), here);
  const update = (p) => {
    p = Math.max(0.004, Math.min(1, p));
    for (const t of [under, over]) t.style.strokeDashoffset = 1 - p;
    const pt = over.getPointAtLength(over.getTotalLength() * p);
    here.style.transform = `translate(${pt.x}px, ${pt.y}px)`;
    // La première position est posée sans animation, les suivantes glissent.
    if (!('pret' in svg.dataset)) setTimeout(() => { svg.dataset.pret = ''; }, 50);
  };
  return { svg, update };
}
