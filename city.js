/* 거리 모델: 도로, 정류장, 신호등, 건물, 나무.
   좌표는 m 단위. x=0 이 도로 중앙선, -z 가 북쪽(호남제일문 방향).
   가련광장 네거리 z=-300, 운동장 네거리 z=+300 (실제 거리보다 짧게 줄임). */
'use strict';
const T = THREE;
const NODES = { N: -300, S: 300, M: -425 };
const HALF = 20, CW = 14;               // 기린대로 반폭, 교차도로 반폭
const LANES = [8.6, 11.75, 14.9, 18.05]; // 일반차로 중심 (1차로가 안쪽)
const BUSX = 1.75, POCKET = 5.25;

const STATIONS = [
  { id: 'gs', name: '가련광장 정류장', ramp: 1, dir: 1, side: -1, z0: -372, z1: -328, fronts: [-332, -345, -358] },
  { id: 'gn', name: '가련광장 정류장', ramp: -1, dir: -1, side: 1, z0: -416, z1: -372, fronts: [-412, -399, -386] },
  { id: 'us', name: '운동장 네거리 정류장', ramp: -1, dir: 1, side: -1, z0: 330, z1: 374, fronts: [370, 357, 344] },
  { id: 'un', name: '운동장 네거리 정류장', ramp: 1, dir: -1, side: 1, z0: 226, z1: 270, fronts: [230, 243, 256] },
];
// 중앙 교통섬: [side, z0, z1, 종류]  g=녹지 r=보행섬 p=승강장
const ISLANDS = [
  [-1, -620, -430, 'g'], [-1, -429, -421, 'r'], [-1, -420, -372, 'g'], [-1, -372, -328, 'p'], [-1, -328, -314.5, 'r'],
  [-1, -285.5, -276, 'r'], [-1, -252, 276, 'g'], [-1, 276, 285.5, 'r'],
  [-1, 314.5, 330, 'r'], [-1, 330, 374, 'p'], [-1, 374, 620, 'g'],
  [1, -620, -430, 'g'], [1, -429, -416, 'r'], [1, -416, -372, 'p'], [1, -372, -328, 'g'], [1, -328, -314.5, 'r'],
  [1, -180, 226, 'g'], [1, 226, 270, 'p'], [1, 270, 285.5, 'r'],
  [1, 314.5, 324, 'r'], [1, 324, 620, 'g'],
];

/* ---------- 도우미 ---------- */
let seed = 7;
const rnd = (a = 1, b) => { seed = (seed * 16807) % 2147483647; const r = seed / 2147483647; return b === undefined ? r * a : a + r * (b - a); };
const pick = a => a[Math.floor(rnd() * a.length)];
const colorCache = {};
const col = h => colorCache[h] || (colorCache[h] = new T.Color(h).convertSRGBToLinear());
const M3 = new T.Matrix3(), breath = () => new Promise(r => setTimeout(r, 0)); // breath: 오래 걸리는 일 사이에 화면이 움직일 틈을 준다
const M4 = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1) =>
  new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(0, ry, 0)), new T.Vector3(sx, sy, sz));

// 삼각형 목록을 가벼운 모양으로 묶는다: 네모는 꼭짓점을 나눠 쓰고, 방향·색은 작은 숫자로 담는다
function pack(l, b) { // l 이 없으면 통째로
  const P = b.p.a, N = b.n.a, C = b.c.a, U = b.u.a;
  const n = l ? l.length : b.p.length / 9, src = new Uint32Array(n * 3), ix = new Uint32Array(n * 3); let v = 0; const same = (a, b) => { const x = a * 3, y = b * 3; return P[x] === P[y] && P[x + 1] === P[y + 1] && P[x + 2] === P[y + 2] && N[x] === N[y] && N[x + 1] === N[y + 1] && N[x + 2] === N[y + 2] && U[a * 2] === U[b * 2] && U[a * 2 + 1] === U[b * 2 + 1] && C[x] === C[y] && C[x + 1] === C[y + 1] && C[x + 2] === C[y + 2]; };
  for (let j = 0; j < n; j++) { const s = l ? l[j] / 3 : j * 3; for (let q = 0; q < 3; q++) { let hit = -1; if (j) for (let b = 0; b < 3; b++) { const o = ix[(j - 1) * 3 + b]; if (same(src[o], s + q)) { hit = o; break; } } if (hit < 0) { hit = v; src[v++] = s + q; } ix[j * 3 + q] = hit; } }
  const p = new Float32Array(v * 3), no = new Int8Array(v * 4), co = new Uint16Array(v * 4), u = new Float32Array(v * 2); for (let i = 0; i < v; i++) { const s = src[i]; for (let q = 0, a = s * 3, d = i * 3, e = i * 4; q < 3; q++, a++, d++, e++) { p[d] = P[a]; const n = N[a] * 127, c = C[a] * 65535 + .5; no[e] = n < 0 ? n - .5 : n + .5; co[e] = c > 65535 ? 65535 : c; } co[i * 4 + 3] = 65535; u[i * 2] = U[s * 2]; u[i * 2 + 1] = U[s * 2 + 1]; }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('normal', new T.BufferAttribute(no, 4, true)); g.setAttribute('color', new T.BufferAttribute(co, 4, true)); g.setAttribute('uv', new T.BufferAttribute(u, 2)); g.setIndex(new T.BufferAttribute(v < 65536 ? new Uint16Array(ix) : ix, 1)); g.computeBoundingSphere(); return g;
}
// 숫자를 바로 담는, 저절로 늘어나는 통. 보통 배열보다 훨씬 빨리 채워진다
class Buf {
  constructor(n = 768) { this.a = new Float32Array(n); this.length = 0; }
  room(n) { const k = this.length; if ((this.length += n) > this.a.length) { const b = new Float32Array(Math.max(this.length, this.a.length * 2)); b.set(this.a); this.a = b; } return k; }
  push(...v) { let k = this.room(v.length); const a = this.a; for (let i = 0; i < v.length; i++) a[k++] = v[i]; }
  join(o) { const k = this.room(o.length); this.a.set(o.a.subarray(0, o.length), k); }
  cut() { return this.a.slice(0, this.length); }
}
/* 화면을 켠 뒤에 이어서 하는 일: 조금씩 나눠 하고, 그 사이에 놀이가 돌아간다. 난수는 따로 써서 언제 하든 같은 거리가 나온다 */
const Rest = {
  t: 0, out: 0,
  on(s) { this.out = seed; seed = s; this.t = performance.now(); },
  off() { const s = seed; seed = this.out; return s; },
  over() { return performance.now() - this.t > (G.shown ? 8 : 50); },
  async gap() { const s = this.off(); await new Promise(r => G.shown ? requestAnimationFrame(() => setTimeout(r, 0)) : setTimeout(r, 0)); this.on(s); },
};
const BOX = new T.BoxBufferGeometry(1, 1, 1), BOX4 = new T.Matrix4();
class Batch {
  constructor(n) { this.p = new Buf(n); this.n = new Buf(n); this.c = new Buf(n); this.u = new Buf(n ? n * 2 / 3 | 0 : 512); } // n: 처음 크기 어림
  add(geo, color, m) {
    const I = geo.index && geo.index.array, P = geo.attributes.position.array, N = geo.attributes.normal.array, U = geo.attributes.uv && geo.attributes.uv.array, n = I ? I.length : P.length / 3, k = this.p.room(n * 3), q = this.u.room(n * 2); this.n.room(n * 3); this.c.room(n * 3);
    const p = this.p.a, o = this.n.a, d = this.c.a, w = this.u.a, c = col(color), e = m && m.elements, f = m && M3.getNormalMatrix(m).elements;
    for (let i = 0; i < n; i++) {
      const s = I ? I[i] : i, j = s * 3, t = k + i * 3, x = P[j], y = P[j + 1], z = P[j + 2], a = N[j], b = N[j + 1], g = N[j + 2];
      if (m) {
        p[t] = e[0] * x + e[4] * y + e[8] * z + e[12]; p[t + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; p[t + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        const X = f[0] * a + f[3] * b + f[6] * g, Y = f[1] * a + f[4] * b + f[7] * g, Z = f[2] * a + f[5] * b + f[8] * g, l = Math.sqrt(X * X + Y * Y + Z * Z) || 1; o[t] = X / l; o[t + 1] = Y / l; o[t + 2] = Z / l;
      } else { p[t] = x; p[t + 1] = y; p[t + 2] = z; o[t] = a; o[t + 1] = b; o[t + 2] = g; }
      d[t] = c.r; d[t + 1] = c.g; d[t + 2] = c.b; if (U) { w[q + i * 2] = U[s * 2]; w[q + i * 2 + 1] = U[s * 2 + 1]; }
    }
    return this;
  }
  box(x0, y0, z0, x1, y1, z1, color, m) {
    const w = x1 - x0 || 1e-5, h = y1 - y0 || 1e-5, d = z1 - z0 || 1e-5; BOX4.set(w, 0, 0, (x0 + x1) / 2, 0, h, 0, (y0 + y1) / 2, 0, 0, d, (z0 + z1) / 2, 0, 0, 0, 1); if (m) BOX4.premultiply(m); return this.add(BOX, color, BOX4); // 상자 하나를 늘려 쓴다
  }
  // 밑면이 없는 상자
  lid(x0, y0, z0, x1, y1, z1, color, m) {
    const v = new T.Vector3(), q = (x, y, z) => { v.set(x, y, z); if (m) v.applyMatrix4(m); return [v.x, v.y, v.z]; }, n = (x, y, z) => { v.set(x, y, z); if (m) v.transformDirection(m); return [v.x, v.y, v.z]; };
    this.quad(q(x0, y0, z1), q(x1, y0, z1), q(x1, y1, z1), q(x0, y1, z1), n(0, 0, 1), color); this.quad(q(x1, y0, z0), q(x0, y0, z0), q(x0, y1, z0), q(x1, y1, z0), n(0, 0, -1), color); this.quad(q(x1, y0, z1), q(x1, y0, z0), q(x1, y1, z0), q(x1, y1, z1), n(1, 0, 0), color); this.quad(q(x0, y0, z0), q(x0, y0, z1), q(x0, y1, z1), q(x0, y1, z0), n(-1, 0, 0), color); return this.quad(q(x0, y1, z1), q(x1, y1, z1), q(x1, y1, z0), q(x0, y1, z0), n(0, 1, 0), color);
  }
  tri(a, b, c, n, color, ua = [0, 0], ub = [0, 0], uc = [0, 0]) {
    const k = col(color), i = this.p.room(9), j = this.u.room(6); this.n.room(9); this.c.room(9); const p = this.p.a, o = this.n.a, d = this.c.a, u = this.u.a;
    p[i] = a[0]; p[i + 1] = a[1]; p[i + 2] = a[2]; p[i + 3] = b[0]; p[i + 4] = b[1]; p[i + 5] = b[2]; p[i + 6] = c[0]; p[i + 7] = c[1]; p[i + 8] = c[2];
    for (let q = i; q < i + 9; q += 3) { o[q] = n[0]; o[q + 1] = n[1]; o[q + 2] = n[2]; d[q] = k.r; d[q + 1] = k.g; d[q + 2] = k.b; }
    u[j] = ua[0]; u[j + 1] = ua[1]; u[j + 2] = ub[0]; u[j + 3] = ub[1]; u[j + 4] = uc[0]; u[j + 5] = uc[1]; return this;
  }
  quad(a, b, c, d, n, color, ua, ub, uc, ud) { this.tri(a, b, c, n, color, ua, ub, uc); return this.tri(a, c, d, n, color, ua, uc, ud); }
  // 바닥에 눕힌 사각형 (노면 표시)
  flat(x0, z0, x1, z1, y, color, s = 1) {
    return this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], color, [x0 / s, -z1 / s], [x1 / s, -z1 / s], [x1 / s, -z0 / s], [x0 / s, -z0 / s]);
  }
  // 두 점을 잇는 띠
  strip(ax, az, bx, bz, w, y, color) {
    const L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L * w / 2, nz = (bx - ax) / L * w / 2;
    const q = [[ax + nx, y, az + nz], [bx + nx, y, bz + nz], [bx - nx, y, bz - nz], [ax - nx, y, az - nz]];
    return this.quad(q[0], q[1], q[2], q[3], [0, 1, 0], color);
  }
  // 외벽 한 칸: 네 꼭짓점, 무늬판 자리, 색, 아래·위 밝기
  cell(a, b, c, d, n, u, t, s0, s1) {
    let i = this.p.room(18), j = this.u.room(12); this.n.room(18); this.c.room(18); const p = this.p.a, o = this.n.a, e = this.c.a, w = this.u.a;
    for (let k = 0; k < 6; k++, i += 3, j += 2) { const v = k < 3 ? k : k === 3 ? 0 : k - 2, q = v === 0 ? a : v === 1 ? b : v === 2 ? c : d, s = v < 2 ? s0 : s1; p[i] = q[0]; p[i + 1] = q[1]; p[i + 2] = q[2]; o[i] = n[0]; o[i + 1] = n[1]; o[i + 2] = n[2]; e[i] = t[0] * s; e[i + 1] = t[1] * s; e[i + 2] = t[2] * s; w[j] = v === 1 || v === 2 ? u[2] : u[0]; w[j + 1] = v < 2 ? u[1] : u[3]; }
  }
  // 구역별로 나눈다
  chunks() {
    const m = new Map(), P = this.p.a, n = this.p.length;
    for (let i = 0; i < n; i += 9) { const x = (P[i] + P[i + 3] + P[i + 6]) / 3, z = (P[i + 2] + P[i + 5] + P[i + 8]) / 3, k = Math.abs(x) > 470 || z < -650 || z > 700 ? 100 + (z < -650 ? 0 : z > 700 ? 2 : 4) + (x < 0 ? 0 : 1) : Math.floor((z + 650) / 225) * 2 + (x < 0 ? 0 : 1); let l = m.get(k); if (!l) m.set(k, l = []); l.push(i); }
    return [...m].map(([k, l]) => { const g = pack(l, this); g.userData.far = k >= 100; return g; });
  }
  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(this.p.cut(), 3)); g.setAttribute('normal', new T.BufferAttribute(this.n.cut(), 3));
    g.setAttribute('color', new T.BufferAttribute(this.c.cut(), 3)); g.setAttribute('uv', new T.BufferAttribute(this.u.cut(), 2));
    return g;
  }
}
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
const tex = (c, repeat) => { const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 8; if (c.close) t.flipY = false; if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping; return t; };
const FONT = '"BRT Sign","Malgun Gothic","Apple SD Gothic Neo",sans-serif';
const area = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

/* 다각형 기둥: 벽은 side, 윗면은 top 에 담는다 */
function prism(poly, y0, y1, side, sideCol, top, topCol, o = {}) {
  let p = poly; if (area(p) < 0) p = [...p].reverse(); // 위에서 보아 바깥 법선이 (dz,-dx) 가 되도록
  const s = o.scale || 12.8; let run = 0;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-3, n = [(b[1] - a[1]) / L, 0, -(b[0] - a[0]) / L];
    const u0 = run / s, u1 = (run += L) / s, v0 = 0, v1 = (y1 - y0) / s;
    side.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], n, sideCol, [u1, v0], [u0, v0], [u0, v1], [u1, v1]);
  });
  const ty = y1 - (o.parapet || 0), ts = o.topScale || 4;
  const v = p.map(q => new T.Vector2(q[0], q[1]));
  T.ShapeUtils.triangulateShape(v, []).forEach(([a, b, c]) => {
    const P = [a, b, c].map(i => p[i]); if (area(P) > 0) P.reverse();
    top.tri(...P.map(q => [q[0], ty, q[1]]), [0, 1, 0], topCol, ...P.map(q => [q[0] / ts, -q[1] / ts]));
  });
}
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

// 화단과 난간이 있는 구간
const GREEN = [[-610, -432], [-418, -328], [-272, 272], [328, 610]];

/* ---------- 신호 표시면 ---------- */
const LENS = {}, LENS_ON = { value: new Float32Array(64) }; let lensN = 0;
const lensTex = {};
const HEX = { r: '#ff3b30', y: '#ffa726', g: '#29e06a' };
function drawBus(g, c) { // 전광 도트로 그린 버스 모양
  const m = ['00111111100', '01111111110', '01000000010', '11000000011', '11000000011', '01111111110', '01111111110', '01011111010', '01111111110', '01100000110'];
  g.fillStyle = c; m.forEach((r, y) => [...r].forEach((b, x) => { if (b === '1') { g.beginPath(); g.arc(13 + x * 10.2, 18 + y * 10, 4.2, 0, 7); g.fill(); } }));
}
function lensTexture(kind, c) {
  const k = kind + c; if (lensTex[k]) return lensTex[k];
  return lensTex[k] = tex(canvas(128, 128, g => {
    g.fillStyle = '#0b0d0e'; g.fillRect(0, 0, 128, 128); const h = HEX[c];
    if (kind === 'bus') drawBus(g, h);
    else if (kind === 'dot') { g.fillStyle = h; g.beginPath(); g.arc(64, 64, 50, 0, 7); g.fill(); }
    else if (kind === 'left' || kind === 'right') {
      g.translate(64, 64); if (kind === 'right') g.scale(-1, 1); g.fillStyle = h; g.fillRect(-18, -10, 60, 20); g.beginPath(); g.moveTo(-50, 0); g.lineTo(-10, -36); g.lineTo(-10, 36); g.fill();
    } else { // 보행자
      g.fillStyle = h; g.strokeStyle = h; g.lineWidth = 13; g.lineCap = 'round'; g.beginPath(); g.arc(64, 22, 12, 0, 7); g.fill(); g.beginPath();
      if (kind === 'stand') { g.moveTo(64, 46); g.lineTo(64, 78); g.moveTo(55, 78); g.lineTo(55, 114); g.moveTo(73, 78); g.lineTo(73, 114); g.moveTo(44, 48); g.lineTo(44, 76); g.moveTo(84, 48); g.lineTo(84, 76); }
      else { g.moveTo(64, 46); g.lineTo(62, 76); g.lineTo(42, 112); g.moveTo(62, 76); g.lineTo(84, 112); g.moveTo(64, 48); g.lineTo(38, 66); g.moveTo(64, 48); g.lineTo(90, 66); }
      g.stroke();
    }
  }));
}
// 같은 신호를 보여 주는 면은 재질 하나를 함께 쓴다
const lensMat = (node, mv, c, kind) => { const k = [node, mv, c, kind].join(); return LENS[k] || (LENS[k] = { sig: { node, mv, c }, kind, i: lensN++ }); };
const HEADS = { // [신호, 색, 그림]
  gen: [['nsT', 'r', 'dot'], ['nsT', 'y', 'dot'], ['nsL', 'g', 'left'], ['nsT', 'g', 'dot']],
  ew: [['ewT', 'r', 'dot'], ['ewT', 'y', 'dot'], ['ewL', 'g', 'left'], ['ewT', 'g', 'dot']],
  brt: [['brtT', 'r', 'bus'], ['brtT', 'y', 'bus'], ['brtT', 'g', 'bus']],
  brtR: [['brtR', 'r', 'bus'], ['brtR', 'y', 'bus'], ['brtR', 'g', 'right']],
};

/* ---------- 도시 만들기 ---------- */
async function buildCity(scene, art, step = () => { }) {
  let solid = new Batch(15e5), marks = new Batch(), pave = new Batch(), road = new Batch(), lot = new Batch(), glass = new Batch(), glow = new Batch(), wall = new Batch(9e5), roofs = new Batch(15e4), lawn = new Batch(), bush = new Batch(), grime = new Batch(), pool = new Batch();
  const board = new SignSheet(2048, LOW ? 2048 : 4096), paint = new SignSheet(1024, 1024), parked = [], wires = [], taken = [];
  const uvDec = i => [(i % 4 + .02) / 4, 1 - ((i >> 2) + .98) / 4, (i % 4 + .98) / 4, 1 - ((i >> 2) + .02) / 4];
  const decal = (i, x, z, w, l, ry = 0, y = .012) => { const [a, b, c, d] = uvDec(i), m = M4(x, y, z, ry), q = [[-w / 2, l / 2], [w / 2, l / 2], [w / 2, -l / 2], [-w / 2, -l / 2]].map(p => { const v = new T.Vector3(p[0], 0, p[1]).applyMatrix4(m); return [v.x, v.y, v.z]; }); grime.quad(...q, [0, 1, 0], '#ffffff', [a, b], [c, b], [c, d], [a, d]); };

  /* 건물 한 채. poly 바닥 모양, h 난간까지 높이, style 외벽(여럿이면 번갈아) */
  const cap = (p, y, b, color, ts) => T.ShapeUtils.triangulateShape(p.map(q => new T.Vector2(q[0], q[1])), []).forEach(t => { const P = t.map(i => p[i]); if (area(P) > 0) P.reverse(); b.tri(...P.map(q => [q[0], y, q[1]]), [0, 1, 0], color, ...P.map(q => [q[0] / ts, -q[1] / ts])); });
  const tower = (poly, h, style, roof = '#8f9189', o = {}) => {
    const p = area(poly) < 0 ? [...poly].reverse() : poly, sty = Array.isArray(style) ? style : [style], cur = CURTAIN.has(sty[0]), y0 = o.y0 ?? .15, par = o.par ?? (h - y0 > 6 ? 1 : .5), body = h - par;
    const edges = p.map((a, i) => { const b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-3, n = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; const main = Math.abs(mx) < 52 && n[0] * Math.sign(mx) < -.7, cross = Math.abs(mx) < 240 && [-300, 300].some(q => Math.abs(mz - q) < 44 && n[1] * Math.sign(mz - q) < -.7); return { a, b, L, n, mx, mz, front: o.front ?? (main || cross) }; });
    const any = edges.some(e => e.front), g1 = Math.min(any ? 4.2 : 3.5, body - y0), nf = body - y0 - g1 < 2.2 ? 0 : Math.max(1, Math.round((body - y0 - g1) / 3.35)), gh = nf ? g1 : body - y0, fh = nf ? (body - y0 - gh) / nf : 0;
    const lum = rnd(.8, 1), t = o.tint ? (c => [c.r, c.g, c.b])(col(o.tint)) : [lum * rnd(.97, 1.03), lum, lum * rnd(.94, 1.02)];
    for (const e of edges) {
      const n = Math.max(1, Math.round(e.L / (o.coarse ? 6.4 : 3.4))), blind = !e.front && !cur && !o.open && rnd() < .38, N = [e.n[0], 0, e.n[1]], door = Math.floor(rnd(n)); let shop = 0, left = 0;
      for (let i = 0; i < n; i++) {
        const lx = e.b[0] + (e.a[0] - e.b[0]) * i / n, lz = e.b[1] + (e.a[1] - e.b[1]) * i / n, rx = e.b[0] + (e.a[0] - e.b[0]) * (i + 1) / n, rz = e.b[1] + (e.a[1] - e.b[1]) * (i + 1) / n, S = sty[(i >> 1) % sty.length] * 8, thin = e.L / n < 1.6;
        const put = (ya, yb, c, s0, s1, crop) => { const u = cellUV(c); if (crop) u[1] = u[3] - (u[3] - u[1]) * crop; wall.cell([lx, ya, lz], [rx, ya, rz], [rx, yb, rz], [lx, yb, lz], N, u, t, s0, s1); };
        for (let f = 0; f <= nf; f++) {
          let c; const w = rnd();
          if (thin) c = S + (cur ? 0 : 5);
          else if (f === 0 && e.front && !o.noshop) { if (left-- <= 0) { left = rnd() < .4 ? 1 : 0; shop = w < .1 ? 13 + Math.floor(rnd(3)) : w < .2 ? 20 + Math.floor(rnd(2)) : w < .26 ? 18 : Math.floor(rnd(13)); } c = SHOP + (i === door && n > 2 ? 16 + Math.floor(rnd(2)) : shop); }
          else if (f === 0 && !cur && !o.open) c = i === door && w < .6 ? SHOP + (nf ? pick([16, 17, 18, 19]) : pick([22, 16])) : S + (w < .5 ? 5 : w < .75 ? 6 : 7);
          else if (blind) c = S + (w < .62 ? 5 : w < .84 ? 6 : 7);
          else c = S + (w < .08 && !cur ? 6 : Math.floor(rnd(5)));
          put(f ? y0 + gh + (f - 1) * fh : y0, f ? y0 + gh + f * fh : y0 + gh, c, f ? 1 : .6, 1);
        }
        if (par > 0) put(body, h, S + 5, 1, 1.02, par / 3.4);
      }
      const m = M4(e.mx, 0, e.mz, Math.atan2(e.n[0], e.n[1]));
      if (par > .3 && !o.coarse) solid.lid(-e.L / 2 - .06, h, -.24, e.L / 2 + .06, h + .1, .07, o.coping || '#b5b3ab', m);
      if (y0 < 1) { const [a, b, c, d] = uvDec(1), A = [e.a[0], .19, e.a[1]], Bq = [e.b[0], .19, e.b[1]], k = 1.5, ex = e.n[0] * k, ez = e.n[1] * k; grime.quad([Bq[0] + ex, .19, Bq[2] + ez], [A[0] + ex, .19, A[2] + ez], A, Bq, [0, 1, 0], '#ffffff', [a, b], [c, b], [c, d], [a, d]); }
      if (e.front && e.L > 5 && !o.noshop) dress(e, m, y0 + gh, nf, fh, h, sty[0]);
      else if (!cur && nf > 1 && e.L > 7 && y0 < 1 && !o.bare && Math.abs(e.mx) < 75 && rnd() < .5) for (let i = 0; i < 3; i++) { const x = rnd(-e.L / 2 + 1, e.L / 2 - 1.6), y = y0 + gh + Math.floor(rnd(nf)) * fh + .1; solid.lid(x, y, .02, x + .85, y + .62, .38, '#c3c6c2', m); }
    }
    cap(p, body, roofs, roof, 5); if (!o.bare && y0 < 1) clutter(p, body, any);
  };
  // 길가 벽: 층 띠, 가게 간판, 세로 간판, 옥상 광고판
  const at = (m, x, y, z, ry = 0) => m.clone().multiply(M4(x, y, z, ry));
  const dress = (e, m, g, nf, fh, h, st) => {
    const W = e.L, L0 = -W / 2, dark = [3, 5, 6, 10, 15].includes(st);
    solid.box(L0, g - .08, 0, W / 2, g + .06, .42, '#9b9a94', m); solid.box(L0, .15, 0, W / 2, .3, .36, '#98948b', m);
    for (let x = L0 + .2; x < W / 2 - 2;) { const w = Math.min(rnd(3.4, 7.6), W / 2 - .2 - x), s = pick(SHOPS); solid.box(x, g - 1.02, 0, x + w - .12, g - .1, .3, '#4a4c4d', m); board.add({ t: s[0], bg: s[1], fg: s[2], sub: w > 4.6 ? s[3] : undefined }, at(m, x + w / 2 - .06, g - .56, .315), w - .16, .86); if (rnd() < .22) solid.box(x + .1, g - 1.12, .3, x + w - .2, g - 1.04, 1.25, pick(['#a33a2c', '#2f5f8d', '#3c6e4a', '#6f6a60']), m); x += w; }
    for (let f = 1; f <= Math.min(nf, 5); f++) { if (W > 6 && rnd() < .2) { const q = pick(FILMS), w = Math.min(W * .86, 9.5), y = g + (f - .5) * fh - .1; solid.box(-w / 2, y - .62, 0, w / 2, y + .62, .05, '#d9dbd8', m); board.add({ t: q[0], bg: '#f3f4f1', fg: q[1], plain: 1 }, at(m, 0, y, .06), w - .04, 1.2); continue; } if (rnd() > (f < 3 ? .62 : .4)) continue; const s = pick(SHOPS), w = Math.min(W * rnd(.4, .85), 8), x = rnd(L0 + w / 2 + .2, W / 2 - w / 2 - .2), y = g + (f - 1) * fh + .5, letters = rnd() < .38; if (!letters) solid.box(x - w / 2, y - .38, 0, x + w / 2, y + .38, .16, '#5a5c5c', m); board.add(letters ? { t: s[0], fg: dark ? '#f4f4ee' : pick(['#1f3f77', '#8a1f1a', '#26302c']) } : { t: s[0], bg: s[1], fg: s[2] }, at(m, x, y, letters ? .06 : .175), w - .06, .72); }
    if (nf && W > 7) for (const sd of rnd() < .35 ? [-1, 1] : [rnd() < .5 ? -1 : 1]) { const s = pick(SHOPS), hh = Math.min(h - g - .6, rnd(2.6, 5.4)); if (hh < 2) break; const x = sd * (W / 2 - .35), y = g + .45 + hh / 2; solid.box(x - .12, y - hh / 2, .22, x + .12, y + hh / 2, 1.12, '#d8d8d3', m); for (const q of [-1, 1]) board.add({ t: s[0].replace(/ /g, '').slice(0, 6), v: 1, bg: s[1], fg: s[2] }, at(m, x + q * .13, y, .67, q * Math.PI / 2), .86, hh - .06); for (const q of [.3, -.3]) solid.box(x - .03, y + hh * q, 0, x + .03, y + hh * q + .06, .22, '#50565a', m); }
    if (h > 11 && W > 9 && rnd() < .3) { const b = pick(BILLS), w = Math.min(W * .8, 10), y = h + .9; solid.box(-w / 2, y, -.9, w / 2, y + 3.4, -.6, '#4d5356', m); for (const x of [-w * .35, 0, w * .35]) { solid.box(x - .07, h - .9, -.8, x + .07, y, -.68, '#60686c', m); solid.box(x - .05, h - .9, -2.2, x + .05, h - .8, -.8, '#60686c', m); } board.add({ t: b[0], sub: b[1], bg: b[2], c2: b[3], fg: '#ffffff', bill: 1 }, at(m, 0, y + 1.7, -.585), w - .16, 3.24); }
  };
  // 옥상: 옥탑, 물탱크, 실외기, 안테나
  const clutter = (p, y, front) => {
    const A = Math.abs(area(p)); if (A < 70) return; const cx = p.reduce((s, q) => s + q[0], 0) / p.length, cz = p.reduce((s, q) => s + q[1], 0) / p.length, spot = k => { const q = pick(p); return [cx + (q[0] - cx) * k, cz + (q[1] - cz) * k]; };
    if (rnd() < .8) { const [x, z] = spot(rnd(.1, .4)); tower(rect(x - 1.8, z - 2.2, x + 1.8, z + 2.2), y + 2.7, pick([ST.stucco, ST.tile]), '#8b8f88', { y0: y, par: .15, front: false }); }
    if (rnd() < .6) { const [x, z] = spot(.5), c = pick(['#d3b13c', '#3d74a6', '#c9cbc6']); solid.add(new T.CylinderBufferGeometry(.95, .95, 1.7, 10), c, M4(x, y + 1.35, z)); solid.add(new T.CylinderBufferGeometry(.3, .95, .25, 10), c, M4(x, y + 2.32, z)); solid.lid(x - .9, y, z - .9, x + .9, y + .5, z + .9, '#8c8d88'); }
    const [ax, az] = spot(.55); for (let i = 0; i < Math.min(7, A / 60); i++) { const x = ax + i % 4 * 1.15, z = az + (i >> 2) * 1.2; if (Math.abs(x - cx) > 9) break; solid.lid(x, y + .15, z, x + .9, y + 1.25, z + .75, '#c8cac5'); }
    if (front && rnd() < .4) { const [x, z] = spot(.3); solid.box(x - .04, y, z - .04, x + .04, y + 6, z + .04, '#8a9094'); for (const q of [4.4, 5.2, 5.8]) solid.box(x - .7, y + q, z - .02, x + .7, y + q + .04, z + .02, '#8a9094'); }
  };
  const bld = (poly, h, style, roof, o) => tower(poly, h, style, roof, o);
  const hedge = (x0, z0, z1, w, h) => {
    const n = Math.max(3, Math.round((z1 - z0) / .9)), S = 7, ring = i => { const e = i === 0 || i === n ? .42 : i === 1 || i === n - 1 ? .88 : 1, z = z0 + (z1 - z0) * i / n, r = []; for (let k = 0; k <= S; k++) { const a = Math.PI * k / S, q = 1 + rnd(-.06, .06), nx = -Math.cos(a), ny = Math.sin(a); r.push({ p: [x0 + Math.sign(nx) * Math.abs(nx) ** .7 * w / 2 * e * q, .1 + ny ** .6 * h * e * q, z], n: [nx * .9, .35 + ny * .65, i === 0 ? -.8 : i === n ? .8 : 0], u: [i * .85, k * .26] }); } return r; };
    const put = v => { bush.p.push(...v.p); bush.n.push(...v.n); bush.u.push(...v.u); const s = .52 + .3 * Math.min(1, v.p[1] / h); bush.c.push(s * .86, s, s * .55); };
    let a = ring(0); const cap = (r, f) => { const m = { p: [x0, h * .25, r[0].p[2] + (f ? .12 : -.12)], n: [0, .3, f ? 1 : -1], u: [0, .9] }; for (let k = 0; k < S; k++) (f ? [m, r[k + 1], r[k]] : [m, r[k], r[k + 1]]).forEach(put); }; cap(a, 0);
    for (let i = 1; i <= n; i++) { const b = ring(i); for (let k = 0; k < S; k++) [a[k], b[k], b[k + 1], a[k], b[k + 1], a[k + 1]].forEach(put); a = b; } cap(a, 1);
  };

  /* 땅과 도로 */
  const earth = new Batch(); earth.flat(-1600, -1700, 1600, 1700, -.6, '#8f9a72', 14);
  road.flat(-HALF, -1500, HALF, 1500, 0, '#ffffff', 5);
  for (const z of [-300, 300]) { road.flat(-1000, z - CW, -HALF, z + CW, 0, '#ffffff', 5); road.flat(HALF, z - CW, 1000, z + CW, 0, '#ffffff', 5); for (const x of [-26, HALF]) for (const q of [z - 20, z + CW]) road.flat(x, q, x + 6, q + 6, 0, '#ffffff', 5); }
  const blockPoly = (s, z0, z1, r0, r1) => {
    const p = [[s * 1000, z0]], arc = (zc, sg) => { for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI / 2; p.push(sg > 0 ? [s * (25 - 5 * Math.sin(a)), zc + 5 - 5 * Math.cos(a)] : [s * (25 - 5 * Math.cos(a)), zc - 5 + 5 * Math.sin(a)]); } };
    r0 ? arc(z0, 1) : p.push([s * HALF, z0]); r1 ? arc(z1, -1) : p.push([s * HALF, z1]); p.push([s * 1000, z1]); return p;
  };
  for (const s of [-1, 1]) for (const [a, b, r0, r1] of [[-1500, -314, 0, 1], [-286, 286, 1, 1], [314, 1500, 1, 0]]) {
    prism(blockPoly(s, a, b, r0, r1), -.5, .15, solid, '#a7a59d', pave, '#ffffff', { topScale: 2 });
    const x0 = s > 0 ? 29 : -1000, x1 = s > 0 ? 1000 : -29; lot.flat(x0, a + (r0 ? 6.5 : 0), x1, b - (r1 ? 6.5 : 0), .17, '#8f8c84', 5);
    // 화강석 경계석, 붉은 자전거길, 점자블록
    const c0 = r0 ? a + 11 : a, c1 = r1 ? b - 11 : b, band = (u, v, y, c, bt) => bt.flat(Math.min(s * u, s * v), c0, Math.max(s * u, s * v), c1, y, c, 3); band(20, 20.32, .165, '#b9b7af', solid); band(23.5, 24.9, .175, '#8d5243', lot); band(23.4, 23.5, .18, '#c9c6bd', lot); band(24.9, 25, .18, '#c9c6bd', lot); band(26.6, 26.9, .18, '#bd9a3c', lot);
  }
  // 가련광장 남서쪽 텃밭, 북서쪽 풀밭
  lawn.flat(-120, -279, -30, -110, .3, '#a9b77c', 5); lawn.flat(-60, -640, -30, -412, .3, '#b3b884', 5);
  for (let i = 0; i < 26; i++) lawn.box(-112 + (i % 13) * 3, .2, -262 + Math.floor(i / 13) * 26, -110.4 + (i % 13) * 3, .5, -240 + Math.floor(i / 13) * 26, i % 2 ? '#7f9a4f' : '#a2b468');
  for (let i = 0; i < 36; i++) rnd(); // 배치 난수 순서를 지킨다
  // 바퀴 자국, 맨홀, 빗물받이
  for (const s of [-1, 1]) for (const x of LANES) for (const q of [-.82, .82]) for (const [a, b] of [[-620, 620]]) for (let z = a; z < b; z += 40) decal(0, s * x + q, z + 20, .85, 40);
  for (const s of [-1, 1]) for (const q of [-.95, .95]) for (let z = -620; z < 620; z += 40) decal(0, s * BUSX + q, z + 20, .8, 40);
  for (let i = 0; i < 1140; i++) rnd(); // 배치 난수 순서를 지킨다
  
  for (let i = 0; i < 60; i++) decal(6, pick([-1, 1]) * pick(LANES), rnd(-600, 600), 2.2, rnd(2, 5));
  for (let i = 0; i < 44; i++) decal(3, pick([-1, 1]) * (pick(LANES) + rnd(-1, 1)), rnd(-600, 600), .78, .78, rnd(6), .016);
  for (const s of [-1, 1]) for (let z = -600; z < 610; z += 26) if (![-300, 300].some(n => Math.abs(z - n) < 26)) decal(4, s * 19.72, z, .42, .8, 0, .034);

  await breath(); step(.1);
  /* 노면 표시 */
  const Y = .025, W = '#f1f1ec', BL = '#1689dd', YL = '#e3a516', PK = '#e79bb0', BR = '#93513f';
  const inX = z => [-300, 300].some(n => Math.abs(z - n) < 25.2) || Math.abs(z + 425) < 8;
  const runs = (a, b, f) => { let s = null; for (let z = a; z <= b; z += .5) { const ok = !inX(z); if (ok && s === null) s = z; if ((!ok || z >= b) && s !== null) { f(s, z); s = null; } } };
  runs(-1100, 1100, (a, b) => {
    for (const x of [-.16, .16]) marks.flat(x - .07, a, x + .07, b, Y, YL);
    for (const s of [-1, 1]) {
      { const cut = STATIONS.filter(q => q.side === s && q.z0 < b && q.z1 > a).sort((p, q) => p.z0 - q.z0); let z = a; for (const q of [...cut.map(q => [q.z0 - 3, q.z1 + 3]), [b, b]]) { if (q[0] > z) for (const d of [0, .3]) marks.flat(s * (3.42 - d) - .06, z, s * (3.42 - d) + .06, Math.min(b, q[0]), Y, BL); z = Math.max(z, q[1]); } }
      marks.flat(s * 7.15 - .07, a, s * 7.15 + .07, b, Y, BL); marks.flat(s * 19.6 - .07, a, s * 19.6 + .07, b, Y, YL);
      for (const x of [10.17, 13.32, 16.47]) for (let z = a; z < b - 3; z += 8) marks.flat(s * x - .07, z, s * x + .07, z + 3, Y, W);
    }
  });
  const crossNS = (z, dir) => { // 기린대로를 가로지르는 횡단보도 (엇갈린 두 줄)
    for (let i = 0; i < 43; i++) { const x = -19.4 + i * .92; marks.flat(x, z - 3, x + .46, z, Y, W); marks.flat(x + .46, z, x + .92, z + 3, Y, W); }
    if (dir) marks.flat(-19.6, z - dir * 4.8 - .7, 19.6, z - dir * 4.8 + .7, Y, BR);
  };
  const stop = (x0, x1, z) => marks.flat(x0, z - .25, x1, z + .25, Y, W);
  for (const n of [-300, 300]) {
    crossNS(n - 19, -1); crossNS(n + 19, 1);
    stop(-19.5, -7.2, n - 25); stop(7.2, 19.5, n + 25);
    stop(-3.4, -.4, n - 25);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 30; i++) { const z = n - 13.6 + i * .92; marks.flat(s * 25 - 3, z, s * 25, z + .46, Y, W); marks.flat(s * 25, z + .46, s * 25 + 3, z + .92, Y, W); }
      marks.flat(s * 20.4 - .7, n - 13.6, s * 20.4 + .7, n + 13.6, Y, BR);
      const o = s < 0 ? 1 : -1; marks.flat(s * 31 - .25, o > 0 ? n + .4 : n - 13.6, s * 31 + .25, o > 0 ? n + 13.6 : n - .4, Y, W);
      const a = s < 0 ? -430 : 31, b = s < 0 ? -31 : 430;
      for (const d of [-.16, .16]) marks.flat(a, n + d - .07, b, n + d + .07, Y, YL);
      for (const d of [3.4, 6.7, 10]) for (const q of [-1, 1]) for (let x = a; x < b - 3; x += 8) marks.flat(x, n + q * d - .07, x + 3, n + q * d + .07, Y, W);
    }
    // 교차로 안 버스 주행 유도선(파랑)과 주행방향 유도선(분홍)
    for (let z = n - 13; z < n + 13; z += 3) { for (const x of [-3.4, 3.4]) marks.flat(x - .1, z, x + .1, z + 1.7, Y, BL); for (const x of [-.2, .2]) marks.flat(x - .06, z, x + .06, z + 1.7, Y, W); }
    for (const x of [13.32, 16.47]) marks.flat(x - .22, n - 24, x + .22, n + 24, Y + .004, PK);
  }
  crossNS(-425, 0); stop(-19.5, -.4, -432); stop(.4, 19.5, -418);
  // 버스 정지선: 일반차 정지선보다 뒤쪽
  stop(.4, 6.9, -251); stop(.4, 3.4, 325);
  // 버스 우회전 유도선
  const rp = busRightPath(); for (let s = 175 - 0; s < rp.len; s += 1) { const a = rp.at(s), b = rp.at(s + 1.05); if (a.z < -251 && a.x < 40) marks.strip(a.x, a.z, b.x, b.z, .42, Y + .006, '#5cc3f2'); }
  // 유턴 구역 점선
  for (let z = -273; z < -254; z += 2) for (const x of [-.16, .16]) marks.flat(x - .1, z, x + .1, z + 1.1, Y + .006, W);
  for (let i = 0; i < 14; i += 2) { const a = Math.PI * i / 14, b = Math.PI * (i + 1) / 14; marks.strip(8.6 * Math.cos(a), -262 - 8.6 * Math.sin(a), 8.6 * Math.cos(b), -262 - 8.6 * Math.sin(b), .16, Y + .006, W); }
  // 화살표
  const arrow = (x, z, dir, kind) => {
    const m = M4(x, 0, z, dir > 0 ? Math.PI : 0), g = (pts) => { for (let i = 1; i < pts.length - 1; i++) { const P = [pts[0], pts[i], pts[i + 1]].map(q => { const v = new T.Vector3(q[0], Y + .003, q[1]).applyMatrix4(m); return [v.x, v.y, v.z]; }); marks.tri(P[0], P[1], P[2], [0, 1, 0], W); } };
    if (kind !== 'left') { g([[-.09, 2.4], [.09, 2.4], [.09, -1], [-.09, -1]]); g([[-.42, -1], [.42, -1], [0, -2.6]]); }
    if (kind === 'left') { g([[-.09, 2.4], [.09, 2.4], [.09, -.9], [-.09, -.9]]); g([[-.7, -.72], [.09, -.72], [.09, -.95], [-.7, -.95]]); g([[-.7, -.3], [-.7, -1.4], [-1.45, -.84]]); }
    if (kind === 'right') { g([[.09, .3], [.8, .3], [.8, .05], [.09, .05]]); g([[.8, .72], [1.5, .18], [.8, -.4]]); }
  };
  for (const n of [-300, 300]) for (const d of [34, 58]) { LANES.forEach((x, i) => { const k = i === 0 ? 'left' : i === 3 ? 'right' : ''; arrow(x, n + d, -1, k); arrow(-x, n - d, 1, k); }); }
  for (const z of [-200, -60, 60, 180]) { arrow(1.75, z, -1); arrow(-1.75, z, 1); }
  arrow(POCKET, -222, -1, 'right');

  /* 노면 글자 */
  const roadText = (lines, x, z, dir, w, h, color = '#f4f4ee') => { const m = new T.Matrix4().makeRotationY(dir > 0 ? Math.PI : 0); m.multiply(new T.Matrix4().makeRotationX(-Math.PI / 2)); m.setPosition(x, .035, z); paint.add({ lines, fg: color }, m, w, h); };
  for (const z of [-232, -120, 100, 205]) roadText(['24시간', '버스', '전용'], 1.8, z, -1, 2.6, 8);
  for (const z of [-385, -190, 0, 160, 400]) roadText(['24시간', '버스', '전용'], -1.8, z, 1, 2.6, 8);
  roadText(['버스', '우회전'], POCKET, -208, -1, 2.7, 6);
  for (const s of STATIONS) s.fronts.forEach((z, i) => roadText([String(i + 1)], -s.side * -1.8, z - s.dir * 6, s.dir, 1.6, 2.6));

  /* 중앙 교통섬 */
  const curb = '#b9b7af', trees = [];
  for (const [s, z0, z1, k] of ISLANDS) {
    const a = s > 0 ? 3.55 : -7, b = s > 0 ? 7 : -3.55;
    if (k === 'g') {
      solid.box(a, 0, z0, b, .2, z1, curb); lawn.box(a + .18, .2, z0 + .3, b - .18, .3, z1 - .3, '#a2ad78'); lawn.flat(a + .18, z0 + .3, b - .18, z1 - .3, .31, '#b0ba84', 2.2);
      for (let z = z0 + 5; z < z1 - 3; z += rnd(7, 10)) { trees.push([(a + b) / 2, z, rnd(.46, .64), 1]); if (rnd() < .7) hedge((a + b) / 2, z + 1.6, Math.min(z + rnd(4, 6), z1 - .6), 1.5, .75); }
    } else if (k === 'r') {
      // 횡단보도가 지나는 곳은 턱을 낮춘다
      solid.box(a, 0, z0, b, .06, z1, '#aba69a'); marks.flat(a + .2, z0 + .3, a + .6, z1 - .3, .08, '#d9a92f'); marks.flat(b - .6, z0 + .3, b - .2, z1 - .3, .08, '#d9a92f');
    }
  }
  const sign = (text, w, h, x, y, z, ry, bg = '#17395f', fg = '#ffffff', glowing) => board.add({ t: text, bg, fg, plain: 1 }, M4(x, y, z, ry), w, h, glowing);
  const rod = (a, b, r, k, n = 7, B = solid) => { const A = new T.Vector3(...a), d = new T.Vector3(...b).sub(A), l = d.length(); B.add(new T.CylinderBufferGeometry(r, r, l, n), k, new T.Matrix4().compose(A.addScaledVector(d, .5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()), new T.Vector3(1, 1, 1))); };
  const lay = (d, x, z, ry, w, h, y = .318) => { const m = new T.Matrix4().makeRotationY(ry); m.multiply(new T.Matrix4().makeRotationX(-Math.PI / 2)); m.setPosition(x, y, z); board.add(d, m, w, h); };
  /* 중앙 승강장. u 는 버스 쪽 턱에서 잰 거리 */
  for (const st of STATIONS) {
    const s = st.side, X = u => s * (3.55 + u), bx = (u0, y0, z0, u1, y1, z1, k, B = solid) => B.box(Math.min(X(u0), X(u1)), y0, z0, Math.max(X(u0), X(u1)), y1, z1, k), { z0, z1 } = st, W = 3.45, face = s > 0 ? -Math.PI / 2 : Math.PI / 2, along = st.dir > 0 ? 0 : Math.PI, DK = '#1c2226', AL = '#c9d0d2', WD = '#b98553', WH = '#f1f3f1', qn = (B, q, n, k) => { const a = new T.Vector3(...q[1]).sub(new T.Vector3(...q[0])).cross(new T.Vector3(...q[2]).sub(new T.Vector3(...q[0]))); return B.quad(...(a.dot(new T.Vector3(...n)) < 0 ? [...q].reverse() : q), n, k, [0, 0], [1, 0], [1, 1], [0, 1]); };
    const e = st.ramp, lo = e > 0 ? z0 : z0 + 3, hi = e > 0 ? z1 - 3 : z1, za = e > 0 ? hi : lo, zb = e > 0 ? z1 : z0;
    // 바닥, 밝은 턱돌, 고무 완충대, 점자블록
    bx(0, 0, lo, W, .3, hi, '#c3c1b9'); lot.flat(Math.min(X(.34), X(W - .02)), lo, Math.max(X(.34), X(W - .02)), hi, .305, '#dcdad3', 3); for (let z = lo + 1.2; z < hi; z += 1.2) bx(.78, .3, z - .008, W - .1, .3065, z + .008, '#8f8f89'); for (const u of [1.62, 2.46]) bx(u, .3, lo, u + .016, .3065, hi, '#8f8f89'); bx(0, .3, lo, .34, .312, hi, '#e6e4dc'); bx(-.05, .1, lo + 1, 0, .24, hi - 1, '#22282c');
    marks.flat(Math.min(X(.42), X(.72)), lo + .6, Math.max(X(.42), X(.72)), hi - .6, .322, '#e8b321'); for (let z = lo + .7; z < hi - .7; z += .3) for (const u of [.49, .57, .65]) marks.flat(X(u) - .022, z, X(u) + .022, z + .1, .325, '#b98a12');
    // 끝 경사로: 횡단보도에서 턱 없이 올라온다
    { const A = X(0), B = X(W), l = Math.min(A, B), r = Math.max(A, B), P = (x, z, y) => [x, y, z], n = [0, .99, e > 0 ? .08 : -.08], q = e > 0 ? [P(l, zb, .065), P(r, zb, .065), P(r, za, .306), P(l, za, .306)] : [P(l, za, .306), P(r, za, .306), P(r, zb, .065), P(l, zb, .065)]; qn(solid, q, n, '#cfcdc6'); for (const x of [l, r]) { solid.quad(P(x, za, 0), P(x, zb, 0), P(x, zb, .065), P(x, za, .306), [x === l ? -1 : 1, 0, 0], '#c3c1b9'); solid.quad(P(x, za, .306), P(x, zb, .065), P(x, zb, 0), P(x, za, 0), [x === l ? -1 : 1, 0, 0], '#c3c1b9'); } for (const u of [.1, W - .1]) { rod([X(u), .3, za], [X(u), 1.2, za], .028, AL); rod([X(u), .06, zb - e * .15], [X(u), .97, zb - e * .15], .028, AL); rod([X(u), 1.2, za], [X(u), .97, zb - e * .15], .028, AL); rod([X(u), .8, za], [X(u), .57, zb - e * .15], .02, AL); } lay({ k: 'wc' }, X(1.7), (za + zb) / 2, e > 0 ? 0 : Math.PI, .9, .9, .2 + .005); }
    // 뒤쪽 유리벽
    for (let z = lo + .6; z <= hi - .4; z += 2.35) bx(W - .17, .3, z - .035, W - .09, 2.35, z + .035, DK); bx(W - .17, 2.32, lo + .6, W - .09, 2.4, hi - .6, DK); bx(W - .17, .42, lo + .6, W - .09, .48, hi - .6, DK); bx(W - .145, .48, lo + .6, W - .115, 2.32, hi - .6, '#a9c6d0', glass); for (const y of [1.12, 1.2, 1.28]) bx(W - .15, y, lo + .6, W - .11, y + .035, hi - .6, '#dfe7ea');
    // 지붕: 안쪽이 들린 얇은 날개
    const r0 = lo + 1.6, r1 = hi - 1.6, prof = [[W + .02, 2.98], [2.9, 2.93], [2.3, 2.95], [1.7, 3.02], [1.1, 3.13], [.6, 3.25], [.14, 3.4]], N = prof.length, th = i => .05 + .13 * Math.sin(Math.PI * i / (N - 1));
    for (let i = 0; i < N - 1; i++) { const [a, ya] = prof[i], [b, yb] = prof[i + 1], g = .012; qn(solid, [[X(a), ya + th(i), r1], [X(b), yb + th(i + 1), r1], [X(b), yb + th(i + 1), r0], [X(a), ya + th(i), r0]], [0, 1, 0], WH); qn(solid, [[X(a), ya + .03, r1], [X(b), yb + .03, r1], [X(b), yb + .03, r0], [X(a), ya + .03, r0]], [0, -1, 0], '#5a4330'); for (let k = 0; k < 3; k++) { const m = t => [a + (b - a) * t, ya + (yb - ya) * t], [u0, y0] = m(k / 3 + g), [u1, y1] = m((k + 1) / 3 - g * 2); qn(solid, [[X(u0), y0, r1], [X(u1), y1, r1], [X(u1), y1, r0], [X(u0), y0, r0]], [0, -1, 0], (i * 3 + k) % 2 ? '#e2b27c' : '#d6a26a'); } for (const z of [r0, r1]) qn(solid, [[X(a), ya, z], [X(b), yb, z], [X(b), yb + th(i + 1), z], [X(a), ya + th(i), z]], [0, 0, z === r0 ? -1 : 1], WH); }
    bx(.1, 3.4, r0, .15, 3.45, r1, '#c9fff0', glow); bx(W, 2.98, r0, W + .05, 3.03, r1, '#c9fff0', glow); for (const u of [.98, 2.35]) bx(u, u > 2 ? 2.925 : 3.12, r0 + .4, u + .05, u > 2 ? 2.94 : 3.14, r1 - .4, '#fff4dc', glow);
    for (let z = r0 + 2; z < r1 - 1; z += (r1 - r0 - 4) / 5) { const m = M4(X(W - .42), 0, z); rod([X(W - .42), .3, z], [X(W - .42), 2.0, z], .06, DK, 12); for (const q of [-.9, .9]) { rod([X(W - .42), 1.95, z], [X(1.3), 3.08, z + q], .034, DK, 8); rod([X(W - .42), 1.95, z], [X(W - .2), 2.95, z + q], .03, DK, 8); } solid.add(new T.CylinderBufferGeometry(.13, .13, .03, 14), DK, M4(X(W - .42), .32, z)); }
    // 정류장 이름 기둥
    { const z = e > 0 ? lo + .95 : hi - .95; bx(W - .75, .3, z - .11, W - .1, 4.5, z + .11, DK); bx(W - .78, .3, z - .12, W - .75, 4.5, z + .12, '#58c3a0', glow); for (const q of [0, 1]) board.add({ k: 'pylon', t: st.name.replace(' 정류장', '') }, M4(X(W - .425), 2.4, z + (q ? .118 : -.118), q ? 0 : Math.PI), .6, 4, 1); }
    // 이름띠, 도착 안내기, 노선도
    const zc = (z0 + z1) / 2, sg = (d, u, y, z, w, h, ry = face, gl) => board.add(d, M4(X(u) - s * (ry === face ? .006 : 0), y, z, ry), w, h, gl);
    for (const q of [-7, 7]) board.add({ t: st.name, bg: '#0a5540', fg: '#ffffff', plain: 1 }, M4(X(W - .08), 2.2, zc + q, -face), 2.2, .2);
    for (const z of [r0 + 5.5, r1 - 5.5]) { rod([X(1.3), 2.84, z], [X(1.3), 3.12, z], .015, DK); rod([X(2.0), 2.84, z], [X(2.0), 3.0, z], .015, DK); bx(.98, 2.32, z - .045, 2.32, 2.86, z + .045, '#0b1014'); for (const q of [0, 1]) board.add({ k: 'bit' }, M4(X(1.65), 2.59, z + (q ? .052 : -.052), q ? 0 : Math.PI), 1.28, .48, 1); }
    for (const [z, k] of [[zc - 6.2, 'route'], [zc + 6.2, 'poster'], [r0 + 1.9, 'poster2'], [r1 - 1.9, 'route']]) { bx(W - .3, .55, z - .72, W - .2, 2.25, z + .72, DK); board.add({ k }, M4(X(W - .306), 1.4, z, face), 1.3, 1.56, 1); }
    // 냉난방 쉼터
    { const a = zc - 3.4, b = zc + 3.4, U = 1.4, V = W - .2; for (const z of [a, b]) { bx(U, .33, z - .02, V, 2.75, z + .02, '#a9c6d0', glass); bx(U, .3, z - .04, V, .4, z + .04, AL); bx(U, 2.72, z - .04, V, 2.82, z + .04, AL); } for (const [p, q] of [[a, zc - .75], [zc + .75, b]]) { bx(U - .02, .4, p, U + .02, 2.72, q, '#a9c6d0', glass); bx(U - .04, .3, p, U + .04, .4, q, AL); } bx(U - .06, 2.55, a, U + .06, 2.82, b, DK); for (const z of [a, zc - .75, zc + .75, b, (a + zc - .75) / 2, (b + zc + .75) / 2]) bx(U - .045, .3, z - .04, U + .045, 2.8, z + .04, AL); bx(U - .1, .42, zc + .72, U - .06, 2.48, zc + 2.1, '#a9c6d0', glass); bx(U, 2.82, a - .05, V, 2.88, b + .05, '#dfe3e2'); sg({ t: '냉난방 쉼터', bg: '#1c2226', fg: '#8ff0cd', plain: 1 }, U - .062, 2.685, zc, 1.5, .2, face, 1); bx(U + .3, 2.76, zc - 1.6, V - .4, 2.8, zc + 1.6, '#fff4dc', glow);  }
    for (let z = r0 + 3; z < r1 - 2; z += 6) { const a = Math.min(X(.1), X(W)), b = Math.max(X(.1), X(W)); pool.flat(a, z - 4, b, z + 4, .33, '#fff1d8', 1); (pool.u.length -= 12, pool.u.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1)); }
    // 등받이 의자
    const bench = z => { for (const u of [2.52, 2.66, 2.8]) bx(u, .72, z - .85, u + .11, .755, z + .85, WD); for (const y of [.92, 1.06]) bx(2.95, y, z - .85, 2.985, y + .1, z + .85, WD); for (const q of [-.8, 0, .8]) { bx(2.55, .3, z + q - .025, 2.6, .72, z + q + .025, DK); bx(2.93, .3, z + q - .025, 2.98, 1.16, z + q + .025, DK); bx(2.52, .69, z + q - .025, 2.98, .72, z + q + .025, DK); bx(2.54, .93, z + q - .025, 2.96, .96, z + q + .025, DK); } };
    st.benches = [zc - 2.1, zc + 2.1, zc - 9, zc + 9]; st.benches.forEach(bench);
    // 승차 위치마다: 번호 기둥, 바닥 안내, 휠체어 기다리는 자리
    st.fronts.forEach((z, i) => { const d = st.dir, zf = z - d * 1.6, zm = z - d * 6.15, za = z + d * .35; bx(.9, .3, za - .045, 1.2, 2.35, za + .045, DK); bx(.875, .3, za - .05, .9, 2.35, za + .05, '#58c3a0', glow); for (const q of [0, 1]) board.add({ k: 'bay', t: String(i + 1) }, M4(X(1.05), 1.66, za + (q ? .052 : -.052), q ? 0 : Math.PI), .28, 1.3, 1);
      lay({ k: 'here', t: `${i + 1}번 승차` }, X(1.12), zf, -face, 1.2, .6); lay({ k: 'wc' }, X(1.3), zm, -face, .95, .95); });
    // 휴지통과 화분
    for (const q of [-13, 13]) { solid.add(new T.CylinderBufferGeometry(.2, .18, .75, 12), '#6d767b', M4(X(2.75), .68, zc + q)); bx(2.5, .3, zc + q + .6, 3.0, .7, zc + q + 2, '#8d8f8a'); lawn.box(Math.min(X(2.54), X(2.96)), .68, zc + q + .64, Math.max(X(2.54), X(2.96)), .95, zc + q + 1.96, '#7f9a4f'); }
  }

  await breath(); step(.2);
  /* 신호등: 같은 불은 한 덩어리로 합쳐 그린다 */
  const lensGeo = new T.PlaneBufferGeometry(1, 1), lensB = new Map(), lens = (mat, m, x, y, z, ry, w, h) => { if (!lensB.has(mat)) lensB.set(mat, new Batch()); const v = new T.Vector3(x, y, z).applyMatrix4(m); lensB.get(mat).add(lensGeo, '#ffffff', M4(v.x, v.y, v.z, ry, w, h, 1)); };
  const head = (kind, node, x, y, z, ry, size = .52) => {
    const L = HEADS[kind], w = L.length * size + .1, m = M4(x, y, z, ry);
    solid.box(-w / 2, -size / 2 - .07, -.2, w / 2, size / 2 + .07, -.01, '#0b0d0e', m); solid.box(-w / 2 - .08, -size / 2 - .15, -.24, w / 2 + .08, size / 2 + .15, -.18, kind[0] === 'b' ? '#1689dd' : '#20262b', m); if (kind[0] === 'b') solid.box(-w / 2 - .07, -size / 2 - .14, -.27, w / 2 + .07, size / 2 + .14, -.235, '#20262b', m);
    L.forEach(([mv, c, k], i) => { const X = (i - (L.length - 1) / 2) * size; lens(lensMat(node, mv, c, k), m, X, 0, .005, ry, size * .92, size * .92); solid.box(X - size * .44, size * .4, 0, X + size * .44, size * .46, .22, '#0b0d0e', m); });
  };
  const pole = (x, z, h, ax, az) => { solid.add(new T.CylinderBufferGeometry(.11, .15, h, 8), '#6a747c', M4(x, h / 2, z)); if (ax !== undefined) { solid.box(Math.min(x, ax) - .06, h - .2, Math.min(z, az) - .06, Math.max(x, ax) + .06, h - .06, Math.max(z, az) + .06, '#6a747c'); } };
  const numTex = {}; // 보행 신호 남은 시간
  const pedHead = (node, mv, x, z, ry) => {
    solid.add(new T.CylinderBufferGeometry(.06, .08, 3.1, 8), '#6a747c', M4(x, 1.55, z)); const m = M4(x, 2.75, z, ry); solid.box(-.26, -.62, .06, .26, .66, .2, '#0b0d0e', m);
    [['r', 'stand', .36], ['g', 'walk', -.06]].forEach(([c, k, dy]) => lens(lensMat(node, mv, c, k), m, 0, dy, .21, ry, .42, .42));
    const nk = node + mv; if (!numTex[nk]) { const c = canvas(64, 40, () => { }); numTex[nk] = { c, t: tex(c), last: null }; numTex[nk].m = new T.MeshBasicMaterial({ map: numTex[nk].t, toneMapped: false }); }
    lens(numTex[nk].m, m, 0, -.42, .21, ry, .4, .25);
  };
  for (const node of ['N', 'S']) {
    const n = NODES[node];
    for (const d of [1, -1]) { // 남향(1) / 북향(-1) 진입
      const face = d > 0 ? Math.PI : 0, sx = -d;
      for (const z of [n - d * 15, n + d * 15.4]) {
        pole(sx * 21.3, z, 6.2, sx * 10, z); head('gen', node, sx * 15.2, 5.6, z - d * .1, face); head('gen', node, sx * 10.4, 5.6, z - d * .1, face);
        if (node === 'N' && d < 0 && z > n) { pole(21.3, z + .3, 6.2, 1.2, z + .3); head('brt', node, 1.9, 5.6, z + .4, 0, .62); } // 버스 우회전 자리라 섬이 없어 긴 팔에 건다
        else { pole(sx * 5.25, z, 4.9, sx * 1.6, z); head('brt', node, sx * 2, 4.35, z - d * .1, face, .62); }
      }
      { const long = node === 'N' && d < 0; sign('버스 전용', 1.5, .36, sx * (long ? 1.9 : 2), long ? 6.4 : 4.98, n - d * (long ? 15.42 : 15.12), face, '#0f6fc0'); } sign('일반 차량', 1.5, .36, sx * 12.8, 6.35, n - d * 15 - d * .12, face, '#2a333b');
      if (node === 'N' && d < 0) { head('brtR', node, 5.5, 5.6, n + 15.4, 0, .62); sign('버스 우회전', 1.5, .36, 5.5, 6.4, n + 15.42, 0, '#0f6fc0'); }
      const fx = d > 0 ? -Math.PI / 2 : Math.PI / 2; // 동향 / 서향 진입
      pole(d * 21.6, n + d * 15.2, 6.2, d * 21.6, n + d * 4); head('ew', node, d * 21.4, 5.6, n + d * 9.6, fx); head('ew', node, d * 21.4, 5.6, n + d * 5, fx);
    }
    for (const q of [-1, 1]) {
      const z = n + q * 22.6;
      for (const s of [-1, 1]) { pedHead(node, 'pedNS', s * 20.7, z, s > 0 ? -Math.PI / 2 : Math.PI / 2); if (!(node === 'N' && q > 0 && s > 0)) pedHead(node, 'pedNS', s * 5.1, z, s > 0 ? Math.PI / 2 : -Math.PI / 2); pedHead(node, 'pedEW', s * 28.6, n + q * 14.6, q > 0 ? Math.PI : 0); }
    }
  }
  for (const s of [-1, 1]) { pedHead('M', 'pedNS', s * 20.7, -428.5, s > 0 ? -Math.PI / 2 : Math.PI / 2); pedHead('M', 'pedNS', s * 5.1, -428.5, s > 0 ? Math.PI / 2 : -Math.PI / 2); const z = -425 + s * 4, sx = s; pole(sx * 5.25, z, 4.9, sx * 1.6, z); head('brt', 'M', sx * 2, 4.35, z + s * .1, s > 0 ? 0 : Math.PI, .5); pole(sx * 21.3, z, 6.2, sx * 11, z); HEADS.mid = [['nsT', 'r', 'dot'], ['nsT', 'y', 'dot'], ['nsT', 'g', 'dot']]; head('mid', 'M', sx * 12.5, 5.6, z + s * .1, s > 0 ? 0 : Math.PI); }

  /* 도로 표지판: 방향 안내, 도로 이름, 규제·지시 표지 */
  const rs = (d, w, h, x, y, z, ry) => { board.add(d, M4(x, y, z, ry), w, h); const bx = M4(x, y, z, ry); if (d.k === 'guide' || d.k === 'street' || d.k === 'plate') solid.box(-w / 2, -h / 2, -.06, w / 2, h / 2, -.012, '#8b9195', bx); };
  const post = (x, z, h, list, ry) => { solid.add(new T.CylinderBufferGeometry(.035, .04, h, 7), '#9aa1a5', M4(x, h / 2 + .1, z)); const o = Math.sin(ry) * .06, q = Math.cos(ry) * .06; let y = h + .05; for (const [d, w, hh] of list) { rs(d, w, hh, x + o, y - hh / 2, z + q, ry); y -= hh + .06; } };
  const GUIDE = { N: { 1: [['시청·한옥마을', 'City Hall · Hanok Village'], null, null], '-1': [['호남제일문', 'Honamjeilmun Gate'], null, null], sub: '가련광장' }, S: { 1: [['시청·한옥마을', 'City Hall · Hanok Village'], ['전주역', 'Jeonju Stn.'], ['서신동', 'Seosin-dong']], '-1': [['호남제일문', 'Honamjeilmun Gate'], ['서신동', 'Seosin-dong'], ['전주역', 'Jeonju Stn.']], sub: '운동장 네거리' } };
  for (const node of ['N', 'S']) for (const d of [1, -1]) { // 네거리 앞 큰 방향 안내판
    const z = NODES[node] - d * 88, x = -d * 21.6, ry = d > 0 ? Math.PI : 0; solid.add(new T.CylinderBufferGeometry(.15, .2, 7.4, 9), '#8f969a', M4(x, 3.7, z)); for (const y of [5.5, 7]) solid.box(Math.min(x, -d * 11.6), y, z - .06, Math.max(x, -d * 11.6), y + .12, z + .06, '#8f969a');
    rs({ k: 'guide', t: GUIDE[node][d], sub: GUIDE[node].sub }, 5, 2.7, -d * 14.4, 6.35, z - d * .12, ry); post(-d * 21.55, NODES[node] - d * 62, 2.7, [[{ k: 'limit', t: '50' }, .72, .72], [{ k: 'cross' }, .66, .66]], ry);
    for (const q of [-1, 1]) rs({ k: 'street', t: q > 0 ? '기린대로' : node === 'S' ? '백제대로' : '가련광장', en: q > 0 ? 'Girin-daero' : node === 'S' ? 'Baekje-daero' : 'Garyeon Square' }, 1.7, .46, -d * 21.3 + (q > 0 ? 0 : d * .95), 3.4 + (q > 0 ? 0 : .5), NODES[node] - d * 15.3, ry);
  }
  // 버스전용차로 표지: 중앙 녹지와 네거리 앞
  for (const d of [1, -1]) for (const z of d > 0 ? [-470, -238, -130, -20, 90, 200, 392] : [470, 390, 196, 90, -20, -130, -340]) post(-d * 5.3, z, 3, [[{ k: 'bus' }, .8, .8], [{ k: 'plate', t: ['버스전용차로', '24시간'] }, .95, .48], [{ k: 'nocar' }, .56, .56]], d > 0 ? Math.PI : 0);
  for (const s of [-1, 1]) for (const z of [-398, -350, -100, 60, 248, 352]) if (!(STATIONS.some(q => q.side === s && z > q.z0 - 1 && z < q.z1 + 1))) post(s * 6.4, z, 1.9, [[{ k: 'jay' }, .56, .56], [{ k: 'plate', t: ['무단횡단 금지'], bg: '#c8252b' }, .9, .26]], s > 0 ? Math.PI / 2 : -Math.PI / 2);
  // 정류장 끝: 횡단보도로 가는 길
  for (const st of STATIONS) { const n = Math.abs(st.z0 + 300) < 130 && st.z0 < 0 ? -300 : 300, z = Math.abs(st.z0 - n) < Math.abs(st.z1 - n) ? st.z0 + .8 : st.z1 - .8, o = z < n ? Math.PI : 0; post(st.side * 6.25, z, 3.1, [[{ k: 'cross' }, .6, .6], [{ k: 'plate', t: ['횡단보도'], bg: '#0b57a5' }, .8, .25]], o); }
  // 유턴 구역
  // 버스 우회전 길과 유턴하는 길을 막지 않게 신호등 팔에 매단다
  rs({ k: 'uturn' }, .95, .95, 7.62, 5.55, NODES.N + 15.52, 0); rs({ k: 'plate', t: ['좌회전 신호시'] }, 1.1, .32, 7.62, 4.88, NODES.N + 15.52, 0);

  /* 가로등, 난간, 화단, 가로수 */
  const lamps = [];
  for (const s of [-1, 1]) for (let z = -610; z < 620; z += 32) {
    if ([-300, 300].some(n => Math.abs(z - n) < 24)) continue; const x = s * 20.9;
    solid.add(new T.CylinderBufferGeometry(.07, .12, 8.6, 7), '#717a80', M4(x, 4.3, z)); solid.box(x - .2, .15, z - .2, x + .2, .55, z + .2, '#5d6468'); for (let i = 0; i < 4; i++) { const u = x - s * i * .6; solid.box(Math.min(u, u - s * .62), 8.5 + i * .09 - i * i * .015, z - .045, Math.max(u, u - s * .62), 8.6 + i * .09 - i * i * .015, z + .045, '#717a80'); }
    const lx = x - s * 2.6; solid.box(lx - .42, 8.6, z - .15, lx + .42, 8.72, z + .15, '#60686d'); glow.box(lx - .34, 8.57, z - .12, lx + .34, 8.6, z + .12, '#fff0cf'); lamps.push([lx, 8.5, z]); pool.flat(lx - 9, z - 9, lx + 9, z + 9, .05, '#ffffff', 18); { const q = pool.u, n = q.length; for (let i = 0; i < 6; i++) { const k = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]][i]; q[n - 12 + i * 2] = k[0]; q[n - 11 + i * 2] = k[1]; } }
  }
  for (const s of [-1, 1]) for (const [a, b] of GREEN) {
    let j = 0; for (let z = a; z < b; z += 9, j++) { trees.push([s * 22.4, z + rnd(-.4, .4), rnd(.85, 1.2), 0]); solid.box(s * 22.4 - .7, .15, z - .7, s * 22.4 + .7, .19, z + .7, '#77706a'); solid.box(s * 22.4 - .58, .19, z - .58, s * 22.4 + .58, .2, z + .58, '#4d4238'); if (j % 5 !== 4 && z + 8 < b) hedge(s * 21.25, z + .4, z + 8.6, .7, .72); }
    for (let z = a; z < b; z += 2.5) solid.box(s * 20.5 - .035, .15, z - .035, s * 20.5 + .035, .95, z + .035, '#4a565c');
    for (const y of [.5, .9]) solid.box(s * 20.5 - .025, y, a, s * 20.5 + .025, y + .05, b, '#4a565c');
  }
  // 거리 시설: 배전함, 휴지통, 볼라드, 버스 노선 안내
  for (const s of [-1, 1]) for (let z = -590; z < 600; z += 47) { if ([-300, 300, -425].some(n => Math.abs(z - n) < 30)) continue; const x = s * 23; solid.box(x - .3, .15, z, x + .3, 1.5, z + 1.1, '#7f8a80'); solid.box(x - .31, 1.5, z - .03, x + .31, 1.56, z + 1.13, '#6b756c'); solid.add(new T.CylinderBufferGeometry(.24, .2, .85, 9), '#5b6266', M4(x, .57, z + 3.4)); }
  for (const n of [-300, 300]) for (const s of [-1, 1]) for (const q of [-1, 1]) for (let i = 0; i < 5; i++) { const a = (i + .5) / 5 * Math.PI / 2, x = s * (25 - 4.4 * Math.cos(a)), z = n + q * (19 - 4.4 * Math.sin(a)); solid.add(new T.CylinderBufferGeometry(.09, .1, .8, 8), '#575d60', M4(x, .55, z)); solid.add(new T.CylinderBufferGeometry(.095, .095, .1, 8), '#e2b13a', M4(x, .8, z)); }
  for (let i = 0; i < 95; i++) { const x = rnd(-118, -31), z = rnd(-279, -115); trees.push([x > -45 && z < -241 ? x - 16 : x, z, rnd(.6, 1.3), 0]); }
  for (let i = 0; i < 40; i++) trees.push([rnd(-60, -31), rnd(-630, -415), rnd(.6, 1.2), 0]);
  for (let i = 0; i < 80; i++) trees.push([rnd(-260, -46), rnd(259, 278), rnd(.8, 1.25), 0]); // 백제대로 북쪽 숲
  for (let i = 0; i < 10; i++) trees.push([rnd(33, 44), rnd(-400, -375), rnd(.9, 1.2), 0]);

  await breath(); step(.3);
  /* 조감도에서 자리를 뽑고, 거리뷰로 본 겉모습을 입힌 건물들 */
  const mark = p => { const X = p.map(q => q[0]), Z = p.map(q => q[1]); taken.push([Math.min(...X) - 2, Math.min(...Z) - 2, Math.max(...X) + 2, Math.max(...Z) + 2]); };
  const land = (p, h, st, roof, o) => { bld(p, h, st, roof, o); mark(p); };
  const signOn = (p, i, text, w, h, y, bg, fg) => { const q = area(p) < 0 ? [...p].reverse() : p, a = q[i], b = q[(i + 1) % q.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, m = M4((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, Math.atan2(nx, nz)); solid.box(-w / 2, -h / 2, 0, w / 2, h / 2, .3, '#4f5254', m); board.add({ t: text, bg, fg: fg || '#ffffff' }, at(m, 0, 0, .315), w, h); };
  // 가련광장
  { const p = [[-101, -373], [-92, -398], [-74, -374], [-86, -346]]; land(p, 21, [ST.granite, ST.blue], '#7a8f9c'); signOn(p, 2, '한방병원', 12, 1.7, 19.8, '#dfe0dc', '#27437c'); signOn(p, 3, '한방병원', 12, 1.7, 19.8, '#dfe0dc', '#27437c'); }
  land([[-78, -340], [-81, -367], [-61, -366], [-62, -338]], 10, ST.panel, '#4f8f78'); land([[-76, -385], [-54, -406], [-51, -373], [-71, -374]], 13, ST.brick, '#5a9a80'); land([[-46, -407], [-32, -406], [-31, -379], [-45, -380]], 15, ST.beige, '#5a9a80'); land([[-57, -345], [-32, -347], [-31, -336], [-53, -336]], 9, ST.green, '#a9a69d');
  // 붉은 벽돌과 흰 돌을 번갈아 쓴 교회와 첨탑
  land([[49, -452], [62, -456], [56, -406], [44, -408]], 21, [ST.arch, ST.brick], '#77706a', { front: false, open: 1, coping: '#e4e1d8' }); land([[43, -408], [57, -406], [56, -396], [42, -398]], 24, ST.arch, '#c9c6bd', { front: false, open: 1, bare: 1 });
  tower([[46.6, -404.6], [52.4, -404.6], [52.4, -399.4], [46.6, -399.4]], 31, ST.arch, '#c9c6bd', { y0: 23, front: false, open: 1 }); solid.add(new T.ConeBufferGeometry(3.4, 14, 8), '#dedbd2', M4(49.5, 38, -402)); solid.box(49.44, 45, -402.06, 49.56, 47.4, -401.94, '#e8e8e4'); solid.box(48.9, 46.3, -402.06, 50.1, 46.42, -401.94, '#e8e8e4');
  // 전자제품 매장
  { const p = [[30.2, -345], [51, -345], [51, -321.2], [35.6, -321.2], [30.2, -326.6]]; land(p, 11.5, ST.green, '#a7aaa8', { noshop: 0 }); board.add({ t: '전자제품 백화점', bg: '#7d2b4a', fg: '#ffffff' }, M4(43.4, 10.2, -320.84, 0), 13, 1.6); solid.box(36.8, 9.35, -321.2, 50, 11.05, -320.86, '#5a2036'); board.add({ t: '전자제품 백화점', bg: '#7d2b4a', fg: '#ffffff' }, M4(29.84, 10.2, -336, -Math.PI / 2), 15, 1.6); solid.box(29.86, 9.35, -343.6, 30.2, 11.05, -328.4, '#5a2036'); }
  land([[58, -341], [75, -341], [75, -322], [58, -322]], 10, ST.brick, '#8d4a3e'); land([[53.2, -327], [58, -327], [58, -321.6], [53.2, -321.6]], 19, ST.tile, '#d9d7cf', { front: false, bare: 1 }); solid.box(55.45, 19, -324.45, 55.75, 22, -324.15, '#efeee8'); solid.box(54.7, 20.6, -324.45, 56.5, 20.9, -324.15, '#efeee8');
  land([[78, -331], [91, -331], [91, -321.4], [78, -321.4]], 11, ST.beige, '#4f8f78');
  land([[96, -343], [112, -345], [110, -322], [95, -324]], 17, ST.granite, '#b7b8b4'); land([[59, -359], [77, -359], [77, -346], [59, -346]], 12, ST.stucco, '#77716a'); land([[91, -492], [104, -498], [81, -413], [69, -415]], 14, ST.villa, '#5f8ba8');
  land([[30, -264], [44, -279], [60, -276], [50, -240], [32, -240]], 14, ST.panel, '#94a2a8'); land([[52, -240], [66, -240], [64, -222], [50, -222]], 11, ST.tile, '#94a2a8'); land([[64, -278], [92, -278], [92, -246], [64, -246]], 20, ST.granite, '#4f9560');
  land([[-42, -278.6], [-33.6, -278.6], [-30, -274.5], [-30, -262], [-42, -262]], 6, ST.tile, '#a9b0b1'); land([[-38, -252], [-30, -253], [-30, -244], [-38, -245]], 5, ST.stucco, '#8ea1ab');
  // 운동장 네거리: 붉은 테를 두른 유리 전시장
  { const p = [[-53, 368], [-50, 346], [-35, 336], [-30, 345], [-34, 367], [-47, 369]]; land(p, 20, ST.green, '#8d9a9c', { coping: '#7a2a26', front: false }); const q = area(p) < 0 ? [...p].reverse() : p; q.forEach((a, i) => { const b = q[(i + 1) % q.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L; solid.box(-L / 2 - .3, 16.6, -.1, L / 2 + .3, 20.3, .5, '#7d2b27', M4((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.atan2(nx, nz))); board.add({ t: '자동차 전시장', bg: i % 2 ? '#7d2b27' : '#7d2b27', fg: '#ffffff' }, M4((a[0] + b[0]) / 2 + nx * .52, 18.4, (a[1] + b[1]) / 2 + nz * .52, Math.atan2(nx, nz)), Math.min(L * .8, 11), 1.7); }); }
  land([[-80, 373], [-77, 369], [-66, 370], [-64, 385], [-79, 386]], 42, ST.apt, '#a9aeac'); land([[-52, 386], [-34, 385], [-34, 416], [-50, 418]], 8, ST.stucco, '#7f7d76'); land([[-84, 392], [-58, 392], [-58, 425], [-84, 425]], 7, ST.panel, '#4b566c');
  // 신문사 사옥: 아치창 석조 저층부 위에 거울 유리 고층부
  { const tp = [[32.5, 404], [37, 381], [49, 380], [44.5, 405]], pd = [[29.8, 411], [36, 375], [57, 373], [51, 412]]; land(pd, 13.6, ST.arch, '#9b9a92', { bare: 1 }); tower(tp, 44, ST.mirror, '#8f918c', { y0: 12.6, front: false, coping: '#8d8f8c' }); for (const i of [2, 3]) signOn(tp, i, '기린타워', i === 2 ? 9 : 12, 2.4, 41.4, '#e3e0d8', '#20262b'); }
  land([[52, 347], [79, 346], [76, 356], [52, 357]], 11, ST.beige, '#837d75'); land([[73, 362], [83, 358], [80, 372], [72, 372]], 7, ST.villa, '#4b7ea6');
  land([[96, 347], [112, 342], [106, 358], [92, 361]], 11, ST.panel, '#93a8b1'); land([[82, 400], [92, 390], [104, 391], [100, 404]], 9, ST.tile, '#8fb0bb');
  land([[31, 249], [36, 236], [54, 232], [63, 262], [50, 272]], 17, [ST.tile, ST.green], '#98a4a7'); land([[58, 232], [86, 229], [92, 254], [66, 266]], 20, ST.blue, '#80594c'); land([[97, 246], [125, 245], [129, 228], [103, 230]], 14, ST.granite, '#a5a49d');
  land([[50, 165], [128, 166], [133, 150], [55, 141]], 18, ST.apt, '#4a7d67'); land([[57, 128], [134, 127], [134, 115], [57, 116]], 18, ST.apt, '#4a7d67'); land([[32, 190], [46, 190], [48, 214], [32, 216]], 15, ST.granite, '#70736f'); land([[32, 92], [48, 92], [48, 124], [32, 124]], 27, ST.blue, '#a5a7a2');
  // 복합쇼핑몰: 층마다 물러나는 곡선 테라스와 옥상 녹지
  const smooth = p => new T.CatmullRomCurve3(p.map(q => new T.Vector3(q[0], 0, q[1])), true, 'catmullrom', .6).getPoints(56).slice(0, -1).map(v => [v.x, v.z]);
  const tv = [[-84, 246], [-52, 252], [-34, 236], [-31, 180], [-32, 116], [-42, 52], [-100, 48], [-112, 176]], cx = -68, cz = 150, sc = (k, dx = 0, dz = 0) => smooth(tv.map(q => [cx + (q[0] - cx) * k + dx, cz + (q[1] - cz) * k + dz]));
  const mall = { front: false, bare: 1, par: 0, tint: '#f3ede2' }, slab = (k, dx, dz, y, t = .5, c = '#d9cfbf') => prism(sc(k, dx, dz), y - t, y, solid, c, roofs, c, { topScale: 5 });
  tower(sc(.965), 5.2, ST.mall, '#cfc6b6', mall); slab(1, 0, 0, 5.7, .9); tower(sc(.97), 10.4, ST.mall, '#cfc6b6', { ...mall, y0: 5.7 }); slab(1, 0, 0, 10.9, .9); prism(sc(.93), 10.7, 11, lawn, '#8fa15f', lawn, '#a5b474', { topScale: 3 }); tower(sc(.8, -3, -6), 15.8, ST.mall, '#cfc6b6', { ...mall, y0: 10.9 }); slab(.84, -3, -6, 16.4, .9); tower(sc(.62, -8, -22), 20.8, ST.mall, '#cfc6b6', { ...mall, y0: 16.4 }); slab(.68, -8, -23, 21.4, .9);
  for (let i = 0; i < 46; i++) { const a = rnd(Math.PI * 2); lawn.add(new T.IcosahedronBufferGeometry(rnd(.9, 1.7), 1), pick(['#77904d', '#8ba35c', '#9fb06a']), M4(cx - 1 + Math.cos(a) * 32, 11.5, cz - 3 + Math.sin(a) * 86, rnd(6))); }
  sign('복합쇼핑몰', 11, 1.7, -57, 8.2, 251.95, .13, '#d9cfbf', '#5f5547'); taken.push([-118, 40, -29, 258]);
  // 전시컨벤션: 하얀 곡면 지붕
  { const nx = 30, nz = 14, X = i => -262 + i / nx * 132, Zz = j => 152 + j / nz * 84, H = (i, j) => { const u = i / nx * 2 - 1, v = j / nz * 2 - 1; return 25 + 5 * Math.cos(u * 5) * (1 - v * v) - 12 * Math.pow(Math.abs(u), 4) + 5 * v * u * u; };
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const P = [[i, j + 1], [i + 1, j + 1], [i + 1, j], [i, j]].map(([a, b]) => [X(a), H(a, b), Zz(b)]); const n = new T.Vector3().subVectors(new T.Vector3(...P[1]), new T.Vector3(...P[0])).cross(new T.Vector3().subVectors(new T.Vector3(...P[2]), new T.Vector3(...P[0]))).normalize(); solid.quad(...P, [n.x, n.y, n.z], (i >> 2) % 3 === 0 ? '#cfcdc8' : '#e6e4df'); }
    tower(rect(-248, 164, -144, 224), 16, ST.blue, '#c5c2bb', { front: false, bare: 1 }); taken.push([-270, 145, -122, 258]); lot.flat(-270, 240, -34, 257, .22, '#cbc5b9', 5); }

  await breath(); step(.4);
  /* 길가 상가: 폭과 층수가 다른 건물이 이어진다 */
  const free = (x0, z0, x1, z1) => !taken.some(t => x0 < t[2] && x1 > t[0] && z0 < t[3] && z1 > t[1]) && !(x1 > -124 && x0 < 0 && z1 > -290 && z0 < -108) && !(x1 > -62 && x0 < 0 && z0 < -410);
  const roofC = ['#4f8a6d', '#5b927a', '#4f8a6d', '#8d8f89', '#8d8f89', '#9b968c', '#7d7a75', '#6f8f80'], low = [ST.tile, ST.tile, ST.granite, ST.beige, ST.brick, ST.panel, ST.green, ST.stucco, ST.stucco, ST.villa], tall = [ST.granite, ST.blue, ST.tile, ST.green, ST.panel];
  const alley = (x0, z0, x1, z1) => lot.flat(x0, z0, x1, z1, .2, '#626466', 5);
  for (const s of [-1, 1]) for (const [a, b] of [[-630, -322], [-279, 279], [322, 660]]) {
    let run = 0; for (let z = a; z < b - 8;) {
      if (++run % 5 === 0) { const X = s > 0 ? [29, 50] : [-50, -29]; if (free(X[0], z, X[1], z + 5.6)) { alley(X[0], z + .3, X[1], z + 5.3); if (rnd() < .7) parked.push([s * rnd(36, 44), z + 1.6, Math.PI / 2 * (rnd() < .5 ? 1 : -1)]); } z += 5.8; continue; }
      const w = Math.min(rnd(9, 20), b - z), d = rnd(12, 17), x = 29.7 + rnd(.9), X0 = s > 0 ? x : -x - d; if (!free(X0, z, X0 + d, z + w)) { z += 1.5; run = Math.max(run, 1); continue; }
      const f = pick([2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 6, 7, 9, 12]), big = f > 6; bld(rect(X0, z, X0 + d, z + w), 4.35 + (f - 1) * 3.35 + 1, pick(big ? tall : low), pick(roofC)); z += w + (rnd() < .7 ? rnd(.15, .5) : rnd(1.2, 2.6));
    }
  }
  for (let i = 0; i < 20; i++) { const x = -56 - i * 2.75; marks.flat(x - .05, -331, x + .05, -325.6, .24, W); if (rnd() < .7) parked.push([x - 1.37, -326, 0]); } for (let i = 0; i < 9; i++) trees.push([-34 - i * 9, -322.2, rnd(.75, 1), 0]); for (let i = 0; i < 12; i++) trees.push([-34 - i * 8, 322.4, rnd(.75, 1), 0]);
  /* 먼 산 */
  { const R = 64; for (const [rad, hh, c, sd] of [[1150, 120, '#6f7f6a', .1], [1420, 210, '#7d8c82', .63]]) { let p = null; for (let i = 0; i <= R; i++) { const a = i / R * Math.PI * 2, y = 14 + Math.pow(Noise.at(i / R * 2, sd), 1.7) * hh * 2 + Noise.at(i / R * 9, sd) * hh * .22, q = [Math.cos(a) * rad, y, Math.sin(a) * rad]; if (p) solid.quad([p[0] * .86, -30, p[2] * .86], [q[0] * .86, -30, q[2] * .86], q, p, [-Math.cos(a) * .7, .7, -Math.sin(a) * .7], c); p = q; } } }

  step(.55); await art; await breath(); step(.6); // 여기까지는 그림이 없어도 된다
  /* 재질과 메시: 재질별로 묶고 구역별로 나눠, 화면 밖 구역은 그리지 않는다 */
  const tx = groundTextures(), S = o => LOW ? new T.MeshLambertMaterial({ vertexColors: true, map: o.map || null, transparent: !!o.transparent, depthWrite: o.depthWrite !== false, polygonOffset: !!o.polygonOffset, polygonOffsetFactor: o.polygonOffsetFactor || 0, polygonOffsetUnits: o.polygonOffsetUnits || 0 }) : new T.MeshStandardMaterial({ vertexColors: true, roughness: .86, metalness: 0, envMapIntensity: .55, ...o });
  const off = n => ({ polygonOffset: true, polygonOffsetFactor: n, polygonOffsetUnits: n });
  const put = (b, m, o = {}) => (o.whole ? [b.geometry()] : b.chunks()).forEach(g => { const e = new T.Mesh(g, m); e.castShadow = !!o.cast && !g.userData.far; e.receiveShadow = o.recv !== false && !g.userData.far; e.renderOrder = o.order || 0; e.matrixAutoUpdate = false; scene.add(e); });
  const F = { all: facadeAtlas() }; F.all.envMapIntensity = 1;
  const MAT = { solid: S({ roughness: .7 }), roofs: weather(S({ map: tx.plain }), .11, .7), lot: weather(S({ map: tx.plain, ...off(-2) }), .17, .7), grime: new T.MeshLambertMaterial({ map: tx.decal, transparent: true, depthWrite: false, vertexColors: true, ...off(-4) }) };
  put(solid, MAT.solid, { cast: 1 }); put(wall, F.all, { cast: 1 }); put(roofs, MAT.roofs, { cast: 1 });
  put(road, weather(S({ map: tx.asphalt, normalMap: tx.asphaltN, roughness: .92 }), .19, .42), { whole: 1 }); put(pave, weather(S({ map: tx.brick, normalMap: tx.brickN }), .13, .38), { whole: 1 });
  put(lot, MAT.lot); put(lawn, weather(S({ map: tx.grass, ...off(-3) }), .16, .6), { cast: 1 }); put(earth, S({ map: tx.grass }), { whole: 1 }); put(bush, S({ map: tx.leafwall }), { cast: 1 });
  put(grime, MAT.grime, { order: 1 });
  for (let i = 0; i < marks.p.length / 3; i++) { marks.u.a[i * 2] = marks.p.a[i * 3] / 2.7; marks.u.a[i * 2 + 1] = marks.p.a[i * 3 + 2] / 2.7; }
  put(marks, S({ map: tx.worn, transparent: true, depthWrite: false, roughness: .7, ...off(-6) }), { order: 2 });
  const pt = await paint.build(); put(pt.a, new T.MeshLambertMaterial({ map: pt.map, transparent: true, depthWrite: false, ...off(-8) }), { order: 3, whole: 1 });
  const glowMat = new T.MeshBasicMaterial({ vertexColors: true }); put(glow, glowMat, { recv: false });
  const glassMat = LOW ? new T.MeshPhongMaterial({ vertexColors: true, transparent: true, opacity: .28, shininess: 90, specular: 0x99aabb, depthWrite: false }) : new T.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: .32, roughness: .05, metalness: .5, depthWrite: false }); put(glass, glassMat, { order: 5, recv: false });
  await breath(); step(.75); const sg = await board.build(LOW ? ART.signs : null), signMat = new T.MeshLambertMaterial({ map: sg.map, emissive: 0xffffff, emissiveMap: sg.map, emissiveIntensity: .1, alphaTest: .4 }); put(sg.a, signMat); put(sg.b, new T.MeshBasicMaterial({ map: sg.map }), { whole: 1, recv: false });
  { // 신호 불빛: 그림을 한 장에 모으고, 켜짐은 값 하나로 바꾼다
    const all = new Batch(), id = [], kinds = [], c = canvas(512, 512, () => { }), g = c.getContext('2d');
    for (const [m, b] of lensB) { if (m.isMaterial) { const e = new T.Mesh(b.geometry(), m); e.matrixAutoUpdate = false; scene.add(e); continue; } const k = m.kind + m.sig.c; let j = kinds.indexOf(k); if (j < 0) { j = kinds.push(k) - 1; g.drawImage(lensTexture(m.kind, m.sig.c).image, j % 4 * 128, (j >> 2) * 128); } for (let i = 0; i < b.p.length / 3; i++) { id.push(m.i); all.u.push((j % 4 + .02 + b.u.a[i * 2] * .96) / 4, 1 - ((j >> 2) + .98 - b.u.a[i * 2 + 1] * .96) / 4); } all.p.join(b.p); all.n.join(b.n); all.c.join(b.c); }
    const q = all.geometry(), mt = new T.MeshBasicMaterial({ map: tex(c), fog: false, toneMapped: false }); q.setAttribute('sid', new T.Float32BufferAttribute(id, 1)); mt.onBeforeCompile = s => { s.uniforms.lon = LENS_ON; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float sid;uniform float lon[64];varying float vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOn=lon[int(sid+.5)];'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOn;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=vOn;'); };
    const e = new T.Mesh(q, mt); e.matrixAutoUpdate = false; scene.add(e);
  }
  const wired = () => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(wires, 3)); const e = new T.LineSegments(g, new T.LineBasicMaterial({ color: 0x1b1c1e, transparent: true, opacity: .62 })); e.matrixAutoUpdate = false; scene.add(e); };

  await breath(); step(.95);
  /* 나무: 가까우면 잎을 촘촘히, 멀면 적은 카드로 */
  const tb = new Batch(), tf = new Batch(); tb.add(new T.CylinderBufferGeometry(.1, .19, 3.4, 7), '#5a524b', M4(0, 1.7, 0)); for (let i = 0; i < 6; i++) { const g = new T.CylinderBufferGeometry(.025, .075, 2.1, 5); g.translate(0, 1.05, 0); g.rotateZ(.42 + (i % 3) * .14); tb.add(g, '#514a43', M4(0, 2.3 + (i % 3) * .45, 0, i * 1.05)); } tf.add(new T.CylinderBufferGeometry(.08, .2, 3.8, 4), '#5a524b', M4(0, 1.9, 0));
  const up = new T.Vector3(), pq = new T.Quaternion(), crown = (n, s0, s1) => { const lb = new Batch(); for (let i = 0; i < n; i++) { const h = 1 - 2 * (i + .5) / n, a = i * 2.399963, k = Math.sqrt(1 - h * h), R = i % 3 ? 1.55 : .8, x = Math.cos(a) * k * R, y = 4.5 + h * 1.95, z = Math.sin(a) * k * R, sz = rnd(s0, s1) / 2; pq.setFromEuler(new T.Euler(rnd(-1.1, 1.1), rnd(6.28), rnd(6.28))); const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(q => { up.set(q[0] * sz, q[1] * sz, 0).applyQuaternion(pq); return [x + up.x, y + up.y, z + up.z]; }); up.set(x, (y - 2.6) * 1.1, z).normalize(); const u = i % 2 * .5; lb.quad(...c, [up.x, up.y, up.z], h > .35 ? '#ffffff' : h > -.3 ? '#dfe4d2' : '#b3baa4', [u, 0], [u + .5, 0], [u + .5, 1], [u, 1]); } return lb; };
  const leaf = tex(ART.leaf);
  const barky = (m, back) => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'if(vUv.x>-.5){vec4 lf=mapTexelToLinear(texture2D(map,vUv));diffuseColor*=lf;}'); if (back) s.fragmentShader = s.fragmentShader.replace(/\( gl_FrontFacing \)/g, '( true )').replace('#include <emissivemap_fragment>', 'if(vUv.x>-.5)totalEmissiveRadiance*=diffuseColor.rgb;else totalEmissiveRadiance*=0.;'); }; m.customProgramCacheKey = () => 'bark' + (back || 0); return m; }, leafMat = barky(new T.MeshLambertMaterial({ vertexColors: true, map: leaf, alphaTest: .42, side: T.DoubleSide, emissive: 0xffffff, emissiveIntensity: .3 }), 1), depthMat = barky(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: leaf, alphaTest: .42 })), flocks = [], whole = (t, c) => { t.u.a.fill(-1); for (const k of 'pncu') t[k].join(c[k]); return t.geometry(); }, ng = whole(tb, crown(LOW ? 20 : 36, 1.7, 2.4)), fg = whole(tf, crown(LOW ? 8 : 12, 2.7, 3.4)), tc = new T.Color();
  /* 나무와 세워 둔 차: 카메라에서 떨어진 거리에 따라 그때그때 나눠 담는다.
     가까운 것만 자세하게, 그림자는 그림자가 보이는 거리 안의 것만, 등 뒤의 것은 아예 그리지 않는다 */
  const flock = (at, n, cap, ng, fg, mat, dep, lim, end) => { // at(i) → [행렬, 색, x, z]. 나중에 cap 까지 더 담을 수 있다
    const M = new Float32Array(cap * 16), C = new Float32Array(cap * 3), P = new Float32Array(cap * 2), fill = (a, b) => { for (let i = a; i < b; i++) { const [m, k, x, z] = at(i); M.set(m.elements, i * 16); C.set([k.r, k.g, k.b], i * 3); P[i * 2] = x; P[i * 2 + 1] = z; } }; fill(0, n);
    const set = [ng, fg, fg].map((geo, k) => { const e = new T.InstancedMesh(geo, mat, cap); e.instanceColor = new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3); e.instanceMatrix.setUsage(T.DynamicDrawUsage); e.instanceColor.setUsage(T.DynamicDrawUsage); e.frustumCulled = false; e.matrixAutoUpdate = false; e.castShadow = k < 2; if (dep) e.customDepthMaterial = dep; e.count = 0; e.visible = false; scene.add(e); return e; }), was = ['', '', ''];
    flocks.push((p, F, S, sr, high) => {
      const L = [[], [], []]; for (let i = 0; i < n; i++) { const x = P[i * 2], z = P[i * 2 + 1], dx = x - p.x, dz = z - p.z; if (!high && dx * F.x + dz * F.z < -14) continue; const d = Math.hypot(dx, dz, p.y - 2); if (d > end) continue; L[d < lim ? 0 : Math.hypot(x - S.x, z - S.z) < sr ? 1 : 2].push(i); }
      L.forEach((l, k) => { const s = l.join(); if (s === was[k]) return; was[k] = s; const e = set[k], A = e.instanceMatrix, B = e.instanceColor; for (let j = 0; j < l.length; j++) { const i = l[j]; A.array.set(M.subarray(i * 16, i * 16 + 16), j * 16); B.array.set(C.subarray(i * 3, i * 3 + 3), j * 3); } A.updateRange.count = l.length * 16; B.updateRange.count = l.length * 3; A.needsUpdate = B.needsUpdate = true; e.count = l.length; e.visible = l.length > 0; });
    }); return k => { k = Math.min(k, cap); fill(n, k); n = k; };
  };
  const moreTrees = flock(i => { const [x, z, s, k] = trees[i], v = rnd(.82, 1.14); return [M4(x, k ? .2 : .1, z, rnd(6), s, s * rnd(.95, 1.25), s), tc.setRGB(v * rnd(.92, 1.16), v, v * rnd(.8, .98)), x, z]; }, trees.length, trees.length + 320, ng, fg, leafMat, depthMat, LOW ? 30 : 54, 1e9);
  // 골목에 세워 둔 차
  const cars = [[], []], share = () => parked.filter(() => !LOW || rnd() < .5).forEach((p, i) => cars[i % 2].push(p)); share(); let more; const moreCars = () => { share(); more.forEach((f, k) => f(cars[k].length)); };
  { const mat = carMat(), pal = ['#c9ced2', '#e6e8e8', '#e6e8e8', '#33383d', '#50575d', '#8b949c', '#26405e', '#6e2a2c']; more = cars.map((q, k) => flock(i => { const [x, z, ry] = q[i]; return [M4(x + Math.sin(ry) * 2.2, .2, z, ry), tc.set(pick(pal)).convertSRGBToLinear(), x, z]; }, q.length, q.length + 220, carGeo(!!k), carGeo(!!k, 1), mat, null, LOW ? 20 : 40, 220)); }

  /* 밤 가로등 불빛 */
  const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(lamps.flat(), 3));
  const halo = tex(canvas(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,236,196,1)'); r.addColorStop(.25, 'rgba(255,214,150,.4)'); r.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }));
  const lampPts = new T.Points(lg, new T.PointsMaterial({ size: 5, map: halo, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); scene.add(lampPts);
  const poolMat = new T.MeshBasicMaterial({ map: halo, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0, ...off(-9) }); put(pool, poolMat, { whole: 1, recv: false, order: 4 });

  const lodP = new T.Vector3(1e9, 0, 0), lodF = new T.Vector3(), f1 = new T.Vector3(); let lodT = 0;
  const lod = (p, S, sr) => { cam.getWorldDirection(f1); if (++lodT < 20 && lodP.distanceToSquared(p) < 6 && lodF.dot(f1) > .985) return; lodT = 0; lodP.copy(p); lodF.copy(f1); const h = Math.hypot(f1.x, f1.z) || 1, high = p.y > 20 || h < .5; f1.set(f1.x / h, 0, f1.z / h); for (const q of flocks) q(p, f1, S, sr, high); };
  /* 큰길에서 잘 안 보이는 뒷골목과 먼 건물은 첫 화면을 켠 뒤에 이어서 짓는다 */
  const rest = async () => {
    Rest.on(515); const fresh = () => { solid = new Batch(); wall = new Batch(); roofs = new Batch(); lot = new Batch(); grime = new Batch(); }; let was = '';
    const flush = async far => { const l = [[solid, MAT.solid, 1], [wall, F.all, 1], [roofs, MAT.roofs, 1], [lot, MAT.lot, 0], [grime, MAT.grime, 0, 1]]; fresh(); for (const [b, m, cast, order] of l) if (b.p.length) { const e = new T.Mesh(pack(null, b), m); e.castShadow = !!cast && !far; e.receiveShadow = !far; e.renderOrder = order || 0; e.matrixAutoUpdate = false; scene.add(e); if (Rest.over()) await Rest.gap(); } }; fresh(); parked.length = 0;
    /* 뒤쪽 주택가 */
    const houseR = ['#8d8f89', '#a39d92', '#5b927a', '#5d86a3', '#7d5b4b', '#8b5f4f', '#6d6a66', '#b9b7af'];
    const utility = (x, z, prev) => { solid.add(new T.CylinderBufferGeometry(.12, .17, 9.4, 7), '#918f88', M4(x, 4.8, z)); solid.box(x - .05, 8.7, z - .9, x + .05, 8.82, z + .9, '#6f7274'); if (rnd() < .35) solid.add(new T.CylinderBufferGeometry(.3, .3, .85, 9), '#8b9296', M4(x + .45, 7.6, z)); if (prev) for (const [dz, y] of [[-.8, 8.9], [0, 8.95], [.8, 8.9], [.1, 7.2], [.15, 6.9]]) { let p = null; for (let i = 0; i <= 6; i++) { const t = i / 6, q = [prev + (x - prev) * t, y - Math.sin(t * Math.PI) * .7, z + dz]; if (p) wires.push(...p, ...q); p = q; } } };
    for (const s of [-1, 1]) for (const [a, b] of [[-625, -322], [-278, 278], [322, 640]]) for (let r = 0, z = a + 2; z < b - 13; r++, z += r % 4 ? 15 : 21) {
      if (wall.p.length > 27e4 || was && was !== s + ',' + a) await flush(); was = s + ',' + a; if (Rest.over()) await Rest.gap();
      if ((r + 1) % 4 === 0) { // 골목길과 전봇대
        const az = z + 17; if (az < b - 4) { let prev = null; for (let x = 50; x < 380; x += 30) { const X0 = s > 0 ? x : -x - 30, ok = free(X0, az - 2.6, X0 + 30, az + 2.6); if (!ok) { prev = null; continue; } alley(X0, az - 2.6, X0 + 30, az + 2.6); if (x < 260) { utility(s * (x + 2), az - 2.3, prev); prev = s * (x + 2); } for (let i = 0; i < 3; i++) if (rnd() < .42 && x < 200) parked.push([X0 + 5 + i * 8.5, az + 1.5, Math.PI / 2 * (rnd() < .5 ? 1 : -1)]); } }
      }
      for (let k = 0, x = 50; x < 380; k++, x += k % 3 ? 17 : 23) {
        if (rnd() < .08) { if (rnd() < .7) trees.push([s * (x + 6), z + 6, rnd(.6, 1), 0]); continue; }
        const w = rnd(11, 15.6), d = rnd(9.5, 13), X0 = s > 0 ? x : -x - w, big = rnd() < (x < 75 ? .3 : .12), h = big ? rnd(12, 21) : rnd(4.4, 9.8);
        if (!free(X0, z, X0 + w, z + d)) continue;
        const st = pick([ST.stucco, ST.stucco, ST.villa, ST.brick, ST.tile, ST.beige]), rc = pick(big ? roofC : houseR), P = rect(X0, z, X0 + w, z + d);
        if (big || rnd() < .6) bld(P, h, st, rc, { front: false, bare: x > 125, coarse: x > 190 });
        else { tower(P, h, st, rc, { front: false, par: 0, bare: 1, coarse: x > 190 }); const g = new T.ConeBufferGeometry(.72, 1, 4, 1); g.rotateY(Math.PI / 4); roofs.add(g, rc, M4(X0 + w / 2, h + 1.1, z + d / 2, 0, w * 1.08, 2.2, d * 1.08)); }
      }
    }
    await flush();
    /* 멀리 이어지는 거리: 싼 상자 건물로 빈 땅을 메운다 */
    const farBox = (x0, z0, x1, z1, h, st, rc) => { const l = rnd(.78, .98), t = [l, l * rnd(.96, 1), l * rnd(.9, .99)], F = [[[x0, z1], [x1, z1], [0, 0, 1]], [[x1, z0], [x0, z0], [0, 0, -1]], [[x1, z1], [x1, z0], [1, 0, 0]], [[x0, z0], [x0, z1], [-1, 0, 0]]], f = Math.max(1, Math.round(h / 3.6)); for (const [a, b, n] of F) { if (n[0] * (x0 + x1) + n[2] * (Math.abs(z0) > 560 ? z0 + z1 : 0) > 0) { roofs.quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], h, b[1]], [a[0], h, a[1]], n, '#a9a8a2', [0, 0], [3, 0], [3, 3], [0, 3]); continue; } /* 바깥쪽 벽은 거의 안 보여 민무늬로 */ const L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(L / 7)); for (let i = 0; i < k; i++) for (let j = 0; j < f; j++) { const p = q => [a[0] + (b[0] - a[0]) * q / k, a[1] + (b[1] - a[1]) * q / k], A = p(i), B = p(i + 1), y0 = h * j / f, y1 = h * (j + 1) / f; wall.cell([A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], n, cellUV(st * 8 + Math.floor(rnd(5))), t, j ? 1 : .7, 1); } } roofs.quad([x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0], [0, 1, 0], rc, [0, 0], [(x1 - x0) / 5, 0], [(x1 - x0) / 5, (z1 - z0) / 5], [0, (z1 - z0) / 5]); };
    for (const s of [-1, 1]) for (const e of [-1, 1]) for (let z = 655, r = 0; z < 1240; r++, z += 24 + r % 3 * 5) { if (wall.p.length > 27e4) await flush(1); if (Rest.over()) await Rest.gap(); for (let x = 30; x < 330;) { const w = rnd(13, 26), d = rnd(13, 20), front = x < 50, h = front ? rnd(9, 30) : rnd(5, rnd() < .2 ? 34 : 15), X0 = s > 0 ? x : -x - w; if (rnd() < .93) farBox(X0, e * z - d / 2, X0 + w, e * z + d / 2, h, pick(front ? tall : low), pick(roofC)); x += w + rnd(3, 11) + z / 200; } }
    for (const s of [-1, 1]) for (const n of [-300, 300]) for (const q of [-1, 1]) for (let r = 0; r < 3; r++) { if (wall.p.length > 27e4) await flush(1); if (Rest.over()) await Rest.gap(); for (let x = 385; x < 960;) { const w = rnd(12, 24), d = rnd(12, 17), z = n + q * (21 + d / 2 + r * 24), X0 = s > 0 ? x : -x - w; farBox(X0, z - d / 2, X0 + w, z + d / 2, r ? rnd(6, 16) : rnd(8, 26), pick(r ? low : tall), pick(roofC)); x += w + rnd(1, 7); } }
    for (const s of [-1, 1]) for (const e of [-1, 1]) for (let z = 622; z < 1000; z += 13) trees.push([s * 22.4, e * z, rnd(.95, 1.25), 0]);
    /* 먼 아파트 단지 */
    const slabApt = (x, z, w, d, h, ry, t) => { const m = M4(x, 0, z, ry), P = [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]], u = cellUV(FARAPT), v = new T.Vector3(), W = (p, y) => { v.set(p[0], y, p[1]).applyMatrix4(m); return [v.x, v.y, v.z]; }; P.forEach((a, i) => { const b = P[(i + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 13)), f = Math.max(2, Math.round(h / 12)); v.set((a[0] + b[0]) / 2 / (w / 2), 0, (a[1] + b[1]) / 2 / (d / 2)).transformDirection(m); const N = [v.x, 0, v.z]; for (let j = 0; j < n; j++) for (let k = 0; k < f; k++) { const q = t2 => [a[0] + (b[0] - a[0]) * t2, a[1] + (b[1] - a[1]) * t2]; wall.cell(W(q(j / n), h * k / f), W(q((j + 1) / n), h * k / f), W(q((j + 1) / n), h * (k + 1) / f), W(q(j / n), h * (k + 1) / f), N, u, t, 1, 1); } }); roofs.quad(W(P[0], h), W(P[1], h), W(P[2], h), W(P[3], h), [0, 1, 0], '#8b8d88', [0, 0], [w / 5, 0], [w / 5, d / 5], [0, d / 5]); };
    await flush(1);
    for (let c = 0; c < 17; c++) { if (Rest.over()) await Rest.gap(); const a = c / 17 * Math.PI * 2 + rnd(.2), R = rnd(620, 960), X = Math.cos(a) * R, Z = Math.sin(a) * R * 1.15, ry = rnd(-.5, .5), h = rnd(38, 62), l = rnd(.8, .98), t = [l, l * rnd(.95, 1), l * rnd(.88, .98)]; for (let i = 0; i < 6; i++) { const x = X + (i % 3 - 1) * 62, z = Z + ((i / 3 | 0) - .5) * 58; if (Math.abs(x) < 90 || (Math.abs(x) < 400 && Math.abs(z) < 1000)) continue; slabApt(x, z, rnd(36, 52), 12, h * rnd(.85, 1), ry, t); } }
    await flush(1); await Rest.gap(); wired(); moreTrees(trees.length); await Rest.gap(); moreCars(); lodT = 99; R.shadowMap.needsUpdate = true; Rest.off();
  };
  return { facades: F, glowMat, lampPts, numTex, signMat, poolMat, lod, rest };
}

/* 길: 촘촘한 점으로 바꾼 뒤 거리로 찾는다 */
class Path {
  constructor(pts) {
    this.p = [pts[0]]; this.d = [0];
    for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 4)); for (let k = 1; k <= n; k++) { this.p.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); this.d.push(this.d[this.d.length - 1] + L / n); } }
    this.len = this.d[this.d.length - 1];
  }
  at(s) {
    const d = this.d, p = this.p; let lo = 0, hi = d.length - 1; if (s <= 0) hi = 1; else if (s >= this.len) lo = hi - 1; else while (hi - lo > 1) { const m = (lo + hi) >> 1; d[m] <= s ? lo = m : hi = m; }
    const t = (s - d[lo]) / (d[hi] - d[lo] || 1), a = p[lo], b = p[hi]; return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t };
  }
  near(x, z) { let k = 0, m = 1e9; this.p.forEach((q, i) => { const e = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (e < m) { m = e; k = i; } }); return { s: this.d[k], d: Math.sqrt(m) }; }
}
const arcPts = (cx, cz, r, a0, a1, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + r * Math.cos(a), cz + r * Math.sin(a)]; });
// 버스 길: 정류장에서는 승강장 턱에 바짝 붙는다
const DOCK = 2.2, dockX = (d, z) => { let k = 0; const e = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); for (const s of STATIONS) if (s.dir === d) { const a = d * s.z0, b = d * s.z1, lo = Math.min(a, b), hi = Math.max(a, b), q = d * z; k = Math.max(k, e((q - lo + 21) / 20) * (1 - e((q - hi) / 22))); } return BUSX + (DOCK - BUSX) * k; };
const busLane = d => { const p = []; for (let z = -620; z <= 620; z += 2) p.push([-d * dockX(d, d * z), d * z]); return p; };
// 버스 운전 체험 길: 운동장 네거리 남쪽 → 정류장 → 가련광장에서 전용 우회전
function busRightPath() {
  if (busRightPath.p) return busRightPath.p; const pts = []; for (let z = 425; z > -183; z -= 2) pts.push([dockX(-1, z), z]); pts.push([1.75, -183]); // 중앙 녹지가 끝난 뒤에 옮겨 탄다
  for (let i = 1; i <= 12; i++) { const t = i / 12, e = t * t * (3 - 2 * t); pts.push([1.75 + 3.5 * e, -183 - 36 * t]); }
  pts.push([5.25, -283], ...arcPts(17.25, -283, 12, Math.PI, Math.PI * 1.5).slice(1), [150, -295]); return busRightPath.p = new Path(pts);
}