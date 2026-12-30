# Handover

Where the work stands, for whoever (or whichever Claude session) picks it up next. Read `docs/PLAN.md` for the design; this is the state of play.

## Start here
Everything planned is built. The owner has begun the long playtest, and what they found so far is answered on `feat/sleep-and-build-menu` (PLAN round twelve). **What comes next is more of that playtest.**

1. Set up as below, start the server and open the page.
2. To carry on a game from another computer, export it there and import it here. It is not in Git.
3. Play, and note what feels wrong. A Claude session picking this up should wait for those notes, or ask for them, before changing the balance.

**What to watch for while playing**
- Does sleep read well, or do people turn in too often? Is a Furnace Age from about day 4 still too soon, and does it feel like a choice?
- Do raids feel tense or tiring? Is there enough steel in the first ten days? Is a small hold of about ten people treated fairly?
- Do villagers left to themselves run out of food in the first ten days?
- Is the Sickbay worth its place, and do warm guards on heated walls make a difference in winter? Bots measured neither.
- Which studies are dull, and do the five ages look different enough?
- Which achievements to keep.

**Known and not fixed**
- "Deep Winter tomorrow" in the dial is slightly cut off during a raid on a window 1440 wide.
- Not tried: a long dark with a full raid on screen, and a browser whose storage is really full.

**For the owner to decide**
- When friends get this version. That means merging to `main`, which publishes at once.
- Until then, whether to take only the fix for the crash at a birth to the friends' version.
- Whether to add an easy mode. Not a priority; hard stays the default.

## Set up
Needs Git, Node 22 or newer and npm 11.10 or newer (`npm install -g npm@11`; older ones are refused on purpose).

```bash
git clone -b feat/sleep-and-build-menu https://github.com/at0mw/emberhold.git
cd emberhold
npm ci
npm run dev -- --port 5181 --strictPort
```

Then open http://localhost:5181. If the folder is there already: `git fetch`, `git switch feat/sleep-and-build-menu`, `git pull`, `npm ci`.

Git does not carry games in progress: they live in the browser, separately for each port. To take one along, use **Export** in the pause menu or beside any save in the list, and **Import** on the title screen. Saves of version 8 to 11 can be opened.

## Where it stopped
On 30 December 2026: stage three, the Mine, research with the five ages, walls, saves to go back to, hard nights, achievements, the final balance and the six extra studies are finished, with no work half done.

- **Next:** let the owner try the walls, the Study, the five ages, the saves, the hard nights, the achievements, the final balance and the extra studies (`feat/more-research`), then a long playtest.
- **Last checks**, on a Mac: all 322 tests and the production build. On a busy computer a few slow tests can pass their 5 seconds; they passed when run again. Walls were dragged out, closed with a gate, damaged and rebuilt in all three materials in a real browser, in a staged situation only. The six extra studies were looked at in a staged hold on day 38, with part of a great raid at the walls.
- **Stage three was played in staged situations only:** collapsing a burrow, the King rising, dying and being loaded from a save, sealing and opening. No long game, and not on a Mac.

## Working rules from the owner
- Never push or merge to `main` unless asked. No pull request unless asked.
- One branch per stage, on top of the last.
- Finish and measure a stage before the next, and say plainly what was not checked.

## Branches
| Branch | What |
|---|---|
| `main` | What friends play. **Pushing or merging to it publishes to GitHub Pages at once**, so only do that when the owner asks. itch.io is uploaded by hand. |
| `feat/stories` | Round one, finished: jobs, story book, burrows, plus the glare fix and save export. |
| `feat/living-world` | Round two, "stage one" below: built and tested, not yet played by the owner. |
| `feat/living-woods` | "Stage two" below, on top of `feat/living-world`: built and tested, not yet played by the owner. |
| `feat/what-lies-below` | "Stage three" below, on top of `feat/living-woods`: built and tested, not yet played by the owner. |
| `feat/steel-mine` | Iron veins and the Mine, on top of `feat/what-lies-below`: built and tested, not yet played by the owner. Its Mine shortcut, Shift M, hides the big map; fixed on `feat/research` (now Shift I). |
| `feat/research` | The Study and four lines of research, on top of `feat/steel-mine`: built and tested, not yet played by the owner. |
| `feat/walls` | Solid walls, gates and the Walls line of research, on top of `feat/research`: built and tested, not yet played by the owner. |
| `feat/five-ages` | "Stage seven" below, on top of `feat/walls`: built and tested, not yet played by the owner. |
| `feat/saves` | "Stage eight" below, on top of `feat/five-ages`: built and tested, not yet played by the owner. |
| `feat/hard-nights` | "Stage five" below, on top of `feat/saves`: built and tested, not yet played by the owner. |
| `feat/achievements` | "Stage six" below, on top of `feat/hard-nights`: built and tested, not yet played by the owner. |
| `feat/balance` | The final balance pass, on top of `feat/achievements`: built and tested, not yet played by the owner. |
| `feat/more-research` | Six more studies and the Sickbay, on top of `feat/balance`: built and tested, now being played by the owner. Merged into `main` locally, not pushed. |
| `feat/sleep-and-build-menu` | What the first playtest asked for (PLAN round twelve), on top of `main`. Current work. |

New branches are named `<type>/<short-slug>`.

## What is left
The owner wants to play once **all** the plans are built, not after each stage.

1. **Stage one: endless hold.** Done: endless and peaceful, seasons, happenings, ageing, goals, Great Hearth, spring, deposits that run out, upkeep, drums, speed keys, save export and import, buildings that change with the age.
2. **Stage two: living woods** (PLAN rounds three and four). Done: regrowth, replanting, felling areas, the Arboretum and Synthesiser, and woods that people and raiders can walk through and hide in. Rules in `src/sim/woods.ts` and `src/sim/domes.ts`, numbers in `WOODS` and `ARBORETUM`.
3. **Stage three: what lies below** (PLAN round five). Done: quests, collapsing burrows, the Hollow King, and the choice to seal the burrows or leave them open. Rules in `src/sim/below.ts` and `src/sim/quests.ts`, numbers in `BURROWS.collapse`, `answerOn`, `DEEP` and `QUEST`.
4. **Stage four: walls** (PLAN round seven). Done, but for braces and heated faces, which are now research in round eleven. Asked for by the owner: several kinds of wall, solid and much tougher, apart from thermal barriers. Wooden ones also give spare wood a use.
5. **Stage five: hard nights, and mornings after** (PLAN round eight). Done; how it works and what was measured is in PLAN. Hard by default; an easy mode may come later. From the owner: raids are easy behind cannons and walls, yet a failed defence cannot be stopped. Harder nights, raids that end at dawn, long dark storms, and storehouses that raiders steal from, so that a breach is first of all a setback.
6. **Stage six: achievements** (PLAN round six). Done; how they work and what was left out is in PLAN. Asked for by the owner, who left the choice of them open. Going back to a save does not rule them out, and One Fire has three of its own.
7. **Stage seven: research and five ages** (PLAN round nine). Done: five ages, 25 studies in ten lines, plans found in the wilds; numbers and what was left out are in PLAN. Saves from before are converted (`fromThreeAges` in `src/sim/save.ts`). Played by bots and in staged situations only. Asked for by the owner: Ember, Furnace, Lantern, Fusion and Aurora, with most upgrades researched one by one instead of coming with the age. Suggested before stage four, since walls become a line of research.
8. **Stage eight: saves to go back to** (PLAN round ten). Done; how it works is in PLAN. Not tried with a browser that is really full, nor with a long game's many saves. Asked for by the owner: named saves made by hand, with a list to load from, and a hard mode, One Fire, with a single save that is deleted when the hold falls.
9. **The final balance pass** (end of PLAN). Done. **Next** is the owner's long playtest. An easy mode may follow.
10. **More to study** (PLAN round eleven). Done: six studies, one of which opens the Sickbay; what they do and what was measured is in PLAN.

## Decisions already made
- Half the point is a beautiful hold that looks after itself in a harsh world, like RimWorld. There is no ten-night mode, and only losing the hold ends a game.
- Growth must be wanted for reasons the player can see, never hidden taxes. No forced micromanagement and no death spirals.
- The first nights stay gentle for new players.
- Beating what sends the raiders never forces the raids to end: the player chooses, and can change their mind.
- People raised in the hold never pair up. Couples only form between people who arrived as adults.
- The existing sounds are loved: add, do not replace. Wind may be louder zoomed in and in blizzards, but never deafening. Drums only while burrows stir, never over the raid's start.
- Keys 1, 2 and 3 set the speed. Shift and a number builds.
- Building never uses whoever is selected: B opens the menu, and the best builder free comes. Soldiers are on Shift V.
- Blizzards never harm buildings. Nothing should wear down in a way the player cannot answer.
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

Stage three, fights staged beside a burrow:

| | Result |
|---|---|
| Collapsing a burrow, up to day 12 | 3 rifles are enough |
| Days 25 to 40 | 6 are enough; 3 or 4 are all lost |
| Day 60 | 9 are enough; 6 are not |
| The Hollow King, 6 to 16 rifles alone | lost |
| 8 rifles, 2 Walkers | won 1 of 4 |
| 12 rifles, 3 Walkers | won 4 of 4, with 4 to 9 of 15 still standing |
| Alive at day 20, grower, 16 games, before and after | 16 and 16 |

Iron veins and the Mine, 32 raided games each to day 40, before and after:

| | Before | After |
|---|---|---|
| Holds lost | 5 | 3 |
| Of those, dead with no steel and thousands of wood | 4 | 0 |
| Lost by day 16 | 1 | 2 |
| Steel in store on day 40, median of the living | 3,436 | 559 |

Research, 48 raided games each to day 25, the same maps:

| | No Study | Study, blast shells | Study, piercing bolts |
|---|---|---|---|
| Holds lost | 5 | 4 | 4 |
| Days in the first age | 6.8 | 6.8 | 6.8 |

That bot builds its Study once the Furnace Age is under way. Building it first, for the same wood, kept holds in the first age about four days longer, so the in-game hint waits as well.

Walls, 48 raided games each to day 15. The finished timber ring was a gift on day 6, so its price is not in these numbers:

| Cannons | Wall | Lost | Buildings lost a game |
|---|---|---|---|
| 7.5 tiles out | none | 4 | 7.1 |
| 7.5 tiles out | 10 tiles out | 3 | 6.5 |
| 7.5 tiles out | 11 tiles out | 7 | 6.9 |
| 7.5 tiles out | 13 tiles out | 7 | 5.7 |
| 7.5 tiles out | 17 tiles out | 10 | 5.8 |
| 10 tiles out | none | 13 | 4.2 |
| 10 tiles out | 13 tiles out | 7 | 3.5 |

A few games either way are noise. Doubling the wall's health changed nothing that could be told from it. The walled-in style (`bunker`), 24 games each: all lost by day 35, behind barriers or behind walls.

Guards on top of the wall against the same guards on the ground, the same 48 maps:

| Cannons, wall | Guards | Lost | Deaths a game | Buildings lost a game |
|---|---|---|---|---|
| 7.5 and 10 tiles out | on the ground | 3 | 3.2 | 6.9 |
| 7.5 and 10 tiles out | on top | 6 | 2.0 | 5.9 |
| 10 and 13 tiles out | on the ground | 6 | 2.8 | 3.5 |
| 10 and 13 tiles out | on top | 8 | 3.4 | 2.7 |

Fewer buildings lost, and fewer deaths behind the nearer wall, but no holds saved. Before guards came down for raiders inside the walls it was 20 lost instead of 6 with the wall at 13: that rule matters.

## Not tuned or not checked
- **Walls:** stone and plate have hardly been measured, only timber. More people died with a wall than without, mostly those the bot itself sends out while raiders stand at the gate.
- **The Sickbay and warm guards** were only tried in tests and staged situations. Steam mains also slow raiders a little on warm roads.
- **Research is new.** It did no harm by day 25, but a gain was not shown either, nor one kind of shot being better than the other. All eight steps are known by about day 25 with one or two scholars; more lines will fill the days after.
- The bot takes on quests but never goes out for them, never collapses a burrow and never calls up the King. How those feel over a long game, and whether their rewards are worth it, only play will tell.
- **Mines are new.** The bot uses up wrecks close by before it digs. Turning to the Mine at once, with wrecks still near, cost holds their first guns: 4 of 32 lost by day 16 instead of 1 or 2. Villagers choosing for themselves simply go to the nearer of the two, so watch the first ten days in real play.
- Peaceful holds still pile up thousands of steel and wood by day 40. Research (stage seven) is meant to use it.
- Villagers do staff the Arboretum when wood is short, and leave it when there is plenty. A feller brings in about twice as much wood a minute as somebody in the dome, so at no wood at all the first few go to the slower source.
- The bot never builds an Arboretum, clears or replants. Only one or two games were measured with an Arboretum: more trees were left standing, and wood was plentiful either way.
- **Villagers left to themselves run out of food** by day 10 in about half of those games. The bot never sets priorities or targets, but this is the first thing to watch in real play.
- Growers and explorers are safer than intended at day 20 (aim: 70-85%).
- After about day 40 stores pile up again and little needs them.
- Seven people in the first age never see day 40. A small hold must at least arm and advance; check that this feels fair.
- Nobody died of sickness in measured games: perhaps too mild.
- New sounds were measured, never heard. Only Chrome on a Mac was tested.
- Saves in progress from `feat/stories` do not load here (save version 8), nor do those from any other earlier branch. Past stories do.
- The workshop and pylon do not change with the age yet.

## How it is built
- `src/shared` is the contract: agree types and numbers there first, then build simulation, looks and interface against it in parallel, in separate folders.
- `src/sim` is headless, deterministic for a seed and runs at 20 Hz. Views read state and send commands. No external assets.
- `tests/bot.ts` plays through the public commands only. Use `createBot(h, { settled: true })` for endless games; without `settled` it stops building after its fixed opening plan and is overrun around day 18.
- Dev builds expose `window.emberhold` with the simulation, session, stage and controller.
- `npm test` takes about four minutes. On a slow computer the crowded battle in `tests/playthrough.test.ts` can miss its 1 ms by a hair, and did so without stage three too. Timeouts on a busy computer are not proof of a fault: rerun alone first.
- Bump the save version when the state changes shape.
