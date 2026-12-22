<div align="center">

# 🪿 bodya.com

**Three small browser games that show what you can build by prompting an AI agent, and host for almost nothing.**

[![Check and deploy](https://github.com/PythonWielder/bodya/actions/workflows/deploy.yml/badge.svg)](https://github.com/PythonWielder/bodya/actions/workflows/deploy.yml)

### [▶ Play it at bodya.com](https://www.bodya.com)

| [![Honk Express: a low-poly plane chasing a train at sunset](site/snowline/cover.webp)](https://www.bodya.com/snowline/) | [![Honk River: a red kayak heading for Canada geese](site/honk-river/cover.png)](https://www.bodya.com/honk-river/) | [![Honk Pong: a goose flying between two paddles](site/honk-pong/cover.png)](https://www.bodya.com/honk-pong/) |
|:---:|:---:|:---:|
| **Honk Express**<br>Tilt the phone to fly, stop the train before the tunnel | **Honk River**<br>Paddle 18 real miles through Fort Wayne at today's water flow | **Honk Pong**<br>Ping-pong, but the ball is a goose |

</div>

This project shows how far a person with an idea, an AI agent and a few cloud basics can get. Dan Sharlay did the prompting, and [Claude Code](https://claude.com/claude-code) wrote the code. Each game proves something different:

| Game | What it shows |
|---|---|
| **Honk Express** | 3D with no libraries and no image, model or sound files in the game, flown by tilting the phone |
| **Honk River** | A level built from federal survey data, running at today's real river flow |
| **Honk Pong** | Two players on one phone, or a computer opponent that misjudges more as the goose speeds up |

The games are a joke. The engineering isn't: live government data that fails gracefully, a river built from survey data, infrastructure as code, and deployments with no stored credentials.

## How it was prompted

[`prompts/`](prompts/) has the real prompts for each game, what came out wrong, and who decided what:

- [Honk Express](prompts/snowline.md): a few short prompts, turned into a spec by Claude and built in four phases
- [Honk River](prompts/honk-river.md): one long sentence and two additions
- [Honk Pong](prompts/honk-pong.md): one sentence

## The project

| At a glance | |
|---|---|
| **Runtime** | Plain HTML, CSS and JavaScript. No framework, no dependencies, no build step |
| **Size** | Honk River is about 25 KB compressed, including 18 miles of river |
| **Hosting** | Private S3 bucket behind CloudFront, defined in CloudFormation |
| **Delivery** | Push to `main`, live in about a minute, no AWS keys stored in GitHub |
| **Monthly cost** | About $0.05: the AWS forecast for December 2026, for the whole account and not just this site |
| **Live data** | U.S. Geological Survey river gauges |

**Contents:** [How it was prompted](#how-it-was-prompted) · [Architecture](#architecture) · [Deployment](#from-a-push-to-a-live-page) · [Live data](#live-data-that-is-allowed-to-fail) · [The river](#turning-a-real-river-into-a-level) · [Honk Express](#honk-express-3d-with-no-libraries) · [Decisions](#decisions-and-trade-offs) · [Security](#security) · [Runbook](#runbook) · [Development](#development)

## Architecture

```mermaid
flowchart LR
    player(["🛶 Player's browser"])

    subgraph aws["AWS"]
        direction LR
        cf["CloudFront<br/>HTTPS and caching"]
        fn["CloudFront Function<br/>/honk-river → index.html"]
        s3[("S3 bucket<br/>private")]
        cf -. "runs on each request" .-> fn
        cf -- "signed request" --> s3
    end

    subgraph gov["Public data"]
        direction LR
        usgs["USGS<br/>river flow"]
    end

    player -- "pages and games" --> cf
    player -- "front page and Honk River" --> usgs

    classDef sky fill:#9ccfee,stroke:#1a2747,color:#1a2747
    classDef land fill:#cfe5ae,stroke:#1d2a24,color:#1d2a24
    classDef boat fill:#cf3421,stroke:#1d2a24,color:#ffffff
    class cf,fn,s3 sky
    class usgs land
    class player boat
```

The browser does all the work. AWS only hands out files, and the live readings go straight from the agency to the player, so there is no server to run, patch or get paged about at 3 a.m.

## From a push to a live page

```mermaid
sequenceDiagram
    autonumber
    actor dev as Developer
    participant gh as GitHub Actions
    participant sts as AWS sign-in (STS)
    participant s3 as S3
    participant cf as CloudFront

    dev->>gh: Push to main
    gh->>gh: Check pages and local links
    alt Something is broken
        gh-->>dev: Stop. Nothing is published
    else All good
        gh->>sts: Signed token: "this repo, main branch"
        sts-->>gh: Temporary credentials
        gh->>s3: Sync site/
        gh->>cf: Refresh the cache
        cf-->>dev: Live
    end
```

Pull requests run the checks but never reach the deploy job. Third-party actions are pinned to exact commits, so a changed tag can't slip new code into the pipeline.

## Live data that is allowed to fail

Public APIs go down, return blanks and serve old readings. A game should never wait for one.

```mermaid
flowchart LR
    start["Game opens,<br/>already playable"] --> ask["Ask the agency for<br/>the latest reading"]
    ask --> ok{"Can we<br/>trust it?"}
    ok -- "Yes" --> live["Use it, and show<br/>the real number"]
    ok -- "No" --> stand["Use a stand-in value<br/>and say so on screen"]

    classDef good fill:#cfe5ae,stroke:#1d2a24,color:#1d2a24
    classDef alt fill:#f2c078,stroke:#1d2a24,color:#1d2a24
    class live good
    class stand alt
```

The rules live in one file, [`site/shared/gauge.js`](site/shared/gauge.js). A reading is trusted only if it arrives within 8 seconds, is present and valid, and is recent enough to count as "now".

| Where | Source | What it changes | Too old after |
|---|---|---|---|
| Front page | USGS gauge 04182000 (St. Marys) | A small label with the flow and its time. No trustworthy reading, no label | 24 hours |
| Honk River | USGS gauges [04182000](https://waterdata.usgs.gov/monitoring-location/USGS-04182000/) (St. Marys) and [04182900](https://waterdata.usgs.gov/monitoring-location/USGS-04182900/) (Maumee) | Speed of the current and width of the river | 24 hours |

River flow can vary enormously between a dry spell and a flood, so the game uses a logarithmic scale and clamps it. High water is exciting, not unplayable:

```math
\text{speed} = \mathrm{clamp}\left(0.8 + 0.25 \log_{10}\frac{\text{flow}}{100},\ 0.7,\ 1.4\right)
```

## Turning a real river into a level

Honk River follows the St. Marys and Maumee from a gauge near Fort Wayne to New Haven. [`tools/build_river.py`](tools/build_river.py) turns federal survey data into one small file, using only the Python standard library.

```mermaid
flowchart LR
    nldi["River path<br/>NLDI / NHDPlus"] --> line["Resample<br/>every 50 m"]
    sites["Gauge locations<br/>NWIS"] --> trim["Trim between<br/>two gauges"]
    line --> trim
    trim --> bends["Remove the long curves,<br/>keep the local bends"]
    trim --> elev["Look up the water<br/>and both banks<br/>3DEP elevation"]
    bends --> out["river-data.js<br/>578 points"]
    elev --> out

    classDef src fill:#9ccfee,stroke:#1a2747,color:#1a2747
    classDef done fill:#cfe5ae,stroke:#1d2a24,color:#1d2a24
    class nldi,sites,elev src
    class out done
```

The tricky part is that a real river wanders in every direction, while the game always scrolls up. The script averages the heading over a long stretch to find the general direction, then subtracts it. What's left is the wiggle you steer through. The water drops about 21 feet along the way, and the bank heights on screen are real.

## Honk Express: 3D with no libraries

Honk Express is a third-person WebGL 2 game about 100 KB in size. It has no libraries, no build step and no image, model or sound files: every mesh is built in code, the camouflage, red stars and tail number are drawn in the shader, and every sound is synthesized.

- **Tilt to fly.** The phone's gravity direction is turned into screen-relative roll and pitch, so any grip and either landscape side work, and the 0.5 s after Start sets the neutral position. iOS asks for motion permission inside the Start tap. A drag stick and the keyboard are the fallbacks.
- **One world function.** The land, railway, road, tunnels and trees all come from a seeded height function `ground(x, z)`, so the mesh and the collisions always agree. Terrain is built in 64 m chunks a few per frame, into one pooled buffer drawn in a single call.
- **Cheap shadows.** A 512 px top-down map collects tree blobs and the projected shapes of the plane and train, and the ground samples it. There are no real shadow maps.
- **A budget it keeps.** Under 80,000 triangles and 40 draw calls a frame, no allocations in the main loop, and the pixel ratio capped at 2. If frames stay over 20 ms for 2 s, it steps down to 1.5, then 1, then half the trees.
- **Fair by test.** `node --test tests/snowline.test.js` checks the tilt maths, that every level's land is deterministic and flat beside the rails, that track length equals train speed times time, and that every level and Endless round has three clear stretches of 8 s or more where the whole train is in the open.
- **Tuning.** All level settings are one table, `LEVELS` in `site/snowline/core.js`.

## Decisions and trade-offs

| Decision | Why | What it costs |
|---|---|---|
| **No backend** | No accounts or shared scores means nothing for a server to do | High scores live in one browser, and there's no global leaderboard |
| **Browsers call the USGS directly** | No proxy to run, and no keys to protect | Every visit is a new request. With heavy traffic, I'd put a cached endpoint in between |
| **No framework or build step** | What's in `site/` is exactly what's served, and it should still run years from now | No type checking or bundling, and shared code needs discipline |
| **River data built ahead of time** | Rivers don't move between visits, so players never wait for it | Changing the route means running a script |
| **Browsers recheck every file** | Players don't get stuck on an old script after an update | One small extra request per file on repeat visits |
| **Honk Invaders retired** | It proved nothing the river game didn't: its live wind repeated the point of the live river flow | One game fewer. It's still in the Git history |
| **Infrastructure applied by hand** | The pipeline can publish files, but can't change its own permissions or the hosting | Infrastructure changes take a manual step |

## Security

- **No stored AWS keys.** GitHub proves its identity with OpenID Connect and gets temporary credentials.
- **One repository, one branch.** AWS only accepts this repo's `main` branch. The role can list, write and delete files in this one bucket and refresh this one distribution. Nothing else.
- **Private storage.** All public access to the bucket is blocked, and only this CloudFront distribution can read it.
- **HTTPS only,** with TLS 1.2 or newer and standard security headers (HSTS, `nosniff`, frame protection).
- **No personal data.** No accounts, cookies or analytics. Scores and the sound setting stay in the player's browser.

## Runbook

| Situation | What to do |
|---|---|
| **Publish** | Push to `main` |
| **Undo a bad release** | `git revert <commit>`, then push |
| **Publish again without a change** | Run **Check and deploy** by hand from the Actions tab |
| **Check failed** | The log names the page and the missing file. The live site is untouched |
| **A game says it can't reach the gauges** | Nothing to fix here. It's running on stand-in values until the agency is back |
| **Change the infrastructure** | Edit `infra/template.yaml` and update the CloudFormation stack by hand in `us-east-1` |
| **Certificate** | Renews by itself while its DNS validation records exist. Don't delete them |

## Development

```bash
python -m http.server 8000 -d site   # play locally at http://localhost:8000
python scripts/check.py              # the same check the pipeline runs
node --test tests/snowline.test.js   # Honk Express's tests, also run by the pipeline
python tools/build_river.py          # only to change the river route
```

```text
site/                 exactly what gets published
├── index.html        the arcade front page
├── honk-river/       kayak or canoe down the St. Marys and Maumee
├── honk-pong/        one or two players
├── snowline/         Honk Express, under its working title: core.js (testable maths), models.js, game.js
└── shared/           birds, boats, sounds, joystick, river gauge and layout
infra/template.yaml   S3, CloudFront and the deploy role
scripts/check.py      link checker
prompts/              how each game was prompted
tests/                Node tests for Honk Express's maths
tools/build_river.py  river data builder
```

**Add a game:** put it in `site/<name>/index.html`, then link it from the front page and `site/sitemap.xml`. It's served at `/<name>/`.

> [!NOTE]
> A change in `site/shared/` affects every game, so play all three before pushing. The automated check covers pages and links, not gameplay.

<details>
<summary><b>Tuning notes and cheats</b></summary>

**Honk River**
- A finger anywhere on the screen is a floating joystick. Balloons aim themselves, and never at tubers.
- The banks follow the visitor's month. Preview one with `/honk-river/?month=7`.
- Boats, dams, points, power-ups and the boss are constants in `game.js`. `HONK` in the browser console exposes the running game.

**Honk Pong**
- `FASTER` is how much the goose speeds up per paddle hit.
- `misjudge()` and `brain()` set how good the Goosefather is.
- With two players, each finger controls the paddle on its own half of the screen.

**Honk Express**
- `/snowline/?debug=1` shows tilt readings, frame rate and the triangle count, and opens every level. Add `&level=4` to pick one (7 is Endless).
- `SNOWLINE` in the console exposes the running game.

</details>

<details>
<summary><b>First-time setup</b></summary>

1. Create the CloudFormation stack from `infra/template.yaml` in `us-east-1`. The account needs GitHub's OpenID Connect provider first.
2. Set `GitHubSubject` to the repository and branch allowed to deploy, and `CertificateArn` to an issued certificate for the domain.
3. Copy the stack outputs into three GitHub repository variables: `AWS_ROLE_ARN`, `BUCKET` and `DISTRIBUTION`.
4. Point the domain at the CloudFront address from the stack outputs.

</details>

---

<div align="center">

Made in Fort Wayne, Indiana, by [Dan Sharlay](https://dan.sharlay.com) with [Claude Code](https://claude.com/claude-code).<br>
River data is public, courtesy of the USGS.

**No geese were soaked.**

</div>
