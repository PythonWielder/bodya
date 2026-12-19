'use strict';
// Everything the Honk games share: the birds, boats and other art, the sounds and the finger joystick.
// Needs a .stage around the canvas and any number of .mute buttons. For the joystick, add a #stick and pass grab().
{
window.KIT = (cv, W, { playing, grab }) => {
const { clamp } = KIT;

/* ---------- sound ---------- */
let ac, muted = false;
try { muted = localStorage.getItem('bodya.muted') === '1'; } catch {}
function tone(type, f0, f1, dur, vol = .12, when = 0) {
  if (muted || !ac) return;
  const t = ac.currentTime + when, o = ac.createOscillator(), a = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(a).connect(ac.destination); o.start(t); o.stop(t + dur);
}
const tune = (type, notes, vol) => notes.forEach((f, i) => tone(type, f, f, .12, vol, i * .09));
const sfx = {
  honk(p = 1) { tone('sawtooth', 330 * p, 250 * p, .13, .09); tone('sawtooth', 440 * p, 300 * p, .2, .09, .13); },
  quack() { tone('square', 520, 260, .1, .05); tone('square', 480, 240, .1, .05, .12); },
  throw() { tone('sine', 620, 300, .08, .05); },
  splat() { tone('triangle', 260, 70, .12, .12); },
  hit() { tone('square', 150, 45, .3, .14); },
  yum() { tune('triangle', [520, 660, 880], .12); },
  gate() { tune('square', [440, 550, 660, 880], .06); },
};
const unlock = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch {} };
const showMute = () => { for (const b of document.querySelectorAll('.mute')) b.textContent = muted ? 'Sound off' : 'Sound on'; };
for (const b of document.querySelectorAll('.mute')) b.onclick = () => {
  muted = !muted; try { localStorage.setItem('bodya.muted', muted ? '1' : '0'); } catch {}
  showMute(); if (playing()) b.blur();
};
showMute();

/* ---------- touch and screen ---------- */
// Touch: put a finger down anywhere and a joystick appears under it. Left and right steer,
// forward speeds up, back slows down. Let go and the boat drifts on with the current.
const stage = document.querySelector('.stage'), drag = { on: false, x: 0, y: 0 }, stick = document.getElementById('stick'), knob = stick?.firstElementChild, REACH = 52;
function moveStick(x, y) {
  let dx = x - drag.ox, dy = y - drag.oy; const d = Math.hypot(dx, dy);
  if (d > REACH) { drag.ox += dx * (1 - REACH / d); drag.oy += dy * (1 - REACH / d); dx *= REACH / d; dy *= REACH / d; }   // base trails the finger
  const live = v => Math.sign(v) * clamp((Math.abs(v) / REACH - .1) / .75, 0, 1);
  drag.x = live(dx); drag.y = -live(dy);
  stick.style.transform = `translate(${drag.ox}px,${drag.oy}px)`; knob.style.transform = `translate(${dx}px,${dy}px)`;
}
stage.addEventListener('pointerdown', e => {
  if (!grab || !playing() || drag.on || e.button > 0 || e.target.closest('button,a')) return;
  Object.assign(drag, { on: true, id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
  grab(); stick.hidden = false; moveStick(e.clientX, e.clientY);
});
addEventListener('pointermove', e => { if (drag.on && e.pointerId === drag.id) moveStick(e.clientX, e.clientY); });
function letGo() { drag.on = false; if (stick) stick.hidden = true; }
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { if (e.pointerId === drag.id) letGo(); });
stage.addEventListener('touchmove', e => { if (playing()) e.preventDefault(); }, { passive: false });   // no page scroll or bounce on iOS
stage.addEventListener('contextmenu', e => { if (playing()) e.preventDefault(); });
let awake;
function keepAwake(on) {                    // stop the phone dimming mid-river
  if (on) navigator.wakeLock?.request('screen').then(l => { if (playing()) awake = l; else l.release(); }).catch(() => {});
  else { awake?.release().catch(() => {}); awake = null; }
}

return { ...KIT, ...KIT.art(cv.getContext('2d'), W), tone, sfx, unlock, drag, letGo, keepAwake };
};

KIT.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
KIT.rnd = (a, b) => a + Math.random() * (b - a);
KIT.pick = a => a[Math.floor(Math.random() * a.length)];
KIT.FONT = '"Trebuchet MS","Segoe UI",sans-serif';
// The river looks the way it does outside today.
const month = +(new URLSearchParams(location.search).get('month') || new Date().getMonth() + 1);
KIT.LOOK = month === 12 || month < 3 ? { land: '#e9f0ea', trees: ['#4f7f62', '#a9b8ab'], snow: true }
  : month > 8 ? { land: '#d3d08e', trees: ['#d9772b', '#c9a227'] }
  : month < 6 ? { land: '#c6e2a0', trees: ['#7db85c', '#e9a9c4'] } : { land: '#bfdc97', trees: ['#6fa653', '#83b862'] };
KIT.noise = (i, k) => Math.abs(Math.sin(i * k) * 43758.5) % 1;

/* ---------- drawing, on any canvas ---------- */
KIT.art = (g, W) => {
const { clamp, FONT } = KIT;
function ell(x, y, a, b, c, rot = 0) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, rot, 0, 7); g.fill(); }
function box(x, y, w, h, c, r = 3) { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }
function goose(e, x, y) {
  const f = e.gone, flap = Math.sin(e.t * 22);
  g.save(); g.translate(x, y); g.rotate(f ? (e.vx > 0 ? .7 : -.7) : Math.PI + clamp(e.vx / 160, -.6, .6)); g.scale(1.25, 1.25);
  if (!f && !e.fly) { g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 4, 21, .3, 2.8); g.stroke(); }
  if (f || e.mad) { const wing = e.swan ? '#a9bcc2' : '#6d5a45', s = f ? 24 + flap * 7 : 15 + flap * 4; ell(-s * .7, 2, s * .75, 8, wing, .35); ell(s * .7, 2, s * .75, 8, wing, -.35); }
  if (e.swan) { ell(0, 4, 13, 18, '#a9bcc2'); ell(0, -23, 7, 8.5, '#a9bcc2'); }
  ell(0, 4, 11, 16, e.swan ? '#f7f9f6' : '#8c7355'); ell(0, 13, 7, 7, '#f6f3ea'); ell(0, -4, 8, 8, e.swan ? '#fff' : '#cdb995');
  g.strokeStyle = e.swan ? '#fff' : '#17191a'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, -8); g.lineTo(0, -21); g.stroke();
  ell(0, -23, 5.5, 6.5, g.strokeStyle); ell(-4, -21, 2, 3.4, e.swan ? '#17191a' : '#fff'); ell(4, -21, 2, 3.4, e.swan ? '#17191a' : '#fff');
  g.fillStyle = e.swan ? '#f08a1d' : '#17191a'; g.beginPath(); g.moveTo(-3, -28); g.lineTo(0, -35); g.lineTo(3, -28); g.fill();
  g.restore();
}
function duck(x, y, s, dir, baby, t) {
  g.save(); g.translate(x, y + Math.sin(t * 5) * 1.5); g.scale(s * dir, s);
  ell(0, 2, 12, 7, baby ? '#f5cf3f' : '#8f7a5c'); ell(9, -5, 6, 6, baby ? '#f8dc62' : '#1f7a4d');
  if (!baby) box(4, -1, 8, 2, '#fff', 1);
  box(13, -6, 7, 3.5, '#f08a1d', 1.5); ell(11, -6.5, 1.2, 1.2, '#111'); g.restore();
}
const draws = {
  goose,
  ducks(e, x, y) {
    const d = e.gone ? Math.sign(e.vx) : e.dir;
    duck(x, y, 1.1, d, false, e.t);
    for (let i = 1; i < 5; i++) duck(x - d * (12 + i * 13), y + 4 + (e.gone ? i * 9 : 0), .6, d, true, e.t + i);
  },
  log(e, x, y) {
    box(x - 32, y - 9, 64, 18, '#7a5230', 9); box(x - 26, y - 4, 44, 2.5, '#5f3e22', 1);
    ell(x + 26, y, 5.5, 8, '#d8b27c'); ell(x + 26, y, 2.5, 4, '#a97b45');
  },
  barrel(e, x, y) {
    g.save(); g.translate(x, y); g.rotate(Math.sin(e.t * 1.6) * .2);
    box(-12, -16, 24, 32, '#f47a1f', 5); box(-12, -9, 24, 6, '#fff', 0); box(-12, 4, 24, 6, '#fff', 0); box(-7, -20, 14, 5, '#333', 2); g.restore();
  },
  carp(e, x, y) {
    if (e.air) {
      const a = (e.jump - .9) / 1.2;
      ell(x, y, 13, 5, 'rgba(10,40,60,.3)');
      g.save(); g.translate(x, y - Math.sin(a * Math.PI) * 30); g.scale(e.dir, 1); g.rotate(-.8 + a * 1.6);
      g.fillStyle = '#a5752a'; g.beginPath(); g.moveTo(-14, 0); g.lineTo(-29, -10); g.lineTo(-25, 0); g.lineTo(-29, 10); g.fill();
      ell(0, 0, 19, 9, '#c7963b'); ell(2, 3, 13, 4.5, '#efd58f'); ell(12, -2, 2.8, 2.8, '#fff'); ell(12.8, -2, 1.4, 1.4, '#111'); g.restore();
    } else if (e.jump < .9) {
      ell(x, y, 16, 7, 'rgba(10,40,60,.35)');
      if (e.jump >= 0) { g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2; g.beginPath(); g.ellipse(x, y, 10 + e.jump * 20, 5 + e.jump * 10, 0, 0, 7); g.stroke(); }
    }
  },
  tuber(e, x, y) {
    ell(x, y, 21, 21, '#e8467c'); ell(x, y, 11, 11, '#2f86b5'); box(x - 6, y + 9, 5, 15, '#c98d62', 3); box(x + 1, y + 9, 5, 15, '#c98d62', 3);
    box(x - 7, y - 10, 14, 22, '#f2c230', 6); ell(x, y - 13, 7, 7, '#c98d62'); box(x - 7, y - 16, 14, 4, '#222', 2);
  },
  coney(e, x, y) {
    ell(x, y, 23 + Math.sin(e.t * 5) * 2, 20, 'rgba(255,240,150,.55)');
    g.save(); g.translate(x, y); g.rotate(-.35); box(-17, -8, 34, 16, '#e0a458', 8); box(-19, -4, 38, 8, '#b8402a', 4); box(-13, -3, 26, 5, '#6e2f1c', 2);
    for (let i = -2; i < 3; i++) box(i * 5 - 1, -2 + i % 2, 3, 2, '#fff', 1); g.restore();
  },
  boss(e, x, y) {
    g.save(); g.translate(x, y); g.scale(2.1, 2.1); goose({ ...e, mad: true, vx: Math.cos(e.t * 1.1) * 40 }, 0, 0);
    g.restore();
    box(x - 17, y + 6, 34, 7, '#17191a', 2); box(x - 11, y - 11, 22, 18, '#17191a', 3); box(x - 11, y + 1, 22, 4, '#cf3421', 0);   // the hat
    if (e.flash > 0) ell(x, y, 46, 46, 'rgba(255,255,255,.45)');
  },
  power(e, x, y) {
    ell(x, y, 25 + Math.sin(e.t * 5) * 2, 25 + Math.sin(e.t * 5) * 2, 'rgba(255,255,255,.4)'); ell(x, y, 20, 20, '#fff'); ell(x, y, 17, 17, '#1f7a4d');
    if (e.kind === 'triple') for (const [a, c] of [[-8, '#e8467c'], [0, '#f2c230'], [8, '#fff']]) ell(x + a, y - (a ? 0 : 3), 4.5, 6.5, c);
    else if (e.kind === 'bread') { box(x - 11, y - 5, 22, 13, '#c98a45', 4); box(x - 12, y - 9, 24, 9, '#e0a458', 5); for (const a of [-6, 0, 6]) box(x + a - 1, y - 7, 2, 5, '#a8652c', 1); }
    else if (e.kind === 'barrels') { g.save(); g.translate(x, y + 1); g.scale(.62, .62); draws.barrel({ t: 0 }, 0, 0); g.restore(); }
    else { box(x - 10, y - 10, 8, 20, '#f47a1f', 3); box(x + 2, y - 10, 8, 20, '#f47a1f', 3); box(x - 10, y - 1, 20, 4, '#fff', 0); }
  },
  dam(e, x, y) {
    for (let k = 0; k < e.hp; k++) { g.save(); g.translate(x, y - 10 + k * 10); g.rotate(Math.sin(e.x + k * 2) * .14); box(-e.wide - 2, -5, e.wide * 2 + 4, 10, ['#6f4a2a', '#835a34', '#5d3d22'][k], 5); g.restore(); }
  },
};
function boat(c, kind, x, y, lean, t, scale = 1) {
  const k = kind === 'kayak', L = k ? 34 : 40, B = k ? 10 : 15;
  c.save(); c.translate(x, y); c.scale(scale, scale); c.rotate(lean * .32);
  const hull = (l, b, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, -l); c.bezierCurveTo(b * 1.35, -l * .35, b * 1.35, l * .35, 0, l); c.bezierCurveTo(-b * 1.35, l * .35, -b * 1.35, -l * .35, 0, -l); c.fill(); };
  const oval = (cx, cy, rx, ry, col) => { c.fillStyle = col; c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, 7); c.fill(); };
  const paddle = (py, flip, ends) => {
    c.save(); c.translate(0, py); c.scale(flip, 1); c.rotate(Math.sin(t * 7 + py) * .5);
    c.strokeStyle = '#3a2a1a'; c.lineWidth = 3; c.beginPath(); c.moveTo(ends[0] < 0 ? -27 : -6, 0); c.lineTo(27, 0); c.stroke();
    for (const s of ends) oval(s * 28, 0, 8, 4.5, '#f2c230'); c.restore();
  };
  const person = (py, vest, hat) => { oval(0, py + 2, 10, 8, vest); oval(0, py, 6, 6, hat); };
  hull(L + 2, B + 2, 'rgba(255,255,255,.55)'); hull(L, B, k ? '#d93a26' : '#a5652f');
  if (k) { oval(0, 4, 7, 11, '#3b1712'); paddle(1, 1, [-1, 1]); person(5, '#f2c230', '#1d2a24'); }
  else {
    hull(L * .87, B * .75, '#e3bb84'); c.fillStyle = '#8a5326'; c.fillRect(-9, -15, 18, 4); c.fillRect(-9, 13, 18, 4);
    paddle(-13, 1, [1]); paddle(16, -1, [1]); person(-11, '#d93a26', '#f7fbef'); person(17, '#2c6e49', '#d93a26');
  }
  c.restore();
}
function label(t, x, y, size) {
  g.font = `700 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const hw = g.measureText(t).width / 2 + 8; x = clamp(x, hw, W - hw);
  g.lineJoin = 'round'; g.lineWidth = size * .28; g.strokeStyle = '#1d2a24'; g.strokeText(t, x, y); g.fillStyle = '#fff'; g.fillText(t, x, y);
}
return { ell, box, goose, duck, draws, boat, label };
};
}
