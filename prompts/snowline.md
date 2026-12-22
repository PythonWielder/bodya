# Honk Express: how it was prompted

[Play it](https://www.bodya.com/snowline/) · [All prompts](README.md)

The game was built under the working title Snowline, which is still its web address. It started from a spec that the Claude mobile app wrote from a few short prompts. Claude Code then built the game from it. The first commit was at 8:10 pm on December 21, 2026, and the finished game was on the front page at 10:30 the same evening.

## The original prompt

**In the Claude app.** Those first prompts aren't in the saved transcripts. From memory, Dan describes them as "something along the lines of":

> make it look like IL-2 game with limited demo case of hitting a train

Claude turned that into the full spec, which is [at the end of this page](#the-full-spec).

**In Claude Code.** Dan then handed over the spec with this message:

> can we do this on bodya.com (keep low cost in mind, so don't blow up AWS) snowline-spec.md

The reference picture the spec mentions was never supplied. Claude Code worked from the written description instead.

## The rounds

18 messages from Dan, in six rounds:

| Round | What Dan asked | What changed | Commits |
|---|---|---|---|
| 1 | The spec, then "commit Phase 1 and push it to the bodya repo, so it goes live, unlinked, at bodya.com/snowline/" | Flying, land, forest, the plane, and a train that couldn't be hit yet | `8821305`, `bd7e7cb` |
| 2 | "the up and down is counterintitive, swap it" | Up and down swapped, and the swap made the default | `be51cb8`, `cbea877` |
| 3 | "how would one control bombs and guns and rockets? is there way to make this intuitive", then "go" | Level 1: cannons, rockets, train damage, sound, winning and losing | `aa2a3c6` |
| 4 | "proceed with Phase 3" | All six levels, flak, tanks, tunnels, snow, dusk, saving and Endless | `d65fb61` |
| 5 | "proceed with Phase 4" | Steps down in quality on slow phones, a reduce-motion option, the front page card | `44d16e8` |
| 6 | "can you make it so indivudal games have icons of their own (or thumbnails) when linked via iphone messages", then "give each game its own home screen icon" | Link previews and icons, for every game on the site | `167b159`, `cf64e44` |

The remaining messages were approvals to publish and questions about what was coming next.

## The name

"Snowline" was a placeholder in the spec. The day after the game went live, Dan called it "kind of meh". Claude suggested eight other names, including Train to Catch and Nyet Express. Dan's answer:

> how about Honk Express and no russian joke, lets do that

## What came out wrong

**Up and down felt backwards.** This is the one thing Dan had to correct after flying it, and it took three messages:

> the up and down is counterintitive, swap it

> ah i saw option that i was able to change, flight works, enable guns

> no, go ahead and reverse so default is corrected

The code had followed the spec, which says "Top edge toward you = nose up". It read fine on paper and felt wrong in the hand. The game now does the opposite of that line. Because the old choice was still saved in Dan's browser and would have flipped the controls back, a second commit made the game ignore it.

**Claude caught these itself**, through its own tests and screenshots:

- Distant trees were missing, because the code stopped early once its list was full.
- The first publish failed. The test command didn't work on the older Node version GitHub uses. Nothing went live until it was fixed.
- On a phone held sideways, the game was squeezed into a narrow column.
- The tunnel entrances didn't cover the train, so the hill above them was made steeper.
- Drawing the railway and trees cost too much, so both were simplified to stay within the spec's limits.

## Who decided what

**Dan decided:**
- The idea: a game that looks like a flight simulator, cut down to one demo, stopping a train.
- To use the spec, put the game on this site and keep the hosting cost low.
- When each phase was built and when it was published.
- The final name.
- That up and down should be swapped for everyone, not left as an option.

**Claude decided, in the spec:**
- The details: the level table, flight and weapon numbers, tilt maths, size limits and four build phases. The transcripts don't show which of these Dan asked for.

**Claude decided, while building:**
- How to meet the spec: one height function for both the land and the collisions, a small top-down picture for shadows, and synthesized sound.
- Large thumb pads in the bottom corners instead of small buttons. Claude suggested these when Dan asked how the weapons would work.
- Not to add bombs. Dan's question mentioned them and the spec ruled them out. Claude offered them as an extra, read "go" as no, and said so.
- Which way dragging and the arrow keys pitch, which the spec didn't cover.

## The full spec

<details>
<summary>snowline-spec.md, written by Claude. One change: the file name of an earlier draft is replaced</summary>

`````markdown
# SNOWLINE: game spec (working title)

A third-person, low-poly ground attack game for the browser arcade on bodya.com. You tilt the phone to fly a WWII Il-2 attack plane over a snowy forest and stop a train before it escapes. Each level makes the train harder to hit.

**Visual target:** `ground-attack-chase-view.png`. Put it in the repo's design folder, but do not ship it with the game. It is concept art from an offline renderer, so match its composition, landscape and mood, not its exact detail. **Ignore the plane in the picture:** it is a placeholder. Build the Il-2 described in section 3.

**This is an original game.** Do not copy names, models, textures, missions, sounds or music from any existing game. The Il-2 is a real historical aircraft: model it from historical photos and dimensions, never from another game's model or paint textures, and do not use "IL-2 Sturmovik" as the game's title. The only insignia is the red star on the player's plane; trains and tanks carry no markings. All models are code-built shapes and all sound is synthesized.

This replaces [an earlier draft].

## 1. Before writing code

1. Read the existing games in this repo. Match their layout, page shell, back-to-arcade link, storage keys and deploy process. If this spec conflicts with a repo convention, follow the repo and say so.
2. Build **one phase at a time** (section 12), then stop so I can play it on my phone.
3. Do not push or deploy until I say so.
4. Keep token use low: no subagents, no long explanations, no features outside this spec.

## 2. Constraints

- Plain HTML, CSS and JavaScript with WebGL2. No framework, libraries, build step, CDN or network calls after load.
- No image, model or audio files. Total under 200 KB uncompressed.
- Current iPhone Safari, Android Chrome, and desktop Chrome, Edge, Firefox and Safari.
- Target 60 fps on a mid-range phone, never below 30.
- Show a friendly message if WebGL2 is missing.

## 3. Camera and look

- **Chase camera:** 22 m behind and 5 m above the plane, looking past it, so the plane sits just below center.
- Camera position follows with a 0.25 s lag. It copies only **25% of the plane's bank**, so the plane visibly banks while the horizon tilts gently.
- Vertical field of view 58° in landscape, 75° in portrait. Keep the camera at least 3 m above ground and trees.
- **Palette:** blue-white snow, dark green trees, warm low sun, peach horizon fading to blue, long blue shadows.
- Flat-shaded low-poly models, one sun, one sky color, and distance haze that hides the edge of the world.

### Models

| Model | Shape | Triangle budget |
|---|---|---|
| Player's plane | Two-seat Il-2, described below | 900 |
| Locomotive | Black steam engine, dark grey cab roof, snow on top, chimney smoke | 500 |
| Wagons | Weathered brown boxcar, dull oxide-red boxcar, dark grey tanker, coal car, flak wagon | 200 each |
| Tank | Dark grey hull, tracks, turret and gun, patches of snow | 200 |
| Tree | Three stacked cones, snow at the edges | 40 near, 8 far |

### The Il-2

- **Size:** about 11.6 m long with a 14.6 m wingspan.
- **Shape that makes it recognizable:** long pointed nose, long greenhouse canopy for pilot and rear gunner, broad low wing with a flat center and slightly raised, tapered outer panels, **large landing gear pods under the wings** that stick out ahead of the wing, single rounded tail fin, three-blade propeller.
- **Guns:** one cannon barrel in each wing, with rocket rails underneath. The rear gunner is decoration only.
- **Colors:** soft-edged camouflage of olive green, dark grey and light earth brown on top, pale blue underneath, dark metal exhausts. Start with `#4F5A38`, `#3C4244`, `#7A6A4C` and `#8FB0C4`, then adjust under the game's lighting.
- **Red stars:** `#C4161C` with a thin white outline, on the tail fin, both sides of the rear fuselage and under the wings. Also put them on top of the wings, so they show from the chase camera.
- **Number:** a plain white two-digit number on the fuselage. No real unit markings, names or slogans.
- Draw stars, number and camouflage in the shader or as flat shapes. No image files.
- **Winter paint:** worn whitewash over the green, unlocked by finishing level 5.

## 4. Flight

The plane **copies the phone's angle**. Tilt the phone 20° and the plane banks. This is the main thing the demo shows off.

| Setting | Value |
|---|---|
| Speed | 45 m/s, automatic |
| Speed change | +8 m/s in a dive, −8 m/s in a climb |
| Max bank | 60° |
| Pitch range | 25° up, 30° down |
| Turn rate | `28°/s × tan(bank)`, capped at 45°/s |
| Smoothing time constant | 0.15 s for bank, 0.20 s for pitch |
| Altitude | 6 to 120 m above ground |

- Banking turns the plane by itself. No rudder, stalling, throttle or landing.
- **Soft ground protection:** below 12 m, ease the nose up. A tree or ground hit costs 20 armor and bounces the plane upward. It is never an instant crash.
- Beyond 450 m from the railway, show a "Return to the train" arrow. At 600 m, turn the plane back automatically.
- Fixed 60 Hz simulation step with interpolated rendering. Clamp long frames to 0.1 s.

## 5. Controls

### 5.1 Tilt permission

- Needs HTTPS.
- If `DeviceOrientationEvent.requestPermission` exists (iOS), call it **directly inside the Start tap handler**, before any `await` or timer.
- If it is denied, or no usable event arrives within 1 s, switch to drag steering and say so in one line.

### 5.2 Tilt math

Do not use raw beta and gamma as pitch and roll. They jump when the phone is upright in landscape, which is how people will hold it. Convert to a gravity "up" vector first:

```js
// beta, gamma and screenAngle in radians
function tiltFromSensor(beta, gamma, screenAngle) {
  const ux = -Math.cos(beta) * Math.sin(gamma);
  const uy =  Math.sin(beta);
  const uz =  Math.cos(beta) * Math.cos(gamma);
  const c = Math.cos(screenAngle), s = Math.sin(screenAngle);
  const sx = ux * c - uy * s;
  const sy = ux * s + uy * c;
  return {
    roll:  Math.asin(Math.max(-1, Math.min(1, -sx))), // + = clockwise
    pitch: Math.atan2(uz, sy)  // 0 = upright, 90° = flat, screen up
  };
}
```

`screenAngle` is `screen.orientation.angle`, falling back to `window.orientation`.

Unit-test with these values (degrees):

| beta | gamma | screen angle | roll | pitch | Meaning |
|---|---|---|---|---|---|
| 0 | 0 | 0 | 0 | 90 | Flat on a table |
| 90 | 0 | 0 | 0 | 0 | Portrait, upright |
| 0 | -90 | 90 | 0 | 0 | Landscape, upright |
| 30 | -90 | 90 | 30 | 0 | Landscape, 30° clockwise |
| 0 | -89 | 90 | 0 | 1 | Just before the raw jump |
| 180 | 89 | 90 | 0 | -1 | Just after it, still continuous |

### 5.3 From tilt to flight

- Average the first 0.5 s after Start as the neutral position, so any grip works. Recalibrate on resume, on screen rotation and from a Recenter button on the pause screen.
- Turn clockwise = bank right. Top edge toward you = nose up. Top edge away = nose down. Include an Invert pitch option.
- Dead zone 2°. 30° of phone roll gives full bank, and 20° of phone pitch gives full pitch.
- Low-pass filter of about 0.06 s. Sensitivity setting from 0.5× to 2×.
- `?debug=1` shows raw angles, roll, pitch, fps, triangles and draw calls. I will check both landscape directions on my phone.

### 5.4 Touch and desktop

- **Right thumb:** hold FIRE for cannons. **Left thumb:** tap ROCKET.
- **Drag mode:** drag anywhere outside the buttons to steer. Let go and the plane levels out.
- **Desktop:** arrows or A/D bank, Up/Down pitch, Space fires, Shift launches a rocket, P or Esc pauses.
- Best in landscape, but portrait must work too, because many phones have rotation locked.
- Touch targets at least 48 px, inside the safe area. Block scroll, zoom, text selection and long-press menus on the game surface.
- Request a screen wake lock where available. Pause when the page is hidden.

## 6. World

- Terrain is one deterministic height function `h(x, z)` from a level seed, flattened near the railway and road. The mesh and collision both use it.
- Terrain in 64 m chunks, built a little at a time as the plane moves. Draw distance about 600 m, hidden by haze.
- The railway is a smooth curve through the valley, with a road that sometimes runs beside it.
- **Trees:** instanced, placed by seeded noise, kept clear of the rails and road. At most 700 visible, using the simple version beyond 150 m.
- **Shadows:** a projected shadow under the plane, which helps judge height, plus dark blobs under trees and vehicles. No shadow maps in version 1.

## 7. Weapons

- **Cannons:** unlimited. 10 rounds/s, alternating wings, 8 damage each, 300 m/s, visible tracers. They overheat after 4 s of steady fire and cool in 2 s.
- **Rockets:** 8 per level, 80 damage, 5 m blast radius, 140 m/s, slight drop.
- Crosshair marks where rounds meet, 200 m ahead of the nose.
- **Aim assist:** bend rounds up to 2.5° toward a target near the crosshair. On for touch, off for desktop.
- A small lead marker shows where to aim at the moving train in levels 1 and 2 only.

## 8. The train

- 1 locomotive plus wagons, all following the railway curve at the level's speed.
- **To win:** destroy the locomotive **and** the required number of wagons before time runs out. Time is up when the train reaches the tunnel at the end of the line.
- Destroying the locomotive stops the train. The clock keeps running.

| Part | HP | Notes |
|---|---|---|
| Locomotive | 300 | Vents steam below half health |
| Boxcar | 100 | |
| Coal car | 120 | |
| Tanker | 80 | Explodes and does 80 damage to each neighbor |
| Flak wagon | 120 | Shoots back |
| Tank (on road) | 80 | Bonus target, 300 points |

- Destroyed wagons burn, smoke and stay coupled as wrecks. No derailment physics.

## 9. Levels

Keep all level settings in one data table so I can tune them without touching the code.

| # | Name | Train speed | Time | Wagons (needed) | What makes it harder |
|---|---|---|---|---|---|
| 1 | First Snow | 8 m/s | 150 s | 6 (3) | Straight track, open snow, nothing shoots back |
| 2 | Pine Bend | 11 m/s | 140 s | 7 (4) | Gentle curves, forest on one side |
| 3 | Flak Run | 13 m/s | 130 s | 8 (4) | 1 flak wagon, trees on both sides |
| 4 | Two Tunnels | 15 m/s | 130 s | 8 (5) | The train hides in two short tunnels, 1 flak wagon |
| 5 | Whiteout | 17 m/s | 120 s | 9 (5) | Falling snow, view cut to 300 m, 2 flak wagons |
| 6 | Night Express | 20 m/s | 120 s | 10 (6) | Dusk light, sharp curves, 3 flak wagons, train speeds up when hit |

- Track length = train speed × time, so the clock and the tunnel always agree. In level 6 the speed-up is 10% in short bursts, and the clock shows the actual time left.
- **Fair by design:** every level needs at least three clear stretches of 8 s or more where the train is fully visible.
- Finishing a level unlocks the next. After level 6, **Endless** mode repeats with a new seed, 5% more train speed each round (up to 28 m/s), and up to 4 flak wagons.

## 10. Damage and score

- 100 armor, restored between levels. At zero, the plane trails smoke, the level ends, and one tap retries it.
- Flak bursts give a 0.6 s warning puff ahead of the plane, then do 12 damage within 8 m. Flying straight gets you hit, and turning avoids it.
- **Score:** wagon 200, locomotive 500, tank 300, 10 per second left, 5 per armor point left.
- 1 to 3 stars per level: win, win with half the time left, win with 75+ armor.
- Save stars, best scores and settings locally, wrapped in `try/catch`.

## 11. Screen, sound and performance

- **HUD:** armor, rockets, wagons left, time, score, crosshair, pause, and an arrow to the train when it is off screen.
- **First 10 seconds of level 1:** a small phone icon tilts to show how to steer. No other tutorial.
- **Sound (Web Audio, started by the Start tap):** engine that follows speed, cannons, rocket, explosion, flak, train whistle. Mute button, remembered.
- Reduce-motion option: no camera shake and softer flashes, on by default when the system asks for it.
- Smoke and fire are flat, see-through puffs from a fixed pool of 200.
- Instance trees and wagons. Under 80,000 triangles and 80 draw calls per frame. No per-frame allocations in the main loop.
- Cap device pixel ratio at 2. If frame time stays above 20 ms for 2 s, step down to 1.5, then 1, then halve the trees.
- Handle a lost WebGL context.

## 12. Build phases

**Phase 1: flying looks and feels right**
Terrain, forest, sky, haze, Il-2 with stars and camouflage, chase camera, tilt, drag and keyboard. A train drives along the track but cannot be hit yet.
*Done when:* the tilt tests pass, a screenshot shows the same kind of scene as the reference picture, the plane is recognizable as an Il-2 from behind, and it holds 30+ fps on my phone.

**Phase 2: level 1 is fun**
Cannons, rockets, train damage, explosions, HUD, sound, win, lose and retry.
*Done when:* I can start, win and replay level 1 on my phone.

**Phase 3: all six levels**
Level table, curves, tunnels, flak, tanks, snowfall, dusk, level stars, winter paint, saving, Endless mode.
*Done when:* every level can be finished, and an automated check confirms the clear stretches in section 9.

**Phase 4: polish**
Performance scaling, comfort options, arcade card, README section.
*Done when:* the page loads with no console errors and runs smoothly on my phone.

Keep the tilt math, height function, track curve and level checks free of browser code, and test them with Node's built-in test runner. No packages.

## 13. Not in version 1

Enemy planes, bombs, landing, stalls, plane upgrades, multiplayer, online scores, accounts, analytics, gamepad support and derailment physics.

## 14. Decide after Phase 1

- Tilt sensitivity, and whether full bank at 30° of tilt is comfortable
- Camera distance
- Tree count compared with frame rate
- Final name

`````

</details>
