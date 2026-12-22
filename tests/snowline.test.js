'use strict';
// node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const { tiltFromSensor, makeWorld, LEVELS, D } = require('../site/snowline/core.js');

test('tilt maths matches the table in the spec', () => {
  const rows = [
    [0, 0, 0, 0, 90], [90, 0, 0, 0, 0], [0, -90, 90, 0, 0], [30, -90, 90, 30, 0], [0, -89, 90, 0, 1], [180, 89, 90, 0, -1],
  ];
  for (const [beta, gamma, angle, roll, pitch] of rows) {
    const t = tiltFromSensor(beta * D, gamma * D, angle * D);
    assert.ok(Math.abs(t.roll / D - roll) < 0.01, `roll for ${beta},${gamma},${angle}: ${t.roll / D}`);
    assert.ok(Math.abs(t.pitch / D - pitch) < 0.01, `pitch for ${beta},${gamma},${angle}: ${t.pitch / D}`);
  }
});

for (let n = 0; n < LEVELS.length; n++) test(`level ${n + 1}: land, railway and trees fit together`, () => {
  const W = makeWorld(n), W2 = makeWorld(n);
  assert.strictEqual(W.ground(123.4, 567.8), W2.ground(123.4, 567.8), 'the land is the same every time');
  assert.ok(Math.abs(W.END - W.START - LEVELS[n].speed * LEVELS[n].time) < 1e-9, 'track length is speed times time');
  for (let s = -300; s < W.END; s += 7) {
    const z = W.zAt(s);
    assert.ok(Math.abs(W.sAt(z) - s) < 0.01, 'distance along the rails converts both ways');
    if (z < W.zEnd - 10) {
      const x = W.railX(z);
      for (const off of [0, 5, 10, 20]) assert.ok(Math.abs(W.ground(x + off, z) - W.railY(z)) < 0.05, `flat beside the rails at s=${s}`);
      assert.ok(Math.abs(W.zAt(s + 7) - z) <= 7.0001, 'no jumps in the line');
    }
  }
  const out = new Float32Array(400);
  for (let cx = -4; cx < 4; cx++) for (let cz = -2; cz < 20; cz++) {
    const k = W.trees(cx, cz, out);
    assert.ok(k <= 100);
    for (let i = 0; i < k; i++) assert.ok(Math.abs(out[i * 4] - W.railX(out[i * 4 + 2])) >= 14, 'trees keep clear of the rails');
  }
});
