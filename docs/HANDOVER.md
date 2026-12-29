# Handover

Where the work stands, for whoever (or whichever Claude session) picks it up next. Read `docs/PLAN.md` for the design; this is the state of play.

## Set up
Needs Git, Node 22 or newer and npm 11.10 or newer (`npm install -g npm@11`; older ones are refused on purpose).

```bash
git clone -b feat/living-world https://github.com/at0mw/emberhold.git
cd emberhold
npm ci
npm run dev
```

## Branches
| Branch | What |
|---|---|
| `main` | What friends play. **Pushing or merging to it publishes to GitHub Pages at once**, so only do that when the owner asks. itch.io is uploaded by hand. |
| `feat/stories` | Round one, finished: jobs, story book, burrows, plus the glare fix and save export. |
| `feat/living-world` | Round two, "stage one" below: built and tested, not yet played by the owner. |
| `feat/living-woods` | "Stage two" below, on top of `feat/living-world`: built and tested, not yet played by the owner. Current work. |

New branches are named `<type>/<short-slug>`.

## What is left
The owner wants to play once **all** the plans are built, not after each stage.

1. **Stage one: endless hold.** Done: endless and peaceful, seasons, happenings, ageing, goals, Great Hearth, spring, deposits that run out, upkeep, drums, speed keys, save export and import, buildings that change with the age.
2. **Stage two: living woods** (PLAN rounds three and four). Done: regrowth, replanting, felling areas, the Arboretum and Synthesiser, and woods that people and raiders can walk through and hide in. Rules in `src/sim/woods.ts` and `src/sim/domes.ts`, numbers in `WOODS` and `ARBORETUM`.
3. **Stage three: what lies below** (PLAN round five). Quests, collapsing burrows, and facing whatever sends the raiders.
4. **Stage four: walls** (PLAN round seven). Asked for by the owner: several kinds of wall, solid and much tougher, apart from thermal barriers. Wooden ones also give spare wood a use.
5. **Stage five: hard nights, and mornings after** (PLAN round eight). From the owner: raids are easy behind cannons and walls, yet a failed defence cannot be stopped. Harder nights, raids that end at dawn, long dark storms, and storehouses that raiders steal from, so that a breach is first of all a setback. Build after walls, since the two must be balanced together.
6. **Stage six: achievements** (PLAN round six). Asked for by the owner; the list of ideas is a first draft for them to choose from. Comes after the others, since some are about woods, burrows and walls.
7. **Then** a final balance pass, a long playtest, and a build for the owner with a short list of what is new.

## Decisions already made
- Half the point is a beautiful hold that looks after itself in a harsh world, like RimWorld. There is no ten-night mode, and only losing the hold ends a game.
- Growth must be wanted for reasons the player can see, never hidden taxes. No forced micromanagement and no death spirals.
- The first nights stay gentle for new players.
- Beating what sends the raiders never forces the raids to end: the player chooses, and can change their mind.
- People raised in the hold never pair up. Couples only form between people who arrived as adults.
- The existing sounds are loved: add, do not replace. Wind may be louder zoomed in and in blizzards, but never deafening. Drums only while burrows stir, never over the raid's start.
- Keys 1, 2 and 3 set the speed. Shift and a number builds.
- Roads are quick to lay, but a villager has to lay them.
- Fights must stay readable: glow is capped, and flashes fade even in plan mode and while time is stopped.

## Balance, as measured by bots
Share of holds alive at day 10 / 20 / 40, 60 games each:

| Style | Alive |
|---|---|
| Seven people behind walled cannons, first age | 95 / 68 / 0% |
| Small hold (12 or so) that arms and advances | 98 / 95 / 85% |
| Steady grower | 100 / 92 / 80% |
| Careful explorer | 100 / 98 / 97% |
| Villagers left entirely to themselves (40 games) | 82 / 42 / 38% |

Separately, 20 games each to day 21: a hold that keeps adding defences survived 18, one that stops after the first ten days or so survived 3.

After stage two, against the version before it with the same bots and seeds:

| | Before | After |
|---|---|---|
| Alive at day 20, 30 games each: grower / small hold / explorer | 29 / 28 / 28 | 25 / 30 / 27 |
| Alive at day 45, grower, 16 games | 13 | 13 |
| Alive after the first two weeks, 28 games | 28 | 28 |
| Average tick in a crowded battle, 6 runs each | 0.87 ms | 0.80 ms |

## Not tuned or not checked
- **Running out of steel for good is what sinks most holds that stall**, before stage two and after. If the nearest wrecks are used up before a Depot stands beside one, nobody walks to those further out, steel stays at nothing and wood piles up in thousands. 5 of 12 holds left to themselves in peace ended that way (4 of 12 before). First thing for the balance pass.
- The bot never builds an Arboretum, clears or replants. Only one or two games were measured with an Arboretum: more trees were left standing, and wood was plentiful either way.
- **Villagers left to themselves run out of food** by day 10 in about half of those games. The bot never sets priorities or targets, but this is the first thing to watch in real play.
- Growers and explorers are safer than intended at day 20 (aim: 70-85%).
- After about day 40 stores pile up again and little needs them.
- Seven people in the first age never see day 40. A small hold must at least arm and advance; check that this feels fair.
- Nobody died of sickness in measured games: perhaps too mild.
- New sounds were measured, never heard. Only Chrome on a Mac was tested.
- Saves in progress from `feat/stories` do not load here (save version 5), nor do those from `feat/living-world`. Past stories do.
- The workshop and pylon do not change with the age yet.

## How it is built
- `src/shared` is the contract: agree types and numbers there first, then build simulation, looks and interface against it in parallel, in separate folders.
- `src/sim` is headless, deterministic for a seed and runs at 20 Hz. Views read state and send commands. No external assets.
- `tests/bot.ts` plays through the public commands only. Use `createBot(h, { settled: true })` for endless games; without `settled` it stops building after its fixed opening plan and is overrun around day 18.
- Dev builds expose `window.emberhold` with the simulation, session, stage and controller.
- `npm test` takes a couple of minutes. Timeouts on a busy computer are not proof of a fault: rerun alone first.
- Bump the save version when the state changes shape.
