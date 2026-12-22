'use strict';
// Snowline, phase 1: fly the Il-2 over a snowy valley while a train runs for the tunnel. WebGL2, no libraries.
(() => {
const { tiltFromSensor, makeWorld, clamp, D, CHUNK } = SNOW;
const $ = id => document.getElementById(id);
const cv = $('game'), params = new URLSearchParams(location.search), DEBUG = params.get('debug') === '1';
const gl = cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
if (!gl) { $('nogl').hidden = false; $('start').hidden = true; return; }

/* ---------- settings, kept in this browser ---------- */
const KEY = 'bodya.snowline';
let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
const settings = { invert: !!saved.flip,   // 'flip', not the old 'invert': the default direction changed, so old choices start fresh
  sens: clamp(+saved.sens || 1, .5, 2) };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ flip: settings.invert, sens: settings.sens })); } catch {} };

let mode = 'menu';   // menu, play, paused
const kit = KIT(document.createElement('canvas'), 1, { playing: () => mode === 'play', grab: () => {} });

/* ---------- shaders ---------- */
const HEAD = '#version 300 es\nprecision highp float;\n';
const COMMON = `
uniform vec3 uSun, uCam; uniform float uFar; uniform sampler2D uShadow; uniform vec3 uMap;
vec3 sky(vec3 d) {
  float y = clamp(d.y, 0., 1.);
  vec3 c = mix(vec3(1., .82, .68), vec3(.42, .62, .9), pow(y, .5));
  float s = max(dot(d, uSun), 0.);
  return c + vec3(1., .7, .42) * pow(s, 6.) * .3 * (1. - y) + vec3(1., .92, .75) * pow(s, 5000.) * 2.5;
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
  vec3 amb = vec3(.55, .64, .84) * (.78 + .22 * n.y) * (1. - sh * .22);
  return alb * (amb + vec3(1.45, 1.15, .86) * dif);
}
vec3 faceNormal(vec3 wp) { vec3 n = normalize(cross(dFdx(wp), dFdy(wp))); return dot(n, uCam - wp) < 0. ? -n : n; }
`;
const SRC = {
  world: [`in vec3 aPos; in vec4 aCol; uniform mat4 uVP, uModel; out vec3 vW; flat out vec4 vC;
    void main() { vec4 w = uModel * vec4(aPos, 1.); vW = w.xyz; vC = aCol; gl_Position = uVP * w; }`,
    `${COMMON} in vec3 vW; flat in vec4 vC; uniform float uShade; out vec4 o;
    void main() { o = vec4(fogged(lit(vC.rgb, faceNormal(vW), shade(vW) * uShade), vW), 1.); }`],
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
  puff: [`in vec2 aQ; in vec4 aI; in float aA; uniform mat4 uVP; uniform vec3 uR, uU; out vec2 vQ; out float vA; out vec3 vW;
    void main() { vW = aI.xyz + (uR * aQ.x + uU * aQ.y) * aI.w; vQ = aQ; vA = aA; gl_Position = uVP * vec4(vW, 1.); }`,
    `${COMMON} in vec2 vQ; in float vA; in vec3 vW; out vec4 o;
    void main() { float r = dot(vQ, vQ); if (r > 1.) discard; float a = vA * (1. - r) * (1. - r);
      vec3 c = mix(vec3(.6, .64, .73), vec3(1., .95, .88), clamp(.55 + vQ.y * .45 + vQ.x * .2, 0., 1.)); o = vec4(fogged(c, vW) * a, a); }`],
};
const ATTR = ['aPos', 'aCol', 'aI', 'aQ', 'aA'];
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
const treeInst = new Float32Array(MAX_TREES * 4), puffInst = new Float32Array(PUFFS * 5), puffs = [];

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
    brown: upload(MODELS.boxcar([92, 66, 46])), red: upload(MODELS.boxcar([110, 46, 34])), line: upload(MODELS.line(W)),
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
  gl.bindBuffer(gl.ARRAY_BUFFER, G.puffBuf); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 20, 0); gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, 20, 16); gl.vertexAttribDivisor(4, 1);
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
let simT = 0, trainS = 0, flash = 0, homing = false, propA = 0;
const input = { roll: 0, pitch: 0 };

function startLevel(n) {
  W = makeWorld(n);
  Object.assign(plane, { x: W.railX(-140), z: -140, y: W.railY(-140) + 55, yaw: 0, pitch: 0, bank: 0, speed: 45, armor: 100, hitWait: 0 });
  Object.assign(before, plane);
  trainS = W.START; simT = 0; centre = null;
  if (models) { gl.deleteBuffer(models.line.buf); models.line = upload(MODELS.line(W)); }
}

function step(dt) {
  Object.assign(before, plane);
  simT += dt; trainS += W.L.speed * dt;
  if (trainS > W.END + 140) trainS = W.START;   // phase 1: the train goes round again
  readControls(dt);
  let tb = input.roll * 60 * D, tp = input.pitch * (input.pitch > 0 ? 25 : 30) * D;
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
}
function hit() {   // a tree or the ground: costs armour and bounces the plane up, never an instant crash
  if (plane.hitWait > 0) return;
  plane.armor = Math.max(0, plane.armor - 20); plane.pitch = 20 * D; plane.hitWait = .8; flash = 1;
  kit.sfx.hit(); navigator.vibrate?.(60);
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
function trainLayout() {
  CARS.length = 0; CARS.push({ m: 'loco', at: 0 });
  const kinds = ['brown', 'tanker', 'coal', 'red', 'brown', 'tanker', 'coal', 'red', 'brown', 'coal'];
  for (let i = 0; i < W.L.wagons; i++) CARS.push({ m: kinds[i % kinds.length], at: 11 + i * 10.2 });
}
function carMatrix(o, s) {
  const z = W.zAt(s), z1 = W.zAt(s - 2), z2 = W.zAt(s + 2), x1 = W.railX(z1), x2 = W.railX(z2);
  pF[0] = x2 - x1; pF[1] = W.railY(z2) - W.railY(z1); pF[2] = z2 - z1; norm(pF);
  norm(cross(r0, pF, WUP)); cross(pU, r0, pF); pL[0] = -r0[0]; pL[1] = -r0[1]; pL[2] = -r0[2];
  basis(o, pL, pU, pF, W.railX(z), W.railY(z) + .32, z);
}
let smokeWait = 0;
function smoke(dt, s) {
  smokeWait -= dt;
  if (smokeWait <= 0 && s < W.END) {
    smokeWait = .11; carMatrix(TMP, s);
    const p = puffs.length < PUFFS ? (puffs.push({}), puffs[puffs.length - 1]) : puffs.reduce((a, b) => (a.age > b.age ? a : b));
    Object.assign(p, { x: TMP[12] + TMP[8] * 4.75, y: TMP[13] + 3.9, z: TMP[14] + TMP[10] * 4.75, age: 0, life: 3.5 + Math.random(), size: .8 });
  }
  for (const p of puffs) { p.age += dt; p.y += dt * (2.2 - p.age * .3); p.x += dt * 1.2; p.size += dt * 1.6; }
}

/* ---------- drawing ---------- */
let tris = 0, calls = 0;
function useCommon(pr) {
  gl.useProgram(pr.p); const u = pr.u;
  if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, VP);
  if (u.uSun) gl.uniform3fv(u.uSun, SUN);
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
      if (nearN + (MAX_TREES - fi) >= MAX_TREES) break fill;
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
  const ts = trainS - (1 - alpha) * W.L.speed / 60;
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
  for (const c of CARS) { const cs = ts - c.at; if (cs > W.END + 25) continue; carMatrix(TMP, cs); gl.uniform1f(u.uGround, TMP[13] - .4); draw(models[c.m], TMP, u); }
  gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);

  // 2. The scene
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.shadowTex);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  u = useCommon(P.sky); gl.uniform3fv(u.uF, cam.F); gl.uniform3fv(u.uR, cam.R); gl.uniform3fv(u.uU, cam.U); gl.uniform2f(u.uTan, tanX, tanY);
  gl.bindVertexArray(G.sky); gl.drawArrays(gl.TRIANGLES, 0, 3); calls++;
  gl.enable(gl.DEPTH_TEST);
  u = useCommon(P.world); gl.uniform1f(u.uShade, 1);
  gl.uniformMatrix4fv(u.uModel, false, IDENT); gl.bindVertexArray(G.terrainVao); gl.drawArrays(gl.TRIANGLES, 0, SLOTS * SLOT_VERTS); tris += slotOf.size * SLOT_VERTS / 3; calls++;
  draw(models.line, IDENT, u);
  gl.uniform1f(u.uShade, 0);
  for (const c of CARS) { const cs = ts - c.at; if (cs > W.END + 25) continue; carMatrix(TMP, cs); draw(models[c.m], TMP, u); }
  u = useCommon(P.tree);
  if (nearN) { gl.bindVertexArray(G.nearVao); gl.bindBuffer(gl.ARRAY_BUFFER, G.treeBuf); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, G.nearModel.count, nearN); tris += nearN * G.nearModel.count / 3; calls++; }
  if (farN) { gl.bindVertexArray(G.farVao); gl.bindBuffer(gl.ARRAY_BUFFER, G.treeBuf); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, G.farStart * 16); gl.drawArraysInstanced(gl.TRIANGLES, 0, G.farModel.count, farN); tris += farN * G.farModel.count / 3; calls++; }
  u = useCommon(P.plane); gl.uniform1f(u.uWinter, 0); draw(models.plane, MODEL, u);
  propA += dt * 47; const c = Math.cos(propA), n = Math.sin(propA);
  TMP.set(IDENT); TMP[0] = c; TMP[1] = n; TMP[4] = -n; TMP[5] = c; TMP[13] = .02; TMP[14] = 5.36; mul(PROPM, MODEL, TMP); draw(models.prop, PROPM, u);
  // 3. Smoke, see-through, last
  let k = 0;
  for (const p of puffs) { if (p.age > p.life) continue; const o = k * 5; puffInst[o] = p.x; puffInst[o + 1] = p.y; puffInst[o + 2] = p.z; puffInst[o + 3] = p.size; puffInst[o + 4] = .5 * Math.min(1, p.age * 4) * (1 - p.age / p.life); k++; }
  if (k) {
    gl.bindBuffer(gl.ARRAY_BUFFER, G.puffBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, puffInst, 0, k * 5);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    u = useCommon(P.puff); gl.uniform3fv(u.uR, cam.R); gl.uniform3fv(u.uU, cam.U); gl.bindVertexArray(G.puffVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, k); calls++;
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  gl.bindVertexArray(null);
}

/* ---------- screen, HUD and the loop ---------- */
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2), w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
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
    smoke(dt, trainS);
  }
  render(mode === 'play' ? acc * 60 : 1, mode === 'play' ? dt : 0);
  flash = Math.max(0, flash - dt * 2.5); $('hurt').style.opacity = flash * .5;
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
      `input ${input.roll.toFixed(2)} ${input.pitch.toFixed(2)}  armour ${plane.armor}\n${fps} fps  ${Math.round(tris)} triangles  ${calls} draw calls  trees ${nearN}+${farN}`;
  }
}

function begin() {
  kit.unlock(); askTilt();   // askTilt first thing in the tap, for iOS
  $('start').hidden = true; document.body.classList.add('playing');
  if (control !== 'tilt') control = matchMedia('(pointer: coarse)').matches ? 'drag' : 'keys';
  if (control === 'drag') $('recenter').hidden = true;
  mode = 'play'; last = 0; acc = 0; kit.keepAwake(true);
}
function pause() {
  if (mode !== 'play') return;
  mode = 'paused'; keys.clear(); kit.letGo(); kit.keepAwake(false);
  $('paused').hidden = false; $('paused').focus();
}
function resume() {
  $('paused').hidden = true; mode = 'play'; last = 0; acc = 0; kit.keepAwake(true);
  if (control === 'tilt') recenter();
}
$('go').onclick = begin;
$('pauseBtn').onclick = pause;
$('resume').onclick = resume;
$('recenter').onclick = () => { recenter(); resume(); };
$('invert').checked = settings.invert; $('invert').onchange = e => { settings.invert = e.target.checked; save(); };
$('sens').value = settings.sens; $('sens').oninput = e => { settings.sens = +e.target.value; $('sensOut').textContent = settings.sens.toFixed(1) + '×'; save(); };
$('sensOut').textContent = settings.sens.toFixed(1) + '×';
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
$('debug').hidden = !DEBUG;

cv.addEventListener('webglcontextlost', e => { e.preventDefault(); });
cv.addEventListener('webglcontextrestored', () => { setupGL(); });

startLevel(clamp((+params.get('level') || 1) - 1, 0, SNOW.LEVELS.length - 1));
setupGL(); trainLayout(); resize();
raf = requestAnimationFrame(frame);
window.SNOWLINE = { plane, get W() { return W; }, input, tilt, stats: () => ({ fps, tris: Math.round(tris), calls, trees: nearN + farN }) };
})();
