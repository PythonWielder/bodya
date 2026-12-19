(() => {
'use strict';
const $ = id => document.getElementById(id);
const W = 480;
let H = 760, SHORE = 590, BOAT_Y = 665;     // screen height, top of the river, and the boat's line
const cv = $('game'), g = cv.getContext('2d');
const coarse = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const { clamp, rnd, pick, FONT, LOOK, noise, ell, box, goose, duck, draws, boat, label, tone, sfx, unlock, drag, letGo, keepAwake } =
  KIT(cv, W, { playing: () => S?.mode === 'play', grab() { S.auto = true; } });
const stage = document.querySelector('.stage');

const BOATS = {
  kayak: { hull: 3, r: 12, len: 27, side: 330, grip: 12, cool: .36, shots: [0] },
  canoe: { hull: 5, r: 16, len: 34, side: 230, grip: 7, cool: .64, shots: [-11, 11] },
};
// Top row first: s = swan, g = goose, d = duck. The parks run downstream, as they do in town.
const PARKS = [
  { name: 'Foster Park', hi: 'Foster Park: fore!', rows: 'gdd', scene: 'golf' },
  { name: 'Swinney Park', hi: 'Swinney Park: your serve', rows: 'ggdd', scene: 'tennis' },
  { name: 'Promenade Park', hi: 'Promenade Park: do not feed', rows: 'sgdd', scene: 'promenade' },
  { name: 'Headwaters Park', hi: 'Headwaters Park: Goose Fest!', rows: 'sggdd', scene: 'tents' },
  { name: 'Lakeside Park', hi: 'Lakeside Park. Uh-oh. Him again.', rows: 'ggd', scene: 'roses', boss: true },
];
const BIRDS = {
  d: { type: 'duck', r: 15, hp: 1, pts: 20, tall: 42 },
  g: { type: 'goose', r: 18, hp: 2, pts: 50, tall: 54 },
  s: { type: 'goose', swan: true, r: 19, hp: 3, pts: 80, tall: 56 },
};
const COLS = 7, GAP = 50, BOSS_HP = 44;
const SPLAT = ['Ope!', 'Right on the hat!', 'Welp.', 'Ope, incoming!', 'That’s the good jacket!'];
let S, best = {};
try { best = JSON.parse(localStorage.getItem('bodya.honk-invaders')) || {}; } catch {}

/* ---------- live wind at the Fort Wayne airport ---------- */
const wind = { push: 22, mph: 10, live: false };
(async () => {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
  try {
    const r = await fetch('https://api.weather.gov/stations/KFWA/observations/latest', { signal: c.signal });
    if (!r.ok) throw Error(r.status);
    const p = (await r.json()).properties, kmh = p.windSpeed.value, from = p.windDirection.value;
    if (typeof kmh !== 'number' || Date.now() - Date.parse(p.timestamp) > 108e5) throw Error('no current reading');
    // Up the screen is north. Wind is named for where it comes from, so a west wind pushes balloons right.
    const east = from === null ? 0 : -Math.sin(from * Math.PI / 180);
    wind.mph = Math.round(kmh * .621); wind.push = clamp(kmh, 0, 45) * 2.4 * east; wind.live = true;
    const dir = from === null ? '' : ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(from / 45) % 8];
    const effect = Math.abs(wind.push) < 6 ? 'Your balloons fly straight.' : `It pushes your balloons ${wind.push > 0 ? 'right' : 'left'}.`;
    $('wind').textContent = !wind.mph ? 'Dead calm at the Fort Wayne airport. Your balloons fly straight.'
      : `Real wind at the Fort Wayne airport: ${wind.mph} mph${dir && ' from the ' + dir}. ${effect}`;
  } catch {
    $('wind').textContent = 'Can’t reach the airport weather station right now, so you get a made-up breeze from the west.';
  } finally { clearTimeout(t); panel(); }
})();

/* ---------- game state ---------- */
function reset(kind, mode) {
  S = { mode, how: '', boat: kind, b: BOATS[kind], x: W / 2, vx: 0, lean: 0, hull: BOATS[kind].hull, score: 0, cool: 0, safe: 0, t: 0, shake: 0,
    between: 0, shots: [], gifts: [], bits: [], says: [], soaked: 0, triple: 0, bread: 0, vest: false, auto: false };
  startPark(0);
}
function startPark(n) {
  const p = PARKS[n];
  Object.assign(S, { park: n, total: p.rows.length * COLS + (p.boss ? 1 : 0), fx: W / 2, fy: 0, dir: 1, bomb: 1.6, dive: 6, family: rnd(7, 11), beat: 0, boss: null, birds: [], drops: [] });
  let y = (p.boss ? 190 : 100) + Math.max(0, H - 760) * .3;
  for (const c of p.rows) {
    const k = BIRDS[c]; y += k.tall / 2;
    for (let i = 0; i < COLS; i++) S.birds.push({ ...k, ox: (i - (COLS - 1) / 2) * GAP, oy: y, x: 0, y: -60, vx: 0, t: rnd(0, 6), mode: 'form', col: i, in: 0 });
    y += k.tall / 2;
  }
  if (p.boss) { S.boss = { type: 'boss', mode: 'boss', r: 42, hp: BOSS_HP, pts: 1500, x: W / 2, y: -80, vx: 0, t: 0, send: 4, spray: 2.5 }; S.birds.push(S.boss); }
  wall();
  if (S.mode === 'play') { say(p.hi, W / 2, 0, true); sfx.honk(); }
}
// Orange barrels are the bunkers. This is Indiana; they were already there.
function wall() { S.walls = []; for (let i = 0; i < 4; i++) for (const o of [-27, 0, 27]) S.walls.push({ x: W * (i + .5) / 4 + o, hp: 3, flip: (i + o) % 2 ? 1 : -1 }); }
const wallY = () => SHORE - 34;
function say(text, x, y, big) { S.says.push({ text, x, y, t: big ? 2.2 : 1.1, big }); }
function splash(x, y, n, color = '#fff') { for (let i = 0; i < n; i++) S.bits.push({ x, y, vx: rnd(-90, 90), vy: rnd(-90, 90), t: rnd(.25, .6), color }); }
// Nobody gets hurt: soaked birds flap off in a huff.
function scatter(e) { e.mode = 'gone'; e.gone = true; e.vx = (e.x < W / 2 ? -1 : 1) * 190; if (e.type === 'duck' || e.type === 'family') sfx.quack(); else sfx.honk(); }

const GIFTS = {
  triple: { text: 'Triple throw!', get() { S.triple = 10; } },
  vest: { text: 'Life jacket on!', get() { S.vest = true; } },
  bread: { text: 'Free bread! Geese distracted', get() { S.bread = 5; S.drops = []; } },
  barrels: { text: 'More barrels! Of course', get: wall },
  coney: { text: 'Coney dog! Boat patched', get() { S.hull = Math.min(S.b.hull, S.hull + 1); } },
};
function gift(x, y) {                       // leans towards whatever you could use right now
  const kinds = ['triple', 'triple', 'bread']; if (!S.vest) kinds.push('vest');
  if (S.walls.filter(w => w.hp > 0).length < 8) kinds.push('barrels', 'barrels');
  if (S.hull < S.b.hull) kinds.push('coney', 'coney');
  S.gifts.push({ kind: pick(kinds), x: clamp(x, 30, W - 30), y, t: 0, wait: 7 });
}
function soak(e) {
  const pts = e.pts * (e.mode === 'dive' ? 2 : 1);
  S.score += pts; say('+' + pts.toLocaleString('en-US'), e.x, e.y); splash(e.x, e.y, 8, '#e9f7ff');
  if (e.type === 'family' || ++S.soaked % 16 === 0) gift(e.x, e.y);
  if (e === S.boss) { S.boss = null; splash(e.x, e.y, 40); sfx.gate(); say('The Goosefather retires! Again!', W / 2, 0, true); }
  scatter(e);
}
function hurt(msg) {
  if (navigator.vibrate) navigator.vibrate(60);
  S.safe = 1.8; sfx.hit();
  if (S.vest) { S.vest = false; splash(S.x, BOAT_Y, 12, '#f47a1f'); say('Saved by the life jacket!', S.x, BOAT_Y - 50); return; }
  S.hull--; S.shake = calm ? 0 : .35; splash(S.x, BOAT_Y, 16); say(msg, S.x, BOAT_Y - 50);
  if (S.hull <= 0) finish('sunk');
}
function finish(how) {
  S.mode = 'over'; S.how = how; letGo(); keepAwake(false);
  const won = how === 'won', park = PARKS[S.park].name;
  if (won) S.score += S.hull * 500;
  const old = best[S.boat] || 0, record = S.score > old, run = S;
  if (record) { best[S.boat] = S.score; try { localStorage.setItem('bodya.honk-invaders', JSON.stringify(best)); } catch {} }
  $('overTitle').textContent = won ? 'The Summit City is saved!' : how === 'landed' ? 'The geese have landed' : pick(['Glug.', 'Welp. That’s a swim.', 'Out-honked!']);
  $('overText').textContent = won ? 'All five parks are goose-free. They’re Ohio’s problem now.'
    : how === 'landed' ? `${park} belongs to them now. Watch your step.` : `You were the last boat at ${park}. The geese send their regards.`;
  $('overScore').textContent = S.score.toLocaleString('en-US');
  const sm = document.createElement('small');
  sm.textContent = record ? `New ${S.boat} best!` : `Your ${S.boat} best is ${old.toLocaleString('en-US')}`;
  $('overScore').append(sm);
  if (won) sfx.gate(); else if (how === 'landed') sfx.honk();
  setTimeout(() => { if (S === run) { $('over').hidden = false; $('over').focus(); } }, 900);
}

/* ---------- input ---------- */
const keys = new Set();
const KEY = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'f', ArrowUp: 'f', KeyW: 'f' };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyP' || e.code === 'Escape') { if (S.mode === 'play') pause(); else if (S.mode === 'pause') resume(); return; }
  // Sheets take focus themselves, so a held Space can't press a button by accident; Enter carries on.
  if (e.code === 'Enter' && !e.repeat) { if (e.target === $('paused')) resume(); else if (e.target === $('over')) launch(); return; }
  if (S.mode === 'play' && KEY[e.code]) { e.preventDefault(); keys.add(KEY[e.code]); if (KEY[e.code] === 'f') S.auto = false; }
});
addEventListener('keyup', e => keys.delete(KEY[e.code]));
function pause() { S.mode = 'pause'; keys.clear(); letGo(); keepAwake(false); $('paused').hidden = false; $('paused').focus(); }
function resume() { $('paused').hidden = true; S.mode = 'play'; unlock(); keepAwake(true); document.activeElement.blur(); }
$('pauseBtn').onclick = () => { if (S.mode === 'play') pause(); };
addEventListener('blur', () => { if (S.mode === 'play') pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && S.mode === 'play') pause(); });
function launch() {
  unlock();
  for (const id of ['start', 'over', 'paused']) $(id).hidden = true;
  keys.clear(); letGo(); document.activeElement.blur(); document.body.classList.add('playing'); scrollTo(0, 0);
  fit(); reset(document.querySelector('[name=boat]:checked').value, 'play');
  S.auto = coarse; keepAwake(true);
}
$('go').onclick = $('again').onclick = launch;
$('resume').onclick = resume;
$('swap').onclick = () => { $('over').hidden = true; $('start').hidden = false; document.body.classList.remove('playing'); reset(S.boat, 'menu'); document.querySelector('[name=boat]:checked').focus(); };

/* ---------- simulation ---------- */
const real = e => e.mode !== 'gone' && e.type !== 'family';
function drop(x, y, vx = 0) { S.drops.push({ x, y, vx, vy: 165 + S.park * 24 }); }
function flock(dt) {                        // the whole formation slides, turns at the edges and steps down
  if (S.bread > 0) return;
  const form = S.birds.filter(e => e.mode === 'form'), k = 1 - S.birds.filter(real).length / S.total;
  if (!form.length) return;
  S.fx += S.dir * (28 + S.park * 6) * (1 + 3.4 * k * k) * dt;
  const lo = Math.min(...form.map(e => e.ox)), hi = Math.max(...form.map(e => e.ox));
  if (S.fx + hi > W - 26 && S.dir > 0 || S.fx + lo < 26 && S.dir < 0) { S.dir *= -1; S.fy += 18; }
  if ((S.beat -= dt) < 0) { S.low = !S.low; tone('triangle', S.low ? 98 : 82, S.low ? 90 : 75, .12, .1); S.beat = .95 - .7 * k; }
  if ((S.bomb -= dt) < 0 && S.drops.length < 4 + S.park * 2) {
    S.bomb = rnd(.75, 1.4) / (1 + S.park * .4);
    const low = new Map(); for (const e of form) if (!low.has(e.col) || low.get(e.col).oy < e.oy) low.set(e.col, e);
    const front = [...low.values()], near = front.reduce((a, b) => Math.abs(a.x - S.x) < Math.abs(b.x - S.x) ? a : b);
    const e = Math.random() < .45 ? near : pick(front); drop(e.x, e.y + 14);
  }
  if (S.park && (S.dive -= dt) < 0) {
    S.dive = rnd(3.4, 5.5) - S.park * .55;
    const e = pick(form.filter(q => q.type === 'goose')); if (e) { e.mode = 'dive'; e.vx = 0; sfx.honk(); say('HONK!', e.x, e.y + 30); }
  }
}
function runBoss(e, dt) {
  e.y += (135 + Math.max(0, H - 760) * .2 - e.y) * Math.min(1, dt * 1.5);
  if (S.bread > 0) return;
  e.x = W / 2 + Math.sin(e.t * .8) * (W / 2 - 60);
  if ((e.spray -= dt) < 0) { e.spray = 1.7 + 1.3 * e.hp / BOSS_HP; for (const a of [-55, 0, 55]) drop(e.x, e.y + 45, a); }
  if ((e.send -= dt) < 0 && S.birds.length < 30) {
    e.send = 3 + 2.5 * e.hp / BOSS_HP; sfx.honk(); say('HONK!', e.x, e.y + 60); S.total++;
    S.birds.push({ ...BIRDS.g, hp: 1, guest: true, x: e.x, y: e.y + 30, vx: rnd(-60, 60), t: 0, mode: 'dive' });
  }
}
function runDiver(e, dt) {
  if (S.bread > 0) return;
  e.vx = clamp(e.vx + clamp((S.x - e.x) * 2, -110, 110) * dt * 2, -110, 110);
  e.x = clamp(e.x + e.vx * dt, 20, W - 20); e.y += (165 + S.park * 10) * dt;
  const w = S.walls.find(q => q.hp > 0 && Math.abs(q.x - e.x) < 24 && Math.abs(wallY() - e.y) < 26);
  if (w) { w.hp = 0; splash(w.x, wallY(), 10, '#f47a1f'); sfx.hit(); say('Construction season!', e.x, e.y - 20); scatter(e); }
  else if (S.safe <= 0 && Math.abs(e.x - S.x) < e.r + S.b.r - 3 && Math.abs(e.y - BOAT_Y) < e.r + S.b.len - 10) { scatter(e); hurt('Goosed!'); }
  else if (e.y > H + 40) { if (e.guest) e.dead = true; else { e.mode = 'form'; e.in = 0; } }       // round again, back to its place in line
}
function step(dt) {
  for (const k of ['safe', 'cool', 'shake', 'triple', 'bread']) S[k] -= dt;
  S.t += dt;
  const b = S.b, ax = drag.on ? drag.x : keys.has('r') - keys.has('l');
  S.vx += (ax * b.side - S.vx) * Math.min(1, dt * b.grip); S.lean += (S.vx / b.side - S.lean) * Math.min(1, dt * 10);
  S.x += S.vx * dt; if (S.x < 26 || S.x > W - 26) { S.x = clamp(S.x, 26, W - 26); S.vx = 0; }

  if (S.cool <= 0 && S.between <= 0 && (keys.has('f') || S.auto)) {
    S.cool = b.cool; sfx.throw();
    for (const o of b.shots) for (const a of S.triple > 0 ? [-80, 0, 80] : [0]) S.shots.push({ x: S.x + o, y: BOAT_Y - b.len, vx: S.vx * .1 + a, color: pick(['#e8467c', '#f2c230']) });
  }

  if (S.between > 0) { if ((S.between -= dt) <= 0) startPark(S.park + 1); }
  else {
    flock(dt);
    if ((S.family -= dt) < 0) {
      S.family = rnd(13, 19); const d = pick([-1, 1]); sfx.quack();
      S.birds.push({ type: 'family', mode: 'family', r: 17, hp: 1, pts: 300, dir: d, x: d > 0 ? -70 : W + 70, y: S.boss ? 215 : 80, vx: d * 85, t: 0 });
    }
  }

  for (const e of S.birds.slice()) {
    e.t += dt; if (e.flash > 0) e.flash -= dt;
    if (e.mode === 'form') {
      e.in = Math.min(1, e.in + dt * .9); const k = 1 - (1 - e.in) ** 3;
      e.x = S.fx + e.ox; e.y = -60 + (e.oy + S.fy + 60) * k; e.vx = S.bread > 0 ? 0 : S.dir * 30;
      if (e.y > wallY() - 14) { finish('landed'); return; }
    } else if (e.mode === 'dive') { runDiver(e, dt); if (S.mode !== 'play') return; }
    else if (e.mode === 'family') { e.x += e.vx * dt; if (e.x < -80 || e.x > W + 80) e.dead = true; }
    else if (e.mode === 'boss') runBoss(e, dt);
    else { e.x += e.vx * dt; e.y -= 230 * dt; if (e.x < -90 || e.x > W + 90 || e.y < -90) e.dead = true; }
  }

  for (const s of S.shots) {                // lobbed, so they clear your own barrels
    s.vx += wind.push * dt; s.x += s.vx * dt; s.y -= 470 * dt;
    if (s.y < 50 || s.x < -10 || s.x > W + 10) { s.dead = true; continue; }
    const e = S.birds.find(q => !q.gone && !q.dead && Math.abs(s.x - q.x) < q.r + 5 && Math.abs(s.y - q.y) < q.r + 8);
    if (!e) continue;
    s.dead = true; sfx.splat(); splash(s.x, s.y, 5, '#e9f7ff'); e.flash = .1;
    if (e === S.boss) S.score += 10;
    if (--e.hp <= 0) soak(e);
  }
  for (const d of S.drops) {
    d.x += d.vx * dt; d.y += d.vy * dt;
    if (d.y > H + 10) { d.dead = true; continue; }
    const w = S.walls.find(q => q.hp > 0 && Math.abs(q.x - d.x) < 16 && Math.abs(wallY() - d.y) < 18);
    if (w) { d.dead = true; w.hp--; splash(d.x, d.y, 6, '#eef2dc'); sfx.splat(); }
    else if (S.safe <= 0 && Math.abs(d.x - S.x) < b.r + 4 && Math.abs(d.y - BOAT_Y) < b.len - 4) { d.dead = true; hurt(pick(SPLAT)); if (S.mode !== 'play') return; }
  }
  for (const p of S.gifts) {                // gifts float on the river for a while
    p.t += dt; if (p.y < BOAT_Y) p.y = Math.min(BOAT_Y, p.y + 150 * dt); else if ((p.wait -= dt) < 0) p.dead = true;
    if (Math.abs(p.x - S.x) < b.r + 22 && Math.abs(p.y - BOAT_Y) < b.len + 12) { p.dead = true; S.score += 50; sfx.yum(); say(GIFTS[p.kind].text, W / 2, 0, true); GIFTS[p.kind].get(); }
  }
  for (const k of ['birds', 'shots', 'drops', 'gifts']) S[k] = S[k].filter(e => !e.dead);

  if (S.between <= 0 && !S.birds.some(real)) {
    S.drops = []; S.score += 200 + S.walls.filter(w => w.hp > 0).length * 25;
    if (S.park === PARKS.length - 1) { finish('won'); return; }
    const fix = S.hull < b.hull; if (fix) S.hull++;
    S.between = 2.6; sfx.gate(); say(`${PARKS[S.park].name} is safe!${fix ? ' Boat patched' : ''}`, W / 2, 0, true);
  }
}
function ambient(dt) {
  for (const p of S.bits) { p.x += p.vx * dt; p.y += p.vy * dt; p.t -= dt; }
  let big = false;                          // big messages queue instead of overlapping
  for (const p of S.says) { if (p.big) { if (big) continue; big = true; } p.t -= dt; }
  S.bits = S.bits.filter(p => p.t > 0); S.says = S.says.filter(p => p.t > 0);
}

/* ---------- drawing ---------- */
const snowy = LOOK.snow, lawn = snowy ? '#dbe8df' : 'rgba(95,160,70,.35)';
const shade = (x, y, w, h, c, r) => { box(x + 4, y + 5, w, h, 'rgba(40,60,50,.2)', r); box(x, y, w, h, c, r); };
const tri = (c, ...p) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 6; i += 2) g.lineTo(p[i], p[i + 1]); g.fill(); };
const SCENES = {                            // each park from above, a little simplified; h is how tall the land is
  golf(h) {
    for (const [x, f] of [[130, .3], [350, .62]]) {
      const y = h * f;
      ell(x, y, 92, 58, lawn, .3); ell(x, y, 48, 32, snowy ? '#c9dccf' : 'rgba(95,170,70,.55)', .3);
      ell(x + 78, y - 44, 26, 15, '#ecdcae', -.4); ell(x - 84, y + 34, 20, 13, '#ecdcae', .4);
      ell(x, y + 2, 4, 3, '#1d2a24'); box(x - 1, y - 32, 2.5, 34, '#fff', 0); tri('#cf3421', x + 1, y - 32, x + 20, y - 25, x + 1, y - 18);
    }
  },
  tennis(h) {
    for (const x of [72, 276]) for (const f of [.2, .58]) {
      const t = h * f; shade(x, t, 132, 118, '#4f8a6b', 4); box(x + 22, t + 12, 88, 94, '#3f7296', 0);
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2; g.strokeRect(x + 22, t + 12, 88, 94); g.strokeRect(x + 34, t + 12, 64, 94); g.strokeRect(x + 34, t + 34, 64, 50);
      box(x + 65, t + 34, 2, 50, '#fff', 0); box(x + 14, t + 57, 104, 3, '#fff', 0);
    }
  },
  promenade(h) {
    g.lineCap = 'round';
    for (const [o, w, c] of [[5, 34, 'rgba(40,60,50,.2)'], [0, 34, '#d9c9a6'], [0, 26, '#c6a878']]) {
      g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(-20, h * .25 + o); g.bezierCurveTo(160, h * .05 + o, 250, h * .75 + o, 500, h * .5 + o); g.stroke();
    }
    ell(128, h * .68, 62, 44, lawn); for (let i = 0; i < 5; i++) box(87 + i * 18, h * .68 - 12, 10, 24, '#8a5326', 2);
    shade(330, h * .16, 92, 56, '#8c98a3', 3); box(338, h * .16 + 8, 76, 40, '#a8b3bb', 2);
  },
  tents(h) {
    ell(W / 2, h * .5, 210, h * .3, lawn);
    for (const [x, f, c] of [[110, .28, '#cf3421'], [240, .2, '#f2c230'], [370, .3, '#2c6e49'], [150, .66, '#f2c230'], [300, .7, '#cf3421']]) {
      const y = h * f, q = 36; shade(x - q, y - q, q * 2, q * 2, '#fff', 4);
      tri(c, x, y, x - q, y - q, x + q, y - q); tri(c, x, y, x - q, y + q, x + q, y + q); ell(x, y, 4, 4, '#1d2a24');
    }
  },
  roses(h) {
    ell(W / 2, h * .28, 150, 54, '#c9b98c'); ell(W / 2, h * .28, 142, 47, '#3d9ac7'); ell(W / 2, h * .28, 120, 34, '#2f86b5');
    for (let i = 0; i < 4; i++) for (const f of [.56, .74]) {
      const x = 50 + i * 103, y = h * f; shade(x, y, 72, 38, '#5c8f52', 5);
      for (let k = 0; k < 10; k++) ell(x + 9 + k % 5 * 13.5, y + 11 + (k > 4 ? 16 : 0), 4.5, 4.5, ['#e8467c', '#cf3421', '#fff', '#f2c230'][(i + k) % 4]);
    }
  },
};
const shoreAt = x => SHORE + Math.sin(x / 70 + S.park * 1.7) * 7;
function land() {
  g.fillStyle = LOOK.land; g.fillRect(0, 0, W, H);
  for (let k = 0; k < 7; k++) {
    g.beginPath(); for (let x = -10; x <= W + 10; x += 14) g.lineTo(x, 70 + k * (SHORE - 100) / 6.4 + Math.sin(x / 95 + k * .5 + S.park) * 26 + Math.sin(x / 41 + S.park * 2) * 7);
    g.strokeStyle = k % 5 ? 'rgba(168,101,44,.4)' : 'rgba(150,82,30,.7)'; g.lineWidth = k % 5 ? 1.3 : 2.2; g.stroke();
  }
  SCENES[PARKS[S.park].scene](SHORE);
  for (let i = 0; i < 26; i++) {
    const n = i + S.park * 31 + 5, h = noise(n, 311.7), r = 10 + h * 10, x = (i % 2 ? W - 4 : 4) + (i % 2 ? -1 : 1) * noise(n, 127.1) * 44, y = 66 + i * (SHORE - 130) / 25;
    ell(x + 3, y + 4, r, r, 'rgba(40,80,40,.22)'); ell(x, y, r, r, LOOK.trees[h > .5 ? 0 : 1]); ell(x - r * .25, y - r * .3, r * .5, r * .45, 'rgba(255,255,255,.18)');
  }
  // Fade the park a touch so the birds stand out against it.
  g.fillStyle = snowy ? 'rgba(233,240,234,.42)' : 'rgba(235,244,215,.3)'; g.fillRect(0, 0, W, SHORE);
  for (const [off, c] of [[-8, '#d9c48a'], [0, '#3d9ac7'], [18, '#2f86b5']]) {
    g.fillStyle = c; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 12) g.lineTo(x, shoreAt(x) + off); g.lineTo(W, H); g.fill();
  }
  g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath();
  for (let i = 0; i < 14; i++) { const x = (noise(i, 91.7) * 560 + (calm ? 0 : S.t * 34)) % 560 - 40, y = SHORE + 30 + noise(i, 47.3) * (H - SHORE - 36); g.moveTo(x, y); g.lineTo(x + 14 + noise(i, 12.1) * 14, y); }
  g.stroke();
}
function bird(e) {
  if (e.type === 'boss') { draws.boss({ ...e, fly: true }, e.x, e.y); return; }
  const fed = S.bread > 0 && !e.gone, bob = e.mode === 'form' && !calm ? Math.sin(e.t * 4) * 2 : 0;
  if (!e.gone) ell(e.x + 10, e.y + 24, 13, 6, 'rgba(30,50,40,.16)');   // shadow: they're in the air
  if (e.type === 'family') draws.ducks(e, e.x, e.y);
  else if (e.type === 'duck') {
    const d = e.gone ? Math.sign(e.vx) : S.dir, f = Math.sin(e.t * (fed ? 4 : 16));
    duck(e.x, e.y + bob, 1.3, d, false, 0); ell(e.x - d * 3, e.y + bob - 4 - f * 4, 10, 4 + Math.abs(f) * 4, '#6d5a45', -d * .35);
  } else {
    g.save(); g.translate(e.x, e.y + bob - 2); g.scale(.86, .86); goose({ ...e, fly: true, mad: !fed, t: e.mode === 'dive' ? e.t * 1.3 : e.t * .6 }, 0, 0); g.restore();
  }
  if (e.flash > 0) ell(e.x, e.y, e.r + 3, e.r + 3, 'rgba(255,255,255,.5)');
}
function barrels() {
  for (const w of S.walls) if (w.hp > 0) {
    ell(w.x + 3, wallY() + 16, 14, 5, 'rgba(30,50,40,.22)');
    g.save(); g.translate(w.x, wallY() + (3 - w.hp) * 4); g.rotate([0, .55, -.24, 0][w.hp] * w.flip); g.scale(1, [0, .72, .88, 1][w.hp]); draws.barrel({ t: 0 }, 0, 0);
    if (w.hp < 3) ell(-4, -7, 6, 4, '#eef2dc'); if (w.hp < 2) ell(4, 4, 7, 4.5, '#eef2dc'); g.restore();
  }
}
function hud() {
  g.fillStyle = '#1d2a24'; g.fillRect(0, 0, W, 54);
  g.font = `700 24px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(S.score.toLocaleString('en-US'), 14, 22);
  for (let i = 0; i < S.b.hull; i++) ell(W - 66 - i * 14, 21, 5, 12, i < S.hull ? '#ff6a52' : '#46564d');
  g.font = `15px ${FONT}`; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText(`Wind ${wind.mph} mph`, 190, 22);
  const a = Math.abs(wind.push) < 6 ? 0 : Math.sign(wind.push), x = 268;
  g.strokeStyle = '#f2c230'; g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.beginPath();
  if (a) { g.moveTo(x - 12 * a, 22); g.lineTo(x + 12 * a, 22); g.moveTo(x + 5 * a, 15); g.lineTo(x + 12 * a, 22); g.lineTo(x + 5 * a, 29); } else g.arc(x, 22, 4, 0, 7);
  g.stroke();
  // One segment per park, filling as its flock thins out.
  const q = (W - 28) / PARKS.length, done = S.between > 0 || S.how === 'won' ? 1 : 1 - S.birds.filter(real).length / S.total;
  PARKS.forEach((_, i) => { const f = i < S.park ? 1 : i > S.park ? 0 : done; box(14 + i * q, 42, q - 5, 4, '#46564d', 2); if (f > .03) box(14 + i * q, 42, (q - 5) * f, 4, '#6cc3ea', 2); });
  if (S.boss) { box(60, 62, 360, 20, '#1d2a24', 10); box(64, 66, 352 * Math.max(.04, S.boss.hp / BOSS_HP), 12, '#ff6a52', 6); g.font = `700 13px ${FONT}`; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText('The Goosefather', W / 2, 73); }
  if (S.triple > 0) { box(S.x - 20, BOAT_Y + S.b.len + 12, 40, 7, '#1d2a24', 4); box(S.x - 20, BOAT_Y + S.b.len + 12, 4 * S.triple, 7, '#e8467c', 4); }
}
function fit() {
  const cw = cv.clientWidth, ch = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1), w = Math.round(cw * d), h = Math.round(ch * d);
  if (w && h && (cv.width !== w || cv.height !== h)) {
    cv.width = w; cv.height = h; H = W * ch / cw; SHORE = H - Math.max(130, H * .2); BOAT_Y = (SHORE + H) / 2 + 4;
    stage.style.setProperty('--u', cw / W + 'px');
  }
}
function draw() {
  fit(); g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
  g.save(); if (S.shake > 0 && S.mode !== 'pause') g.translate(rnd(-5, 5), rnd(-5, 5));
  land(); barrels();
  for (const p of S.gifts) if (p.wait > 2 || Math.floor(p.t * 8) % 2) (p.kind === 'coney' ? draws.coney : draws.power)(p, p.x, p.y);
  const blink = S.mode === 'play' && S.safe > 0 && Math.floor(S.safe * 8) % 2;
  if (S.mode !== 'menu' && S.how !== 'sunk') { g.globalAlpha = blink ? .4 : 1; if (S.vest) ell(S.x, BOAT_Y, S.b.r + 15, S.b.len + 18, 'rgba(244,122,31,.5)'); boat(g, S.boat, S.x, BOAT_Y, S.lean, S.t); g.globalAlpha = 1; }
  for (const e of S.birds) if (e.mode === 'form') bird(e);
  for (const e of S.birds) if (e.mode !== 'form') bird(e);
  for (const d of S.drops) { ell(d.x, d.y, 6.5, 9, '#1d2a24'); ell(d.x, d.y, 5, 7.5, '#f4f6e4'); ell(d.x, d.y + 3, 2.8, 3, '#8a9a4e'); }
  for (const s of S.shots) { ell(s.x, s.y, 7, 8.5, 'rgba(29,42,36,.75)'); ell(s.x, s.y, 5.5, 7, s.color); }
  for (const p of S.bits) { g.globalAlpha = clamp(p.t * 3, 0, 1); ell(p.x, p.y, 3.5, 3.5, p.color); }
  g.globalAlpha = 1;
  if (snowy && !calm) for (let i = 0; i < 40; i++) {    // the snow blows with the real wind too
    const q = 1.4 + i % 3 * .6, x = noise(i, 12.9) * W + Math.sin(S.t + i) * 14 + S.t * wind.push * .6;
    ell((x % W + W) % W, (noise(i, 78.2) * H + S.t * (45 + i % 5 * 14)) % H, q, q, 'rgba(255,255,255,.85)');
  }
  let big = false;
  for (const p of S.says) {
    g.globalAlpha = clamp(p.t * 3, 0, 1);
    if (!p.big) label(p.text, p.x, Math.max(75, p.y - (1.1 - p.t) * 26), 17);
    else if (!big) { big = true; label(p.text, W / 2, SHORE - 100, 25); }
  }
  g.globalAlpha = 1; g.restore();
  if (S.mode !== 'menu') hud();
}

/* ---------- side panel and main loop ---------- */
for (const c of document.querySelectorAll('[data-boat]')) boat(c.getContext('2d'), c.dataset.boat, 80, 60, 0, .2, 1.3);
for (const c of document.querySelectorAll('[data-bird]')) {      // the points table uses the game's own drawings
  const x = c.getContext('2d'), a = KIT.art(x), k = c.dataset.bird;
  if (k === 'duck') a.duck(44, 24, 1.3, 1, false, 0);
  else if (k === 'family') a.draws.ducks({ dir: 1, t: 0 }, 66, 24);
  else { x.translate(44, 16); x.scale(.6, .6); a.goose({ vx: 0, t: .05, fly: true, mad: true, swan: k === 'swan' }, 0, 0); }
}
function panel() {
  $('pPark').textContent = PARKS[S.park].name; $('pLeft').textContent = S.birds.filter(real).length;
  $('pWind').textContent = wind.live ? wind.mph + ' mph' : 'No reading';
}
reset('kayak', 'menu');
let last = 0, tick = 0;
function frame(now) {
  let dt = clamp((now - last) / 1000, 0, .1); last = now;
  if (S.mode === 'menu') {                  // the flock mills about behind the menu
    if (!calm) S.t += dt;
    for (const e of S.birds) { if (!calm) e.t += dt; e.x = W / 2 + e.ox + Math.sin(S.t * .5) * 60; e.y = e.oy; }
  } else if (S.mode !== 'pause') {
    ambient(dt);
    if (S.mode === 'over') for (const e of S.birds) e.t += dt;
    for (; dt > 0 && S.mode === 'play'; dt -= 1 / 60) step(Math.min(dt, 1 / 60));
  }
  draw(); if (++tick % 12 === 0) panel();
  requestAnimationFrame(frame);
}
window.INVADERS = { get state() { return S; }, get H() { return H; }, get BOAT_Y() { return BOAT_Y; }, get wallY() { return wallY(); }, step, draw, keys, drag, startPark, wind, PARKS };   // handy in the console
requestAnimationFrame(frame);
})();
