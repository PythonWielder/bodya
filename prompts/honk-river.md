# Honk River: how it was prompted

[Play it](https://www.bodya.com/honk-river/) · [All prompts](README.md)

Honk River was the first game on the site, built on December 18, 2026. There was no spec.

## The original prompt

> lets create placeholder for playful arcade collections site bodya.com with first game being shoot em up river ride style of game with either canoe or kayak types select for scrolling type of river game with funny obstacles (canada goose or ducks being one, seeing as i live in Fort Wayne, if possible pulling river data such as basic topography from USGS like https://dashboard.waterdata.usgs.gov/app/nwd/en/, is this possible in theory

## The rounds

One prompt and two additions, both sent while the first version was being built:

| Message | What it changed |
|---|---|
| The prompt above | The game, the river data and the front page |
| "obviously i want serverless setup via AWS with sites deployed from my git" | Hosting: plain files, published by a push to GitHub |
| "i have to leave for several hours, keep iterating on the game, make sure it is mobile friendly when playing in browser, with controls similar to DRG:Survivor - use finger anywhere on the screen to guide boat" | The floating joystick, balloons that aim themselves on touch screens, a full-screen river on phones, and more testing |

It went live in commit `e1cc6ac`. Later the same evening its art, sounds and joystick moved into shared files so other games could use them (`88a1d84`).

## What came out wrong

The transcripts hold no corrections from Dan about how this game plays. What went wrong was found by Claude, using simulated players and screenshots:

- The start was too hard, so obstacles were spaced out and each beaver dam now repairs one bump.
- The final boss was too easy, so it takes more hits.
- The geese were too small, and two map labels covered the river.
- No simulated run had reached the finish, so the winning screen was tested separately.

Playing with a keyboard is still harder than playing by touch. Simulated players won most runs with touch aiming, and about 1 in 7 with keyboard-style straight throws.

## Who decided what

**Dan decided:**
- A scrolling river shooter with a choice of canoe or kayak, set in Fort Wayne, with geese and ducks in the way.
- To use real USGS data, if it was possible.
- Steering with a finger anywhere on the screen, and the game it should feel like.
- No servers.

**Claude decided:**
- The route: about 18 miles of the St. Marys and Maumee, with real bends and bank heights.
- That today's river flow should set the speed of the current, with a stand-in when the gauges can't be reached.
- Water balloons as the weapon.
- The rest of the obstacles, the coney dogs, the power-ups and the final boss, the Goosefather.
- How the two boats differ, and scenery that follows the season.
