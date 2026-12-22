'use strict';
// Honk Express's pure parts: tilt maths, the land, the railway and the level table. No browser code, so Node can test them.
(function (root) {
const D = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// The phone's gravity "up" in screen terms, so landscape grips never hit the beta/gamma jump. Angles in radians.
function tiltFromSensor(beta, gamma, screenAngle) {
  const ux = -Math.cos(beta) * Math.sin(gamma);
  const uy = Math.sin(beta);
  const uz = Math.cos(beta) * Math.cos(gamma);
  const c = Math.cos(screenAngle), s = Math.sin(screenAngle);
  const sx = ux * c - uy * s;
  const sy = ux * s + uy * c;
  return {
    roll: Math.asin(clamp(-sx, -1, 1)), // + = clockwise
    pitch: Math.atan2(uz, sy),          // 0 = upright, 90° = flat, screen up
  };
}

function hash(ix, iz, seed) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function noise(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz, seed), b = hash(ix + 1, iz, seed), c = hash(ix, iz + 1, seed), d = hash(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, z, seed) => noise(x, z, seed) * .55 + noise(x * 2.03, z * 2.03, seed + 1) * .3 + noise(x * 4.1, z * 4.1, seed + 2) * .15;

// Tune the game here. bends: 0 straight to 3 sharp. forest: how wooded. side: forest on one side only.
// flak: wagons that shoot back. tanks: bonus tanks on the road. tunnels: short tunnels on the way. view: draw distance in metres.
// burst: how much faster the train runs for a moment each time it is hit.
const LEVELS = [
  { name: 'First Snow', speed: 8, time: 150, wagons: 6, need: 3, bends: 0, forest: .45, open: true, flak: 0, tanks: 1 },
  { name: 'Pine Bend', speed: 11, time: 140, wagons: 7, need: 4, bends: 1, forest: .8, side: true, flak: 0, tanks: 1 },
  { name: 'Flak Run', speed: 13, time: 130, wagons: 8, need: 4, bends: 1, forest: .85, flak: 1, tanks: 1 },
  { name: 'Two Tunnels', speed: 15, time: 130, wagons: 8, need: 5, bends: 2, forest: .85, flak: 1, tanks: 2, tunnels: 2 },
  { name: 'Whiteout', speed: 17, time: 120, wagons: 9, need: 5, bends: 2, forest: .85, flak: 2, tanks: 2, snow: true, view: 300 },
  { name: 'Night Express', speed: 20, time: 120, wagons: 10, need: 6, bends: 3, forest: .85, flak: 3, tanks: 2, dusk: true, burst: .1 },
];
// Endless, after level 6: 5% more train speed each round (up to 28 m/s), up to 4 flak wagons, and the weather takes turns.
function endless(round) {
  const r = round + 1;
  return { name: `Endless, round ${r}`, speed: Math.min(28, Math.round(20 * 1.05 ** r * 10) / 10), time: 120, wagons: 10, need: 6, bends: 3, forest: .85,
    flak: Math.min(4, 3 + (r >> 1)), tanks: 2, burst: .1, tunnels: r % 2 ? 0 : 2, snow: r % 3 === 2, view: r % 3 === 2 ? 300 : 0, dusk: r % 3 === 0, round };
}
const TUNNEL_LEN = 90;

const CHUNK = 64, START = 60;

// One level's land. The railway runs roughly along +z; s is distance along the rails, with s = 0 at z = 0.
function makeWorld(n = 0, seed = 1000 + n * 7, L = LEVELS[n]) {
  const length = L.speed * L.time, END = START + length;
  const bend = [0, 50, 75, 110][L.bends], wave = [1, 1, .8, .55][L.bends];
  const p1 = hash(1, 2, seed) * 6.283, p2 = hash(3, 4, seed) * 6.283;
  const railX = z => bend * (.65 * Math.sin(z / (300 * wave) + p1) + .35 * Math.sin(z / (130 * wave) + p2)) - bend * (.65 * Math.sin(p1) + .35 * Math.sin(p2));
  const railY = z => 16 * (noise(z / 260, .5, seed + 7) - .5);

  const Z0 = -1200, N = Math.ceil(END + 1800), S = new Float64Array(N);
  for (let i = 1; i < N; i++) { const z = Z0 + i; S[i] = S[i - 1] + Math.hypot(1, railX(z) - railX(z - 1)); }
  const s0 = S[-Z0]; for (let i = 0; i < N; i++) S[i] -= s0;
  function zAt(s) {
    let lo = 0, hi = N - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    return Z0 + lo + clamp((s - S[lo]) / (S[hi] - S[lo]), 0, 1);
  }
  function sAt(z) { const f = clamp(z - Z0, 0, N - 1.001), i = f | 0; return S[i] + (S[i + 1] - S[i]) * (f - i); }
  const zEnd = zAt(END), zFirst = Z0 + 200;
  // Short tunnels on the way: a ridge across the valley that the line runs under
  const tunnels = [];
  for (let i = 0; i < (L.tunnels || 0); i++) { const sa = START + length * (i + 1) / (L.tunnels + 1.2) - TUNNEL_LEN / 2, sb = sa + TUNNEL_LEN; tunnels.push({ sa, sb, za: zAt(sa), zb: zAt(sb) }); }
  const inTunnel = s => { for (const t of tunnels) if (s > t.sa + 2 && s < t.sb - 2) return true; return false; };
  const ridge = z => { let h = 0; for (const t of tunnels) h = Math.max(h, 24 * smooth(t.za - 4, t.za + 22, z) * smooth(t.zb + 4, t.zb - 22, z)); return h; };

  const roadSide = hash(5, 6, seed) > .5 ? 1 : -1;
  const roadOn = z => z < zEnd - 40 && noise(z / 260, 9.5, seed + 3) > .42;
  const roadX = z => railX(z) + roadSide * 26;

  function ground(x, z) {
    const d = Math.abs(x - railX(z));
    const hills = (fbm(x / 210, z / 210, seed) - .4) * 100 + (noise(x / 50, z / 50, seed + 5) - .5) * 12;
    const valley = Math.min(d, 500) * .06;
    const h = railY(z) + smooth(34, 130, d) * Math.max(hills + valley, valley * .4);
    return h + 40 * smooth(zEnd - 8, zEnd + 45, z) + ridge(z);   // the ridges the line tunnels into
  }

  // Trees for one chunk, written into out as x, y, z, size. Never on the railway or the road.
  function trees(cx, cz, out) {
    let n = 0; const G = 6.4;
    for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
      const gx = cx * 10 + i, gz = cz * 10 + j;
      const x = (gx + hash(gx, gz, seed + 12)) * G, z = (gz + hash(gx, gz, seed + 13)) * G;
      const d = Math.abs(x - railX(z));
      if (d < 14 || (z > zEnd - 12 && z < zEnd + 10 && d < 20)) continue;
      if (d < 20 && tunnels.some(t => Math.abs(z - t.za - 3) < 12 || Math.abs(z - t.zb + 3) < 12)) continue;
      if (roadOn(z) && Math.abs(x - roadX(z)) < 8) continue;
      let dens = L.forest * smooth(.32, .62, fbm(x / 160, z / 160, seed + 9));
      if (L.open) dens *= .15 + .85 * smooth(60, 200, d);
      if (L.side && (x - railX(z)) * roadSide > 0) dens *= .15;
      if (hash(gx, gz, seed + 11) > dens) continue;
      out[n * 4] = x; out[n * 4 + 1] = ground(x, z) - .3; out[n * 4 + 2] = z; out[n * 4 + 3] = .75 + hash(gx, gz, seed + 14) * .6; n++;
    }
    return n;
  }

  // How far a point is from the nearest part of the line, and which way it lies.
  function toRail(x, z) {
    const zc = clamp(z, zFirst, zEnd), dx = railX(zc) - x, dz = zc - z;
    return { d: Math.hypot(dx, dz), dx, dz };
  }

  // Stretches of road long enough for a tank to drive up and down, as [z0, z1]
  const roadSpans = [];
  for (let z = zFirst + 150, a = null; z < zEnd - 150; z += 4) {
    const on = roadOn(z) && !tunnels.some(t => z > t.za - 40 && z < t.zb + 40);
    if (on && a === null) a = z;
    if ((!on || z + 4 >= zEnd - 150) && a !== null) { if (z - a > 90) roadSpans.push([a + 8, z - 8]); a = null; }
  }

  return { L, n, seed, length, START, END, zEnd, zFirst, railX, railY, zAt, sAt, ground, trees, roadOn, roadX, roadSide, toRail, tunnels, inTunnel, roadSpans };
}

// Seconds-long stretches where the whole train is out in the open, for a train of the given length
function clearStretches(W, trainLen, step = .25) {
  const out = []; let run = 0;
  for (let t = 0; t <= W.L.time; t += step) {
    const s = W.START + W.L.speed * t;
    let open = s < W.END;
    for (const tn of W.tunnels) if (s > tn.sa && s - trainLen < tn.sb) open = false;
    if (open) run += step; else { if (run > 0) out.push(run); run = 0; }
  }
  if (run > 0) out.push(run);
  return out;
}
const trainLength = wagons => 11 + wagons * 10.2 + 4.7;

const SNOW = { D, clamp, smooth, hash, noise, tiltFromSensor, LEVELS, endless, CHUNK, makeWorld, clearStretches, trainLength };
if (typeof module !== 'undefined') module.exports = SNOW; else root.SNOW = SNOW;
})(typeof window !== 'undefined' ? window : globalThis);
