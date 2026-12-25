'use strict';
{
const $ = id => document.getElementById(id), board = $('board'), LAST = 8, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
let at = [0, 1, 2, 3, 4, 5, 6, 7, 8], moves = 0, playing = false, best = +store('bodya.hohohonk.best') || 0;   // at[place] = tile; tile 8 is the gap

/* ---------- sound ---------- */
let ac, muted = store('bodya.muted') === '1';
function note(f, when, dur, vol = .1) {
  if (muted || !ac) return;
  const t = ac.currentTime + when;
  for (const [k, v] of [[1, vol], [3, vol / 5]]) {                       // a small bell
    const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f * k;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
  }
}
const E = 659, G = 784, C = 523, D = 587, F = 698;                       // Jingle Bells, 1857
const jingle = () => { let t = .15; for (const [f, n] of [[E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], [G, 1], [C, 1.5], [D, .5], [E, 4]]) { note(f, t, .5 + n * .15, .14); t += n * .21; } };
const showMute = () => { $('mute').textContent = muted ? 'Sound off' : 'Sound on'; };
$('mute').onclick = () => { muted = !muted; store('bodya.muted', muted ? '1' : '0'); showMute(); };
showMute();

/* ---------- puzzle ---------- */
const tiles = at.map(n => {
  const b = document.createElement('button'); b.type = 'button'; b.className = n === LAST ? 'tile gap' : 'tile';
  b.style.backgroundPosition = `${n % 3 * 50}% ${(n / 3 | 0) * 50}%`;
  if (n !== LAST) b.innerHTML = `<span aria-hidden="true">${n + 1}</span>`; else { b.tabIndex = -1; b.setAttribute('aria-hidden', 'true'); }
  b.onclick = () => slide(at.indexOf(n)); board.append(b); return b;
});
const near = (a, b) => Math.abs(a % 3 - b % 3) + Math.abs((a / 3 | 0) - (b / 3 | 0)) === 1;
function show() {
  at.forEach((n, p) => {
    tiles[n].style.transform = `translate(${p % 3 * 100}%,${(p / 3 | 0) * 100}%)`;
    if (n !== LAST) tiles[n].setAttribute('aria-label', `Tile ${n + 1}, row ${(p / 3 | 0) + 1}, column ${p % 3 + 1}`);
  });
  board.classList.toggle('done', !playing); $('moves').textContent = moves; $('best').textContent = best || '–';
}
function mix() {
  const far = () => at.reduce((s, n, p) => s + (n === LAST ? 0 : Math.abs(n % 3 - p % 3) + Math.abs((n / 3 | 0) - (p / 3 | 0))), 0);
  do {
    for (let i = 7; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [at[i], at[j]] = [at[j], at[i]]; }
    let odd = 0; for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) odd ^= at[i] > at[j];
    if (odd) [at[0], at[1]] = [at[1], at[0]];                            // half of all mixes can't be solved: this makes it one that can
  } while (far() < 10);
}
function start() {
  at = [0, 1, 2, 3, 4, 5, 6, 7, 8]; mix(); moves = 0; playing = true;
  $('say').textContent = 'Slide the picture back together.'; $('mix').textContent = 'Mix again'; show();
}
function slide(p) {
  const gap = at.indexOf(LAST);
  if (!playing || p < 0 || p > 8 || !near(p, gap)) return;
  [at[p], at[gap]] = [at[gap], at[p]]; moves++; note(880 + Math.random() * 220, 0, .12, .05);
  if (at.every((n, i) => n === i)) win();
  show();
}
function win() {
  const record = !best || moves < best; playing = false;
  if (record) { best = moves; store('bodya.hohohonk.best', best); }
  $('say').textContent = `Merry Christmas! Done in ${moves} moves${record ? ', your best yet.' : '.'}`; $('mix').textContent = 'Play again'; jingle(); flurry = 260;
}
const wake = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch {} };
addEventListener('pointerdown', wake); addEventListener('keydown', wake);
$('mix').onclick = start;
addEventListener('keydown', e => {                                       // the tile moves the way the arrow points
  const g = at.indexOf(LAST), from = { ArrowUp: g + 3, ArrowDown: g - 3, ArrowLeft: g + 1, ArrowRight: g - 1 }[e.key];
  if (from === undefined || !playing || e.altKey || e.ctrlKey || e.metaKey) return; e.preventDefault(); slide(from);
});
$('nums').checked = store('bodya.hohohonk.plain') !== '1';
const numbers = () => { board.classList.toggle('plain', !$('nums').checked); store('bodya.hohohonk.plain', $('nums').checked ? '0' : '1'); };
$('nums').onchange = numbers; numbers(); show();

/* ---------- snow ---------- */
var flurry = 0;                                                          // extra flakes when you win
const cv = $('snow'), g = cv.getContext('2d'), flakes = []; let w, h, last = 0;
const flake = y => ({ x: Math.random() * w, y, r: 1 + Math.random() * 2.5, v: 25 + Math.random() * 45, k: Math.random() * 6 });
const size = () => { w = cv.width = innerWidth; h = cv.height = innerHeight; }; size(); addEventListener('resize', () => { size(); if (still) draw(0); });
for (let i = 0; i < 70; i++) flakes.push(flake(Math.random() * h));
function draw(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.75)';
  if (flurry > 0) { flurry -= 3; flakes.push(flake(-5), flake(-5), flake(-5)); }
  for (let i = flakes.length - 1; i >= 0; i--) {
    const f = flakes[i]; f.y += f.v * dt; f.x += Math.sin(now / 900 + f.k) * 12 * dt;
    if (f.y > h + 5) { if (flakes.length > 70) { flakes.splice(i, 1); continue; } Object.assign(f, flake(-5)); }
    g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.fill();
  }
  if (!still) requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
window.HOHOHONK = { get at() { return at; }, start, slide };
}
