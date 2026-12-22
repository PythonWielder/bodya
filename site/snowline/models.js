'use strict';
// Every model is built from code: flat-shaded triangles with one colour each. Vertex: x, y, z (float) + r, g, b, a (bytes).
// Model space: +z forward, +y up, +x to the model's left. Alpha marks the Il-2's paint: 0 body, 64 wing, 128 fin, 192 glass, 255 plain.
(function () {
const MODELS = {};
function builder() {
  const p = [], c = [];
  const B = {
    tri(a, b, d, col) { p.push(a[0], a[1], a[2], b[0], b[1], b[2], d[0], d[1], d[2]); for (let i = 0; i < 3; i++) c.push(col[0], col[1], col[2], col[3] ?? 255); },
    quad(a, b, d, e, col) { B.tri(a, b, d, col); B.tri(a, d, e, col); },
    box(x0, x1, y0, y1, z0, z1, col, top = col) {
      const v = (x, y, z) => [x, y, z];
      B.quad(v(x0, y1, z0), v(x1, y1, z0), v(x1, y1, z1), v(x0, y1, z1), top);
      B.quad(v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1), col);
      B.quad(v(x0, y0, z0), v(x1, y0, z0), v(x1, y1, z0), v(x0, y1, z0), col);
      B.quad(v(x0, y0, z0), v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0), col);
      B.quad(v(x1, y0, z0), v(x1, y0, z1), v(x1, y1, z1), v(x1, y1, z0), col);
    },
    // Rings of points joined into a tube; closed ends get a fan
    loft(rings, col, caps = true) {
      for (let i = 0; i + 1 < rings.length; i++) { const a = rings[i], b = rings[i + 1], n = a.length; for (let j = 0; j < n; j++) B.quad(a[j], a[(j + 1) % n], b[(j + 1) % n], b[j], col); }
      if (caps) for (const r of [rings[0], rings[rings.length - 1]]) for (let j = 1; j + 1 < r.length; j++) B.tri(r[0], r[j], r[j + 1], col);
    },
    cylZ(cx, cy, z0, z1, r, n, col, caps = true) { B.loft([z0, z1].map(z => ring(n, i => [cx + Math.cos(i) * r, cy + Math.sin(i) * r, z])), col, caps); },
    cylY(cx, cz, y0, y1, r, n, col) { B.loft([y0, y1].map(y => ring(n, i => [cx + Math.cos(i) * r, y, cz + Math.sin(i) * r])), col); },
    cylX(x0, x1, cy, cz, r, n, col) { B.loft([x0, x1].map(x => ring(n, i => [x, cy + Math.cos(i) * r, cz + Math.sin(i) * r])), col); },
    build() {
      const n = p.length / 3, buf = new ArrayBuffer(n * 16), f = new Float32Array(buf), u = new Uint8Array(buf);
      for (let i = 0; i < n; i++) { f[i * 4] = p[i * 3]; f[i * 4 + 1] = p[i * 3 + 1]; f[i * 4 + 2] = p[i * 3 + 2]; for (let k = 0; k < 4; k++) u[i * 16 + 12 + k] = c[i * 4 + k]; }
      return { data: buf, count: n };
    },
  };
  return B;
}
const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * Math.PI * 2));
MODELS.builder = builder;

/* ---------- the Il-2 (about 11.6 m long, 14.6 m span) ---------- */
MODELS.plane = () => {
  const B = builder(), BODY = [0, 0, 0, 0], WING = [0, 0, 0, 64], FIN = [0, 0, 0, 128], GLASS = [150, 175, 190, 192];
  const METAL = [34, 33, 32, 255], TYRE = [26, 26, 26, 255], SPIN = [60, 64, 58, 255];
  const sect = (z, w, h, y, n = 10) => ring(n, a => [Math.cos(a) * w, y + Math.sin(a) * h * (Math.sin(a) < 0 ? .85 : 1), z]);
  // Long pointed armoured nose, then the cockpit, tapering to the tail
  B.loft([sect(5.0, .42, .42, .02), sect(4.6, .56, .6, .02), sect(3.0, .63, .72, .06), sect(1.2, .68, .82, .12), sect(-.8, .66, .8, .12),
    sect(-2.6, .5, .62, .16), sect(-4.5, .3, .42, .26), sect(-6.0, .09, .2, .38)], BODY);
  B.loft([ring(8, a => [Math.cos(a) * .42, .02 + Math.sin(a) * .42, 5.0]), ring(8, a => [Math.cos(a) * .3, .02 + Math.sin(a) * .3, 5.35]), ring(8, () => [0, .02, 5.75])], SPIN, false);
  // Long greenhouse canopy for the pilot and the rear gunner
  const hood = (z, w, h) => [0, 1, 2, 3, 4].map(i => { const a = i / 4 * Math.PI; return [Math.cos(a) * w, .86 + Math.sin(a) * h, z]; });
  B.loft([hood(1.55, .4, .03), hood(1.15, .42, .4), hood(.6, .42, .5), hood(-.4, .42, .5), hood(-.9, .4, .46), hood(-1.65, .36, .38)], GLASS);
  B.box(-.04, .04, 1.22, 1.3, -2.6, -1.5, METAL);                       // the gunner's gun, pointing back
  for (const s of [1, -1]) {
    B.box(s * .6, s * .7, .18, .3, 2.5, 3.7, METAL);                    // exhausts
    // Broad low wing: flat centre section, then raised and tapered outer panels
    const st = [[0, 1.35, -1.6, .36], [2.4, 1.3, -1.5, .34], [5.2, .85, -.95, .22], [7.0, .45, -.55, .13], [7.3, .15, -.25, .05]];
    const y0 = x => -.45 + Math.max(0, x - 2.4) * .11;
    const top = st.map(([x, le, te, t]) => [[s * x, y0(x), le], [s * x, y0(x) + t * .6, le - (le - te) * .3], [s * x, y0(x) + t * .05, te]]);
    const bot = st.map(([x, le, te, t]) => [[s * x, y0(x), le], [s * x, y0(x) - t * .4, le - (le - te) * .3], [s * x, y0(x) + t * .05, te]]);
    for (let i = 0; i + 1 < st.length; i++) for (let k = 0; k < 2; k++) { B.quad(top[i][k], top[i + 1][k], top[i + 1][k + 1], top[i][k + 1], WING); B.quad(bot[i][k], bot[i + 1][k], bot[i + 1][k + 1], bot[i][k + 1], WING); }
    const e = st.length - 1; B.tri(top[e][0], top[e][1], bot[e][1], WING); B.tri(top[e][1], top[e][2], bot[e][1], WING);
    // Big landing-gear pods hanging under the wing, sticking out ahead of it, with the wheel showing
    const pod = (z, w, h, y) => ring(8, a => [s * 2.15 + Math.cos(a) * w, y + Math.sin(a) * h, z]);
    B.loft([pod(2.1, .05, .05, -.6), pod(1.85, .22, .24, -.62), pod(1.4, .3, .34, -.66), pod(.4, .3, .36, -.68), pod(-.5, .24, .28, -.62), pod(-1.05, .06, .08, -.52)], BODY);
    B.cylX(s * 2.05, s * 2.25, -.98, .55, .36, 10, TYRE);
    B.box(s * 2.85, s * 2.97, -.5, -.38, .7, 2.55, METAL);                 // cannon barrel in each wing
    for (const x of [3.6, 4.2, 4.8]) B.box(s * (x - .04), s * (x + .04), -.56 + (x - 2.4) * .11, -.5 + (x - 2.4) * .11, -.6, 1.0, METAL);   // rocket rails
    // Tailplane
    B.quad([0, .38, -4.95], [s * 2.2, .4, -5.45], [s * 2.2, .4, -6.0], [0, .38, -6.2], WING);
    B.tri([s * 2.2, .4, -5.45], [s * 2.45, .4, -5.75], [s * 2.2, .4, -6.0], WING);
  }
  // Single rounded fin, as a slab
  const fin = [[-4.55, .5], [-5.45, 1.95], [-5.75, 2.22], [-6.1, 2.25], [-6.32, 1.9], [-6.25, .42]];
  for (const s of [1, -1]) for (let i = 1; i + 1 < fin.length; i++) B.tri([s * .07, fin[0][1], fin[0][0]], [s * .07, fin[i][1], fin[i][0]], [s * .07, fin[i + 1][1], fin[i + 1][0]], FIN);
  for (let i = 0; i + 1 < fin.length; i++) B.quad([.07, fin[i][1], fin[i][0]], [-.07, fin[i][1], fin[i][0]], [-.07, fin[i + 1][1], fin[i + 1][0]], [.07, fin[i + 1][1], fin[i + 1][0]], FIN);
  return B.build();
};

// Three blades, centred on the hub; the game spins it
MODELS.prop = () => {
  const B = builder(), C = [36, 34, 32, 255];
  for (let k = 0; k < 3; k++) {
    const a = k / 3 * Math.PI * 2, d = [Math.cos(a), Math.sin(a)], q = [-d[1], d[0]];
    const at = (r, w, tw) => [d[0] * r + q[0] * w, d[1] * r + q[1] * w, tw];
    B.quad(at(.25, -.12, .05), at(1.75, -.07, -.04), at(1.75, .07, .04), at(.25, .12, -.05), C);
  }
  return B.build();
};

/* ---------- trees: three stacked cones with snow on the edges ---------- */
MODELS.tree = (far) => {
  const B = builder(), G = [[28, 60, 46], [36, 74, 54], [44, 86, 60]], SN = [222, 230, 242];
  const cones = far ? [[.8, 6.5, 2.6], [5, 11, 1.7]] : [[.8, 5.8, 2.6], [3.6, 8.4, 2.0], [6.2, 11, 1.4]];
  const n = far ? 4 : 5;
  cones.forEach(([y0, y1, r], k) => {
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, at = (ang, rr, y) => [Math.cos(ang) * rr, y, Math.sin(ang) * rr];
      if (far) { B.tri([0, y1, 0], at(a, r, y0), at(b, r, y0), k ? [70, 98, 84] : G[0]); continue; }
      const ym = y0 + (y1 - y0) * .3;
      B.tri([0, y1, 0], at(a, r * .7, ym), at(b, r * .7, ym), G[k]);
      B.tri(at(a, r * .7, ym), at(a, r, y0), at(b, r * .7, ym), G[k]);
      if (k < 2) B.tri(at(b, r * .7, ym), at(a, r, y0), at(b, r, y0), SN);   // 40 triangles: the small top cone has no snowy rim
    }
  });
  return B.build();
};

/* ---------- the train: locomotive and wagons. y = 0 is the top of the rails ---------- */
function wheels(B, zs, r = .5, n = 6) { for (const z of zs) for (const s of [1, -1]) B.cylX(s * .7, s * .82, r, z, r, n, [30, 28, 27]); }
MODELS.loco = () => {
  const B = builder(), K = [24, 24, 26], K2 = [36, 36, 39], ROOF = [70, 72, 75], SN = [232, 238, 247], RED = [92, 26, 20];
  B.box(-1.1, 1.1, .9, 1.35, -5, 5.1, K2);
  B.cylZ(0, 2.2, -1.5, 4.4, .85, 12, K);
  B.cylZ(0, 2.2, 4.4, 5.2, .9, 12, K2);
  B.cylY(0, 4.75, 2.9, 3.85, .28, 8, K);
  B.cylY(0, 2.2, 2.85, 3.3, .36, 8, K);
  B.box(-.3, .3, 3.04, 3.1, -1.4, 4.2, SN);
  B.box(-1.3, 1.3, 1.35, 3.6, -4.2, -1.5, K);
  B.box(-1.45, 1.45, 3.6, 3.8, -4.4, -1.3, ROOF);
  B.box(-1.35, 1.35, 3.8, 3.93, -4.3, -1.4, SN);
  B.box(-1.3, -1.28, 2.4, 3.2, -3.9, -2.4, [70, 60, 40]); B.box(1.28, 1.3, 2.4, 3.2, -3.9, -2.4, [70, 60, 40]);   // cab windows
  for (const z of [-.6, 1.2, 3.0]) for (const s of [1, -1]) B.cylX(s * .78, s * .94, .75, z, .75, 10, RED);
  for (const z of [4.3]) for (const s of [1, -1]) B.cylX(s * .7, s * .82, .45, z, .45, 8, K2);
  B.quad([-1.1, .2, 5.9], [1.1, .2, 5.9], [1.1, 1.2, 5.15], [-1.1, 1.2, 5.15], K2);
  B.tri([-1.1, .2, 5.9], [-1.1, 1.2, 5.15], [-1.1, .9, 5.15], K2); B.tri([1.1, .2, 5.9], [1.1, 1.2, 5.15], [1.1, .9, 5.15], K2);
  return B.build();
};
const underframe = (B) => { B.box(-1.2, 1.2, .85, 1.15, -4.4, 4.4, [36, 32, 30]); wheels(B, [-3.4, -2.2, 2.2, 3.4]); };
MODELS.boxcar = (col) => {
  const B = builder(); underframe(B);
  B.box(-1.4, 1.4, 1.15, 3.55, -4.5, 4.5, col);
  B.box(-1.5, 1.5, 3.55, 3.7, -4.6, 4.6, [62, 58, 55]);
  B.box(-1.42, 1.42, 3.7, 3.8, -4.5, 4.5, [228, 234, 244]);
  const door = col.map(v => v * .7);
  B.quad([1.41, 1.3, -1], [1.41, 1.3, 1], [1.41, 3.3, 1], [1.41, 3.3, -1], door); B.quad([-1.41, 1.3, -1], [-1.41, 1.3, 1], [-1.41, 3.3, 1], [-1.41, 3.3, -1], door);
  return B.build();
};
MODELS.tanker = () => {
  const B = builder(); underframe(B);
  B.cylZ(0, 2.3, -4.2, 4.2, 1.1, 10, [56, 58, 60]);
  B.cylY(0, 0, 3.2, 3.6, .45, 8, [50, 52, 54]);
  B.box(-.35, .35, 3.38, 3.44, -3.8, 3.8, [228, 234, 244]);
  return B.build();
};
MODELS.coal = () => {
  const B = builder(); underframe(B);
  B.box(-1.4, 1.4, 1.15, 2.5, -4.4, 4.4, [64, 54, 46]);
  const C = [22, 22, 24], top = [0, 3.15, 0];
  B.tri(top, [-1.35, 2.5, -4.3], [1.35, 2.5, -4.3], C); B.tri(top, [1.35, 2.5, 4.3], [-1.35, 2.5, 4.3], C);
  B.tri(top, [1.35, 2.5, -4.3], [1.35, 2.5, 4.3], [200, 206, 216]); B.tri(top, [-1.35, 2.5, 4.3], [-1.35, 2.5, -4.3], [200, 206, 216]);
  return B.build();
};
MODELS.flak = () => {   // a flat wagon with a sandbag ring and a twin anti-aircraft gun
  const B = builder(); underframe(B);
  const DECK = [58, 52, 46], BAG = [118, 110, 92], GUN = [44, 48, 46], SN = [228, 234, 244];
  B.box(-1.4, 1.4, 1.15, 1.4, -4.5, 4.5, DECK);
  B.box(-1.35, 1.35, 1.4, 2.2, -2.4, -1.9, BAG); B.box(-1.35, 1.35, 1.4, 2.2, 1.9, 2.4, BAG);
  B.box(-1.35, -.9, 1.4, 2.2, -1.9, 1.9, BAG); B.box(.9, 1.35, 1.4, 2.2, -1.9, 1.9, BAG);
  B.box(-1.36, 1.36, 2.2, 2.3, -2.4, 2.4, SN, SN);
  B.cylY(0, 0, 1.4, 2.3, .6, 8, GUN);
  B.box(-.45, .45, 2.3, 2.9, -.5, .5, GUN);
  for (const x of [-.22, .22]) B.loft([[[x - .07, 2.7, .3], [x + .07, 2.7, .3], [x + .07, 2.84, .3], [x - .07, 2.84, .3]], [[x - .05, 4.3, 2.4], [x + .05, 4.3, 2.4], [x + .05, 4.4, 2.4], [x - .05, 4.4, 2.4]]], GUN);
  B.box(-1.2, -.5, 1.4, 1.9, 3, 4.2, [70, 64, 50]);   // ammunition boxes
  return B.build();
};
MODELS.tank = () => {   // y = 0 is the ground, +z forward; no markings
  const B = builder(), H = [62, 66, 68], D = [44, 47, 49], T = [30, 30, 31], SN = [226, 232, 242];
  for (const s of [1, -1]) {
    B.box(s * 1.05, s * 1.7, .1, .95, -3, 3, T);
    for (const z of [-2.2, -1.1, 0, 1.1, 2.2]) B.cylX(s * 1.0, s * 1.75, .45, z, .4, 6, D);
  }
  B.box(-1.6, 1.6, .9, 1.55, -3.1, 2.6, H);
  B.quad([-1.6, 1.55, 2.6], [1.6, 1.55, 2.6], [1.6, .9, 3.3], [-1.6, .9, 3.3], H);
  B.tri([-1.6, 1.55, 2.6], [-1.6, .9, 3.3], [-1.6, .9, 2.6], H); B.tri([1.6, 1.55, 2.6], [1.6, .9, 2.6], [1.6, .9, 3.3], H);
  B.loft([1.55, 2.35].map((y, k) => { const r = k ? .82 : 1; return [[-1.05 * r, y, -1.3 * r], [1.05 * r, y, -1.3 * r], [1.15 * r, y, .9 * r], [-1.15 * r, y, .9 * r]]; }), H);   // turret
  B.cylZ(0, 2, .8, 4.4, .1, 6, D);
  B.box(-.9, .3, 2.35, 2.42, -1, .2, SN, SN); B.box(-1.4, -.2, 1.55, 1.6, -2.8, -1.6, SN, SN); B.box(.4, 1.4, 1.55, 1.6, 1.2, 2.2, SN, SN);
  return B.build();
};

/* ---------- the railway, road and tunnel mouth for a whole level, as one mesh ---------- */
MODELS.line = (W) => {
  const B = builder(), RAIL = [52, 52, 56], TOP = [150, 152, 158], SLEEP = [70, 54, 42], BAL = [132, 126, 122], ROAD = [196, 192, 188], RUT = [150, 140, 132];
  const along = (s, off, y) => { const z = W.zAt(s), z2 = W.zAt(s + .5), x = W.railX(z), dx = W.railX(z2) - x, dz = z2 - z, l = Math.hypot(dx, dz); return [x + dz / l * off, W.railY(z) + y, z - dx / l * off]; };
  for (let s = W.sAt(W.zFirst); s < W.END; s += 8) {   // 8 m pieces keep the whole line light
    const e = Math.min(s + 8, W.END);
    B.quad(along(s, -2.2, .02), along(e, -2.2, .02), along(e, 2.2, .02), along(s, 2.2, .02), BAL);
    for (const r of [-.75, .75]) {
      B.quad(along(s, r - .06, .32), along(e, r - .06, .32), along(e, r + .06, .32), along(s, r + .06, .32), TOP);
      B.quad(along(s, r + .06 * Math.sign(r), .05), along(e, r + .06 * Math.sign(r), .05), along(e, r + .06 * Math.sign(r), .32), along(s, r + .06 * Math.sign(r), .32), RAIL);
    }
    for (const k of [0, 2, 4, 6]) B.quad(along(s + k, -1.25, .14), along(s + k + .7, -1.25, .14), along(s + k + .7, 1.25, .14), along(s + k, 1.25, .14), SLEEP);
  }
  // A packed-snow road that sometimes runs beside the line
  for (let z = W.zFirst; z < W.zEnd; z += 4) {
    if (!W.roadOn(z) || !W.roadOn(z + 4)) continue;
    const p = (zz, o) => { const x = W.roadX(zz) + o; return [x, W.ground(x, zz) + .12, zz]; };
    B.quad(p(z, -3), p(z + 4, -3), p(z + 4, 3), p(z, 3), ROAD);
    for (const o of [-1.4, 1.4]) { const q = (zz, d) => { const v = p(zz, o + d); v[1] += .02; return v; }; B.quad(q(z, -.3), q(z + 4, -.3), q(z + 4, .3), q(z, .3), RUT); }
  }
  // Tunnel mouths: a stone wall with a dark opening, snow on top. dir is the way into the hill
  const portal = (s, dir, deep) => {
    const z = W.zAt(s), x = W.railX(z), y = W.railY(z), z2 = W.zAt(s + dir), ang = Math.atan2(W.railX(z2) - x, z2 - z), c = Math.cos(ang), sn = Math.sin(ang);
    const P = (lx, ly, lz) => [x + lx * c + lz * sn, y + ly, z - lx * sn + lz * c];
    const box = (x0, x1, y0, y1, z0, z1, col) => {
      const q = (a, b, d, e) => B.quad(P(...a), P(...b), P(...d), P(...e), col);
      q([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]); q([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]);
      q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); q([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]);
    };
    const STONE = [112, 108, 104], DARK = [10, 10, 12];
    box(-14, -3, -3, 13, 0, 6, STONE); box(3, 14, -3, 13, 0, 6, STONE); box(-3, 3, 7, 13, 0, 6, STONE);
    box(-14.3, 14.3, 13, 13.5, -.3, 6.3, [230, 236, 246]);
    box(-3, 3, -.5, 7, .3, deep, DARK);
  };
  portal(W.END, 1, 30);
  for (const t of W.tunnels) { portal(t.sa, 1, 14); portal(t.sb, -1, 14); }
  return B.build();
};
window.MODELS = MODELS;
})();
