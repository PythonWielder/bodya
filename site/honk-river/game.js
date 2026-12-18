(() => {
'use strict';
const R = window.RIVER, $ = id => document.getElementById(id);
const W = 480, PX = 56, N = R.x.length, GOAL = (N - 1) * PX;
let H = 760, REST = 610, BOAT_Y = 610;      // screen height, the boat's resting spot, and where it is right now
const cv = $('game'), g = cv.getContext('2d');
const coarse = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const FONT = '"Trebuchet MS","Segoe UI",sans-serif';

const BOATS = {
  kayak: { hull: 3, r: 11, len: 27, side: 340, grip: 11, cool: .23, shots: [0], drain: 2.1 },
  canoe: { hull: 5, r: 15, len: 34, side: 245, grip: 7, cool: .36, shots: [-11, 11], drain: 2.4 },
};
let S, best = {};

/* ---------- river geometry: world y grows downstream, which is up the screen ---------- */
const at = (arr, wy) => {
  const f = clamp(wy / PX, 0, N - 1), i = Math.min(N - 2, Math.floor(f)), t = f - i;
  return arr[i] + (arr[i + 1] - arr[i]) * t * t * (3 - 2 * t);
};
const soften = a => a.map((_, i) => { const w = a.slice(Math.max(0, i - 2), i + 3); return w.reduce((p, q) => p + q) / w.length; });
const riseL = soften(R.left.map((v, i) => Math.max(0, v - R.elev[i])));
const riseR = soften(R.right.map((v, i) => Math.max(0, v - R.elev[i])));
const JOIN = R.confluence * PX;
const flow = { marys: 800, maumee: 1800, live: false, widen: 0 };
const half = wy => {                       // half the river's width; wider once the St. Joseph joins
  const t = clamp((wy - JOIN + 200) / 500, 0, 1);
  return 96 + 32 * t * t * (3 - 2 * t) + Math.sin(wy / 310) * 7 + flow.widen;
};
const mid = wy => W / 2 + at(R.x, wy) * 84;

/* ---------- live river flow ---------- */
const speedFor = q => clamp(.8 + .25 * Math.log10(Math.max(q, 1) / 100), .7, 1.4);
async function gauge(site) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
  try {
    const r = await fetch('https://api.waterdata.usgs.gov/ogcapi/v0/collections/latest-continuous/items?f=json&parameter_code=00060&monitoring_location_id=USGS-' + site, { signal: c.signal });
    if (!r.ok) throw Error(r.status);
    const p = (await r.json()).features[0].properties, v = Number(p.value);
    // Missing readings come back null or as large negative numbers; a day-old reading is not "now".
    if (p.value === null || !(v >= 0) || Date.now() - Date.parse(p.time) > 864e5) throw Error('no current reading');
    return { v, time: new Date(p.time) };
  } finally { clearTimeout(t); }
}
const cfs = v => Math.round(v).toLocaleString('en-US') + ' cu ft/s';
Promise.all([gauge('04182000'), gauge('04182900')]).then(([a, b]) => {
  flow.marys = a.v; flow.maumee = b.v; flow.live = true;
  const k = speedFor(a.v), mood = k < .95 ? 'Low and lazy today.' : k < 1.15 ? 'A good steady push today.' : 'High and fast today. Good luck.';
  $('flow').textContent = `${mood} The real St. Marys is running ${cfs(a.v)} (USGS, ${a.time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}), and that sets your current.`;
  if (S.mode === 'menu') flow.widen = clamp((k - 1) * 30, -8, 10);
}).catch(() => {
  $('flow').textContent = 'Can’t reach the USGS gauges right now, so you get a made-up, medium sort of river.';
}).finally(() => panel());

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
  honk() { tone('sawtooth', 330, 250, .13, .09); tone('sawtooth', 440, 300, .2, .09, .13); },
  quack() { tone('square', 520, 260, .1, .05); tone('square', 480, 240, .1, .05, .12); },
  throw() { tone('sine', 620, 300, .08, .05); },
  splat() { tone('triangle', 260, 70, .12, .12); },
  hit() { tone('square', 150, 45, .3, .14); },
  yum() { tune('triangle', [520, 660, 880], .12); },
  gate() { tune('square', [440, 550, 660, 880], .06); },
};
const showMute = () => { for (const b of document.querySelectorAll('.mute')) b.textContent = muted ? 'Sound off' : 'Sound on'; };
for (const b of document.querySelectorAll('.mute')) b.onclick = () => {
  muted = !muted; try { localStorage.setItem('bodya.muted', muted ? '1' : '0'); } catch {}
  showMute(); if (S.mode === 'play') b.blur();
};
showMute();

/* ---------- game state ---------- */
const DAMS = [{ i: 100, name: 'Beaver dam' }, { i: 200, name: 'Bigger beaver dam' },
  ...R.gauges.filter(q => ['04182769', '04182830', '04182950'].includes(q.id)).map(q => ({ i: q.at, name: q.name })),
  { i: 485, name: 'Last dam' }];
const BRIDGES = DAMS.slice(2, 5), BOSS_AT = 503 * PX, BOSS_HP = 36;
const POINTS = { goose: 100, ducks: 60, log: 120, barrel: 75, dam: 50, boss: 1500 };
const OUCH = { goose: 'Goosed!', ducks: 'You bumped a duck!', log: 'Log!', barrel: 'Indiana construction season!', carp: 'Carp to the face!', tuber: 'Sorry, tuber!', dam: 'Dam!' };
try { best = JSON.parse(localStorage.getItem('bodya.honk-river')) || {}; } catch {}

function reset(boat, mode) {
  S = { mode, boat, b: BOATS[boat], y: 0, x: mid(0), vx: 0, v: 0, hull: BOATS[boat].hull, snack: 100, score: 0, cool: 0, safe: 0,
    t: 0, next: 620, snackAt: 1500, dam: 0, passed: 0, ents: [], shots: [], bits: [], says: [], shake: 0, joined: false, lean: 0, lift: 0,
    powerAt: 1150, triple: 0, vest: false, boss: null, bossDone: false, auto: false };
}
function say(text, x, y, big) { S.says.push({ text, x, y, t: big ? 2.4 : 1.1, big }); }
function splash(x, y, n, color = '#fff') { for (let i = 0; i < n; i++) S.bits.push({ x, y, vx: rnd(-90, 90), vy: rnd(-90, 90), t: rnd(.25, .6), color }); }

function spawn(wy) {
  const c = mid(wy), w = half(wy), k = S.y / GOAL, roll = Math.random(), d = pick([-1, 1]), off = rnd(-.75, .75) * w;
  const add = e => S.ents.push({ x: c + off, y: wy, vx: 0, vy: 0, hp: 1, t: rnd(0, 6), ...e });
  if (roll < .36 + k * .1) {
    add({ type: 'goose', r: 18, hp: 2, vx: rnd(-25, 25) });
    if (Math.random() < k * .8) add({ type: 'goose', r: 18, hp: 2, x: c - off, y: wy + 60, vx: rnd(-25, 25) });
  } else if (roll < .52) add({ type: 'ducks', r: 11, x: c - d * w * .8, vx: d * rnd(28, 48), dir: d });
  else if (roll < .67) add({ type: 'log', r: 13, wide: 30, hp: 3, vy: -18 });
  else if (roll < .80) add({ type: 'barrel', r: 13, vy: -12 });
  else if (roll < .91) add({ type: 'carp', r: 12, x: c - d * w * .6, x0: c - d * w * .6, x1: c + d * w * .6, dir: d, jump: -1 });
  else add({ type: 'tuber', r: 19, vy: 14 });
}
function buildDam(i) {
  const y = i * PX, c = mid(y), w = half(y) + 14, n = Math.round(w * 2 / 38), seg = w * 2 / n;
  for (let k = 0; k < n; k++) S.ents.push({ type: 'dam', x: c - w + seg * (k + .5), y, vx: 0, vy: 0, r: 13, wide: seg / 2, hp: 2, t: k });
}
const POWERS = {
  triple: { text: 'Triple throw!', get() { S.triple = 12; } },
  vest: { text: 'Life jacket on!', get() { S.vest = true; } },
  bread: { text: 'Free bread! Geese distracted', get() {
    for (const e of S.ents) if (e.type === 'goose' && !e.gone && e.y - S.y < REST + 40) { S.score += 50; scatter(e); }
    if (S.boss) hitBoss(6);
  } },
};
function startBoss() {
  S.boss = { type: 'boss', x: mid(S.y), y: S.y + REST + 90, gap: REST + 90, vx: 0, vy: 0, r: 44, hp: BOSS_HP, t: 0, send: 2.2 };
  S.ents.push(S.boss); sfx.honk(); say('Uh-oh. The Goosefather.', W / 2, 0, true);
}
function runBoss(e, dt) {                   // holds station ahead of the boat, sways, and sends the family
  e.gap += (Math.min(400, REST - 130) - e.gap) * Math.min(1, dt * 1.2); e.y = S.y + e.gap;
  e.x = mid(e.y) + Math.sin(e.t * 1.1) * (half(e.y) - 50);
  if ((e.send -= dt) < 0) {
    e.send = 1.5 + 1.1 * e.hp / BOSS_HP; sfx.honk(); say('HONK!', e.x, e.y + 40);
    S.ents.push({ type: 'goose', r: 18, hp: 1, mad: true, x: e.x, y: e.y - 40, vx: rnd(-60, 60), vy: -45, t: 0 });
  }
}
function hitBoss(n) {
  const e = S.boss; e.hp -= n; e.flash = .12;
  if (e.hp > 0) return;
  S.boss = null; S.bossDone = true; S.score += POINTS.boss; scatter(e); splash(e.x, e.y, 40); sfx.gate();
  say('The Goosefather retires! +1,500', W / 2, 0, true);
}
// Touch players don't have a throw button, so balloons go to the nearest thing worth soaking.
// Never at (or through) the tubers: they're only here to relax.
function aim() {
  let pickE = null, low = 1e9;
  for (const e of S.ents) {
    const gap = e.y - S.y, dx = e.x - S.x;
    if (e.gone || e.dead || !(e.type in POINTS) || gap < 45 || gap > 430 || Math.abs(dx) > gap * .6 + 16) continue;
    const cost = gap + Math.abs(dx) * (e.type === 'dam' ? 5 : 1.2) + (e.type === 'boss' ? 60 : 0);
    if (cost >= low) continue;
    if (S.ents.some(q => q.type === 'tuber' && q.y > S.y - 10 && q.y < e.y + 20 && Math.abs(S.x + dx * (q.y - S.y) / gap - q.x) < 42)) continue;
    low = cost; pickE = e;
  }
  return pickE;
}
function hurt(msg) {
  if (navigator.vibrate) navigator.vibrate(60);
  if (S.vest) { S.vest = false; S.safe = 1.7; sfx.hit(); splash(S.x, S.y, 12, '#f47a1f'); say('Saved by the life jacket!', S.x, S.y + 50); return; }
  S.hull--; S.safe = 1.7; S.shake = calm ? 0 : .35; S.v *= .4; sfx.hit(); splash(S.x, S.y, 16);
  say(msg, S.x, S.y + 50);
  if (S.hull <= 0) finish(false, msg);
}
function finish(won, why) {
  S.mode = 'over'; letGo(); keepAwake(false);
  if (won) S.score += S.hull * 500 + Math.round(S.snack) * 10;
  const old = best[S.boat] || 0, record = S.score > old, run = S;
  if (record) { best[S.boat] = S.score; try { localStorage.setItem('bodya.honk-river', JSON.stringify(best)); } catch {} }
  const miles = (S.y / PX * R.stepMeters / 1609.34).toFixed(1);
  $('overTitle').textContent = won ? 'You made it to New Haven!' : pick(['Swamped!', 'Glug.', 'The river wins this one.']);
  $('overText').textContent = won ? `That’s ${miles} real river miles. ${S.bossDone ? 'The geese have a new boss: you.' : 'The Goosefather let you go. This time.'}` : `${why} You got ${miles} miles downriver.`;
  $('overScore').textContent = S.score.toLocaleString('en-US');
  const sm = document.createElement('small');
  sm.textContent = record ? `New ${S.boat} best!` : `Your ${S.boat} best is ${old.toLocaleString('en-US')}`;
  $('overScore').append(sm);
  if (won) sfx.gate();
  setTimeout(() => { if (S === run) { $('over').hidden = false; $('over').focus(); } }, 700);
}

/* ---------- input ---------- */
const keys = new Set(), drag = { on: false, x: 0, y: 0 };
const KEY = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'f' };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyP' || e.code === 'Escape') { if (S.mode === 'play') pause(); else if (S.mode === 'pause') resume(); return; }
  // Sheets take focus themselves, so a held Space can't press a button by accident; Enter carries on.
  if (e.code === 'Enter' && !e.repeat) { if (e.target === $('paused')) resume(); else if (e.target === $('over')) launch(); return; }
  if (S.mode === 'play' && KEY[e.code]) { e.preventDefault(); keys.add(KEY[e.code]); if (KEY[e.code] === 'f') S.auto = false; }
});
addEventListener('keyup', e => keys.delete(KEY[e.code]));
// Touch: put a finger down anywhere and a joystick appears under it. Left and right steer,
// forward speeds up, back slows down. Let go and the boat drifts on with the current.
const stage = document.querySelector('.stage'), stick = $('stick'), knob = stick.firstElementChild, REACH = 52;
function moveStick(x, y) {
  let dx = x - drag.ox, dy = y - drag.oy; const d = Math.hypot(dx, dy);
  if (d > REACH) { drag.ox += dx * (1 - REACH / d); drag.oy += dy * (1 - REACH / d); dx *= REACH / d; dy *= REACH / d; }   // base trails the finger
  const live = v => Math.sign(v) * clamp((Math.abs(v) / REACH - .1) / .75, 0, 1);
  drag.x = live(dx); drag.y = -live(dy);
  stick.style.transform = `translate(${drag.ox}px,${drag.oy}px)`; knob.style.transform = `translate(${dx}px,${dy}px)`;
}
stage.addEventListener('pointerdown', e => {
  if (S.mode !== 'play' || drag.on || e.button > 0 || e.target.closest('button,a')) return;
  Object.assign(drag, { on: true, id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
  S.auto = true; stick.hidden = false; moveStick(e.clientX, e.clientY);
});
addEventListener('pointermove', e => { if (drag.on && e.pointerId === drag.id) moveStick(e.clientX, e.clientY); });
function letGo() { drag.on = false; stick.hidden = true; }
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { if (e.pointerId === drag.id) letGo(); });
stage.addEventListener('touchmove', e => { if (S.mode === 'play') e.preventDefault(); }, { passive: false });   // no page scroll or bounce on iOS
stage.addEventListener('contextmenu', e => { if (S.mode === 'play') e.preventDefault(); });
let awake;
function keepAwake(on) {                    // stop the phone dimming mid-river
  if (on) navigator.wakeLock?.request('screen').then(l => { if (S.mode === 'play') awake = l; else l.release(); }).catch(() => {});
  else { awake?.release().catch(() => {}); awake = null; }
}
function pause() { S.mode = 'pause'; keys.clear(); letGo(); keepAwake(false); $('paused').hidden = false; $('paused').focus(); }
function resume() { $('paused').hidden = true; S.mode = 'play'; ac?.resume(); keepAwake(true); document.activeElement.blur(); }
$('pauseBtn').onclick = () => { if (S.mode === 'play') pause(); };
addEventListener('blur', () => { if (S.mode === 'play') pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && S.mode === 'play') pause(); });
function launch() {
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch {}
  for (const id of ['start', 'over', 'paused']) $(id).hidden = true;
  keys.clear(); letGo(); document.activeElement.blur(); document.body.classList.add('playing'); scrollTo(0, 0);
  reset(document.querySelector('[name=boat]:checked').value, 'play');
  S.auto = coarse; keepAwake(true);
  say(coarse ? 'Drag anywhere to paddle' : 'Go!', W / 2, 0, true);
}
$('go').onclick = $('again').onclick = launch;
$('resume').onclick = resume;
$('swap').onclick = () => { $('over').hidden = true; $('start').hidden = false; document.body.classList.remove('playing'); reset(S.boat, 'menu'); document.querySelector('[name=boat]:checked').focus(); };

/* ---------- simulation ---------- */
function step(dt) {
  S.t += dt;
  const b = S.b, push = 150 * speedFor(S.y < JOIN ? flow.marys : flow.maumee);
  let ax = keys.has('r') - keys.has('l'), up = keys.has('u') - keys.has('d'), fire = keys.has('f');
  if (drag.on) { ax = drag.x; up = drag.y; }
  const want = push * (up > 0 ? 1 + .55 * up : 1 + .45 * up) * (1 + .25 * S.y / GOAL);
  S.v += (want - S.v) * Math.min(1, dt * 3);
  S.vx += (ax * b.side - S.vx) * Math.min(1, dt * b.grip);
  S.lean += (S.vx / b.side - S.lean) * Math.min(1, dt * 10);
  S.x += S.vx * dt; S.y += S.v * dt;
  S.lift += ((up > 0 ? 120 : 45) * up - S.lift) * Math.min(1, dt * 3); S.triple -= dt;
  S.safe -= dt; S.cool -= dt; S.shake -= dt;
  S.snack -= b.drain * (1 + .5 * Math.max(0, up)) * dt;

  // Scraping a bank costs energy and speed, not a bump.
  const c = mid(S.y), w = half(S.y) - b.r;
  if (Math.abs(S.x - c) > w) {
    S.x = c + Math.sign(S.x - c) * w; S.vx *= .3; S.v *= 1 - Math.min(1, dt * 3); S.snack -= 7 * dt;
    if (Math.random() < dt * 20) splash(S.x + Math.sign(S.x - c) * b.r, S.y, 1, '#8a6a3c');
  }
  if (S.snack <= 0) { S.snack = 55; hurt('Too hungry to paddle.'); if (S.mode !== 'play') return; }

  if (S.cool <= 0) {
    const target = S.auto && !fire ? aim() : null;
    if (fire || target) {
      S.cool = b.cool; sfx.throw();
      const vx = target ? clamp((target.x - S.x) / (target.y - S.y), -.65, .65) * 420 + target.vx : S.vx * .15;
      for (const o of b.shots) for (const a of S.triple > 0 ? [-95, 0, 95] : [0])
        S.shots.push({ x: S.x + o, y: S.y + b.len, vx: vx + a, t: .95, color: pick(['#e8467c', '#f2c230', '#fff']) });
    }
  }

  // Fill the river just beyond the top of the screen.
  const top = S.y + REST + 180, nearDam = y => DAMS.some(d => Math.abs(d.i * PX - y) < 110);
  while (S.dam < DAMS.length && DAMS[S.dam].i * PX < top) buildDam(DAMS[S.dam++].i);
  while (S.next < top) { if (S.next < BOSS_AT + 250 && !nearDam(S.next)) spawn(S.next); S.next += rnd(150, 235) * (1 - .45 * S.y / GOAL); }
  while (S.snackAt < top) {
    if (!nearDam(S.snackAt)) S.ents.push({ type: 'coney', x: mid(S.snackAt) + rnd(-.7, .7) * half(S.snackAt), y: S.snackAt, vx: 0, vy: 0, r: 15, t: 0 });
    S.snackAt += rnd(1900, 2700);
  }

  while (S.powerAt < top) {
    if (!nearDam(S.powerAt) && S.powerAt < GOAL - 400) S.ents.push({ type: 'power', kind: pick(Object.keys(POWERS)), x: mid(S.powerAt) + rnd(-.6, .6) * half(S.powerAt), y: S.powerAt, vx: 0, vy: 0, r: 19, t: 0 });
    S.powerAt += rnd(2300, 3300);
  }
  if (!S.boss && !S.bossDone && S.y > BOSS_AT) startBoss();

  for (const e of S.ents.slice()) {
    if (e === S.boss) { e.t += dt; e.flash -= dt; runBoss(e, dt); continue; }
    e.t += dt; e.x += e.vx * dt; e.y += e.vy * dt;
    if (e.gone || e.dead) continue;
    const ec = mid(e.y), ew = half(e.y) - e.r, gap = e.y - S.y, out = Math.abs(e.x - ec) > ew, sideOf = Math.sign(e.x - ec);
    if (e.type === 'goose') {
      if (!e.mad && gap < 330 && gap > 60) { e.mad = true; sfx.honk(); say('HONK!', e.x, e.y + 26); }
      if (e.mad && gap > -10) { e.vx = clamp(e.vx + clamp((S.x - e.x) * 2, -95, 95) * dt * 2.2, -95, 95); e.vy = -45; }
      if (out) { e.x = ec + sideOf * ew; e.vx *= -.6; }
    } else if (e.type === 'ducks') {
      if (out && sideOf === e.dir) { e.dir *= -1; e.vx *= -1; }
    } else if (e.type === 'carp') {
      if (e.jump < 0 && gap < 440) e.jump = 0;
      if (e.jump >= 0 && e.jump < 2.1) {
        e.jump += dt;
        const a = clamp((e.jump - .9) / 1.2, 0, 1), air = a > 0 && a < 1;
        e.x = e.x0 + (e.x1 - e.x0) * a;
        if (air !== !!e.air) { splash(e.x, e.y, 8); sfx.splat(); }
        e.air = air;
      }
    } else if (e.type !== 'dam' && out) e.x = ec + sideOf * ew;

    if (Math.abs(e.x - S.x) < (e.wide || e.r) + b.r - 3 && Math.abs(gap) < e.r + b.len - 8) {
      if (e.type === 'coney') { e.dead = true; S.snack = Math.min(100, S.snack + 38); S.score += 50; sfx.yum(); say('Coney dog!', e.x, e.y + 20); }
      else if (e.type === 'power') { e.dead = true; sfx.yum(); say(POWERS[e.kind].text, W / 2, 0, true); POWERS[e.kind].get(); }
      else if (S.safe <= 0 && (e.type !== 'carp' || e.air)) {
        hurt(OUCH[e.type]);
        if (e.type === 'goose' || e.type === 'ducks') scatter(e); else if (e.type !== 'tuber' && e.type !== 'carp') e.dead = true;
        if (e.type === 'tuber') e.met = true;
        if (S.mode !== 'play') return;
      }
    }
    if (e.type === 'tuber' && !e.met && gap < -50) { e.met = true; if (!e.wet) { S.score += 50; say('Howdy! +50', e.x, e.y); } }
  }

  for (const s of S.shots) {
    s.y += (S.v + 420) * dt; s.x += s.vx * dt; s.t -= dt;
    if (Math.abs(s.x - mid(s.y)) > half(s.y)) { s.t = 0; splash(s.x, s.y, 4); continue; }
    for (const e of S.ents) {
      if (e.gone || e.dead || e.type === 'coney' || e.type === 'carp' || e.type === 'power') continue;
      if (Math.abs(s.x - e.x) > (e.wide || e.r) + 5 || Math.abs(s.y - e.y) > e.r + 8) continue;
      s.t = 0; splash(s.x, s.y, 7, '#e9f7ff'); sfx.splat();
      if (e.type === 'tuber') { if (!e.wet) { e.wet = true; S.score = Math.max(0, S.score - 100); say('HEY! −100', e.x, e.y + 20); } break; }
      if (e === S.boss) { S.score += 10; hitBoss(1); break; }
      if (--e.hp <= 0) {
        S.score += POINTS[e.type]; say('+' + POINTS[e.type], e.x, e.y);
        if (e.type === 'goose' || e.type === 'ducks') scatter(e); else { e.dead = true; splash(e.x, e.y, 10, e.type === 'barrel' ? '#f47a1f' : '#8a6a3c'); }
      }
      break;
    }
  }

  while (S.passed < DAMS.length && S.y > DAMS[S.passed].i * PX + 40) { S.score += 300; sfx.gate(); const fix = S.hull < S.b.hull; if (fix) S.hull++; say(DAMS[S.passed++].name + (fix ? ': boat patched!' : ' +300'), W / 2, 0, true); }
  if (!S.joined && S.y > JOIN) { S.joined = true; say('Three rivers! Now it’s the Maumee', W / 2, 0, true); }
  S.ents = S.ents.filter(e => !e.dead && e.y > S.y - 220 && e.x > -80 && e.x < W + 80);
  S.shots = S.shots.filter(s => s.t > 0);
  if (S.y >= GOAL) { S.y = GOAL; finish(true); }
}
// Nobody gets hurt: soaked birds flap off in a huff.
function scatter(e) { e.gone = true; e.vx = (e.x < W / 2 ? -1 : 1) * 190; e.vy = 210; if (e.type === 'goose') sfx.honk(); else sfx.quack(); }
function ambient(dt) {
  for (const p of S.bits) { p.x += p.vx * dt; p.y += p.vy * dt; p.t -= dt; }
  let big = false;                          // big messages queue instead of overlapping
  for (const p of S.says) { if (p.big) { if (big) continue; big = true; } p.t -= dt; }
  S.bits = S.bits.filter(p => p.t > 0); S.says = S.says.filter(p => p.t > 0);
}

/* ---------- drawing ---------- */
const sy = wy => BOAT_Y + (S.y - wy);
function ell(x, y, a, b, c, rot = 0) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, rot, 0, 7); g.fill(); }
function box(x, y, w, h, c, r = 3) { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }
// The river looks the way it does outside today.
const month = +(new URLSearchParams(location.search).get('month') || new Date().getMonth() + 1);
const LOOK = month === 12 || month < 3 ? { land: '#e9f0ea', trees: ['#4f7f62', '#a9b8ab'], snow: true }
  : month > 8 ? { land: '#d3d08e', trees: ['#d9772b', '#c9a227'] }
  : month < 6 ? { land: '#c6e2a0', trees: ['#7db85c', '#e9a9c4'] } : { land: '#bfdc97', trees: ['#6fa653', '#83b862'] };
const noise = (i, k) => Math.abs(Math.sin(i * k) * 43758.5) % 1;
function land() {
  g.fillStyle = LOOK.land; g.fillRect(0, 0, W, H);
  // Contour lines, one per 4 ft of real bank height, so steep banks pack them tight.
  for (const [side, rise] of [[-1, riseL], [1, riseR]]) for (let k = 1; k <= 12; k++) {
    g.beginPath(); let pen = false;
    for (let y = -20; y <= H + 20; y += 14) {
      const wy = S.y + BOAT_Y - y, r = at(rise, wy);
      if (r < k * 4) { pen = false; continue; }
      const x = mid(wy) + side * (half(wy) + 10 + 120 * k * 4 / r);
      if (pen) g.lineTo(x, y); else g.moveTo(x, y);
      pen = true;
    }
    g.strokeStyle = k % 5 ? 'rgba(168,101,44,.55)' : 'rgba(150,82,30,.95)'; g.lineWidth = k % 5 ? 1.3 : 2.4; g.stroke();
  }
  for (let i = Math.floor((S.y - 200) / 37); i * 37 < S.y + BOAT_Y + 40; i++) {
    const h = noise(i, 311.7), wy = i * 37, r = 11 + h * 11, y = sy(wy);
    const x = mid(wy) + (i % 2 ? 1 : -1) * (half(wy) + 34 + noise(i, 127.1) * 150);
    if (wy > 283 * PX && wy < 362 * PX && i % 3) {          // downtown, between Main and Columbia
      const a = 17 + h * 10, b = 15 + noise(i, 77.3) * 12; box(x - a + 5, y - b + 6, a * 2, b * 2, 'rgba(40,50,60,.25)', 2);
      box(x - a, y - b, a * 2, b * 2, ['#b9695a', '#c9c4b6', '#8c98a3', '#d8b98a'][Math.floor(h * 4)], 2); box(x - a + 5, y - b + 5, a * 2 - 10, b * 2 - 10, 'rgba(255,255,255,.22)', 1); continue;
    }
    ell(x + 3, y + 4, r, r, 'rgba(40,80,40,.22)'); ell(x, y, r, r, LOOK.trees[h > .5 ? 0 : 1]); ell(x - r * .25, y - r * .3, r * .5, r * .45, 'rgba(255,255,255,.18)');
  }
}
function water() {
  const body = (off, color) => {
    g.beginPath();
    for (let y = -20; y <= H + 20; y += 14) { const wy = S.y + BOAT_Y - y; g.lineTo(mid(wy) - half(wy) - off, y); }
    for (let y = H + 16; y >= -20; y -= 14) { const wy = S.y + BOAT_Y - y; g.lineTo(mid(wy) + half(wy) + off, y); }
    g.closePath(); g.fillStyle = color; g.fill();
  };
  body(7, '#d9c48a'); body(0, '#3d9ac7'); body(-16, '#2f86b5');
  g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath();
  const drift = calm ? 0 : S.t * 40;
  for (let i = Math.floor((S.y - 220 - drift) / 31); i * 31 + drift < S.y + BOAT_Y + 40; i++) {
    const wy = i * 31 + drift, h = noise(i, 91.7), x = mid(wy) + (h * 1.7 - .85) * half(wy), y = sy(wy);
    g.moveTo(x, y); g.lineTo(x + mid(wy + 16) - mid(wy), y - 10 - h * 12);
  }
  g.stroke();
}
function bridges() {                        // real crossings at the gauges; you pass underneath
  for (const b of BRIDGES) {
    const y = sy(b.i * PX + 150); if (y < -60 || y > H + 60) continue;
    g.fillStyle = 'rgba(10,30,45,.25)'; g.fillRect(0, y + 22, W, 12);
    g.fillStyle = '#b8b4aa'; g.fillRect(0, y - 24, W, 48); g.fillStyle = '#54585a'; g.fillRect(0, y - 18, W, 36);
    g.fillStyle = '#f2c230'; for (let x = 8; x < W; x += 34) g.fillRect(x, y - 1.5, 18, 3);
    g.font = `700 17px ${FONT}`; const w = g.measureText(b.name).width + 22, x = mid(b.i * PX + 150);
    box(x - w / 2, y - 14, w, 28, '#fff', 5); box(x - w / 2 + 2, y - 12, w - 4, 24, '#1f7a4d', 4);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(b.name, x, y + 1);
  }
}
function snow() {
  if (!LOOK.snow || calm) return;
  g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath();
  for (let i = 0; i < 46; i++) { const x = (noise(i, 12.9) * W + Math.sin(S.t + i) * 14 + W) % W, y = (noise(i, 78.2) * H + S.t * (45 + i % 5 * 14) + S.y * .5) % H, q = 1.4 + i % 3 * .6; g.moveTo(x + q, y); g.arc(x, y, q, 0, 7); }
  g.fill();
}
function goose(e, x, y) {
  const f = e.gone, flap = Math.sin(e.t * 22);
  g.save(); g.translate(x, y); g.rotate(f ? (e.vx > 0 ? .7 : -.7) : Math.PI + clamp(e.vx / 160, -.6, .6)); g.scale(1.25, 1.25);
  if (!f) { g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 4, 21, .3, 2.8); g.stroke(); }
  if (f || e.mad) { const s = f ? 24 + flap * 7 : 15 + flap * 4; ell(-s * .7, 2, s * .75, 8, '#6d5a45', .35); ell(s * .7, 2, s * .75, 8, '#6d5a45', -.35); }
  ell(0, 4, 11, 16, '#8c7355'); ell(0, 13, 7, 7, '#f6f3ea'); ell(0, -4, 8, 8, '#cdb995');
  g.strokeStyle = '#17191a'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, -8); g.lineTo(0, -21); g.stroke();
  ell(0, -23, 5.5, 6.5, '#17191a'); ell(-4, -21, 2, 3.4, '#fff'); ell(4, -21, 2, 3.4, '#fff');
  g.fillStyle = '#17191a'; g.beginPath(); g.moveTo(-3, -28); g.lineTo(0, -35); g.lineTo(3, -28); g.fill();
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
    else { box(x - 10, y - 10, 8, 20, '#f47a1f', 3); box(x + 2, y - 10, 8, 20, '#f47a1f', 3); box(x - 10, y - 1, 20, 4, '#fff', 0); }
  },
  dam(e, x, y) {
    for (let k = 0; k < e.hp; k++) { g.save(); g.translate(x, y - 10 + k * 10); g.rotate(Math.sin(e.x + k * 2) * .14); box(-e.wide - 2, -5, e.wide * 2 + 4, 10, ['#6f4a2a', '#835a34', '#5d3d22'][k], 5); g.restore(); }
  },
};
const drawEnt = e => draws[e.type](e, e.x, sy(e.y) + (e.type === 'dam' || e.gone ? 0 : Math.sin(e.t * 3) * 1.5));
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
function hud() {
  g.fillStyle = '#1d2a24'; g.fillRect(0, 0, W, 54);
  g.font = `700 24px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(S.score.toLocaleString('en-US'), 14, 22);
  for (let i = 0; i < S.b.hull; i++) ell(W - 66 - i * 14, 21, 5, 12, i < S.hull ? '#ff6a52' : '#46564d');
  g.font = `15px ${FONT}`; g.textAlign = 'right'; g.fillStyle = '#fff'; g.fillText('Energy', 184, 22);
  box(192, 15, 140, 14, '#46564d', 7); if (S.snack > 3) box(192, 15, 1.4 * S.snack, 14, S.snack < 25 ? '#ff6a52' : '#f2c230', 7);
  box(14, 42, W - 28, 4, '#46564d', 2); box(14, 42, Math.max(4, (W - 28) * S.y / GOAL), 4, '#6cc3ea', 2);
  for (const d of DAMS) box(13 + (W - 28) * d.i * PX / GOAL, 39, 3, 10, '#f2c230', 1);
  if (S.boss) { box(60, 64, 360, 20, '#1d2a24', 10); box(64, 68, 352 * Math.max(.04, S.boss.hp / BOSS_HP), 12, '#ff6a52', 6); g.font = `700 13px ${FONT}`; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText('The Goosefather', W / 2, 75); }
  if (S.triple > 0) { box(14, 64, 34, 8, '#1d2a24', 4); box(14, 64, 34 * S.triple / 12, 8, '#e8467c', 4); }
}
function draw() {
  const cw = cv.clientWidth, ch = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1), w = Math.round(cw * d), h = Math.round(ch * d);
  if (w && h && (cv.width !== w || cv.height !== h)) {
    cv.width = w; cv.height = h; H = W * ch / cw; REST = H - Math.max(150, H * .24);
    stage.style.setProperty('--u', cw / W + 'px');
  }
  BOAT_Y = REST - S.lift;
  g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
  g.save(); if (S.shake > 0 && S.mode !== 'pause') g.translate(rnd(-5, 5), rnd(-5, 5));
  land(); water();
  if (S.y > GOAL - 900) {
    const y = sy(GOAL), x = mid(GOAL), q = half(GOAL) / 6;
    for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#fff' : '#1d2a24'; g.fillRect(x + (i - 6) * q, y - 60 + j * 12, q + .5, 12); }
    label('New Haven', x, y - 80, 22);
  }
  for (const e of S.ents) if (!e.gone) drawEnt(e);
  for (const s of S.shots) ell(s.x, sy(s.y), 5.5, 7, s.color);
  const sunk = S.mode === 'over' && S.hull <= 0, blink = S.mode === 'play' && S.safe > 0 && Math.floor(S.safe * 8) % 2;
  if (S.mode !== 'menu' && !sunk) { g.globalAlpha = blink ? .4 : 1; if (S.vest) ell(S.x, BOAT_Y, S.b.r + 15, S.b.len + 18, 'rgba(244,122,31,.5)'); boat(g, S.boat, S.x, BOAT_Y, S.lean, S.t); g.globalAlpha = 1; }
  bridges();
  for (const e of S.ents) if (e.gone) drawEnt(e);
  for (const p of S.bits) { g.globalAlpha = clamp(p.t * 3, 0, 1); ell(p.x, sy(p.y), 3.5, 3.5, p.color); }
  snow();
  let big = false;
  for (const p of S.says) {
    g.globalAlpha = clamp(p.t * 3, 0, 1);
    if (!p.big) label(p.text, p.x, Math.max(75, sy(p.y) - 24 - (1.1 - p.t) * 26), 17);
    else if (!big) { big = true; label(p.text, p.x, 200, 25); }
  }
  g.globalAlpha = 1; g.restore();
  if (S.mode !== 'menu') hud();
}

/* ---------- side panel: the route on a real map ---------- */
let dot;
const proj = (() => {
  const k = Math.cos(41.04 * Math.PI / 180), xs = R.lonlat.map(p => p[0] * k), ys = R.lonlat.map(p => -p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, s = 250 / Math.max(w, h);
  return { p: i => [(xs[i] - x0) * s + (290 - w * s) / 2, (ys[i] - y0) * s + 24], h: h * s + 48 };
})();
(() => {
  const m = $('map'); m.setAttribute('viewBox', `0 0 290 ${proj.h}`);
  const el = (n, a, t = '') => { const e = document.createElementNS('http://www.w3.org/2000/svg', n); for (const k in a) e.setAttribute(k, a[k]); e.textContent = t; m.append(e); return e; };
  const line = (a, b, stroke) => el('polyline', { points: R.lonlat.slice(a, b).map((_, i) => proj.p(a + i).map(v => v.toFixed(1)).join()).join(' '), fill: 'none', stroke, 'stroke-width': 4, 'stroke-linejoin': 'round' });
  line(0, R.confluence + 1, '#3f97c2'); line(R.confluence, N, '#1b6290');
  for (const [i, s, dx, dy, anchor] of [[0, 'Start', 9, 4, 'start'], [R.confluence, 'Three rivers meet', -6, 36, 'start'], [N - 1, 'New Haven', 4, -14, 'end']]) {
    const [x, y] = proj.p(i);
    el('circle', { cx: x, cy: y, r: 3.5, fill: '#1d2a24' }); el('text', { x: x + dx, y: y + dy, 'font-size': 13, 'text-anchor': anchor, fill: '#1d2a24' }, s);
  }
  dot = el('circle', { r: 7, fill: '#cf3421', stroke: '#fff', 'stroke-width': 2 });
})();
function panel() {
  const i = S.mode === 'menu' ? 0 : Math.round(clamp(S.y / PX, 0, N - 1)), [x, y] = proj.p(i), ft = v => Math.round(v) + ' ft';
  dot.setAttribute('cx', x); dot.setAttribute('cy', y);
  $('pRiver').textContent = i < R.confluence ? 'St. Marys' : 'Maumee';
  $('pElev').textContent = ft(R.elev[i]) + ' elevation';
  $('pLeft').textContent = ft(riseL[i]) + ' high'; $('pRight').textContent = ft(riseR[i]) + ' high';
  $('pFlow').textContent = flow.live ? cfs(i < R.confluence ? flow.marys : flow.maumee) : 'No reading';
}

/* ---------- main loop ---------- */
reset('kayak', 'menu');
for (const c of document.querySelectorAll('[data-boat]')) boat(c.getContext('2d'), c.dataset.boat, 80, 60, 0, .2, 1.3);
let last = 0, tick = 0;
function frame(now) {
  let dt = clamp((now - last) / 1000, 0, .1); last = now;
  if (S.mode === 'menu') { if (!calm) { S.y = (S.y + 45 * dt) % (GOAL - 900); S.t += dt; } }
  else if (S.mode !== 'pause') {
    ambient(dt);
    for (; dt > 0 && S.mode === 'play'; dt -= 1 / 60) step(Math.min(dt, 1 / 60));
  }
  draw(); if (++tick % 12 === 0) panel();
  requestAnimationFrame(frame);
}
window.HONK = { get state() { return S; }, get H() { return H; }, step, draw, keys, drag, BOSS_AT, DAMS, GOAL, PX, JOIN, mid, half };   // handy in the console
requestAnimationFrame(frame);
})();
