# How the games were prompted

Dan Sharlay did the prompting, and [Claude Code](https://claude.com/claude-code) wrote the code. Honk Express shows the process best, so this page follows that one. Prompts are quoted as typed.

## Honk Express

**1. A rough idea.** It started in the Claude mobile app with a few short prompts. They weren't saved, but from memory they were along the lines of:

> make it look like IL-2 game with limited demo case of hitting a train

**2. A spec.** Claude turned that into a written spec with firm limits: no libraries, no image, model or sound files, and four phases with a stop after each.

**3. A build, with cost in mind.** The spec went to Claude Code with one line:

> can we do this on bodya.com (keep low cost in mind, so don't blow up AWS) snowline-spec.md

**4. A correction from real use.** The first phase went live unlinked. The controls followed the spec and passed every test, but flying it showed they were the wrong way round:

> the up and down is counterintitive, swap it

An option to flip them already existed. That wasn't enough, because everyone else would still start with the wrong default:

> no, go ahead and reverse so default is corrected

**5. A question that shaped the design.** Before any weapons were built:

> how would one control bombs and guns and rockets? is there way to make this intuitive

The answer was two large thumb pads in the bottom corners, so nobody has to look down to find a button. Bombs were left out.

**6. The rest.** Six levels, flak, tunnels, weather and a mode for slower phones followed in two more phases. The first commit and the finished game were about two and a half hours apart.

**7. A better name.** The spec called it Snowline, which is still its web address. The next day it became Honk Express, to match the other two.

## The other two

Both came from a sentence.

**Honk River**

> lets create placeholder for playful arcade collections site bodya.com with first game being shoot em up river ride style of game with either canoe or kayak types select for scrolling type of river game with funny obstacles (canada goose or ducks being one, seeing as i live in Fort Wayne, if possible pulling river data such as basic topography from USGS like https://dashboard.waterdata.usgs.gov/app/nwd/en/, is this possible in theory

**Honk Pong**

> third game should be hong pong, probably oriented vertically for easier mobile experience, where canada goose is being passed between two paddles making honking sound on each bounce, to make it harder goose should slightly accelerate on each bounce

There was a fourth game, Honk Invaders. It was cut because it proved nothing the river game didn't.
