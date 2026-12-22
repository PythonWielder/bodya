'use strict';
// Honk Express: fly the Il-2 over a snowy valley while a train runs for the tunnel. WebGL2, no libraries.
(() => {
const { tiltFromSensor, makeWorld, clamp, D, CHUNK, LEVELS, endless } = SNOW;
const $ = id => document.getElementById(id);
const cv = $('game'), params = new URLSearchParams(location.search), DEBUG = params.get('debug') === '1';
const gl = cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
if (!gl) { $('nogl').hidden = false; $('start').hidden = true; return; }

/* ---------- settings, kept in this browser ---------- */
const KEY = 'bodya.snowline';
let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
const settings = { best: saved.best || {}, winter: !!saved.winter, calm: saved.calm ?? matchMedia('(prefers-reduced-motion: reduce)').matches, invert: !!saved.flip,   // 'flip', not the old 'invert': the default direction changed, so old choices start fresh
  sens: clamp(+saved.sens || 1, .5, 2) };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ flip: settings.invert, sens: settings.sens, best: settings.best, winter: settings.winter, calm: settings.calm })); } catch {} };

let mode = 'menu';   // menu, play, paused
const kit = KIT(document.createElement('canvas'), 1, { playing: () => mode === 'play', grab: () => {} });

/* ---------- shaders ---------- */
const HEAD = '#version 300 es\nprecision highp float;\n';
const COMMON = `
uniform vec3 uSun, uCam, uSunC, uAmb; uniform vec2 uAir; uniform float uFar; uniform sampler2D uShadow; uniform vec3 uMap;   // uAir: whiteout, dusk
vec3 sky(vec3 d) {
  float y = clamp(d.y, 0., 1.);
  vec3 c = mix(vec3(1., .82, .68), vec3(.42, .62, .9), pow(y, .5));
  c = mix(c, mix(vec3(.93, .46, .26), vec3(.09, .12, .27), pow(y, .35)), uAir.y);
  float s = max(dot(d, uSun), 0.);
  c += (vec3(1., .7, .42) * pow(s, 6.) * (.3 + uAir.y * .5) * (1. - y) + vec3(1., .92, .75) * pow(s, 5000. - uAir.y * 3500.) * 2.5) * (1. - uAir.x);
  return mix(c, vec3(.8, .82, .87), uAir.x);
}
vec3 fogged(vec3 c, vec3 wp) {
  vec3 v = wp - uCam; float d = length(v);
  float f = max(1. - exp(-pow(d / (uFar * .6), 2.)), smoothstep(uFar * .8, uFar, d));
  return mix(c, sky(normalize(vec3(v.x, length(v.xz) * .03, v.z))), f);
}
float shade(vec3 wp) {
  vec2 uv = (wp.xz - uMap.xy) / uMap.z + .5;
  vec2 e = smoothstep(0., .06, uv) * smoothstep(1., .94, uv);
  return texture(uShadow, uv).r * e.x * e.y;
}
vec3 lit(vec3 alb, vec3 n, float sh) {
  float dif = max(dot(n, uSun), 0.) * (1. - sh);
  vec3 amb = uAmb * (.78 + .22 * n.y) * (1. - sh * .22);
  return alb * (amb + uSunC * dif);
}
vec3 faceNormal(vec3 wp) { vec3 n = normalize(cross(dFdx(wp), dFdy(wp))); return dot(n, uCam - wp) < 0. ? -n : n; }
`;
const SRC = {
  world: [`in vec3 aPos; in vec4 aCol; uniform mat4 uVP, uModel; out vec3 vW; flat out vec4 vC;
    void main() { vec4 w = uModel * vec4(aPos, 1.); vW = w.xyz; vC = aCol; gl_Position = uVP * w; }`,
    `${COMMON} in vec3 vW; flat in vec4 vC; uniform float uShade, uTint; out vec4 o;
    void main() { o = vec4(fogged(lit(vC.rgb * uTint, faceNormal(vW), shade(vW) * uShade), vW), 1.); }`],
  tree: [`in vec3 aPos; in vec4 aCol; in vec4 aI; uniform mat4 uVP; out vec3 vW; flat out vec4 vC;
    void main() { float r = fract(sin(dot(aI.xz, vec2(12.9898, 78.233))) * 43758.5) * 6.283, c = cos(r), s = sin(r);
      vec3 p = aPos * aI.w; p.xz = mat2(c, -s, s, c) * p.xz; vW = aI.xyz + p; vC = aCol; gl_Position = uVP * vec4(vW, 1.); }`,
    `${COMMON} in vec3 vW; flat in vec4 vC; out vec4 o;
    void main() { o = vec4(fogged(lit(vC.rgb, faceNormal(vW), shade(vW) * .6), vW), 1.); }`],
  plane: [`in vec3 aPos; in vec4 aCol; uniform mat4 uVP, uModel; out vec3 vW, vO; flat out vec4 vC;
    void main() { vec4 w = uModel * vec4(aPos, 1.); vW = w.xyz; vO = aPos; vC = aCol; gl_Position = uVP * w; }`,
    `${COMMON} in vec3 vW, vO; flat in vec4 vC; uniform mat4 uModel; uniform float uWinter; out vec4 o;
    float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
    float star(vec2 p, float r) {
      const vec2 k1 = vec2(.809016994, -.587785252), k2 = vec2(-.809016994, -.587785252);
      p /= r; p.x = abs(p.x); p -= 2. * max(dot(k1, p), 0.) * k1; p -= 2. * max(dot(k2, p), 0.) * k2; p.x = abs(p.x); p.y -= 1.;
      vec2 ba = .42 * vec2(-k1.y, k1.x) - vec2(0, 1); float h = clamp(dot(p, ba) / dot(ba, ba), 0., 1.);
      return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y) * r;
    }
    float seg(vec2 q, vec2 a, vec2 b) { vec2 pa = q - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)); }
    float digit(vec2 q, int m) {   // seven segments in a .5 x 1 box
      float d = 9.;
      if ((m & 1) != 0) d = min(d, seg(q, vec2(0, 1), vec2(.5, 1)));
      if ((m & 2) != 0) d = min(d, seg(q, vec2(.5, 1), vec2(.5, .5)));
      if ((m & 4) != 0) d = min(d, seg(q, vec2(.5, .5), vec2(.5, 0)));
      if ((m & 8) != 0) d = min(d, seg(q, vec2(0, 0), vec2(.5, 0)));
      if ((m & 16) != 0) d = min(d, seg(q, vec2(0, 0), vec2(0, .5)));
      if ((m & 32) != 0) d = min(d, seg(q, vec2(0, .5), vec2(0, 1)));
      if ((m & 64) != 0) d = min(d, seg(q, vec2(0, .5), vec2(.5, .5)));
      return d;
    }
    void main() {
      vec3 n = faceNormal(vW), on = transpose(mat3(uModel)) * n, c = vC.rgb;
      int m = int(vC.a * 4. + .5);
      if (m < 3) {
        vec2 pp = abs(on.x) > .6 ? vO.zy : vO.xz;
        vec3 camo = mix(vec3(.31, .35, .22), vec3(.48, .42, .3), smoothstep(.42, .58, vn(pp * .55 + 3.1)));
        camo = mix(camo, vec3(.235, .26, .27), smoothstep(.52, .66, vn(pp * .8 + 17.)));
        camo = mix(camo, vec3(.82, .84, .82), uWinter * smoothstep(.3, .5, vn(pp * 2.3 + 40.)));
        c = mix(vec3(.56, .69, .77), camo, smoothstep(-.45, -.12, on.y));
        float st = 9., num = 9.;
        if (m == 1 && abs(vO.x) > 3.5) st = star(vec2(abs(vO.x) - 4.7, vO.z - .1), .55);
        if (m == 2 && abs(on.x) > .5) st = star(vec2(vO.z + 5.78, vO.y - 1.32), .4);
        if (m == 0 && abs(on.x) > .5) {
          st = star(vec2(vO.z + 3.35, vO.y - .26), .36);
          float u = (vO.z + 1.95) * (on.x > 0. ? -1. : 1.), v = (vO.y + .02) / .46;
          if (v > -.2 && v < 1.2) num = min(digit(vec2((u + .32) / .46, v), 91), digit(vec2((u - .06) / .46, v), 7)) * .46;   // "27"
        }
        if (st < .045 || num < .04) c = vec3(.95);
        if (st < 0.) c = vec3(.77, .09, .11);
      } else if (m == 3) {
        c = mix(vec3(.55, .66, .74), sky(reflect(normalize(vW - uCam), n)), .45);
        if (fract(vO.z / .5) < .1 || vO.y < .9) c = vec3(.31, .35, .22);
      }
      o = vec4(fogged(lit(c, n, 0.), vW), 1.);
    }`],
  sky: [`out vec2 vP; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1.; vP = p; gl_Position = vec4(p, .9999, 1.); }`,
    `${COMMON} in vec2 vP; uniform vec3 uF, uR, uU; uniform vec2 uTan; out vec4 o;
    void main() { o = vec4(sky(normalize(uF + uR * vP.x * uTan.x + uU * vP.y * uTan.y)), 1.); }`],
  blob: [`in vec2 aQ; in vec4 aI; uniform vec3 uMap; uniform vec2 uAway; out vec2 vQ;
    void main() { float len = aI.w * 24., w = aI.w * 2.9; vec2 side = vec2(-uAway.y, uAway.x);
      vec2 p = aI.xz + uAway * (aQ.y * len - w * .35) + side * aQ.x * w * (1. - .5 * aQ.y); vQ = aQ;
      gl_Position = vec4((p - uMap.xy) / uMap.z * 2., 0., 1.); }`,
    `in vec2 vQ; out vec4 o; void main() { o = vec4(.62 * (1. - vQ.x * vQ.x) * (1. - vQ.y * vQ.y * .8), 0, 0, 1); }`],
  cast: [`in vec3 aPos; uniform mat4 uModel; uniform vec3 uMap, uLight; uniform float uGround;
    void main() { vec3 w = (uModel * vec4(aPos, 1.)).xyz; vec2 g = w.xz - uLight.xz * (w.y - uGround) / uLight.y;
      gl_Position = vec4((g - uMap.xy) / uMap.z * 2., 0., 1.); }`,
    `uniform float uDark; out vec4 o; void main() { o = vec4(uDark, 0, 0, 1); }`],
  puff: [`in vec2 aQ; in vec4 aI; in float aA; in float aH; uniform mat4 uVP; uniform vec3 uR, uU; out vec2 vQ; out float vA, vH; out vec3 vW;
    void main() { vW = aI.xyz + (uR * aQ.x + uU * aQ.y) * aI.w; vQ = aQ; vA = aA; vH = aH; gl_Position = uVP * vec4(vW, 1.); }`,
    `${COMMON} in vec2 vQ; in float vA, vH; in vec3 vW; out vec4 o;
    void main() { float r = dot(vQ, vQ); if (r > 1.) discard; float a = vA * (1. - r) * (1. - r), fire = max(vH, 0.);
      vec3 c = mix(vec3(.6, .64, .73), vec3(1., .95, .88), clamp(.55 + vQ.y * .45 + vQ.x * .2, 0., 1.)) * (1. - max(-vH, 0.) * .78);
      c = mix(fogged(c, vW), mix(vec3(1., .38, .08), vec3(1., .92, .6), 1. - r), fire);
      o = vec4(c * a, a * (1. - fire * .5)); }`],
  tracer: [`in vec2 aQ; in vec4 aI; in vec4 aV; uniform mat4 uVP; uniform vec3 uCam; out float vT, vK;
    void main() { float w = max(aI.w, length(aI.xyz - uCam) * .0024); vec3 side = normalize(cross(aV.xyz, aI.xyz - uCam)) * w;
      vT = aQ.y; vK = aV.w; gl_Position = uVP * vec4(aI.xyz - aV.xyz * aQ.y + side * aQ.x, 1.); }`,
    `in float vT, vK; out vec4 o;
    void main() { vec3 c = mix(vec3(1., .86, .45), vec3(1., .55, .2), vK); o = vec4(c * (1. - vT) * 1.5, 0.); }`],
  snow: [`uniform mat4 uVP; uniform vec3 uCam; uniform float uT, uPx; out float vA;
    void main() { float i = float(gl_VertexID); vec3 h = fract(sin(vec3(i * 12.9898, i * 78.233, i * 37.719)) * 43758.5453) * 80.;
      h += vec3(uT * 1.5 + sin(uT * .7 + i) * .8, -uT * 3., 0.); vec3 p = uCam + mod(h - uCam, 80.) - 40.;
      float d = length(p - uCam); vA = (1. - smoothstep(25., 40., d)) * .85; gl_Position = uVP * vec4(p, 1.); gl_PointSize = clamp(uPx * 90. / d, 1., 7. * uPx); }`,
    `in float vA; out vec4 o; void main() { vec2 q = gl_PointCoord * 2. - 1.; float a = vA * max(1. - dot(q, q), 0.); o = vec4(vec3(1.) * a, a); }`],
};
const ATTR = ['aPos', 'aCol', 'aI', 'aQ', 'aA', 'aH', 'aV'];
let P = {};   // programs, each with its uniform locations
function program(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, HEAD + src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  ATTR.forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
  return { p, u };
}

/* ---------- maths (no allocations in the loop) ---------- */
const M = () => new Float32Array(16);
function perspective(o, fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2); o.fill(0); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); }
function view(o, e, F, R, U) {   // camera at e looking along F, with right R and up U
  o[0] = R[0]; o[4] = R[1]; o[8] = R[2]; o[12] = -(R[0] * e[0] + R[1] * e[1] + R[2] * e[2]);
  o[1] = U[0]; o[5] = U[1]; o[9] = U[2]; o[13] = -(U[0] * e[0] + U[1] * e[1] + U[2] * e[2]);
  o[2] = -F[0]; o[6] = -F[1]; o[10] = -F[2]; o[14] = F[0] * e[0] + F[1] * e[1] + F[2] * e[2];
  o[3] = 0; o[7] = 0; o[11] = 0; o[15] = 1;
}
function mul(o, a, b) { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; T16[i * 4 + j] = s; } o.set(T16); }
const T16 = M();
function basis(o, L, U, F, x, y, z) { o[0] = L[0]; o[1] = L[1]; o[2] = L[2]; o[3] = 0; o[4] = U[0]; o[5] = U[1]; o[6] = U[2]; o[7] = 0; o[8] = F[0]; o[9] = F[1]; o[10] = F[2]; o[11] = 0; o[12] = x; o[13] = y; o[14] = z; o[15] = 1; }
const cross = (o, a, b) => { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; o[2] = z; return o; };
const norm = o => { const l = Math.hypot(o[0], o[1], o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l; return o; };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const V = () => new Float32Array(3);

/* ---------- light ---------- */
const SUN = norm(new Float32Array([Math.cos(13 * D) * .55, Math.sin(13 * D), Math.cos(13 * D) * .83]));
const SUNC = new Float32Array(3), AMB = new Float32Array(3), AIR = new Float32Array(2);
function setLight(L) {   // day, whiteout or dusk
  const el = (L.dusk ? 5 : 13) * D; SUN[0] = Math.cos(el) * .55; SUN[1] = Math.sin(el); SUN[2] = Math.cos(el) * .83; norm(SUN);
  SUNC.set(L.dusk ? [1.15, .58, .32] : L.snow ? [.6, .6, .62] : [1.45, 1.15, .86]); AMB.set(L.dusk ? [.3, .33, .52] : L.snow ? [.86, .9, .98] : [.55, .64, .84]);
  AIR[0] = L.snow ? 1 : 0; AIR[1] = L.dusk ? 1 : 0;
}
const LONG = norm(new Float32Array([SUN[0], .42, SUN[2]]));        // tree and train shadows: long, but not across the whole valley
const STEEP = norm(new Float32Array([SUN[0] * .5, 1, SUN[2] * .5]));  // the plane's shadow lands near it, so it shows the height
const AWAY = new Float32Array([-LONG[0], -LONG[2]]); { const l = Math.hypot(AWAY[0], AWAY[1]); AWAY[0] /= l; AWAY[1] /= l; }

/* ---------- GPU objects ---------- */
const SLOT_VERTS = 8 * 8 * 6, RADIUS = 9, OFFSETS = [];
for (let dx = -RADIUS; dx <= RADIUS; dx++) for (let dz = -RADIUS; dz <= RADIUS; dz++) if (dx * dx + dz * dz <= (RADIUS + .5) ** 2) OFFSETS.push([dx, dz, Math.hypot(dx, dz)]);
OFFSETS.sort((a, b) => a[2] - b[2]);
const SLOTS = OFFSETS.length + 12, MAX_TREES = 700, SHADOW = 512, MAP = 380, PUFFS = 200;
let G = {}, W, models;
const slots = Array.from({ length: SLOTS }, () => ({ key: null, cx: 0, cz: 0, trees: new Float32Array(400), n: 0 }));
const slotOf = new Map();
const scratch = new ArrayBuffer(SLOT_VERTS * 16), sf = new Float32Array(scratch), su = new Uint8Array(scratch), zeros = new Uint8Array(SLOT_VERTS * 16);
const treeInst = new Float32Array(MAX_TREES * 4), puffInst = new Float32Array(PUFFS * 6), puffs = [];
const SHOTS = 80, shotInst = new Float32Array(SHOTS * 8);

function meshVao(buf, inst, instOffset = 0) {
  const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 16, 12);
  if (inst) { gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, instOffset); gl.vertexAttribDivisor(2, 1); }
  gl.bindVertexArray(null); return v;
}
function upload(model, usage = gl.STATIC_DRAW) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, model.data, usage); return { buf: b, count: model.count, vao: meshVao(b) }; }

function setupGL() {
  P = Object.fromEntries(Object.entries(SRC).map(([k, [vs, fs]]) => [k, program(vs, fs)]));
  models = {
    plane: upload(MODELS.plane()), prop: upload(MODELS.prop()), loco: upload(MODELS.loco()), tanker: upload(MODELS.tanker()), coal: upload(MODELS.coal()),
    brown: upload(MODELS.boxcar([92, 66, 46])), red: upload(MODELS.boxcar([110, 46, 34])), line: upload(MODELS.line(W)), flak: upload(MODELS.flak()), tank: upload(MODELS.tank()),
  };
  const near = MODELS.tree(false), far = MODELS.tree(true);
  G.treeBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, G.treeBuf); gl.bufferData(gl.ARRAY_BUFFER, treeInst.byteLength, gl.DYNAMIC_DRAW);
  G.nearModel = upload(near); G.farModel = upload(far);
  G.nearVao = meshVao(G.nearModel.buf, G.treeBuf); G.farVao = meshVao(G.farModel.buf, G.treeBuf);
  G.terrain = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, G.terrain); gl.bufferData(gl.ARRAY_BUFFER, SLOTS * SLOT_VERTS * 16, gl.DYNAMIC_DRAW);
  G.terrainVao = meshVao(G.terrain);
  // A unit quad for tree shadows and smoke puffs
  G.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, G.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, 1, 1, -1, 0, 1, 1, -1, 1]), gl.STATIC_DRAW);
  G.blobVao = gl.createVertexArray(); gl.bindVertexArray(G.blobVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.quad); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.treeBuf); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(2, 1);
  G.puffQuad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, G.puffQuad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
  G.puffBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, G.puffBuf); gl.bufferData(gl.ARRAY_BUFFER, puffInst.byteLength, gl.DYNAMIC_DRAW);
  G.puffVao = gl.createVertexArray(); gl.bindVertexArray(G.puffVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.puffQuad); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.puffBuf); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 24, 0); gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, 24, 16); gl.vertexAttribDivisor(4, 1);
  gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 24, 20); gl.vertexAttribDivisor(5, 1);
  // Tracers and rockets: a streak along their path
  G.shotBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, G.shotBuf); gl.bufferData(gl.ARRAY_BUFFER, shotInst.byteLength, gl.DYNAMIC_DRAW);
  G.shotVao = gl.createVertexArray(); gl.bindVertexArray(G.shotVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.quad); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.shotBuf); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(6, 1);
  gl.bindVertexArray(null);
  G.sky = gl.createVertexArray();
  // The shadow map: a top-down picture of where shadows fall, read by the ground
  G.shadowTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, G.shadowTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SHADOW, SHADOW, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  G.shadowFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, G.shadowFb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, G.shadowTex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  slotOf.clear(); for (const s of slots) s.key = null;
}

/* ---------- terrain chunks, built a few at a time ---------- */
const SNOWC = [229, 236, 250], ROCK = [138, 144, 156];
function buildChunk(slot, cx, cz) {
  const H = new Float32Array(81), x0 = cx * CHUNK, z0 = cz * CHUNK;   // 9 x 9 heights, 8 m apart
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) H[i * 9 + j] = W.ground(x0 + i * 8, z0 + j * 8);
  let v = 0;
  const put = (x, y, z, c, t) => { sf[v * 4] = x; sf[v * 4 + 1] = y; sf[v * 4 + 2] = z; su[v * 16 + 12] = c[0] * t; su[v * 16 + 13] = c[1] * t; su[v * 16 + 14] = Math.min(255, c[2] * t); su[v * 16 + 15] = 255; v++; };
  const tri = (ax, az, bx, bz, qx, qz) => {
    const ay = H[ax * 9 + az], by = H[bx * 9 + bz], qy = H[qx * 9 + qz];
    const ux = (bx - ax) * 8, uy = by - ay, uz = (bz - az) * 8, wx = (qx - ax) * 8, wy = qy - ay, wz = (qz - az) * 8;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, up = Math.abs(ny) / Math.hypot(nx, ny, nz);
    const c = up < .78 ? ROCK : SNOWC, t = .97 + SNOW.hash(cx * 16 + ax + bx, cz * 16 + az + qz, 7) * .05;
    put(x0 + ax * 8, ay, z0 + az * 8, c, t); put(x0 + bx * 8, by, z0 + bz * 8, c, t); put(x0 + qx * 8, qy, z0 + qz * 8, c, t);
  };
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    if ((i + j) & 1) { tri(i, j, i + 1, j, i + 1, j + 1); tri(i, j, i + 1, j + 1, i, j + 1); }
    else { tri(i, j, i + 1, j, i, j + 1); tri(i + 1, j, i + 1, j + 1, i, j + 1); }
  }
  const idx = slots.indexOf(slot);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.terrain); gl.bufferSubData(gl.ARRAY_BUFFER, idx * SLOT_VERTS * 16, scratch);
  slot.n = W.trees(cx, cz, slot.trees); slot.cx = cx; slot.cz = cz; slot.key = cx * 65536 + cz; slotOf.set(slot.key, slot);
}
let centre = null;
function updateChunks(x, z, budget) {
  const ccx = Math.floor(x / CHUNK), ccz = Math.floor(z / CHUNK);
  if (!centre || centre[0] !== ccx || centre[1] !== ccz) {
    centre = [ccx, ccz];
    slots.forEach((s, i) => {
      if (s.key === null || (s.cx - ccx) ** 2 + (s.cz - ccz) ** 2 <= (RADIUS + .5) ** 2) return;
      slotOf.delete(s.key); s.key = null; s.n = 0;
      gl.bindBuffer(gl.ARRAY_BUFFER, G.terrain); gl.bufferSubData(gl.ARRAY_BUFFER, i * SLOT_VERTS * 16, zeros);
    });
  }
  for (const [dx, dz] of OFFSETS) {
    if (budget <= 0) break;
    const k = (ccx + dx) * 65536 + ccz + dz;
    if (slotOf.has(k)) continue;
    const free = slots.find(s => s.key === null); if (!free) break;
    buildChunk(free, ccx + dx, ccz + dz); budget--;
  }
}

/* ---------- flight ---------- */
const plane = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, bank: 0, speed: 45, armor: 100, hitWait: 0 }, before = { ...plane };
let simT = 0, trainS = 0, flash = 0, shake = 0, homing = false, propA = 0;
const jolt = k => { if (!settings.calm) shake = Math.max(shake, k); };   // camera shake, off with Reduce motion
const input = { roll: 0, pitch: 0 };

let round = 0;   // Endless: the round being flown, from 0
function startLevel(n, r = 0) {
  const L = n < LEVELS.length ? LEVELS[n] : endless(r), seed = n < LEVELS.length ? 1000 + n * 7 : 5000 + r * 31;
  round = r;
  if (W && W.seed !== seed) { slotOf.clear(); for (const sl of slots) { sl.key = null; sl.n = 0; } if (G.terrain) { gl.bindBuffer(gl.ARRAY_BUFFER, G.terrain); gl.bufferData(gl.ARRAY_BUFFER, SLOTS * SLOT_VERTS * 16, gl.DYNAMIC_DRAW); } }
  W = makeWorld(n, seed, L); setLight(L);
  Object.assign(plane, { x: W.railX(-140), z: -140, y: W.railY(-140) + 55, yaw: 0, pitch: 0, bank: 0, speed: 45, armor: 100, hitWait: 0 });
  Object.assign(before, plane);
  trainS = W.START; simT = 0; centre = null;
  if (models) { gl.deleteBuffer(models.line.buf); models.line = upload(MODELS.line(W)); }
}

function step(dt) {
  Object.assign(before, plane);
  simT += dt;
  readControls(dt);
  let tb = input.roll * 60 * D, tp = input.pitch * (input.pitch > 0 ? 25 : 30) * D;
  if (plane.armor <= 0) { tb = 0; tp = 3 * D; }   // out of armour: the plane flies on, trailing smoke
  const g = W.ground(plane.x, plane.z), agl = plane.y - g;
  if (agl < 12) tp = Math.max(tp, (12 - agl) / 6 * 14 * D);   // soft ground protection
  if (agl > 108) tp = Math.min(tp, (120 - agl) / 12 * 25 * D);
  const r = W.toRail(plane.x, plane.z);
  if (r.d > 600) homing = true; else if (r.d < 430) homing = false;
  if (homing) tb = clamp(-wrap(Math.atan2(r.dx, r.dz) - plane.yaw) * 1.6, -1, 1) * 50 * D;
  plane.bank += (tb - plane.bank) * (1 - Math.exp(-dt / .15));
  plane.pitch += (tp - plane.pitch) * (1 - Math.exp(-dt / .2));
  plane.yaw -= clamp(28 * D * Math.tan(plane.bank), -45 * D, 45 * D) * dt;
  const want = 45 - 8 * clamp(plane.pitch / (plane.pitch > 0 ? 25 * D : 30 * D), -1, 1);
  plane.speed += (want - plane.speed) * (1 - Math.exp(-dt / 1.2));
  const cp = Math.cos(plane.pitch);
  plane.x += Math.sin(plane.yaw) * cp * plane.speed * dt; plane.z += Math.cos(plane.yaw) * cp * plane.speed * dt; plane.y += Math.sin(plane.pitch) * plane.speed * dt;
  const g2 = W.ground(plane.x, plane.z);
  plane.hitWait -= dt;
  if (plane.y < g2 + 6) { plane.y = g2 + 6; hit(); }
  plane.y = Math.min(plane.y, g2 + 120);
  const s = slotOf.get(Math.floor(plane.x / CHUNK) * 65536 + Math.floor(plane.z / CHUNK));
  if (s) for (let i = 0; i < s.n; i++) {
    const t = s.trees, k = i * 4, sc = t[k + 3];
    if (Math.hypot(t[k] - plane.x, t[k + 2] - plane.z) < 1.5 + 2.6 * sc && plane.y < t[k + 1] + 11 * sc) { plane.y = t[k + 1] + 11 * sc + 1; hit(); break; }
  }
  combat(dt);
}
function hit() {   // a tree or the ground: costs armour and bounces the plane up, never an instant crash
  if (plane.hitWait > 0) return;
  plane.armor = Math.max(0, plane.armor - 20); plane.pitch = 20 * D; plane.hitWait = .8; flash = 1; jolt(1);
  sound.hit(); navigator.vibrate?.(60);
  if (plane.armor <= 0) end('lose', 'Your plane ran out of armour.');
}

/* ---------- controls: tilt, drag, keys ---------- */
let control = 'keys';               // tilt, drag or keys
const tilt = { raw: null, roll: 0, pitch: 0, zeroR: 0, zeroP: 0, cal: 0, n: 0, sumR: 0, sumP: 0, got: false, beta: 0, gamma: 0 };
const keys = new Set();
const screenAngle = () => (screen.orientation?.angle ?? window.orientation ?? 0) * D;
function onTilt(e) {
  if (e.beta == null || e.gamma == null) return;
  tilt.got = true; tilt.beta = e.beta; tilt.gamma = e.gamma;
  tilt.raw = tiltFromSensor(e.beta * D, e.gamma * D, screenAngle());
}
function recenter() { tilt.cal = .5; tilt.n = 0; tilt.sumR = 0; tilt.sumP = 0; }
function askTilt() {   // must run straight inside the Start tap, before any await, for iOS
  if (!('DeviceOrientationEvent' in window) || !matchMedia('(pointer: coarse)').matches) return;
  const listen = () => { addEventListener('deviceorientation', onTilt); control = 'tilt'; recenter(); setTimeout(() => { if (!tilt.got) useDrag('No tilt sensor answered, so drag to steer.'); }, 1000); };
  const ask = DeviceOrientationEvent.requestPermission;
  if (typeof ask === 'function') ask.call(DeviceOrientationEvent).then(r => r === 'granted' ? listen() : useDrag('Tilt is off, so drag to steer.')).catch(() => useDrag('Tilt is off, so drag to steer.'));
  else listen();
}
function useDrag(why) { control = 'drag'; say(why); $('recenter').hidden = true; }
function readControls(dt) {
  let roll = 0, pitch = 0;
  if (control === 'tilt' && tilt.raw) {
    const k = 1 - Math.exp(-dt / .06);
    tilt.roll += wrap(tilt.raw.roll - tilt.roll) * k; tilt.pitch += wrap(tilt.raw.pitch - tilt.pitch) * k;
    if (tilt.cal > 0) {
      tilt.cal -= dt; tilt.sumR += tilt.roll; tilt.sumP += tilt.pitch; tilt.n++;
      tilt.zeroR = tilt.sumR / tilt.n; tilt.zeroP = tilt.sumP / tilt.n;
    } else {
      const live = (v, full) => Math.sign(v) * clamp((Math.abs(v) - 2 * D) / (full - 2 * D), 0, 1);
      roll = live(wrap(tilt.roll - tilt.zeroR), 30 * D / settings.sens);
      pitch = live(wrap(tilt.pitch - tilt.zeroP), 20 * D / settings.sens);
    }
  }
  if (kit.drag.on) { roll = kit.drag.x * settings.sens; pitch = kit.drag.y * settings.sens; }
  const kr = (keys.has('ArrowRight') || keys.has('KeyD')) - (keys.has('ArrowLeft') || keys.has('KeyA'));
  const kp = keys.has('ArrowUp') - keys.has('ArrowDown');
  if (kr || kp) { roll = kr; pitch = kp; }
  if (!settings.invert) pitch = -pitch;   // swapped at the player's request: top edge away climbs; finger up and the Up key dive, like a flight stick
  input.roll = clamp(roll, -1, 1); input.pitch = clamp(pitch, -1, 1);
}
addEventListener('keydown', e => {
  if (e.code === 'KeyP' || e.code === 'Escape') { if (mode === 'play') pause(); else if (mode === 'paused' && e.code === 'KeyP') resume(); return; }
  if (mode === 'play' && /^Shift/.test(e.code) && !e.repeat) launch();
  if (mode === 'play' && /^Arrow|^Key[AD]$|^Space$/.test(e.code)) { keys.add(e.code); e.preventDefault(); }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const onTurn = () => { if (control === 'tilt') recenter(); };
screen.orientation?.addEventListener?.('change', onTurn); addEventListener('orientationchange', onTurn);

/* ---------- camera ---------- */
const cam = { off: new Float32Array([0, 5, -22]), eye: V(), F: V(), R: V(), U: V() };
const VP = M(), PR = M(), VI = M(), MODEL = M(), PROPM = M(), TMP = M(), IDENT = M(); IDENT[0] = IDENT[5] = IDENT[10] = IDENT[15] = 1;
const pF = V(), pU = V(), pL = V(), up0 = V(), r0 = V(), WUP = new Float32Array([0, 1, 0]);
let fovY = 58 * D, aspect = 1, tanX = 1, tanY = 1;
function planeBasis(s) {
  const cp = Math.cos(s.pitch);
  pF[0] = Math.sin(s.yaw) * cp; pF[1] = Math.sin(s.pitch); pF[2] = Math.cos(s.yaw) * cp;
  norm(cross(r0, pF, WUP)); cross(up0, r0, pF);
  const c = Math.cos(s.bank), n = Math.sin(s.bank);
  for (let i = 0; i < 3; i++) { pU[i] = up0[i] * c + r0[i] * n; pL[i] = -(r0[i] * c - up0[i] * n); }
}
function placeCamera(s, dt) {
  const half = s.pitch * .5, fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  const ox = -fx * Math.cos(half) * 22, oy = 5 - Math.sin(half) * 22, oz = -fz * Math.cos(half) * 22, k = 1 - Math.exp(-dt / .25);
  cam.off[0] += (ox - cam.off[0]) * k; cam.off[1] += (oy - cam.off[1]) * k; cam.off[2] += (oz - cam.off[2]) * k;
  const e = cam.eye; e[0] = s.x + cam.off[0]; e[1] = s.y + cam.off[1]; e[2] = s.z + cam.off[2];
  if (shake > 0) { const a = shake * shake * .7, t = simT * 40; e[0] += Math.sin(t) * a; e[1] += Math.sin(t * 1.3 + 1) * a; e[2] += Math.cos(t * .9) * a; shake = Math.max(0, shake - dt * 2.5); }
  let floor = W.ground(e[0], e[2]) + 3;
  const sl = slotOf.get(Math.floor(e[0] / CHUNK) * 65536 + Math.floor(e[2] / CHUNK));
  if (sl) for (let i = 0; i < sl.n; i++) { const t = sl.trees, q = i * 4; if (Math.hypot(t[q] - e[0], t[q + 2] - e[2]) < 4 + 2.6 * t[q + 3]) floor = Math.max(floor, t[q + 1] + 11 * t[q + 3] + 3); }
  e[1] = Math.max(e[1], floor);
  const F = cam.F; F[0] = s.x + fx * 30 - e[0]; F[1] = s.y + 1.2 - e[1]; F[2] = s.z + fz * 30 - e[2]; norm(F);
  norm(cross(r0, F, WUP)); cross(up0, r0, F);
  const a = s.bank * .25, c = Math.cos(a), n = Math.sin(a);
  for (let i = 0; i < 3; i++) { cam.U[i] = up0[i] * c + r0[i] * n; cam.R[i] = r0[i] * c - up0[i] * n; }
  aspect = cv.width / cv.height; fovY = (aspect < 1 ? 75 : 58) * D; tanY = Math.tan(fovY / 2); tanX = tanY * aspect;
  perspective(PR, fovY, aspect, .5, far() + 50); view(VI, e, F, cam.R, cam.U); mul(VP, PR, VI);
}
const far = () => W.L.view || 600;

/* ---------- train ---------- */
const CARS = [];
let TRAIN = 1;   // CARS[0 .. TRAIN-1] are the train; any after that are tanks on the road
function trainLayout() {
  CARS.length = 0; CARS.push({ m: 'loco', at: 0, box: [1.5, .3, 4.1, 6] });
  const kinds = ['brown', 'tanker', 'coal', 'red', 'brown', 'tanker', 'coal', 'red', 'brown', 'coal'], n = W.L.wagons, f = W.L.flak, flak = [];
  for (let k = 0; k < f; k++) flak.push(Math.floor((k + .5) * n / f));
  for (let i = 0; i < n; i++) CARS.push({ m: flak.includes(i) ? 'flak' : kinds[i % kinds.length], at: 11 + i * 10.2, box: [1.5, .3, 4.1, 4.7] });
  TRAIN = CARS.length;
  const sp = W.roadSpans, nt = Math.min(W.L.tanks || 0, sp.length);
  for (let k = 0; k < nt; k++) { const [z0, z1] = sp[Math.floor((k + .5) * sp.length / nt)]; CARS.push({ m: 'tank', tank: true, at: 0, z0, z1, z: (z0 + z1) / 2, dir: k & 1 ? -1 : 1, box: [1.8, 0, 2.5, 3.3] }); }
}
function frameAt(o, x, y, z, fx, fy, fz) {
  pF[0] = fx; pF[1] = fy; pF[2] = fz; norm(pF);
  norm(cross(r0, pF, WUP)); cross(pU, r0, pF); pL[0] = -r0[0]; pL[1] = -r0[1]; pL[2] = -r0[2];
  basis(o, pL, pU, pF, x, y, z);
}
function tankMatrix(o, c) {
  const x = W.roadX(c.z), x2 = W.roadX(c.z + c.dir * 2), y = W.ground(x, c.z);
  frameAt(o, x, y, c.z, x2 - x, W.ground(x2, c.z + c.dir * 2) - y, c.dir * 2);
}
function carM(o, i, ts) { const c = CARS[i]; if (c.tank) tankMatrix(o, c); else carMatrix(o, ts - c.at); }
const gone = (i, ts) => { const c = CARS[i]; if (c.tank) return false; const s = ts - c.at; return s > W.END + 25 || W.inTunnel(s); };   // out of sight: in a tunnel or past the end
function carMatrix(o, s) {
  const z = W.zAt(s), z1 = W.zAt(s - 2), z2 = W.zAt(s + 2), x1 = W.railX(z1), x2 = W.railX(z2);
  frameAt(o, W.railX(z), W.railY(z) + .32, z, x2 - x1, W.railY(z2) - W.railY(z1), z2 - z1);
}
/* ---------- combat: guns, rockets, damage, winning and losing ---------- */
const HP = { loco: 300, brown: 100, red: 100, coal: 120, tanker: 80, flak: 120, tank: 80 };
const CARM = Array.from({ length: 16 }, M), AIM = V(), touchAim = matchMedia('(pointer: coarse)').matches;
const game = { t: 0, score: 0, wagons: 0, loco: false, rockets: 8, over: '', why: '', overT: 0, heat: 0, hot: false, gunWait: 0, side: 1, fire: false, stars: 0, best: false, shown: false, lost: 0, burstT: -9, total: 0 };
const shots = Array.from({ length: SHOTS }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, rocket: false, trail: 0 }));
const flakQ = Array.from({ length: 12 }, () => ({ on: false, t: 0, x: 0, y: 0, z: 0, warned: false }));
let trainV = 0, HITT = 0;
const timeLeft = () => W.L.time - game.t - game.lost;   // level 6's bursts bring the tunnel closer, so the clock counts them
function resetRun() {
  Object.assign(game, { t: 0, score: 0, wagons: 0, loco: false, rockets: 8, over: '', why: '', overT: 0, heat: 0, hot: false, gunWait: 0, fire: false, stars: 0, best: false, shown: false, lost: 0, burstT: -9 });
  if (W.n < LEVELS.length || round === 0) game.total = 0;
  for (const q of shots) q.on = false;
  for (const q of flakQ) q.on = false;
  puffs.length = 0; trainS = W.START; trainV = W.L.speed; trainLayout();
  for (const c of CARS) { c.hp = HP[c.m]; c.dead = false; c.fireT = 0; c.smokeT = 0; c.flakT = 3 + Math.random() * 2; }
}
const hidden = i => gone(i, trainS);
function combat(dt) {
  game.t += dt;
  game.burstT -= dt;
  trainV = game.loco ? Math.max(0, trainV - 3 * dt) : W.L.speed * (game.burstT > 0 ? 1 + W.L.burst : 1);   // a dead engine brakes to a stop; the clock keeps running
  if (!game.loco) game.lost += (trainV / W.L.speed - 1) * dt;
  trainS += trainV * dt;
  for (let i = TRAIN; i < CARS.length; i++) {   // tanks drive up and down their stretch of road
    const c = CARS[i]; if (c.dead) continue;
    c.z += c.dir * 4 * dt; if (c.z > c.z1) { c.z = c.z1; c.dir = -1; } else if (c.z < c.z0) { c.z = c.z0; c.dir = 1; }
  }
  for (let i = 0; i < CARS.length; i++) carM(CARM[i], i, trainS);
  flak(dt);
  // Cannons: 10 rounds a second from alternate wings. Hot after 4 s of steady fire, cool again in 2 s
  const firing = !game.over && (game.fire || keys.has('Space'));
  if (game.hot) { game.heat -= dt / 2; if (game.heat <= 0) { game.heat = 0; game.hot = false; } }
  else if (firing) {
    game.heat += dt / 4; game.gunWait -= dt;
    if (game.gunWait <= 0) { game.gunWait += .1; shoot(false); }
    if (game.heat >= 1) { game.heat = 1; game.hot = true; }
  } else { game.heat = Math.max(0, game.heat - dt / 2); game.gunWait = 0; }
  for (const q of shots) if (q.on) fly(q, dt);
  if (game.over) game.overT += dt;
  else if (timeLeft() <= 0 || trainS >= W.END) end('lose', game.loco ? 'Out of time: not enough wagons stopped.' : 'The train reached the tunnel.');
}
// Flak wagons aim where the plane will be in a second if it flies straight. A dark puff warns 0.6 s before the burst
function flak(dt) {
  for (const q of flakQ) {
    if (!q.on) continue; q.t -= dt;
    if (!q.warned && q.t <= .6) { q.warned = true; puff(q.x, q.y, q.z, 1.1, .7, -.9, 0, 1.2, .8); }
    if (q.t > 0) continue;
    q.on = false; sound.flak(Math.hypot(q.x - plane.x, q.y - plane.y, q.z - plane.z));
    for (let k = 0; k < 5; k++) puff(q.x + (Math.random() - .5) * 5, q.y + (Math.random() - .5) * 4, q.z + (Math.random() - .5) * 5, 2.2, 2.5, -1, .3, 2.5, .8);
    puff(q.x, q.y, q.z, 1.6, .25, 1, 0, 6, .9);
    if (!game.over && plane.armor > 0 && Math.hypot(q.x - plane.x, q.y - plane.y, q.z - plane.z) < 8) {
      plane.armor = Math.max(0, plane.armor - 12); flash = .8; jolt(.7); sound.hit(); navigator.vibrate?.(50);
      if (plane.armor <= 0) end('lose', 'Flak brought your plane down.');
    }
  }
  if (game.over || plane.armor <= 0) return;
  for (let i = 1; i < TRAIN; i++) {
    const c = CARS[i]; if (c.m !== 'flak' || c.dead || hidden(i) || (c.flakT -= dt) > 0) continue;
    c.flakT = 2.6 + Math.random() * 1.4;
    const m = CARM[i]; if (Math.hypot(m[12] - plane.x, m[13] - plane.y, m[14] - plane.z) > 700) continue;
    const q = flakQ.find(x => !x.on); if (!q) continue;
    const cp = Math.cos(plane.pitch), v = plane.speed;
    q.x = plane.x + Math.sin(plane.yaw) * cp * v; q.y = plane.y + Math.sin(plane.pitch) * v; q.z = plane.z + Math.cos(plane.yaw) * cp * v;
    q.t = 1; q.warned = false; q.on = true;
    puff(m[12] + m[8] * 2.4, m[13] + 4.3, m[14] + m[10] * 2.4, .6, .3, 1, 0, 3, .9);   // muzzle flash
  }
}
function launch() {
  if (mode !== 'play' || game.over || game.rockets <= 0) return;
  game.rockets--; shoot(true);
}
function shoot(rocket) {
  const q = shots.find(x => !x.on); if (!q) return;
  planeBasis(plane); game.side = -game.side;
  const sx = game.side * (rocket ? 4.2 : 2.9), dn = rocket ? -.75 : -.44, fw = rocket ? .5 : 2.6;
  q.x = plane.x + pL[0] * sx + pU[0] * dn + pF[0] * fw; q.y = plane.y + pL[1] * sx + pU[1] * dn + pF[1] * fw; q.z = plane.z + pL[2] * sx + pU[2] * dn + pF[2] * fw;
  if (rocket) { AIM[0] = pF[0]; AIM[1] = pF[1]; AIM[2] = pF[2]; }
  else {   // both wings' rounds meet 200 m ahead of the nose, where the crosshair is
    AIM[0] = plane.x + pF[0] * 200 - q.x; AIM[1] = plane.y + pF[1] * 200 - q.y; AIM[2] = plane.z + pF[2] * 200 - q.z; norm(AIM);
    if (touchAim) assist(q.x, q.y, q.z);
  }
  const v = rocket ? 140 : 300;
  q.vx = AIM[0] * v; q.vy = AIM[1] * v; q.vz = AIM[2] * v; q.life = rocket ? 4 : 1.6; q.rocket = rocket; q.trail = 0; q.on = true;
  if (rocket) sound.rocket(); else { sound.cannon(); puff(q.x + AIM[0] * 1.5, q.y + AIM[1] * 1.5, q.z + AIM[2] * 1.5, .35, .08, 1, 0, 2, .9); }
}
// Touch only: bend a round up to 2.5° toward a wagon close to the crosshair, leading the moving train
function assist(ox, oy, oz) {
  let best = 6 * D, bx = 0, by = 0, bz = 0, found = false;
  for (let i = 0; i < CARS.length; i++) {
    if (CARS[i].dead || hidden(i)) continue;
    const m = CARM[i], t = Math.hypot(m[12] - ox, m[14] - oz) / 300 * (CARS[i].tank ? 4 : trainV), up = CARS[i].tank ? 1.2 : 2;
    let x = m[12] + m[4] * up + m[8] * t - ox, y = m[13] + m[5] * up + m[9] * t - oy, z = m[14] + m[6] * up + m[10] * t - oz;
    const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
    const a = Math.acos(clamp(x * AIM[0] + y * AIM[1] + z * AIM[2], -1, 1));
    if (a < best) { best = a; bx = x; by = y; bz = z; found = true; }
  }
  if (!found) return;
  const k = best < 2.5 * D ? 1 : 2.5 * D / best;
  AIM[0] += (bx - AIM[0]) * k; AIM[1] += (by - AIM[1]) * k; AIM[2] += (bz - AIM[2]) * k; norm(AIM);
}
const LOCAL = new Float32Array(6);
function toLocal(m, x, y, z, o) { const dx = x - m[12], dy = y - m[13], dz = z - m[14]; LOCAL[o] = dx * m[0] + dy * m[1] + dz * m[2]; LOCAL[o + 1] = dx * m[4] + dy * m[5] + dz * m[6]; LOCAL[o + 2] = dx * m[8] + dy * m[9] + dz * m[10]; }
const LO = new Float32Array(3), HI = new Float32Array(3);
function hitCar(ax, ay, az, bx, by, bz) {   // the first wagon a path crosses, as a box in the wagon's own frame
  let hit = -1; HITT = 2;
  for (let i = 0; i < CARS.length; i++) {
    if (hidden(i)) continue;
    const m = CARM[i]; if (Math.hypot(m[12] - ax, m[14] - az) > 30) continue;
    toLocal(m, ax, ay, az, 0); toLocal(m, bx, by, bz, 3);
    const b = CARS[i].box, lo = LO, hi = HI; lo[0] = -b[0]; lo[1] = b[1]; lo[2] = -b[3]; hi[0] = b[0]; hi[1] = b[2]; hi[2] = b[3];
    let t0 = 0, t1 = 1, ok = true;
    for (let k = 0; k < 3 && ok; k++) {
      const a = LOCAL[k], d = LOCAL[k + 3] - a;
      if (Math.abs(d) < 1e-6) { if (a < lo[k] || a > hi[k]) ok = false; continue; }
      let ta = (lo[k] - a) / d, tb = (hi[k] - a) / d; if (ta > tb) { const t = ta; ta = tb; tb = t; }
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) ok = false;
    }
    if (ok && t0 < HITT) { HITT = t0; hit = i; }
  }
  return hit;
}
function boxDist(i, x, y, z) {
  toLocal(CARM[i], x, y, z, 0);
  const b = CARS[i].box, dx = Math.max(Math.abs(LOCAL[0]) - b[0], 0), dy = Math.max(LOCAL[1] - b[2], b[1] - LOCAL[1], 0), dz = Math.max(Math.abs(LOCAL[2]) - b[3], 0);
  return Math.hypot(dx, dy, dz);
}
function fly(q, dt) {
  if (q.rocket) { q.vy -= 4 * dt; if ((q.trail -= dt) <= 0) { q.trail = .035; puff(q.x, q.y, q.z, .6, 1.3, 0, .3, 1.4, .45); } }
  const ax = q.x, ay = q.y, az = q.z;
  q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.life -= dt;
  const i = hitCar(ax, ay, az, q.x, q.y, q.z);
  if (i >= 0) return impact(q, ax + (q.x - ax) * HITT, ay + (q.y - ay) * HITT, az + (q.z - az) * HITT, i);
  const g = W.ground(q.x, q.z);
  if (q.y < g) return impact(q, q.x, g, q.z, -1);
  if (q.life <= 0) q.on = false;
}
function impact(q, x, y, z, car) {
  q.on = false;
  if (q.rocket) {   // 80 damage to everything within 5 m
    boom(x, y, z, 1); sound.boom(false);
    for (let i = 0; i < CARS.length; i++) if (!hidden(i) && boxDist(i, x, y, z) < 5) damage(i, 80);
  } else if (car >= 0) { puff(x, y, z, .7, .3, 1, .5, 3, .9); damage(car, 8); }
  else puff(x, y + .4, z, 1, .9, 0, .8, 2.4, .55);   // snow kicked up
}
function damage(i, n) {
  const c = CARS[i]; if (c.dead) return;
  if (W.L.burst && !c.tank && !game.loco && game.burstT < -1.5) game.burstT = 1.5;   // Night Express: a hit makes the train surge for a moment
  c.hp -= n; if (c.hp > 0) return;
  c.dead = true; c.hp = 0;
  const m = CARM[i]; boom(m[12] + m[4] * 2, m[13] + m[5] * 2, m[14] + m[6] * 2, 2); sound.boom(true); navigator.vibrate?.(90);
  if (c.tank) game.score += 300; else if (i === 0) { game.loco = true; game.score += 500; sound.whistle(true); } else { game.wagons++; game.score += 200; }
  if (c.m === 'tanker') { damage(i - 1, 80); if (i + 1 < TRAIN) damage(i + 1, 80); }   // tankers take their neighbours with them
  if (!game.over && game.loco && game.wagons >= W.L.need) end('win', 'Train stopped!');
}
function end(kind, why) {
  if (game.over) return;
  game.over = kind; game.why = why; game.overT = 0; game.fire = false;
  if (kind !== 'win') {
    if (W.n >= LEVELS.length && game.total > 0) { const b = settings.best.E || { score: 0, rounds: 0 }; game.best = game.total > b.score; settings.best.E = { score: Math.max(b.score, game.total), rounds: Math.max(b.rounds, round) }; save(); }
    return;
  }
  const left = Math.max(0, timeLeft());
  game.score += Math.floor(left) * 10 + plane.armor * 5;
  game.stars = 1 + (left >= W.L.time / 2) + (plane.armor >= 75);
  if (W.n >= LEVELS.length) {   // Endless keeps a running total over the rounds
    game.total += game.score; const b = settings.best.E || { score: 0, rounds: 0 };
    game.best = game.total > b.score; settings.best.E = { score: Math.max(b.score, game.total), rounds: Math.max(b.rounds, round + 1) }; save(); return;
  }
  const b = settings.best[W.n + 1] || { score: 0, stars: 0 };
  game.best = game.score > b.score;
  settings.best[W.n + 1] = { score: Math.max(b.score, game.score), stars: Math.max(b.stars, game.stars) }; save();
}
function showOver() {
  if (game.shown) return;
  game.shown = true; mode = 'over'; kit.keepAwake(false); kit.letGo();
  const win = game.over === 'win';
  $('overTitle').textContent = win ? 'Train stopped!' : 'The train got away';
  $('overText').textContent = win ? `${'★'.repeat(game.stars)}${'☆'.repeat(3 - game.stars)}  ${game.stars === 3 ? 'A perfect run.' : game.stars === 2 ? 'Nearly perfect.' : 'Stopped it.'}` : game.why;
  const E = W.n >= LEVELS.length, next = win && (E || W.n + 1 <= LEVELS.length);
  if (E) {
    $('overTitle').textContent = win ? `Round ${round + 1} cleared!` : 'The train got away';
    $('overScore').innerHTML = game.total ? `${game.total}<small>${game.best ? 'New best total' : `Best total: ${settings.best.E.score}`}</small>` : '';
  } else $('overScore').innerHTML = win ? `${game.score}<small>${game.best ? 'New best score' : `Best: ${settings.best[W.n + 1].score}`}</small>` : '';
  if (win && W.n === 4 && game.best && !settings.shownWinter) $('overText').textContent += ' Winter paint unlocked: pick it on the level screen.';
  if (win && W.n === LEVELS.length - 1) $('overText').textContent += ' Endless mode unlocked.';
  $('next').hidden = !next; $('next').textContent = E ? 'Next round' : W.n === LEVELS.length - 1 ? 'Endless' : 'Next level';
  $('again').textContent = E && !win ? 'Start again' : 'Fly again';
  $('over').hidden = false; (next ? $('next') : $('again')).focus();
}

/* ---------- smoke, fire and steam ---------- */
function puff(x, y, z, size, life, heat, vy, grow, alpha = .5) {
  let p;
  if (puffs.length < PUFFS) { p = {}; puffs.push(p); }
  else { p = puffs[0]; for (const q of puffs) if (q.age / q.life > p.age / p.life) p = q; }
  p.x = x; p.y = y; p.z = z; p.size = size; p.life = life; p.heat = heat; p.vy = vy; p.grow = grow; p.alpha = alpha; p.age = 0;
}
function boom(x, y, z, k) {
  const d = Math.hypot(x - plane.x, y - plane.y, z - plane.z); if (d < 80) jolt(k * .35 * (1 - d / 80));
  for (let i = 0; i < 4 + k * 3; i++) puff(x + (Math.random() - .5) * 3 * k, y + Math.random() * 2 * k, z + (Math.random() - .5) * 3 * k, (1.5 + Math.random()) * k, .7 + Math.random() * .4, 1, 2.5, 5 * k, settings.calm ? .5 : .9);
  for (let i = 0; i < 2 + k * 2; i++) puff(x + (Math.random() - .5) * 4 * k, y + 1, z + (Math.random() - .5) * 4 * k, 2 * k, 3 + Math.random(), -.8, 2.5, 2.5 * k, .6);
}
let smokeWait = 0, steamWait = 0, trailWait = 0;
function effects(dt) {
  const m = CARM[0];
  if (!CARS[0].dead && !hidden(0)) {
    if ((smokeWait -= dt) <= 0) { smokeWait = .11; puff(m[12] + m[8] * 4.75, m[13] + 3.9, m[14] + m[10] * 4.75, .8, 3.5 + Math.random(), 0, 2.2, 1.6); }
    if (CARS[0].hp < HP.loco / 2 && (steamWait -= dt) <= 0) {   // a hurt engine vents steam
      steamWait = .12; const s = Math.random() < .5 ? 1.3 : -1.3;
      puff(m[12] + m[0] * s + m[8] * 2, m[13] + 1.4, m[14] + m[2] * s + m[10] * 2, .7, 1.2, 0, 1.5, 2.5, .7);
    }
  }
  for (let i = 0; i < CARS.length; i++) {   // wrecks burn and smoke, still coupled
    const c = CARS[i]; if (!c.dead || hidden(i)) continue; const w = CARM[i];
    if ((c.fireT -= dt) <= 0) { c.fireT = .28; puff(w[12] + (Math.random() - .5) * 2, w[13] + 3, w[14] + (Math.random() - .5) * 5, 1.4, .8, 1, 2, 2, .8); }
    if ((c.smokeT -= dt) <= 0) { c.smokeT = .4; puff(w[12], w[13] + 4, w[14], 2, 4, -.7, 3, 2, .55); }
  }
  if (plane.armor < 40 && (trailWait -= dt) <= 0) { trailWait = .07; planeBasis(plane); puff(plane.x - pF[0] * 2, plane.y + .3, plane.z - pF[2] * 2, .8, 2.5, plane.armor <= 0 ? -.9 : -.4, .4, 1.8, .55); }
  for (const p of puffs) { p.age += dt; p.y += dt * p.vy * (1 - p.age / p.life); p.x += dt * 1.2; p.size += dt * p.grow * (1 - p.age / p.life * .6); }
}

/* ---------- sound: all synthesized ---------- */
const sound = (() => {
  let ac, master, eng, engGain, noise;
  const muted = () => { try { return localStorage.getItem('bodya.muted') === '1'; } catch { return false; } };
  function start() {
    try {
      if (!ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.connect(ac.destination);
        noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
        engGain = ac.createGain(); engGain.gain.value = 0; lp.connect(engGain).connect(master);
        eng = [0, 1].map(i => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 70 + i * 1.7; o.connect(lp); o.start(); return o; });
      }
      ac.resume(); mute();
    } catch {}
  }
  function mute() { if (master) master.gain.value = muted() ? 0 : 1; }
  let lastF = 0;
  function engine(on, speed) {
    if (!ac) return; const t = ac.currentTime, f = on ? 34 + speed * .95 : 0;
    if (Math.abs(f - lastF) < .5) return; lastF = f;
    engGain.gain.setTargetAtTime(on ? .045 : 0, t, .15);
    if (on) for (let i = 0; i < 2; i++) eng[i].frequency.setTargetAtTime(f + i * 1.7, t, .25);
  }
  function burst(dur, f0, f1, type, vol) {
    if (!ac || muted()) return;
    const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; s.loop = true; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(f).connect(g).connect(master); s.start(t, Math.random() * .5); s.stop(t + dur);
  }
  function tone(type, f0, f1, dur, vol, when = 0) {
    if (!ac || muted()) return;
    const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(.001, t); g.gain.exponentialRampToValueAtTime(vol, t + .04); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur);
  }
  return {
    start, mute, engine,
    cannon() { burst(.07, 1600, 500, 'bandpass', .28); tone('square', 150, 60, .06, .05); },
    rocket() { burst(.8, 2600, 380, 'bandpass', .3); },
    boom(big) { burst(big ? 1.6 : .7, 1000, 60, 'lowpass', big ? 1 : .55); },
    hit() { burst(.3, 700, 90, 'lowpass', .6); },
    flak(d) { const v = clamp(60 / (d + 20), .08, .9); burst(.5, 1200, 90, 'lowpass', v); tone('square', 90, 40, .15, v * .1); },
    whistle(sad) { if (sad) tone('sine', 620, 380, 1.2, .1); else { tone('sine', 523, 523, .9, .09); tone('sine', 659, 659, .9, .08); } },
  };
})();

/* ---------- HUD ---------- */
const shown = {};
const setText = (id, t) => { if (shown[id] !== t) { shown[id] = t; $(id).textContent = t; } };
const PT = { x: 0, y: 0, on: false };
function project(x, y, z) {
  const w = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
  PT.x = ((VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / w * .5 + .5) * innerWidth;
  PT.y = (.5 - (VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / w * .5) * innerHeight;
  PT.on = w > 0; return PT;
}
function hud() {
  const left = Math.max(0, Math.ceil(timeLeft()));
  setText('clock', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
  setText('scoreN', String(game.score));
  setText('rocketN', String(game.rockets));
  setText('rocketN2', String(game.rockets));
  setText('wagonN', `${game.wagons}/${W.L.need}`);
  setText('locoN', game.loco ? 'stopped' : 'running');
  setText('armorN', String(plane.armor));
  if (shown.armor !== plane.armor) { shown.armor = plane.armor; $('armorBar').style.width = plane.armor + '%'; }
  const heat = Math.round(game.heat * 50) / 50;
  if (shown.heat !== heat) { shown.heat = heat; fireBtn.style.setProperty('--heat', heat); }
  fireBtn.classList.toggle('hot', game.hot);
  $('tut').hidden = !(mode === 'play' && W.n === 0 && control === 'tilt' && tilt.cal <= 0 && game.t < 10);
}
// Crosshair where the rounds meet, a lead marker on early levels, and an arrow to the train when it is off screen
function overlay(s, ts) {
  if (mode !== 'play' && mode !== 'paused') return;
  planeBasis(s);
  const c = project(s.x + pF[0] * 200, s.y + pF[1] * 200, s.z + pF[2] * 200);
  $('cross').style.transform = `translate(${c.x}px,${c.y}px)`;
  carMatrix(TMP, ts);
  const lx = TMP[12] + TMP[4] * 2, ly = TMP[13] + TMP[5] * 2, lz = TMP[14] + TMP[6] * 2, d = Math.hypot(lx - s.x, ly - s.y, lz - s.z), t = d / 300;
  let p = project(lx + TMP[8] * trainV * t, ly + TMP[9] * trainV * t, lz + TMP[10] * trainV * t);
  const lead = W.n < 2 && !game.loco && p.on && d < 600 && p.x > 0 && p.x < innerWidth && p.y > 0 && p.y < innerHeight;
  $('lead').hidden = !lead; if (lead) $('lead').style.transform = `translate(${p.x}px,${p.y}px)`;
  p = project(lx, ly, lz);
  const off = !p.on || p.x < 30 || p.x > innerWidth - 30 || p.y < 30 || p.y > innerHeight - 30;
  $('toTrain').hidden = !off;
  if (off) {
    let dx = p.x - innerWidth / 2, dy = p.y - innerHeight / 2; if (!p.on) { dx = -dx; dy = -dy; }
    const k = Math.min((innerWidth / 2 - 50) / Math.abs(dx || 1), (innerHeight / 2 - 60) / Math.abs(dy || 1));
    $('toTrain').style.transform = `translate(${innerWidth / 2 + dx * k}px,${innerHeight / 2 + dy * k}px) rotate(${Math.atan2(dy, dx)}rad)`;
  }
}

/* ---------- drawing ---------- */
let tris = 0, calls = 0;
function useCommon(pr) {
  gl.useProgram(pr.p); const u = pr.u;
  if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, VP);
  if (u.uSun) gl.uniform3fv(u.uSun, SUN);
  if (u.uSunC) gl.uniform3fv(u.uSunC, SUNC);
  if (u.uAmb) gl.uniform3fv(u.uAmb, AMB);
  if (u.uAir) gl.uniform2fv(u.uAir, AIR);
  if (u.uCam) gl.uniform3fv(u.uCam, cam.eye);
  if (u.uFar) gl.uniform1f(u.uFar, far());
  if (u.uMap) gl.uniform3f(u.uMap, mapX, mapZ, MAP);
  if (u.uShadow) gl.uniform1i(u.uShadow, 0);
  return u;
}
function draw(model, matrix, u) { gl.uniformMatrix4fv(u.uModel, false, matrix); gl.bindVertexArray(model.vao); gl.drawArrays(gl.TRIANGLES, 0, model.count); tris += model.count / 3; calls++; }
let mapX = 0, mapZ = 0, nearN = 0, farN = 0;
function pickTrees() {
  nearN = 0; farN = 0;
  const e = cam.eye, F = cam.F, lim = far(), ccx = Math.floor(e[0] / CHUNK), ccz = Math.floor(e[2] / CHUNK);
  let fi = MAX_TREES;   // far trees fill the buffer from the end
  fill: for (const [dx, dz] of OFFSETS) {
    const s = slotOf.get((ccx + dx) * 65536 + ccz + dz); if (!s || !s.n) continue;
    const cx = (s.cx + .5) * CHUNK - e[0], cz = (s.cz + .5) * CHUNK - e[2], ahead = cx * F[0] + cz * F[2];
    if (ahead < -50 || Math.hypot(cx, cz) > lim + 50) continue;
    const side = Math.abs(cx * cam.R[0] + cz * cam.R[2]);
    if (side > ahead * tanX * 1.1 + 70) continue;
    for (let i = 0; i < s.n; i++) {
      if (nearN + (MAX_TREES - fi) >= treeCap) break fill;
      const t = s.trees, k = i * 4, d = Math.hypot(t[k] - e[0], t[k + 2] - e[2]);
      if (d > lim) continue;
      const o = d < 150 ? nearN++ * 4 : --fi * 4;
      treeInst[o] = t[k]; treeInst[o + 1] = t[k + 1]; treeInst[o + 2] = t[k + 2]; treeInst[o + 3] = t[k + 3];
    }
  }
  farN = MAX_TREES - fi;
  G.farStart = fi;
}
function render(alpha, dt) {
  const s = { x: before.x + (plane.x - before.x) * alpha, y: before.y + (plane.y - before.y) * alpha, z: before.z + (plane.z - before.z) * alpha,
    yaw: before.yaw + wrap(plane.yaw - before.yaw) * alpha, pitch: before.pitch + (plane.pitch - before.pitch) * alpha, bank: before.bank + (plane.bank - before.bank) * alpha };
  const ts = trainS - (1 - alpha) * trainV / 60;
  updateChunks(s.x, s.z, mode === 'play' ? 2 : 400);
  placeCamera(s, dt);
  tris = 0; calls = 0;
  pickTrees();
  gl.bindBuffer(gl.ARRAY_BUFFER, G.treeBuf);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, treeInst, 0, nearN * 4);
  if (farN) gl.bufferSubData(gl.ARRAY_BUFFER, G.farStart * 16, treeInst, G.farStart * 4, farN * 4);
  planeBasis(s); basis(MODEL, pL, pU, pF, s.x, s.y, s.z);

  // 1. Where shadows fall, seen from straight above
  mapX = cam.eye[0] + cam.F[0] * MAP * .38; mapZ = cam.eye[2] + cam.F[2] * MAP * .38;
  gl.bindFramebuffer(gl.FRAMEBUFFER, G.shadowFb); gl.viewport(0, 0, SHADOW, SHADOW);
  gl.disable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
  let u = useCommon(P.blob); gl.uniform2fv(u.uAway, AWAY); gl.bindVertexArray(G.blobVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.treeBuf); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, 0);
  if (nearN) { gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, nearN); calls++; }
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, G.farStart * 16);
  if (farN) { gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, farN); calls++; }
  u = useCommon(P.cast);
  gl.uniform3fv(u.uLight, STEEP); gl.uniform1f(u.uGround, W.ground(s.x, s.z)); gl.uniform1f(u.uDark, .55); draw(models.plane, MODEL, u);
  gl.uniform3fv(u.uLight, LONG); gl.uniform1f(u.uDark, .6);
  for (let i = 0; i < CARS.length; i++) { if (gone(i, ts)) continue; carM(TMP, i, ts); gl.uniform1f(u.uGround, TMP[13] - (CARS[i].tank ? 0 : .4)); draw(models[CARS[i].m], TMP, u); }
  gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);

  // 2. The scene
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.shadowTex);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  u = useCommon(P.sky); gl.uniform3fv(u.uF, cam.F); gl.uniform3fv(u.uR, cam.R); gl.uniform3fv(u.uU, cam.U); gl.uniform2f(u.uTan, tanX, tanY);
  gl.bindVertexArray(G.sky); gl.drawArrays(gl.TRIANGLES, 0, 3); calls++;
  gl.enable(gl.DEPTH_TEST);
  u = useCommon(P.world); gl.uniform1f(u.uShade, 1); gl.uniform1f(u.uTint, 1);
  gl.uniformMatrix4fv(u.uModel, false, IDENT); gl.bindVertexArray(G.terrainVao); gl.drawArrays(gl.TRIANGLES, 0, SLOTS * SLOT_VERTS); tris += slotOf.size * SLOT_VERTS / 3; calls++;
  draw(models.line, IDENT, u);
  gl.uniform1f(u.uShade, 0);
  for (let i = 0; i < CARS.length; i++) { if (gone(i, ts)) continue; carM(TMP, i, ts); gl.uniform1f(u.uTint, CARS[i].dead ? .3 : 1); draw(models[CARS[i].m], TMP, u); }
  gl.uniform1f(u.uTint, 1);
  u = useCommon(P.tree);
  if (nearN) { gl.bindVertexArray(G.nearVao); gl.bindBuffer(gl.ARRAY_BUFFER, G.treeBuf); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, G.nearModel.count, nearN); tris += nearN * G.nearModel.count / 3; calls++; }
  if (farN) { gl.bindVertexArray(G.farVao); gl.bindBuffer(gl.ARRAY_BUFFER, G.treeBuf); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, G.farStart * 16); gl.drawArraysInstanced(gl.TRIANGLES, 0, G.farModel.count, farN); tris += farN * G.farModel.count / 3; calls++; }
  if (W.L.snow) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); u = useCommon(P.snow); gl.uniform1f(u.uT, simT); gl.uniform1f(u.uPx, cv.height / 700); gl.bindVertexArray(G.sky); gl.drawArrays(gl.POINTS, 0, 1500); calls++; gl.depthMask(true); gl.disable(gl.BLEND); }
  u = useCommon(P.plane); gl.uniform1f(u.uWinter, settings.winter && settings.best[5] ? 1 : 0); draw(models.plane, MODEL, u);
  propA += dt * 47; const c = Math.cos(propA), n = Math.sin(propA);
  TMP.set(IDENT); TMP[0] = c; TMP[1] = n; TMP[4] = -n; TMP[5] = c; TMP[13] = .02; TMP[14] = 5.36; mul(PROPM, MODEL, TMP); draw(models.prop, PROPM, u);
  // 3. Smoke, fire and tracers, see-through, last
  let k = 0;
  for (const p of puffs) {
    if (p.age > p.life) continue; const o = k * 6, f = p.age / p.life;
    puffInst[o] = p.x; puffInst[o + 1] = p.y; puffInst[o + 2] = p.z; puffInst[o + 3] = p.size; puffInst[o + 4] = p.alpha * Math.min(1, p.age * 6) * (1 - f);
    puffInst[o + 5] = p.heat > 0 ? Math.max(0, p.heat * (1 - f * 2.2)) : p.heat; k++;
  }
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  if (k) {
    gl.bindBuffer(gl.ARRAY_BUFFER, G.puffBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, puffInst, 0, k * 6);
    u = useCommon(P.puff); gl.uniform3fv(u.uR, cam.R); gl.uniform3fv(u.uU, cam.U); gl.bindVertexArray(G.puffVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, k); calls++;
  }
  k = 0;
  for (const q of shots) {
    if (!q.on) continue; const o = k * 8, sp = Math.hypot(q.vx, q.vy, q.vz), len = q.rocket ? 3 : 16;
    shotInst[o] = q.x; shotInst[o + 1] = q.y; shotInst[o + 2] = q.z; shotInst[o + 3] = q.rocket ? .3 : .1;
    shotInst[o + 4] = q.vx / sp * len; shotInst[o + 5] = q.vy / sp * len; shotInst[o + 6] = q.vz / sp * len; shotInst[o + 7] = q.rocket ? 1 : 0; k++;
  }
  if (k) {
    gl.bindBuffer(gl.ARRAY_BUFFER, G.shotBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, shotInst, 0, k * 8);
    u = useCommon(P.tracer); gl.bindVertexArray(G.shotVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, k); calls++;
  }
  gl.depthMask(true); gl.disable(gl.BLEND);
  overlay(s, ts);
  gl.bindVertexArray(null);
}

/* ---------- screen, HUD and the loop ---------- */
// Quality steps for slower phones: if frames stay over 20 ms for 2 s, drop the pixel ratio to 1.5, then 1, then halve the trees
let dprCap = 2, treeCap = MAX_TREES, slowT = 0, quality = 0;
function adapt(dt) {
  if (mode !== 'play' || quality >= 3) return;
  slowT = dt > .02 ? slowT + dt : Math.max(0, slowT - dt * 2);
  if (slowT < 2) return;
  slowT = 0; quality++;
  if (quality === 1) dprCap = 1.5; else if (quality === 2) dprCap = 1; else treeCap = MAX_TREES / 2;
}
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, dprCap), w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
}
addEventListener('resize', resize);
let sayT = 0;
function say(text) { $('say').textContent = text; $('say').hidden = !text; sayT = 4; }
let last = 0, acc = 0, fpsN = 0, fpsT = 0, fps = 0, raf = 0;
function frame(now) {
  raf = requestAnimationFrame(frame);
  if (gl.isContextLost()) return;
  const dt = Math.min((now - (last || now)) / 1000, .1); last = now;
  resize();
  if (mode === 'play') {
    acc += dt;
    while (acc >= 1 / 60) { step(1 / 60); acc -= 1 / 60; }
    effects(dt);
    if (game.over && game.overT > 2.5) showOver();
  }
  sound.engine(mode === 'play', plane.speed);
  hud();
  render(mode === 'play' ? acc * 60 : 1, mode === 'play' ? dt : 0);
  flash = Math.max(0, flash - dt * 2.5); $('hurt').style.opacity = flash * (settings.calm ? .2 : .5);   // softer with Reduce motion
  adapt(dt);
  const r = W.toRail(plane.x, plane.z), away = r.d > 450;
  $('back').hidden = !away || mode !== 'play';
  if (away) $('backArrow').style.transform = `rotate(${-wrap(Math.atan2(r.dx, r.dz) - plane.yaw)}rad)`;
  $('calib').hidden = !(mode === 'play' && control === 'tilt' && tilt.cal > 0);
  if (sayT > 0 && (sayT -= dt) <= 0) $('say').hidden = true;
  fpsN++; fpsT += dt;
  if (fpsT >= .5) {
    fps = Math.round(fpsN / fpsT); fpsN = 0; fpsT = 0;
    if (DEBUG) $('debug').textContent = `beta ${tilt.beta.toFixed(1)}  gamma ${tilt.gamma.toFixed(1)}  screen ${Math.round(screenAngle() / D)}°\n` +
      `roll ${(wrap(tilt.roll - tilt.zeroR) / D).toFixed(1)}°  pitch ${(wrap(tilt.pitch - tilt.zeroP) / D).toFixed(1)}°  (${control})\n` +
      `input ${input.roll.toFixed(2)} ${input.pitch.toFixed(2)}  armour ${plane.armor}\n${fps} fps  quality ${quality}  ${Math.round(tris)} triangles  ${calls} draw calls  trees ${nearN}+${farN}`;
  }
}

function begin() {
  askTilt(); sound.start();   // askTilt first thing in the tap, for iOS
  resetRun(); sound.whistle(false);
  $('start').hidden = true; document.body.classList.add('playing');
  if (control !== 'tilt') control = matchMedia('(pointer: coarse)').matches ? 'drag' : 'keys';
  if (control === 'drag') $('recenter').hidden = true;
  mode = 'play'; last = 0; acc = 0; kit.keepAwake(true);
}
function pause() {
  if (mode !== 'play') return;
  mode = 'paused'; keys.clear(); kit.letGo(); kit.keepAwake(false);
  $('paused').hidden = false; $('paused').focus(); game.fire = false;
}
function resume() {
  $('paused').hidden = true; mode = 'play'; last = 0; acc = 0; kit.keepAwake(true);
  if (control === 'tilt') recenter();
}
/* ---------- level picker: finishing a level unlocks the next, level 6 unlocks Endless ---------- */
const open = n => n === 0 || !!settings.best[n] || DEBUG;
let pick = 0;
function brief(n) {
  const L = n < LEVELS.length ? LEVELS[n] : endless(0), notes = [];
  if (L.flak) notes.push(`${L.flak === 1 ? 'A flak wagon shoots' : `${L.flak} flak wagons shoot`} back: when a dark puff appears ahead, turn.`);
  if (L.tunnels) notes.push('The train hides in two short tunnels on the way.');
  if (L.snow) notes.push('Falling snow: you can see only 300 m.');
  if (L.dusk) notes.push('Dusk, sharp curves, and the train surges ahead when hit.');
  if (n === 0) notes.push('Tanks on the road are worth bonus points.');
  return n < LEVELS.length ? `<b>Level ${n + 1}, ${L.name}.</b> Stop the engine and ${L.need} of its ${L.wagons} wagons before the train reaches the tunnel. ${notes.join(' ')}`
    : `<b>Endless.</b> Round after round on new land, the train 5% faster each time, up to 4 flak wagons. Stop the engine and 6 wagons each round.`;
}
function menu() {
  const box = $('levels'); box.textContent = '';
  for (let n = 0; n <= LEVELS.length; n++) {
    const b = document.createElement('button'), E = n === LEVELS.length, best = E ? settings.best.E : settings.best[n + 1];
    b.type = 'button'; b.disabled = !open(n); b.className = 'lvl' + (n === pick ? ' on' : '');
    b.innerHTML = E ? `Endless<small>${best ? `${best.rounds} round${best.rounds === 1 ? '' : 's'}` : open(n) ? 'new' : 'locked'}</small>`
      : `${n + 1}<small>${best ? '★'.repeat(best.stars) + '☆'.repeat(3 - best.stars) : open(n) ? 'new' : 'locked'}</small>`;
    b.setAttribute('aria-label', E ? 'Endless mode' : `Level ${n + 1}, ${LEVELS[n].name}${b.disabled ? ', locked' : ''}`);
    b.onclick = () => { pick = n; menu(); };
    box.appendChild(b);
  }
  $('brief').innerHTML = brief(pick);
  $('winterRow').hidden = !settings.best[5];
}
$('winter').checked = settings.winter; $('winter').onchange = e => { settings.winter = e.target.checked; save(); };
function play(n, r = 0) {
  $('over').hidden = true; $('start').hidden = true; document.body.classList.add('playing');
  startLevel(n, r); resetRun(); mode = 'play'; last = 0; acc = 0; kit.keepAwake(true);
  if (control === 'tilt') recenter();
  sound.start(); sound.whistle(false);
}
$('go').onclick = () => { startLevel(pick); begin(); };
$('again').onclick = () => play(W.n, W.n >= LEVELS.length && game.over === 'win' ? round : 0);
$('next').onclick = () => W.n >= LEVELS.length ? play(W.n, round + 1) : play(W.n + 1);
$('toMenu').onclick = () => { $('over').hidden = true; document.body.classList.remove('playing'); mode = 'menu'; pick = Math.min(W.n, LEVELS.length); menu(); $('start').hidden = false; };
const fireBtn = $('fire');
fireBtn.addEventListener('pointerdown', e => { e.preventDefault(); fireBtn.setPointerCapture(e.pointerId); game.fire = true; });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) fireBtn.addEventListener(ev, () => { game.fire = false; });
$('rocket').addEventListener('pointerdown', e => { e.preventDefault(); launch(); });
for (const b of document.querySelectorAll('.mute')) b.addEventListener('click', () => sound.mute());
$('pauseBtn').onclick = pause;
$('resume').onclick = resume;
$('recenter').onclick = () => { recenter(); resume(); };
$('calm').checked = settings.calm; $('calm').onchange = e => { settings.calm = e.target.checked; save(); };
$('invert').checked = settings.invert; $('invert').onchange = e => { settings.invert = e.target.checked; save(); };
$('sens').value = settings.sens; $('sens').oninput = e => { settings.sens = +e.target.value; $('sensOut').textContent = settings.sens.toFixed(1) + '×'; save(); };
$('sensOut').textContent = settings.sens.toFixed(1) + '×';
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
$('debug').hidden = !DEBUG;

cv.addEventListener('webglcontextlost', e => { e.preventDefault(); });
cv.addEventListener('webglcontextrestored', () => { setupGL(); });

for (let n = LEVELS.length; n >= 0; n--) if (open(n)) { pick = n; break; }
if (DEBUG && params.get('level')) pick = clamp(+params.get('level') - 1, 0, LEVELS.length);
startLevel(pick); menu();
setupGL(); resetRun(); resize();
raf = requestAnimationFrame(frame);
window.SNOWLINE = { plane, game, CARS, damage, hitCar, CARM, flakQ, play, settings, get round() { return round; }, get TRAIN() { return TRAIN; }, get W() { return W; }, input, tilt, stats: () => ({ fps, tris: Math.round(tris), calls, trees: nearN + farN }) };
})();
