/* Le mot du pied de page fond comme de la cire. Le contour des lettres devient un champ de distance :
   le shader le fait couler, l'arrondit, et y soude les coulures et les gouttes d'un seul tenant. */
const BASE = 612, X0 = -26, Y0 = -420, W = 2000, H = 1312, CELL = 2, SY = -70, SW = 1000, SH = 372, KNOTS = 24, STEP = 1948 / (KNOTS - 1);
/* À quel point le mot fond : 0, intact ; 1, méconnaissable. */
const FORCE = 0.5;
const DRIPS = 24, DROPS = 18;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), soft = (v) => { const p = clamp(v); return p * p * (3 - 2 * p); };
/* Abscisse, bord visé (0 : le plus bas, 1 : le plafond d'un creux), longueur, rayon, retard. */
const PLAN = [
  [52, 0, 92, 19, 0.5], [120, 1, 74, 12, 1.5], [196, 0, 178, 24, 0], [268, 1, 96, 13, 0.9], [334, 0, 64, 17, 1.2],
  [462, 0, 132, 21, 0.7], [548, 0, 58, 15, 1.7], [634, 0, 196, 23, 0.25],
  [776, 0, 116, 19, 1], [830, 1, 60, 11, 1.9], [936, 0, 158, 22, 0.35],
  [1092, 0, 206, 25, 0.15], [1168, 1, 64, 13, 1.6], [1282, 0, 88, 18, 1.1],
  [1424, 0, 78, 17, 1.4], [1500, 0, 188, 24, 0.45], [1586, 0, 70, 16, 0.8],
  [1722, 0, 146, 22, 0.6], [1784, 1, 118, 12, 1.3], [1818, 0, 62, 15, 1.8], [1912, 0, 212, 24, 0.1],
];
/* La pointe lime coule le long du d. */
const LIME = [[1866, 168, 19, 0.5], [1900, 96, 14, 1.2], [1931, 236, 17, 0]];

const VERTEX = `#version 300 es
in vec2 at; out vec2 p; uniform vec2 rows;
void main() { p = vec2(${X0}. + at.x * ${W}., mix(rows.x, rows.y, at.y)); gl_Position = vec4(at.x * 2. - 1., 1. - 2. * (p.y - (${Y0}.)) / ${H}., 0., 1.); }`;
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 p; out vec4 color;
uniform sampler2D sharp, round_; uniform float time, dot_, level[${KNOTS}], tall[6]; uniform vec4 drip[${DRIPS}]; uniform vec3 drop[${DROPS}]; uniform vec3 lime[3]; uniform vec3 ink, tip;
const float BASE = ${BASE}.;
float melt(float x) { float k = clamp(x / ${STEP.toFixed(4)}, 0., ${KNOTS - 1}.0 - .001); int i = int(k); return mix(level[i], level[i + 1], smoothstep(0., 1., fract(k))); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * h * k / 6.; }
int letter(float x) { return x < 399. ? 0 : x < 711. ? 1 : x < 1032. ? 2 : x < 1358. ? 3 : x < 1658. ? 4 : 5; }
vec2 place(vec2 q) { return (q - vec2(${X0}., ${SY}.)) / vec2(${W}., ${SH * CELL}.); }
/* Lecture bicubique : le champ adouci reste lisse malgré sa petite taille. */
float cubic(sampler2D map, vec2 uv, vec2 size) {
  uv = uv * size - .5; vec2 f = fract(uv); uv -= f;
  vec2 f2 = f * f, f3 = f2 * f, w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3;
  vec2 s0 = w0 + w1, s1 = w2 + w3, a = (uv - .5 + w1 / s0) / size, b = (uv + 1.5 + w3 / s1) / size;
  return mix(mix(texture(map, vec2(b.x, b.y)).r, texture(map, vec2(a.x, b.y)).r, s0.x), mix(texture(map, vec2(b.x, a.y)).r, texture(map, vec2(a.x, a.y)).r, s0.x), s0.y);
}
float sag(vec2 q, float t) { return 30. + 24. * sin(q.x * .0061 + 1.3) + 20. * sin(q.x * .0149 + t * .33) + 12. * sin(q.y * .012 - t * .8 + q.x * .005); }
void main() {
  int i = letter(p.x); float m = melt(p.x), h = tall[i], up = clamp((BASE - p.y) / (612. * h), 0., 1.);
  vec2 q = p;
  q.y -= m * (sag(p, time) + 84. * up * up);
  q.x += m * (9. * sin(p.y * .014 - time * .7 + p.x * .004) + 7. * sin(p.y * .031 + time * .5 + p.x * .011)) * smoothstep(0., .5, up + .25);
  q.y = BASE + (q.y - BASE) / h;
  vec2 uv = place(q), in_ = clamp(uv, .002, .998); float off = length((uv - in_) * vec2(${W}., ${SH * CELL}.));
  float crisp = mix(texture(sharp, in_).r, cubic(sharp, in_, vec2(textureSize(sharp, 0))), smoothstep(0., .12, m)), melted = cubic(round_, in_, vec2(textureSize(round_, 0)));
  float d = mix(crisp, melted, .52 * smoothstep(0., 1., m)) + off;
  d += m * mix(-1., 11., up);
  for (int k = 0; k < ${DRIPS}; k++) {
    vec4 c = drip[k]; if (c.w < .5 || abs(p.x - c.x) > 130.) continue;
    float len = max(c.z, 0.), u = clamp((p.y - c.y) / max(len, 1.), 0., 1.), dx = p.x - c.x - 5. * sin(p.y * .02 + time * .6 + c.x) * u;
    float neck = c.w * mix(1.25, .5, smoothstep(0., .75, u) * smoothstep(20., 110., len));
    float line = length(vec2(dx, p.y - clamp(p.y, c.y, c.y + len))) - neck, bulb = length(vec2(dx, (p.y - c.y - len) * .86)) - c.w;
    d = smin(d, smin(line, bulb, c.w * 1.6), 64. * min(1., c.w / 11.));
  }
  for (int k = 0; k < ${DROPS}; k++) { vec3 c = drop[k]; if (c.z < .5) continue; vec2 o = p - c.xy; o.y *= o.y < 0. ? .62 : 1.; d = smin(d, length(o) - c.z, 26.); }
  float edge = q.y - (164.2 - (q.x - 1845.4) * .622);
  if (i == 5) for (int k = 0; k < 3; k++) { vec3 c = lime[k]; if (c.y < .5) continue; float s = 164.2 - (c.x - 1845.4) * .622; edge = smin(edge, length(vec2(q.x - c.x, q.y - clamp(q.y, s - 30., s + c.y))) - c.z * min(1., c.y / 34.), 34. * min(1., c.y / 34.)); }
  float a = clamp(.5 - d / clamp(fwidth(d), dot_ * .6, dot_ * 1.8), 0., 1.), g = i == 5 && q.x > 1835. ? clamp(.5 - edge / (dot_ * 1.2), 0., 1.) : 0.;
  color = vec4(mix(ink, tip, g) * a, a);
}`;

/* Distance au contour, en deux passes. Le travail est rendu par petits morceaux pour ne jamais figer la page. */
function* field(word) {
  const cv = document.createElement("canvas"); cv.width = SW; cv.height = SH;
  const g = cv.getContext("2d", { willReadFrequently: true }); g.scale(1 / CELL, 1 / CELL); g.translate(-X0, -SY); for (const d of word) g.fill(new Path2D(d), "evenodd");
  yield;
  const px = g.getImageData(0, 0, SW, SH).data, n = SW * SH, out = new Float32Array(n), into = new Float32Array(n), far = 1e8;
  for (let i = 0; i < n; i++) { const a = px[i * 4 + 3] / 255; out[i] = a === 1 ? 0 : a === 0 ? far : Math.max(0, 0.5 - a) ** 2; into[i] = a === 0 ? 0 : a === 1 ? far : Math.max(0, a - 0.5) ** 2; }
  yield;
  const size = Math.max(SW, SH), f = new Float32Array(size), v = new Uint16Array(size), z = new Float32Array(size + 1);
  const line = (map, from, stride, count) => {
    for (let q = 0; q < count; q++) f[q] = map[from + q * stride];
    let k = 0; v[0] = 0; z[0] = -far; z[1] = far;
    for (let q = 1; q < count; q++) {
      let s; do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
      v[++k] = q; z[k] = s; z[k + 1] = far;
    }
    for (let q = 0, j = 0; q < count; q++) { while (z[j + 1] < q) j++; map[from + q * stride] = f[v[j]] + (q - v[j]) ** 2; }
  };
  for (const map of [out, into]) {
    for (let x = 0; x < SW; x++) { line(map, x, SW, SH); if (x % 90 === 89) yield; }
    for (let y = 0; y < SH; y++) { line(map, y * SW, 1, SW); if (y % 40 === 39) yield; }
  }
  let d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = (Math.sqrt(out[i]) - Math.sqrt(into[i])) * CELL;
  yield;
  /* Près du contour, la distance exacte aux courbes remplace celle des pixels : sinon le bord ondule. */
  const near = new Float32Array(n).fill(far), R = 5;
  for (const path of word) {
    let a = null, first = null;
    for (const [, c, nums] of path.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
      const v = (nums.match(/-?[\d.]+/g) || []).map(Number), e = c === "Z" ? first : v.slice(-2);
      if (c === "M") { a = first = e; continue; }
      const at = (t) => { const u = 1 - t; return [0, 1].map((i) => (c === "C" ? u ** 3 * a[i] + 3 * u * u * t * v[i] + 3 * u * t * t * v[2 + i] + t ** 3 * e[i] : a[i] + (e[i] - a[i]) * t)); };
      const count = Math.max(1, Math.ceil(Math.hypot(e[0] - a[0], e[1] - a[1]) / 4));
      for (let k = 0, p = a; k < count; k++) {
        const o = at((k + 1) / count), px = (p[0] - X0) / CELL - 0.5, py = (p[1] - SY) / CELL - 0.5, dx = (o[0] - p[0]) / CELL, dy = (o[1] - p[1]) / CELL, long = dx * dx + dy * dy || 1;
        const cx = Math.round(px + dx / 2), cy = Math.round(py + dy / 2); p = o;
        if (d[cy * SW + cx] < -1.6) continue;
        for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) {
          const t = clamp(((x - px) * dx + (y - py) * dy) / long), h = Math.hypot(x - px - t * dx, y - py - t * dy) * CELL, i = y * SW + x;
          if (h < near[i]) near[i] = h;
        }
      }
      a = e;
    }
    yield;
  }
  for (let i = 0; i < n; i++) if (near[i] < 7) d[i] = px[i * 4 + 3] > 127 ? -near[i] : near[i];
  yield;
  /* Un léger lissage efface l'escalier des pixels sans toucher aux arrondis. */
  for (const by of [1, SW]) {
    const t = d.slice(), G = [0.25, 0.21, 0.116, 0.049];
    for (let y = 4; y < SH - 4; y++) {
      for (let i = y * SW + 4, end = i + SW - 8; i < end; i++) t[i] = G[0] * d[i] + G[1] * (d[i - by] + d[i + by]) + G[2] * (d[i - 2 * by] + d[i + 2 * by]) + G[3] * (d[i - 3 * by] + d[i + 3 * by]);
      if (y % 120 === 0) yield;
    }
    d = t; yield;
  }
  /* Le même champ, réduit et flouté : c'est la forme vers laquelle les lettres s'affaissent. */
  const Q = 6, w = Math.ceil(SW / Q), h = Math.ceil(SH / Q); let s = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) s[y * w + x] = d[Math.min(SH - 1, y * Q + 3) * SW + Math.min(SW - 1, x * Q + 3)];
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const t = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let sum = 0, all = 0; for (let k = -4; k <= 4; k++) { const e = Math.exp(-k * k / 3); sum += e * s[clamp(y + k * dy, 0, h - 1) * w + clamp(x + k * dx, 0, w - 1)]; all += e; } t[y * w + x] = sum / all; }
    s = t; yield;
  }
  return { d, s, w, h };
}

export async function fonte(canvas, word) {
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  const work = field(word); let map;
  for (;;) { const r = work.next(); if (r.done) { map = r.value; break; } await new Promise((go) => setTimeout(go)); }
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) { const s = gl.createShader(kind); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
  gl.linkProgram(program);
  /* Le pilote compile à côté : on l'attend sans bloquer la page. */
  const side = gl.getExtension("KHR_parallel_shader_compile");
  for (let i = 0; side && i < 200 && !gl.getProgramParameter(program, side.COMPLETION_STATUS_KHR); i++) await new Promise((go) => setTimeout(go, 16));
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn(gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join("\n")); return null; }
  gl.useProgram(program);
  const spot = (name) => gl.getUniformLocation(program, name), at = Object.fromEntries(["rows", "sharp", "round_", "time", "dot_", "level", "tall", "drip", "drop", "lime", "ink", "tip"].map((n) => [n, spot(n)]));
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "at"); gl.enableVertexAttribArray(corner); gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  [[map.d, SW, SH, at.sharp], [map.s, map.w, map.h, at.round_]].forEach(([data, w, h, where], i) => {
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.uniform1i(where, i);
  });

  /* D'où part chaque coulure : le bord du bas, ou le plafond d'un creux. */
  const under = (x, n) => {
    const col = Math.round((x - X0) / CELL), edges = [];
    for (let y = SH - 1; y > 0; y--) if (map.d[y * SW + col] >= 0 && map.d[(y - 1) * SW + col] < 0) edges.push(SY + y * CELL);
    return edges[Math.min(n, edges.length - 1)];
  };
  const letter = (x) => [399, 711, 1032, 1358, 1658].filter((v) => x >= v).length;
  const drips = PLAN.map(([x, n, reach, r, wait], i) => ({ i, x, y: under(x, n), n, l: letter(x), reach, r: r * 0.84, wait, len: 0, v: 0, fat: 1, cut: 0 }));
  const lime = LIME.map(([x, reach, r, wait]) => ({ x, reach, r, wait, len: 0 }));
  const level = new Float32Array(KNOTS), speed = new Float32Array(KNOTS);
  let drops = [], time = 0, on = 0;
  const melt = (x) => { const k = clamp(x / STEP, 0, KNOTS - 1.001), i = Math.floor(k); return level[i] + (level[i + 1] - level[i]) * soft(k - i); };
  const sag = (x, y, t) => 30 + 24 * Math.sin(x * 0.0061 + 1.3) + 20 * Math.sin(x * 0.0149 + t * 0.33) + 12 * Math.sin(y * 0.012 - t * 0.8 + x * 0.005);

  return {
    /* `hot` : le mot fond ou se reforme. `heat(x)` : la chaleur du pointeur. `tall(i)` : l'étirement de chaque lettre. Rend faux quand tout est revenu en place. */
    step(dt, { hot, heat = () => 0, tall = () => 1, onDrop = () => {} }) {
      time += dt; on = hot ? on + dt : 0;
      let alive = hot;
      for (let i = 0; i < KNOTS; i++) {
        const x = i * STEP, to = hot ? FORCE * soft((on - 0.35 - 0.5 * Math.abs(Math.sin(i * 2.4))) / 4.6) : 0, warm = Math.max(to, heat(x) * FORCE);
        const k = warm > level[i] ? 26 : hot ? 5 : 62, c = hot || warm > 0 ? 10 : 10.5;
        speed[i] += ((warm - level[i]) * k - speed[i] * c) * dt; level[i] += speed[i] * dt;
        if (Math.abs(level[i]) > 0.002 || Math.abs(speed[i]) > 0.01) alive = true;
      }
      for (const f of drips) {
        const m = clamp(melt(f.x)), s = tall(f.l); f.age = m > 0.12 ? (f.age || 0) + dt * (0.4 + m) : 0;
        const top = BASE + (f.y - BASE) * s, up = clamp((BASE - top) / (612 * s));
        f.at = top + m * (sag(f.x, top, time) + 84 * up * up) - f.r * 1.5;
        const to = m * f.reach * 0.88 * soft((f.age - f.wait) / 3.2) * f.fat + f.r * 0.5;
        const pace = to > f.len ? 9 : 70; f.v += ((to - f.len) * pace - f.v * (to > f.len ? 7 : 13)) * dt; f.len += f.v * dt;
        f.show = f.r * soft(Math.max(m * 2.2, (f.len - f.r * 0.5) / 60));
        /* Assez lourde, la goutte se détache ; la coulure remonte un peu puis se recharge. */
        if (!f.n && hot && f.reach > 170 && f.len > f.reach * FORCE * 0.82 && f.cut <= 0) {
          drops.push({ x: f.x, y: f.at + f.len + f.r * 0.4, r: f.r * 0.8, v: 30 }); f.fat = 0.45; f.cut = 3.2 + (f.i % 4) * 0.5; onDrop(f);
        }
        f.cut -= dt; f.fat = Math.min(1, f.fat + dt * 0.32);
      }
      for (const f of lime) { const m = clamp(melt(f.x)); f.age = m > 0.12 ? (f.age || 0) + dt : 0; const to = m * f.reach * soft((f.age - f.wait) / 4.4); f.len += (to - f.len) * (1 - Math.exp(-dt * (to > f.len ? 6 : 9))); }
      drops = drops.filter((o) => { o.v += 1250 * dt; o.y += o.v * dt; o.r *= Math.exp(-dt * (o.y > BASE + 160 ? 13 : 0.4)); return o.r > 2 && o.y < Y0 + H - 20; }).slice(-DROPS);
      if (drops.length) alive = true;
      return alive;
    },
    /* Une secousse : toutes les coulures déjà longues lâchent leur goutte. */
    shake() { for (const f of drips) if (!f.n && f.len > 34) { drops.push({ x: f.x, y: f.at + f.len + f.r * 0.4, r: f.r * 0.9, v: 120 }); f.fat = 0.3; f.cut = 2.4; } },
    draw({ ink, tip, tall = () => 1 }) {
      const s = [0, 1, 2, 3, 4, 5].map(tall), high = BASE - 612 * Math.max(...s) - 46;
      const low = Math.max(BASE + 40, ...drips.map((f) => f.at + f.len + f.r + 30), ...drops.map((o) => o.y + o.r + 30));
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(at.rows, Math.max(Y0, high), Math.min(Y0 + H, low)); gl.uniform1f(at.time, time); gl.uniform1f(at.dot_, W / canvas.width);
      gl.uniform1fv(at.level, level.map((v) => clamp(v, -0.12, 1))); gl.uniform1fv(at.tall, s);
      gl.uniform4fv(at.drip, Float32Array.from({ length: DRIPS * 4 }, (_, k) => { const f = drips[k >> 2]; return f ? [f.x, f.at, f.len, f.show][k & 3] : 0; }));
      gl.uniform3fv(at.drop, Float32Array.from({ length: DROPS * 3 }, (_, k) => { const o = drops[Math.floor(k / 3)]; return o ? [o.x, o.y, o.r][k % 3] : 0; }));
      gl.uniform3fv(at.lime, lime.flatMap((f) => [f.x, f.len, f.r]));
      gl.uniform3fv(at.ink, ink); gl.uniform3fv(at.tip, tip);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}
/* Où poser le canevas, en unités du dessin. */
export const FRAME = { x: X0, y: Y0, w: W, h: H };
