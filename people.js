/* 보행자: 공개된 3D 사람 모델(Microsoft Rocketbox, MIT)을 가볍게 줄여 쓴다.
   뼈 움직임은 그림 한 장에 담아 두고 그래픽 카드가 읽는다. 사람·차의 위치는
   Pose 표 한 장에 모아 한 번만 보내므로 사람이 많아도 느려지지 않는다. */
'use strict';
/* ---------- 움직이는 것들의 위치표 ---------- */
const Pose = {
  W: 1024, n: 0, d: new Float32Array(1024 * 4 * 4),
  tex: null, init() { const t = this.tex = new T.DataTexture(this.d, 1024, 4, T.RGBAFormat, T.FloatType); t.minFilter = t.magFilter = T.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; },
  slot() { return this.n++; },
  set(i, r, a, b, c, d) { const o = (r * 1024 + i) * 4, q = this.d; q[o] = a; q[o + 1] = b; q[o + 2] = c; q[o + 3] = d; },
  flush() { this.tex.needsUpdate = true; },
  glsl: `attribute float iid;uniform sampler2D tPose;vec4 pose(float r){return texture2D(tPose,vec2((iid+.5)/1024.,(r+.5)/4.));}
vec3 turnY(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x);}
`,
};
// 같은 모양을 여러 번 그리는 묶음. 어느 것을 그릴지(iid)만 가끔 바꾼다
function swarm(geo, mat, dep, max) {
  const g = new T.InstancedBufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); if (geo.index) g.setIndex(geo.index);
  const a = new T.InstancedBufferAttribute(new Float32Array(max), 1); a.setUsage(T.DynamicDrawUsage); g.setAttribute('iid', a); g.instanceCount = 0;
  const m = new T.Mesh(g, mat); m.customDepthMaterial = dep; m.frustumCulled = false; m.matrixAutoUpdate = false; m.castShadow = true; m.visible = false; let was = '';
  m.userData.fill = l => { const k = l.join(); if (k === was) return; was = k; a.array.set(l); a.updateRange.count = l.length; a.needsUpdate = true; g.instanceCount = l.length; m.visible = l.length > 0; }; return m;
}
const People = {
  list: [], sets: [], data: null, pack: 0,
  init(scene) {
    const add = o => this.list.push({ t: rnd(9), sp: rnd(1.1, 1.45), ry: rnd(6.28), amp: 0, h: rnd(.94, 1.02), ...o });
    for (const n of ['N', 'S']) for (const q of [-1, 1]) for (const s of [-1, 1]) {
      if (!(n === 'N' && q > 0 && s > 0)) for (let i = 0; i < 4; i++) add({ n, mv: 'pedNS', a: [s * (21.4 + rnd(1.5)), NODES[n] + q * rnd(17, 21.5)], b: [s * rnd(4.4, 6.2), NODES[n] + q * rnd(17, 21.5)], p: i % 2 });
      for (let i = 0; i < 3; i++) add({ n, mv: 'pedEW', a: [s * rnd(22.5, 27.5), NODES[n] - 15 - rnd(1.5)], b: [s * rnd(22.5, 27.5), NODES[n] + 15 + rnd(1.5)], p: i % 2 });
    }
    for (const st of STATIONS) { st.fronts.forEach((f, i) => { for (let k = 0; k < (i ? 1 : 3); k++) add({ x: st.side * rnd(4.55, 5.5), z: f - st.dir * (2.7 + k * .95), ry: (st.side > 0 ? -1.57 : 1.57) + rnd(-.45, .45), st: st.id, bay: i }); }); for (const [i, z] of st.benches.entries()) for (const q of i % 2 ? [-.42] : [.42, -.45]) add({ x: st.side * 6.28, z: z + q, ry: st.side > 0 ? -1.57 : 1.57, sit: 1 }); }
    for (const s of [-1, 1]) for (const [a, b] of [[-600, -330], [-270, 270], [330, 600]]) for (let i = 0; i < (b - a) / 26; i++) { const x = s * rnd(25.2, 28.2); add({ a: [x, a], b: [x + s * rnd(-.4, .2), b], p: rnd(), stroll: 1 }); }
    // 버스에 앉아 가는 사람들, 휠체어를 탄 사람, 기사
    const seats = SEATS.filter(s => s[3] !== 'seatP'); for (const i of LOW ? [0, 3, 6, 9] : [0, 1, 3, 5, 7, 10, 13, 15, 18]) if (seats[i]) { const o = {}; add(o); const q = this.list[this.list.length - 1]; q.rider = 1; q.seat = seats[i]; q.gone = true; q.x = q.z = 0; Bus.riders.push(q); }
    for (const e of [{ drive: 1, seat: [.63, .78, -1.5] }, { chair: 1 }]) { add(e); const q = this.list[this.list.length - 1]; q.rider = 1; q.gone = true; q.x = q.z = 0; Bus.riders.push(q); }
    const D = this.data; if (!D) { this.list.length = 0; Bus.riders = []; return; }
    const raw = atob(D.json.data), bin = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i); D.json.data = null; const B = bin.buffer, C = D.json.chars, NB = D.json.bones, N0 = D.json.frames.reduce((a, b) => a + b), NF = N0 + 2, F = this.F = D.json.frames; this.SI = N0; this.DR = N0 + 1;
    const src = new Int16Array(B, D.json.mo, C.length * N0 * NB * 12), one = NB * 12; if (D.json.d) for (let c = 0; c < C.length; c++) for (let i = (c * N0 + 1) * one; i < (c + 1) * N0 * one; i++) src[i] += src[i - one]; // 휴대폰용은 앞 장면과의 차이만 담겨 있다
    const fl = new Float32Array(C.length * NF * one); C.forEach((c, k) => { for (let i = 0; i < N0 * one; i++) fl[k * NF * one + i] = src[k * N0 * one + i] / (i % 4 === 3 ? 12000 : 32000); this.sit(fl.subarray(k * NF * one, (k + 1) * NF * one), N0, one, c.lod[0], B); });
    const bt = new T.DataTexture(fl, NB * 3, C.length * NF, T.RGBAFormat, T.FloatType); bt.minFilter = bt.magFilter = T.NearestFilter; bt.generateMipmaps = false; bt.needsUpdate = true;
    const map = new T.Texture(D.img); if (D.img.close) map.flipY = false; map.encoding = T.sRGBEncoding; map.anisotropy = 4; map.needsUpdate = true;
    const SK = Pose.glsl + `attribute vec4 bi;attribute vec4 bw;uniform sampler2D tBone;
mat4 bone(float b,float f){float y=(f+.5)/${(C.length * NF).toFixed(1)};vec4 r0=texture2D(tBone,vec2((b*3.+.5)/${NB * 3}.,y)),r1=texture2D(tBone,vec2((b*3.+1.5)/${NB * 3}.,y)),r2=texture2D(tBone,vec2((b*3.+2.5)/${NB * 3}.,y));return mat4(r0.x,r1.x,r2.x,0.,r0.y,r1.y,r2.y,0.,r0.z,r1.z,r2.z,0.,r0.w,r1.w,r2.w,1.);}
mat4 rig(float f){mat4 m=bone(bi.x,f)*bw.x;if(bw.y>0.)m+=bone(bi.y,f)*bw.y;if(bw.z>0.)m+=bone(bi.z,f)*bw.z;return m;}
void person(inout vec3 p,inout vec3 n){vec4 a=pose(0.),b=pose(1.);mat4 m=rig(b.x);if(b.z>.01)m=m*(1.-b.z)+rig(b.y)*b.z;p=(m*vec4(p/15000.,1.)).xyz*b.w;n=mat3(m)*n;p=turnY(p,a.w)+a.xyz;n=turnY(n,a.w);}
`;
    const patch = (m, depth) => { m.onBeforeCompile = s => { s.uniforms.tPose = { value: Pose.tex }; s.uniforms.tBone = { value: bt }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + SK + (depth ? '' : 'varying vec3 vTint;')); if (depth) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position.xyz,dn=vec3(0.,1.,0.);person(transformed,dn);'); else { s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normal,lp=position.xyz;person(lp,objectNormal);vTint=pose(2.).xyz;').replace('#include <begin_vertex>', 'vec3 transformed=lp;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint;').replace('#include <map_fragment>', '#include <map_fragment>\n{vec3 q=diffuseColor.rgb;float sk=smoothstep(.05,.13,q.r-q.b)*step(q.b,q.g*1.05)*step(.12,q.r);diffuseColor.rgb*=mix(vTint,vec3(1.),sk);}'); } }; m.customProgramCacheKey = () => 'person' + (depth ? 1 : 0); return m; };
    const mat = patch(new T.MeshLambertMaterial({ map, alphaTest: .4, side: T.DoubleSide })), dep = patch(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), 1);
    const el = C.map((_, i) => i), old = C.findIndex(c => c.id === 'm012');
    this.list.forEach((o, i) => { o.id = Pose.slot(); o.k = i % 13 === 12 ? old : pick(el.filter(k => k !== old)); o.base = o.k * NF; o.phone = !o.stroll && rnd() < .4 ? 1 : 0; const l = rnd(.62, 1.12), w = rnd(-.09, .09); Pose.set(o.id, 2, l * (1 + w), l, l * (1 - w), 1); o.ph = rnd(); });
    C.forEach((c, k) => { const l = this.list.filter(o => o.k === k); this.sets.push({ l, m: c.lod.map(q => { const g = new T.BufferGeometry(), at = (n, A, w, off, nm) => g.setAttribute(n, new T.BufferAttribute(new A(B, off, q.n * w), w, nm)); at('position', Int16Array, 4, q.o[0], false); at('normal', Int8Array, 4, q.o[1], true); at('uv', Uint16Array, 2, q.o[2], true); at('bi', Uint8Array, 4, q.o[3], false); at('bw', Uint8Array, 4, q.o[4], true); g.setIndex(new T.BufferAttribute(new Uint16Array(B, q.o[5], q.ni), 1)); const e = swarm(g, mat, dep, l.length); scene.add(e); return e; }) }); });
  },
  /* 앉은 자세: 걷기 자료에서 관절 자리를 풀어내 다리와 팔을 접는다 */
  sit(A, N, one, q, B) {
    const pos = new Int16Array(B, q.o[0], q.n * 4), bi = new Uint8Array(B, q.o[3], q.n * 4), M = (f, b) => { const o = f * one + b * 12; return A.subarray(o, o + 12); };
    const mid = b => { const s = [0, 0, 0]; let n = 0; for (let i = 0; i < q.n; i++) if (bi[i * 4] === b) { for (let k = 0; k < 3; k++) s[k] += pos[i * 4 + k] / 15000; n++; } return s.map(v => v / (n || 1)); };
    const joint = (p, c) => { // 두 뼈가 늘 같은 곳으로 보내는 점
      const a = mid(p), b = mid(c), g = a.map((v, i) => (v + b[i]) / 2), H = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], r = [0, 0, 0]; for (let f = 0; f < N; f += 2) { const P = M(f, p), Q = M(f, c); for (let i = 0; i < 3; i++) { const d = [0, 1, 2, 3].map(j => P[i * 4 + j] - Q[i * 4 + j]); for (let j = 0; j < 3; j++) { r[j] -= d[j] * d[3]; for (let k = 0; k < 3; k++) H[j][k] += d[j] * d[k]; } } }
      const l = (H[0][0] + H[1][1] + H[2][2]) * 2e-3 + 1e-6; for (let j = 0; j < 3; j++) { H[j][j] += l; r[j] += l * g[j]; } const m = new T.Matrix3().set(...H.flat()).invert(); return new T.Vector3(...r).applyMatrix3(m); };
    const to = (m, v) => new T.Vector3(m[0] * v.x + m[1] * v.y + m[2] * v.z + m[3], m[4] * v.x + m[5] * v.y + m[6] * v.z + m[7], m[8] * v.x + m[9] * v.y + m[10] * v.z + m[11]);
    const L = { th: [20, 24], ca: [21, 25], ua: [7, 14], fa: [8, 15] }, base = 32, J = s => ({ hip: joint(0, L.th[s]), knee: joint(L.th[s], L.ca[s]), sh: joint(L.ua[s] - 1, L.ua[s]), el: joint(L.ua[s], L.fa[s]) }), JJ = [J(0), J(1)];
    [[-1.45, 1.4, -.42, -.72], [-1.3, 1.0, -.95, -.35]].forEach(([th, kn, ua, fa], w) => {
      const f = N + w; A.copyWithin(f * one, base * one, (base + 1) * one); const spin = (bones, at, a) => { const c = Math.cos(a), s = Math.sin(a); for (const b of bones) { const m = M(f, b); for (let j = 0; j < 4; j++) { const y = m[4 + j] - (j === 3 ? at.y : 0), z = m[8 + j] - (j === 3 ? at.z : 0); m[4 + j] = c * y - s * z + (j === 3 ? at.y : 0); m[8 + j] = s * y + c * z + (j === 3 ? at.z : 0); } } };
      const hy = (to(M(f, 0), JJ[0].hip).y + to(M(f, 0), JJ[1].hip).y) / 2, hz = (to(M(f, 0), JJ[0].hip).z + to(M(f, 0), JJ[1].hip).z) / 2;
      for (const s of [0, 1]) { const leg = [0, 1, 2, 3].map(i => L.th[s] + i), arm = [0, 1, 2, 3, 4, 5].map(i => L.ua[s] + i); spin(leg, to(M(f, 0), JJ[s].hip), th); spin(leg.slice(1), to(M(f, L.th[s]), JJ[s].knee), kn); spin(arm, to(M(f, L.ua[s] - 1), JJ[s].sh), ua); spin(arm.slice(1), to(M(f, L.ua[s]), JJ[s].el), fa); }
      for (let b = 0; b < one / 12; b++) { const m = M(f, b); m[7] -= hy - .1; m[11] -= hz; }
    });
  },
  f: new T.Vector3(),
  step(dt) {
    const C = cam.position, f = cam.getWorldDirection(this.f), F = this.F, mine = G.mode === 'drive' ? G.run.kind === 'bus' ? myBus : myCar : null, V = mine && { x: mine.position.x, z: mine.position.z, w: mine === myBus ? 2.5 : 1.8, L: mine === myBus ? 11 : 4.6 }, vs = mine ? Math.sin(mine.rotation.y) : 0, vc = mine ? Math.cos(mine.rotation.y) : 1;
    this.list.forEach((o, i) => {
      if (o.rider) return; if (o.sit) { Pose.set(o.id, 0, o.x, .75, o.z, o.ry); Pose.set(o.id, 1, o.base + this.SI, o.base + this.SI, 0, o.h); return; } let moving = false; o.t += dt;
      if (o.a) {
        const L = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]); if (o.dir === undefined) { o.dir = o.p > .5 ? -1 : 1; if (!o.stroll) o.p = o.dir > 0 ? 0 : 1; }
        const end = o.dir > 0 ? o.p >= 1 : o.p <= 0; if (end) { o.dir = -o.dir; o.wait = o.stroll ? 0 : 3 + (i % 5); }
        const start = o.dir > 0 ? o.p <= 0 : o.p >= 1; if (o.wait > 0) o.wait -= dt;
        else if (!o.stroll && V && ((X, Z) => { const lx = X * vc - Z * vs, lz = X * vs + Z * vc; return Math.abs(lx) < V.w / 2 + 1.1 && lz < .4 && lz > -V.L - .8; })(o.x - V.x, o.z - V.z)) ; // 내 차 옆에서는 멈춰 선다
        else if (o.stroll || !start || (sig => sig.c === 'g' && sig.left > L / o.sp)(Signal.get(o.n, o.mv))) { o.p = Math.max(0, Math.min(1, o.p + o.dir * o.sp * dt / L)); moving = true; }
        o.x = o.a[0] + (o.b[0] - o.a[0]) * o.p; o.z = o.a[1] + (o.b[1] - o.a[1]) * o.p; const to = Math.atan2((o.b[0] - o.a[0]) * o.dir, (o.b[1] - o.a[1]) * o.dir); let d = to - o.ry; d = Math.atan2(Math.sin(d), Math.cos(d)); o.ry += d * Math.min(1, dt * 6);
      }
      o.amp += ((moving ? 1 : 0) - o.amp) * Math.min(1, dt * 7); if (o.amp > .02) o.ph = (o.ph + dt * o.sp / 1.42) % 1;
      const u = (o.t * (o.phone ? .16 : .34)) % 1, rest = o.phone ? F[0] + F[1] + Math.floor((u < .5 ? u * 2 : 2 - u * 2) * (F[2] - 1)) : F[0] + Math.floor(u * F[1]), wk = Math.floor(o.ph * F[0]) % F[0], w = o.amp > .98 ? 0 : o.amp < .02 ? 1 : 1 - o.amp;
      Pose.set(o.id, 0, o.x, Math.abs(o.x) > 19.9 ? .15 : o.st || o.stand ? .3 : .03, o.z, o.ry); Pose.set(o.id, 1, o.base + (w === 1 ? rest : wk), o.base + rest, w === 1 ? 0 : w, o.h);
    });
    if ((this.pack -= dt) > 0 && !this.dirty) return; this.pack = .2; this.dirty = false; const R0 = LOW ? 9 : 16, R1 = LOW ? 110 : 190;
    for (const s of this.sets) { const a = [], b = []; for (const o of s.l) { const dx = o.x - C.x, dz = o.z - C.z, d = Math.hypot(dx, dz, C.y - 1); if (o.gone || d < .9 || d > R1 || (dx * f.x + dz * f.z < -10 && C.y < 20)) continue; (d < R0 ? a : b).push(o.id); } s.m[0].userData.fill(a); s.m[1].userData.fill(b); }
  },
};
