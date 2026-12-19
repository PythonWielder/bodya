(() => {
'use strict';
const $ = id => document.getElementById(id);
const W = 480, L = 38, RT = W - 38, TOP = 54, HALF = 52, R = 17, WIN = 7;   // river edges, top bar, half a paddle, goose size, points to win
const FASTER = 1.045;                       // the goose speeds up by this much on every paddle
let H = 760;
const cv = $('game'), g = cv.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const { clamp, rnd, pick, FONT, LOOK, noise, ell, box, goose, duck, label, tone, sfx, unlock, keepAwake } =
  KIT(cv, W, { playing: () => S?.mode === 'play' });
const stage = document.querySelector('.stage');

// The table is the spot where the rivers meet: the St. Joseph comes in from the north, the St. Marys from the south.
const NAMES = ['St. Marys', 'St. Joe'];
const OPE = ['Ope!', 'Welp.', 'Ope, just gonna sneak past ya!', 'You bet.', 'Watch out for geese!'];
let S, best = 0;
try { best = +localStorage.getItem('bodya.honk-pong') || 0; } catch {}

/* ---------- game state: side 0 is the bottom, side 1 the top ---------- */
function reset(duo, mode) {
  S = { mode, duo, t: 0, pts: [0, 0], x: [W / 2, W / 2], v: [0, 0], whack: [0, 0], rally: 0, long: 0, err: 0, shake: 0, bits: [], says: [], ball: null };
  serve(pick([0, 1]), 1.5);
}
const lineY = side => side ? TOP + Math.max(66, (H - TOP) * .12) : H - Math.max(84, (H - TOP) * .13);
const middle = () => (lineY(0) + lineY(1)) / 2;
function serve(to, wait) {
  const a = rnd(.25, .55) * pick([-1, 1]), v = 300 * Math.max(.75, (lineY(0) - lineY(1)) / 560);
  S.ball = { x: W / 2, y: middle(), speed: v, vx: Math.sin(a) * v, vy: Math.cos(a) * v * (to ? -1 : 1), wait, t: 0 };
  S.rally = 0; misjudge();
}
// The Goosefather reads the bounce well at first, and worse as the goose gets quicker.
function misjudge() { S.err = rnd(-1, 1) * (28 + S.rally * 3.8); }
function say(text, x, y, big) { S.says.push({ text, x, y, t: big ? 1.6 : 1.1, big }); }
function splash(x, y, n, color = '#fff') { for (let i = 0; i < n; i++) S.bits.push({ x, y, vx: rnd(-90, 90), vy: rnd(-90, 90), t: rnd(.25, .6), color }); }
function point(side) {
  S.pts[side]++; S.shake = calm ? 0 : .25; sfx.hit(); splash(S.ball.x, clamp(S.ball.y, TOP + 10, H - 10), 22);
  if (navigator.vibrate) navigator.vibrate(60);
  if (S.pts[side] >= WIN) { finish(side); return; }
  say(`Point, ${NAMES[side]}!`, W / 2, 0, true); say(pick(OPE), S.ball.x, side ? H - 60 : TOP + 60);
  serve(1 - side, 1.3);
}
function finish(side) {
  S.mode = 'over'; keepAwake(false); const run = S, record = S.long > best;
  if (record) { best = S.long; try { localStorage.setItem('bodya.honk-pong', best); } catch {} }
  $('overTitle').textContent = S.duo ? `${NAMES[side]} wins!` : side ? 'Out-honked by the Goosefather' : 'You beat the Goosefather!';
  $('overText').textContent = S.duo ? 'Loser buys the coney dogs.' : side ? 'He’s insufferable when he wins. Best go again.' : 'He says the sun was in his eyes.';
  $('overScore').textContent = `${S.pts[0]} – ${S.pts[1]}`;
  const sm = document.createElement('small');
  sm.textContent = record ? `Longest rally ever: ${S.long}!` : `Longest rally: ${S.long}. Your record is ${best}`;
  $('overScore').append(sm); sfx.gate();
  setTimeout(() => { if (S === run) { $('over').hidden = false; $('over').focus(); } }, 700);
}

/* ---------- input: the paddle moves with your finger, wherever you put it down ---------- */
const keys = new Set(), fingers = new Map();
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyP' || e.code === 'Escape') { if (S.mode === 'play') pause(); else if (S.mode === 'pause') resume(); return; }
  if (e.code === 'Enter' && !e.repeat) { if (e.target === $('paused')) resume(); else if (e.target === $('over')) launch(); return; }
  if (S.mode === 'play' && /^(Arrow.*|Key[AD]|Space)$/.test(e.code)) { e.preventDefault(); keys.add(e.code); }
});
addEventListener('keyup', e => keys.delete(e.code));
stage.addEventListener('pointerdown', e => {
  if (S.mode !== 'play' || e.button > 0 || e.target.closest('button,a')) return;
  const q = cv.getBoundingClientRect(), side = S.duo && e.clientY < q.top + q.height / 2 ? 1 : 0;
  if ([...fingers.values()].some(f => f.side === side)) return;
  fingers.set(e.pointerId, { side, x: e.clientX });
});
addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId); if (!f || S.mode !== 'play') return;
  slide(f.side, (e.clientX - f.x) * W / cv.clientWidth * 1.35); f.x = e.clientX;
});
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => fingers.delete(e.pointerId));
function slide(side, dx) { S.x[side] = clamp(S.x[side] + dx, L + HALF - 14, RT - HALF + 14); }
function still() { keys.clear(); fingers.clear(); }
function pause() { S.mode = 'pause'; still(); keepAwake(false); $('paused').hidden = false; $('paused').focus(); }
function resume() { $('paused').hidden = true; S.mode = 'play'; S.ball.wait = Math.max(S.ball.wait, .8); unlock(); keepAwake(true); document.activeElement.blur(); }
$('pauseBtn').onclick = () => { if (S.mode === 'play') pause(); };
addEventListener('blur', () => { if (S.mode === 'play') pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && S.mode === 'play') pause(); });
function launch() {
  unlock();
  for (const id of ['start', 'over', 'paused']) $(id).hidden = true;
  still(); document.activeElement.blur(); document.body.classList.add('playing'); scrollTo(0, 0);
  fit(); reset(document.querySelector('[name=players]:checked').value === 'two', 'play'); keepAwake(true);
  say(`First to ${WIN}`, W / 2, 0, true);
}
$('go').onclick = $('again').onclick = launch;
$('resume').onclick = resume;
$('swap').onclick = () => { $('over').hidden = true; $('start').hidden = false; document.body.classList.remove('playing'); reset(false, 'menu'); document.querySelector('[name=players]:checked').focus(); };

/* ---------- simulation ---------- */
function landing(b, y) {                    // where the goose will cross a line, banks included
  const lo = L + R, span = RT - R - lo; let x = (b.x + b.vx * (y - b.y) / b.vy - lo) % (2 * span); if (x < 0) x += 2 * span;
  return lo + (x > span ? 2 * span - x : x);
}
function brain(side, dt) {
  const b = S.ball, coming = side ? b.vy < 0 : b.vy > 0;
  const aim = coming && b.wait <= 0 ? landing(b, lineY(side)) + S.err : W / 2, max = coming ? 255 + S.rally * 7 : 130;
  slide(side, clamp(aim - S.x[side], -max * dt, max * dt));
}
function step(dt) {
  const b = S.ball, was = S.x.slice();
  S.t += dt; b.t += dt; S.shake -= dt; S.whack = S.whack.map(v => v - dt);
  const left = keys.has('ArrowLeft'), right = keys.has('ArrowRight'), a = keys.has('KeyA'), d = keys.has('KeyD');
  slide(0, 480 * dt * (S.duo ? right - left : (right || d) - (left || a)));
  if (S.mode === 'menu') brain(0, dt);
  if (S.duo) slide(1, 480 * dt * (d - a)); else brain(1, dt);
  S.v = S.x.map((x, i) => S.v[i] * .8 + (x - was[i]) / dt * .2);
  if ((b.wait -= dt) > 0) return;

  const y0 = b.y; b.x += b.vx * dt; b.y += b.vy * dt;
  if (b.x < L + R && b.vx < 0 || b.x > RT - R && b.vx > 0) {
    b.vx *= -1; b.x = clamp(b.x, L + R, RT - R); splash(b.x < W / 2 ? L : RT, b.y, 5, '#8a6a3c');
    if (S.mode === 'play') tone('sawtooth', 300 * pitch(), 240 * pitch(), .07, .05);
  }
  const side = b.vy > 0 ? 0 : 1, dir = side ? -1 : 1, edge = lineY(side) - dir * (R + 3);
  if ((b.y - edge) * dir >= 0 && (y0 - edge) * dir <= 0 && Math.abs(b.x - S.x[side]) < HALF + R * .7) {
    // Where it lands on the paddle sets the angle, as in every paddle game since 1972.
    const angle = clamp((b.x - S.x[side]) / (HALF + R * .7), -1, 1) * .95 + clamp(S.v[side] / 4000, -.1, .1);
    b.speed = Math.min(1050, b.speed * FASTER); b.vx = Math.sin(angle) * b.speed; b.vy = -dir * Math.cos(angle) * b.speed; b.y = edge;
    S.rally++; S.long = Math.max(S.long, S.rally); S.whack[side] = .16; misjudge();
    if (S.mode === 'play') { sfx.honk(pitch()); say('HONK!', b.x, b.y - dir * 34); if (S.rally % 10 === 0) say(`${S.rally} honks in a row!`, W / 2, 0, true); }
    splash(b.x, lineY(side), 6);
  } else if (b.y < TOP - 10 || b.y > H + 26) { if (S.mode === 'play') point(1 - side); else serve(1 - side, .6); }
}
const pitch = () => 1 + Math.min(.9, S.rally * .025);   // higher honks as things speed up
function ambient(dt) {
  for (const p of S.bits) { p.x += p.vx * dt; p.y += p.vy * dt; p.t -= dt; }
  let big = false;
  for (const p of S.says) { if (p.big) { if (big) continue; big = true; } p.t -= dt; }
  S.bits = S.bits.filter(p => p.t > 0); S.says = S.says.filter(p => p.t > 0);
}

/* ---------- drawing ---------- */
function river() {
  g.fillStyle = LOOK.land; g.fillRect(0, 0, W, H);
  g.fillStyle = '#d9c48a'; g.fillRect(L - 8, 0, RT - L + 16, H); g.fillStyle = '#3d9ac7'; g.fillRect(L, 0, RT - L, H); g.fillStyle = '#2f86b5'; g.fillRect(L + 16, 0, RT - L - 32, H);
  for (let i = 0; i < 30; i++) {
    const h = noise(i + 3, 311.7), r = 9 + h * 9, x = i % 2 ? W - 6 - noise(i, 27.1) * 12 : 6 + noise(i, 27.1) * 12, y = TOP + 8 + i * (H - TOP) / 29;
    ell(x + 2, y + 3, r, r, 'rgba(40,80,40,.22)'); ell(x, y, r, r, LOOK.trees[h > .5 ? 0 : 1]); ell(x - r * .25, y - r * .3, r * .5, r * .45, 'rgba(255,255,255,.18)');
  }
  g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath();
  for (let i = 0; i < 26; i++) { const x = L + 22 + noise(i, 91.7) * (RT - L - 44), y = (noise(i, 47.3) * H + (calm ? 0 : S.t * 30)) % H; g.moveTo(x, y); g.lineTo(x, y + 10 + noise(i, 12.1) * 12); }
  g.stroke();
  // The centre line is a mother duck and everyone she's responsible for.
  const n = 11, gap = (RT - L) / n; g.save(); g.beginPath(); g.rect(L, 0, RT - L, H); g.clip();
  for (let i = 0; i <= n; i++) { const x = L - gap / 2 + (i * gap + (calm ? 0 : S.t * 14)) % ((n + 1) * gap); duck(x, middle(), i === 5 ? .95 : .62, 1, i !== 5, S.t + i); }
  g.restore();
}
function scores() {
  if (S.mode === 'menu') return;
  g.font = `700 92px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(255,255,255,.3)';
  for (const side of [0, 1]) {
    g.save(); g.translate(W / 2, middle() + (side ? -1 : 1) * (H * .13)); if (side && S.duo) g.rotate(Math.PI);   // faces the far player
    g.fillText(S.pts[side], 0, 4); g.restore();
  }
}
function paddle(side) {
  const x = S.x[side], y = lineY(side) + (S.whack[side] > 0 ? (side ? -1 : 1) * S.whack[side] * 45 : 0), c = side ? '#f2c230' : '#ff6a52';
  ell(x + 4, y + 7, HALF, 7, 'rgba(10,40,60,.25)');
  box(x - HALF + 12, y - 3.5, HALF * 2 - 24, 7, '#3a2a1a', 3);
  for (const s of [-1, 1]) { ell(x + s * (HALF - 13), y, 19, 9.5, '#1d2a24'); ell(x + s * (HALF - 13), y, 16.5, 7.5, c); box(x + s * (HALF - 13) - 10, y - 1, 20, 2, 'rgba(255,255,255,.55)', 1); }
}
function ball() {
  const b = S.ball; if (S.mode === 'over') return;
  const turn = Math.atan2(b.vx, -b.vy) + (b.wait > 0 && !calm ? Math.sin(b.t * 9) * .25 : 0);
  ell(b.x + 7, b.y + 10, 14, 12, 'rgba(10,40,60,.25)');
  // The kit's goose looks down the screen; turn it to face where it's going.
  g.save(); g.translate(b.x, b.y); g.rotate(turn + Math.PI); g.scale(.88, .88); goose({ vx: 0, t: b.t * Math.min(2, b.speed / 400), mad: true, fly: true }, 0, -4); g.restore();
}
function hud() {
  g.fillStyle = '#1d2a24'; g.fillRect(0, 0, W, TOP);
  g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = `700 24px ${FONT}`; g.fillText(`Rally ${S.rally}`, 14, 27);
  g.font = `15px ${FONT}`; g.textAlign = 'right'; g.fillText(`Record ${Math.max(best, S.long)}`, W - 66, 27);
}
function fit() {
  const cw = cv.clientWidth, ch = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1), w = Math.round(cw * d), h = Math.round(ch * d);
  if (w && h && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; H = W * ch / cw; stage.style.setProperty('--u', cw / W + 'px'); }
}
function draw() {
  fit(); g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
  g.save(); if (S.shake > 0 && S.mode !== 'pause') g.translate(rnd(-5, 5), rnd(-5, 5));
  river(); scores(); paddle(0); paddle(1); ball();
  for (const p of S.bits) { g.globalAlpha = clamp(p.t * 3, 0, 1); ell(p.x, p.y, 3.5, 3.5, p.color); }
  let big = false;
  for (const p of S.says) {
    g.globalAlpha = clamp(p.t * 3, 0, 1);
    if (!p.big) label(p.text, p.x, p.y - (1.1 - p.t) * 20, 17);
    else if (!big) { big = true; label(p.text, W / 2, middle() - 48, 25); }
  }
  g.globalAlpha = 1; g.restore();
  if (S.mode !== 'menu') hud();
}

/* ---------- menu pictures, side panel and main loop ---------- */
for (const c of document.querySelectorAll('[data-players]')) {
  const x = c.getContext('2d'), a = KIT.art(x), two = c.dataset.players === 'two';
  const pad = (y, col) => { a.box(46, y - 3, 68, 6, '#3a2a1a', 3); a.ell(50, y, 17, 8, col); a.ell(110, y, 17, 8, col); };
  pad(106, '#ff6a52'); if (two) pad(14, '#f2c230');
  x.translate(80, two ? 58 : 48); if (!two) x.scale(1.25, 1.25); a.goose({ vx: 0, t: .05, fly: true, mad: true }, 0, 0);
  if (!two) { a.box(-11, 13, 22, 6, '#17191a', 2); a.box(-7, 2, 14, 12, '#17191a', 3); a.box(-7, 10, 14, 3, '#cf3421', 0); }   // it's him
}
function panel() {
  const v = S.mode === 'menu' ? 0 : S.ball.speed / 300;
  $('pScore').textContent = `${S.pts[0]} – ${S.pts[1]}`; $('pSpeed').textContent = v ? `${v.toFixed(1)} × the serve` : 'Resting'; $('pBest').textContent = Math.max(best, S.long);
}
reset(false, 'menu');
let last = 0, tick = 0;
function frame(now) {
  let dt = clamp((now - last) / 1000, 0, .1); last = now;
  if (S.mode !== 'pause') {
    ambient(dt);
    if (S.mode !== 'menu' || !calm) for (; dt > 0 && S.mode !== 'over'; dt -= 1 / 120) step(Math.min(dt, 1 / 120));
  }
  draw(); if (++tick % 12 === 0) panel();
  requestAnimationFrame(frame);
}
window.PONG = { get state() { return S; }, get H() { return H; }, step, draw, slide, landing, lineY, misjudge, FASTER };   // handy in the console
requestAnimationFrame(frame);
})();
