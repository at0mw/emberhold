# Emberhold: plan

**Pitch.** Age of Mythology's base-building, in Frostpunk's weather. One hold, one fire, and a winter that does not end by itself.
There is no rival base: the frozen climb out of burrows around the hold every nightfall.

## Pillars
1. **Warm vs cold.** Everything you build glows amber; everything else is blue, dark and moving. Heat melts snow, so your territory is literally visible.
2. **Heat is territory.** Workers slowly freeze outside heat zones and retreat to warm up. Habitats, domes and barracks only run when warm. Heat burns coal, so expansion has a running cost.
3. **Every night is a deadline.** Waves arrive at nightfall from announced directions. Blizzards shrink your warm zone at the worst times, and each day is colder than the last.

## Core loop
Gather (wood, coal, steel, food) → extend heat with pylons → domes and habitats grow the population → turrets, barriers and troops → survive the night → advance the Core's age.

## Twists on the genre
- **The frozen hunt heat.** They path to the warmest things you own, so a forward pylon doubles as bait.
- **Heat slows them.** Fighting on your own warm ground is an advantage.
- **Thermal barriers** let your people through but not the frozen.
- **God powers become Core powers**: Overdrive (heat now, coal later) and Orbital Flare.
- **Ages become Core tiers**: Ember → Furnace → Fusion.

## Architecture
`src/shared` is the contract. The simulation is headless, deterministic for a seed, fixed at 20 Hz, and imports nothing from the DOM or three. Views only read state and send commands.

| Workstream | Owns | Delivers |
|---|---|---|
| Simulation | `src/sim`, `tests` | map gen, heat, economy, pathfinding, combat, waves, tests |
| Environment | `src/render/environment` | camera, terrain with melting snow, blizzard, day/night, post-processing |
| Entities | `src/render/entities` | building, unit, enemy and node models, animation, combat effects |
| Interface | `src/ui`, `src/input`, `src/audio` | HUD, selection, orders, placement, minimap, sound |
| Integration | `src/main.ts`, `src/shared` | wiring, playtest, balance |

## Settlers
The hold is a handful of named people, not a workforce. Losing one should hurt.

- **Founders.** Pick 5 of 10 generated people, each with looks, a past, skills and traits. Rerolls are free.
- **Outfits, not units.** Anyone can take a rifle at the Core or Armoury, or pilot a walker, and later stand down. Skill, traits and morale decide how good they are. Nothing trains people from thin air.
- **Homes.** Habitats have 4 beds. People are housed automatically (couples and children together) and can be reassigned by hand. Workers go home at dusk unless ordered otherwise (curfew).
- **Families.** Housed adults who arrived in the hold may pair up; a warm, fed couple (a woman and a man) can raise children, who grow up in a few days. Those raised in the hold never pair up.
- **Orbit.** Between births, call a pod and choose one of three passengers.
- **Downed, not dead.** People fall before they die and can be saved for a short while. Those lost are remembered by name.
- **Look inside.** Zoom in close and roofs melt away to show who is home.
- **Domes too.** Greenhouses are 4 x 4 with room for 6, and their glass melts away up close to show who is farming.
- **Simple on purpose.** Costs are still paid from the shared stock; nobody hauls materials to building sites.

## A nicer hold
- **Paving.** Drag out roads and squares; villagers lay them very quickly, tile by tile. People walk faster on it and choose it; the frozen gain nothing.
- **Parks and lantern trees.** Comfort for homes and workplaces nearby, which lifts morale and with it work and fighting.
- **Grows with the age.** Boardwalk, then cobbles, then a heated causeway; parks and trees grow richer too. No upgrading by hand, and the bonuses rise with the looks.

## Time to think
- **Freeze.** Space stops time without a menu; everything can still be looked at and ordered.
- **Plan.** F freezes time, shows the tile grid and lets the player outline buildings and roads for free, even of later ages. Outlines are saved, and are only ideas until approved.
- **Approve.** One, some or all. Approved outlines are paid for and built in order by whoever is free, as the stock allows.

## The wilds
- **Four times the land.** 192 x 192 tiles. Waves still gather WAVE_RADIUS from the Core, so defending feels the same; distance is for exploring.
- **Unexplored until seen.** People reveal land as they walk, and it stays revealed. Nothing can be ordered, built or seen in land nobody has explored.
- **Worth the walk.** Shelters to relight, supplies, stranded survivors, radio masts, and dens guarded by sleeping packs. Right-click one to send people.
- **Dangerous.** The deep wilds are colder, packs wake when people come near, and help is far away. Shelters are the stepping stones.
- **Optional.** A hold can get by without going far; exploring is the faster, riskier way to grow.

## Saving
One save, in the browser: at each dawn, from the pause menu and when the page is left. The title offers Continue. A lost hold clears it. The save, past stories and settings can be exported to a file and imported elsewhere.

## A guard from the start
One founder lands with a rifle, chosen on the founder screen (the best shot by default), so the first night is no surprise.

## Round one: a hold that runs and remembers (built)
- **Priorities.** Every villager ranks wood, coal, steel, food and building from 1 (first) to 4 (last), or never. One click makes a job their main one; the roster has the full grid. Newcomers start with what they are good at.
- **They find the work.** A workplace with room first, then the nearest safe source, then their next choice. Direct orders always win, and they go back to work afterwards. Curfew and the cold still come first, and nobody goes into the wilds unasked.
- **Day shift, night watch.** Riflemen and pyros help with the work by day, a little slower, and are back at their posts before the burrows open. Anyone can be kept on guard all day instead. Walkers only fight.
- **Targets.** "Keep at least 200 coal": while short, suitable people switch to it.
- **A dying fire, not a switch.** Clear warnings when coal is running low or will not last the night. Once it is gone, pylons fade first and the Core glows on for over a minute: time to save the hold, if you act.
- **Story book.** Births, couples, deaths, raids, ages and discoveries write themselves into a book, a page a day, with names and pasts. It is saved with the game and can be kept when the game ends.
- **Burrows.** Raiders climb out of fixed holes that glow and rumble before nightfall. They cannot be blocked or built on. As they stir, slow drums sound from the deep and stop just before the raid begins. Raiders look the part: hunched, tusked, frostbitten, in scrap armour.

## Round two: a hold that lasts (built, being tuned)
The game no longer ends at night ten. Only losing the hold ends it; every goal is optional, and play always goes on after one is reached.

- **What it is about.** Half the point is making a beautiful hold that works and looks after itself in a harsh world. Challenge serves that; there is no ten-night mode.
- **Two ways to play.** Endless (default) and Peaceful (no raids).
- **The first Deep Winter** is the first great milestone: a celebration and a big page in the story book, then life goes on.
- **A reason to grow.** More people, skills and ages must be wanted, not just possible: nearby seams and wrecks run out (steel for good comes from a Mine on an iron vein, slower and paid for in wood), winters eat into the stores, bigger holds need tending, and each age opens ways to live without the wilds.
- **Raids that rise and fall.** Sized by the hold's people and wealth rather than growing every night, with quiet spells and occasional great raids.
- **Seasons.** Mild stretches to build in, then a deep winter to prepare for.
- **Surprises.** Traders, refugees, sickness, a lost expedition, a wedding.
- **Room to grow.** A higher limit than 40 people as far as speed allows. Slow ageing, which can be turned off, so generations can follow one another.

### Great goals
- **A hold that thrives.** Twenty-five people, all housed, fed, warm and content, with stores in hand, for days on end.
- **The Great Hearth.** At the highest age, a monument built in stages. Each stage warms more land and draws a bigger raid.
- **Bring back spring.** Relight old heat towers across the map. Each thaws its land for good: snow gives way to green and the woods return. Progress is visible on the whole map. Works with regrowth (round three). The nearest towers can be relit at once; those further out need stages of the Great Hearth, so home and expeditions take turns.

## Round three: living woods (built)
- **Regrowth.** A felled tree leaves a stump, which sprouts after a few days if grown trees stand within five tiles, never within three of a building or road. A forest felled to the last tree is gone unless replanted, or until a relit tower thaws the ground: there the woods come back by themselves, and faster.
- **Felling areas.** Drag over woods to mark them for clearing. They go before other trees, roots and all, so nothing grows back.
- **Replanting.** Drag over open ground to have saplings planted, for a little wood each. They work as outlines in plan mode too. Nobody fells a young tree unasked, and buildings and roads may replace one.
- **Arboretum.** A second-age dome giving slow, steady wood and a little morale. In the third age it becomes a Synthesiser: synthetic wood pressed from plant fibre with heat, so wood competes with food and coal. Villagers who put wood first work there before going to the trees. It presses only while food and coal are both plentiful, or above what the player said to always keep, and is a plain Arboretum otherwise.

## Round four: forests to walk into (built)
- **Walkable woods.** Slow ground instead of a wall, with the canopy fading around your people as roofs do.
- **Cover.** Harder to see and hit inside, but shorter range. Raiders get the same, so clearing the trees by your walls is a real choice.
- **Risks.** Pathfinding, speed and balance. Measured against the version before: a tick takes as long as it did, and as many holds survive (see `docs/HANDOVER.md`).

## Round five: quests and what lies below (built)
- **Collapse a burrow.** Take a party down to quieten one side for a few nights. The others send more, and it is dug open again, so raids never dry up.
- Quests can use burrows, forests and sites, and are told in the story book.
- **Face what sends them.** A late expedition down a burrow to whatever drives the raiders. Winning is a great victory, never a forced end to raids: the player then chooses to seal the burrows for peace, or leave them open and keep fighting. The choice can be changed later.

## Round six: achievements (done)
Small honours for playing in different ways. They celebrate what happened and never steer anyone away from the hold they want to build.

- **Kept across holds.** Earned once and remembered in the browser beside past stories, and part of the same export and import. Losing a hold loses none.
- **Told, not totted up.** Each names the people and the day that earned it, writes a line in that hold's story book, and shows briefly without stopping play.
- **Looks only.** No bonuses, nothing locked behind them, and none that need a loss, harm to your own people or endless repetition.
- **Every way to play.** Peaceful holds can earn most of them; those about raids say so. A few stay hidden until earned.
- **Where to find them.** A shelf in the story book, with progress for those that count something.

**As built.** 31 of them, listed with what each takes in `src/shared/achievements.ts` and noticed in `src/sim/achievements.ts`. Three hidden, three for One Fire.

- **In the hold and in the browser.** Each hold keeps what it did itself (`state.achieved`), so its story is whole. The browser keeps the first time across all holds (`readHonours` in `src/storage.ts`) and only then shows a note. Going back to a save loses none.
- **Told once.** Those the book tells of anyway (goals, weddings, ages) get no second line; the rest do, in `src/sim/story/feats.ts`.
- **The shelf** opens from the title, the menu, the story book and the note itself. Time stands still while it is open. Progress is that of the hold being played.
- **Older saves** catch up at once with what can still be seen of the past, in one note and without new lines in the story. Trees planted before are not counted.
- **Left out:** three generations under one roof, since people raised in the hold never pair up; and a felled forest grown back, which became forty trees planted.

**Measured:** six bot games of 45 days, the same before and after, ended exactly alike, so nothing in the game has changed. Those holds earned 14 to 18 each. "Every window lit" came on the first cold morning in all of them at twenty people, and asks for forty since. Not earned by any bot, and seen only in tests or not at all: the great goals after thriving, the burrows, One Fire, the trees and the walls.

## Round seven: walls (first part built)
Built: the wall in timber, stone and plate, the gate, the Walls line of research, visible damage, and guards who go to a wall under attack. Settled along the way:

- One kind of wall, rebuilt everywhere in the better material once the Study has it, instead of three to choose from.
- The stretch that would shut people in or out goes up as a gate by itself, and the pointer says so beforehand.
- Walls do not count towards the size of a raid. They did at first, and a finished ring drew far bigger raids: a hidden tax.
- A wall beyond the reach of the guns is worse than none, because raiders gather there in safety. The description says to build within reach.

- Riflemen and pyros stand guard on top, one to a stretch. They stand on a timber walkway behind the wall, covered to the chest, not on its narrow top. They reach 2.5 tiles further, only stalkers can climb up to them, and those do half the harm. If the wall falls, so do they. They keep the post every night, shoot from it without chasing, and come down by themselves only for raiders inside the walls.

- The walkway is built with the wall, on the side of the Core. Where that guess is wrong, as round an outpost, "Swap side" in the wall's panel moves it along the whole straight run. Building it by hand was considered and turned down as clutter (agreed with the owner).

Braces and heated faces come with round eleven, as research.

Asked for by the owner: more kinds of wall, with solid walls apart from thermal barriers and far tougher. Today the Thermal Barrier (1,000 health, 8 steel) is the only wall there is, and does every job.

- **Walls stop, barriers burn.** A wall is solid to everyone, your own people too, and takes far more punishment than a barrier. A Thermal Barrier stays the clever one: your people pass through, the frozen burn on it, and it recharges, but it gives way much sooner.
- **Kinds of wall.** First ideas, all numbers to be measured:

| Wall | Age | Made of | For |
|---|---|---|---|
| Palisade | Ember | Wood | Cheap and quick, and a use for spare wood |
| Stone and iron wall | Furnace | Steel and wood | The backbone of a hold, with several times a barrier's health |
| Plated wall | Fusion | Much steel | Stands up to breakers and great raids |
| Gate | Ember, better with its wall | As the wall beside it | Opens for your people, shut to the frozen, weaker than the wall |

- **Easy to live with.** Dragged out in lines like barriers and roads, joined at corners, planned as outlines, and raised in place to the next kind instead of torn down. Nobody may be walled in or out by mistake: say so before it is built.
- **Damage you can see.** Health shows as cracks and gaps as well as a bar. Walls do not mend themselves; builders see to them, worst first.
- **Never a way to win by sitting still.** Raiders go for gates and weak spots, and breakers for walls. A small hold behind a ring of walls must still have to grow, so this is measured against the walled-in style in `docs/HANDOVER.md`.
- **Comes by research**, one of the lines in round nine, which is best built first.
- **To settle with the owner:** which kinds, and whether people can stand guard on top.

## Round eight: hard nights, and mornings after (built)
From the owner, playing with cannons and walls: raids are still a bit easy, and when a defence does fail nothing stops the fall. It is on or off. The aim is the ground in between: nights that hurt, and holds that limp on and recover.

- **Dawn ends the raid.** Today a raid lasts until its last raider is dead, whatever the hour. Instead, sunlight burns the frozen and the husks run for the nearest burrow, fast, dying on the way if they are slow. Losing the wall then means holding on until morning, not losing everything. Breakers and champions may stand the light a little longer.
- **Harder nights to match.** Dawn alone would make raids easier. So more of them come, sooner after dusk, and they go for weak spots rather than the guns: gates, dark corners, whatever stands outside the light. Cannons and walls should be a good answer, never the whole one.
- **The long dark.** A night is short, under a minute of a two and a half minute day. Ordinary nights keep that length: they get harder, not longer (agreed with the owner). Rare storms, forecast a day ahead, black out the sun and stretch the night, and the raid with it. Those are the nights to prepare for.
- **A breach sets you back first.** Raiders who break in wreck and steal rather than march straight on the Core: a dark house, a burned dome, supplies carried off. Losing the whole hold stays possible, as the worst case: when nobody stops them and the Core itself falls.
- **Stores that hold things.** Today supplies are one number that belongs to nowhere, so there is nothing to steal. Storehouses, grown out of the Depot, will hold them for real: each has room for so much, shows how full it is, and where it stands matters.
  - Raiders make for them, take what they can carry and run for a burrow. Bring one down on the way and it drops the load, to be fetched back. What reaches the burrow is gone.
  - A storehouse that falls spills part of what was in it. The rest is lost.
  - So stores want walls, light and guards of their own, and a choice: all in one strong place, or spread about.
  - The Core keeps a small reserve that cannot be stolen, enough coal and food to get through a night, so that one raid never freezes everybody. The owner may prefer that nothing is safe.
  - No new chores: villagers fill the nearest store with room by themselves, and the top bar still shows the total.
- **A morning after.** After a bad night comes a calmer day or two to mend and tend the wounded. `breather` in `src/sim/waves.ts` does some of this already; it must be shown to the player, and enough to matter.
- **Told fairly.** How long until dawn is always on screen in a raid, and the story book remembers who held on.
- **How to know it works.** Count nights with real losses that the hold outlived, not only holds lost: today there are few of them. The first three nights stay gentle.

**As built.** Raids in `src/sim/waves.ts` and `raids.ts`, flight and targets in `enemies.ts`, theft and fetching in `loot.ts`, where goods lie in `src/shared/stores.ts`.

- **Supplies are still one total.** Where they lie is worked out from it: the reserve in the Core first, then evenly in the storehouses up to their room (300 in the first age, 1200 in the last), and the rest in heaps by the Core. Heaps are quicker to rob. Nobody has to haul between stores.
- **Only ordinary husks steal.** Each takes about 3% of what lies where it stands, 8 to 45. Once 35% of what there was at dusk has been taken they stop, and turn to breaking things. A storehouse that falls loses half of what was in it.
- **Dropped goods** lie for two days. The nearest villager free to go fetches them, by day or once it is safe.
- **At dawn** nobody else climbs out, and those about run half as fast again and burn after 2 seconds of sun, champions after 14, breakers after 18. Those that burn or get away are nobody's kill.
- **The long dark** comes once a year from the second year and twice from the fourth. Night falls at 0.34 of the day, and raiders keep climbing out through the extra time. It is never quiet: a hold that was badly hurt just before gets a small raid.

Measured with bots, 18 games of each kind to day 40, before and after. A hard night is one with somebody killed or three buildings gone; hard nights, deaths, buildings and supplies are for holds still standing at the end.

| Kind of hold | Still standing | Hard nights of raids | Killed | Buildings lost | Supplies carried off |
|---|---|---|---|---|---|
| Grows steadily | 17, now 18 | 17 of 30, now 14 of 21 | 6, now 11 | 116, now 152 | 0, now 1200 |
| Explores as well | 17, now 15 | 16 of 28, now 16 of 23 | 30, now 34 | 68, now 95 | 0, now 1160 |
| Stays at ten people | 11, now 10 | 9 of 28, now 12 of 25 | 19, now 22 | 22, now 41 | 0, now 630 |

There are fewer raids, probably because a bad night now buys more quiet ones. No hold fell before day 21.

- **Settled with the owner:** the Core keeps a small reserve that cannot be stolen. The game as it comes is meant to be hard; an easy mode may be added later, and is not a priority.

## Round nine: research and five ages (built)
From the owner: the ages run out far too soon for a game with no end, and the best thing about them, watching everything upgrade, might be better as something you research directly. Agreed: both. **Research improves one thing at a time; five ages are the rarer, bigger moments** when the whole hold changes.

Measured before this round, 8 games played by the bot: 7 reached the last of today's three ages between day 9 and day 19, usually about day 14, or some 35 minutes at normal speed. The eighth had not by day 20.

### The five ages
The names are agreed with the owner; what each age opens is a first draft. Days are aims for a steady player, to be measured, and at normal speed a day is two and a half minutes.

| Age | From about | The hold becomes | Opens |
|---|---|---|---|
| **Ember** | Day 1 | A camp around a fire: timber, canvas, boardwalk | What there is today, a small Study, palisades |
| **Furnace** | Day 6 | A working town: iron, brick, chimneys, cobbles | Deeper seams, faster Mines, Mech Workshop, Arboretum, Orbital Flare, stone and iron walls |
| **Lantern** (new) | Day 18 | A place worth living in: glass, warm lamps, gardens, lit streets | Finer homes and domes, richer parks, better care for the wounded, lights that show raiders sooner |
| **Fusion** | Day 38 | Clean and bright: white plate, glowing seams, heated causeways | Synthesiser, plated walls, heavier Walkers, the Great Hearth, the way down to the Hollow King |
| **Aurora** (new) | Day 60 to 80 | The winter answers to you: light in the sky, snow drawing back | The last stage of the Great Hearth, softening a storm, the greatest works |

- **An age is earned.** It asks for goods, a number of finished researches from the age before, and one deed out of several, such as a Deep Winter survived, a number of people, or something brought home from the wilds. A choice of deeds, so that small or peaceful holds can always advance.
- **An age is a moment.** The Core changes, and with it the look of the hold as a whole. The hold stops to watch, and the story book gives it a page.
- **Nothing is taken away.** Reaching an age never makes what you have worse, and staying in one is a fair choice.

### Research
- **One thing at a time, and you see it.** Each finished step changes the look of what it improves, everywhere in the hold, with no upgrading building by building. Never a bare "+2%".
- **Done by people.** Villagers study in the Study, a building of its own (agreed with the owner) that needs heat and grows with the ages. A new skill, learning, and the trait Quick learner make some better at it. It is a job like any other in the list of priorities.
- **Paid in goods too.** Wood, coal, steel and food in amounts that matter late, so that full stores have a use.
- **Some is found.** Wrecks, expeditions and neighbours' favours bring home plans that cannot be worked out at home. A hold that never explores misses a few extras, never the way to the next age.
- **A few real choices.** Now and then two steps exclude each other for that hold, so the next hold can be different. Said clearly before choosing.
- **No chore.** One thing is studied at a time, others can be lined up, and running out of ideas to study is announced once.

**Built:** the Study, learning, the research panel (Shift R) and 25 steps in ten lines. Numbers in `RESEARCH`, rules in `src/sim/research.ts`.

| Line | Ember | Furnace | Lantern | Fusion | Aurora |
|---|---|---|---|---|---|
| Homes | Iron stoves | Thick walls | Proper kitchens | | |
| Heat | Taller pylons | Banked fires | | | Storm rings (plans in a radio mast) |
| Streets and parks | | Cobbled roads | Lamplit streets | Heated causeways | Shining ways |
| Domes | | Grow lamps | Double glass | Pressed wood | |
| Digging and hauling | Steel tools | Sledges | | | |
| Mines | | Steam winches | | Deep borers | |
| Care | Fur-lined coats | | Field dressings | | |
| Armour | | Breastplates | | Heavy Walkers (plans in a frozen den) | |
| Guns | Long barrels | *Either* Blast shells *or* Piercing bolts | | | |
| Walls | | Stone walls | | Plated walls | |

What an age asks for is in `TIERS`, and the words for it in `src/shared/ages.ts`: goods, so many things studied (5, 13, 21), and any one of its deeds. The Furnace Age asks for goods alone.

Left out here and now planned: see round eleven.

### What moves
- **Improvements that come with the age today** move to research: roads, comfort, and buildings changing one by one. The Core's own reach and heat stay with the age.
- **The Great Hearth** and the **Hollow King** stay with Fusion, now the fourth age. Only the last stage of the Hearth waits for Aurora.
- **The Synthesiser** becomes a step of research in Fusion.
- **Walls** (round seven) become a line of research, so this round comes first.

### After the last age
No list of research lasts for ever, and endless small numbers would be dull. What carries a long game from there is great works, harder winters, quests, achievements, and the families themselves.

### Watch out for
- **Raids grow with the age today** (`src/sim/raids.ts`), which punishes advancing. With five ages that must be rebalanced, so that research clearly pays for the danger it brings.
- **Steel running out for good** already sinks holds that stall. Research that costs steel would make it worse, so that is fixed first or together with this.
- **No falling behind for ever.** A slow hold must still be able to catch up, and the first days stay as simple as they are: research appears once there is a Study.
- **Saves.** Games in progress will not carry over unless they are converted; decide which before building.

**How to know it works.** Bots of every style in `docs/HANDOVER.md` reach each age near the days above, none reaches Aurora before day 50, a small hold can still advance, and as many holds survive as before. Then a long game played by hand.

**Measured** with bots over some 60 games of 40 to 66 days, against the same games before this round:

- Furnace from day 4, Lantern usually by day 15 to 35, Fusion day 25 to 45, Aurora from day 61. None got to Aurora sooner in the last setting. Most holds are a little quicker to Lantern and Fusion than the aims above.
- Ordinary and exploring holds survive as before (22 of 24 against 23 to day 40, counted before the last small changes to costs; and 20 of 20 against 19 to day 45), and lose fewer people.
- Holds of about ten people survive as before (20 of 30 against 21), but few of these bots ever save the steel to advance. The rules let them. Round eight should make their nights less final.
- A hold that never builds a Study stays in the Furnace Age.

**To settle with the owner:** the looks of the ages, and which further lines of research to keep.

## Round ten: saves to go back to, and a mode without them (done)
From the owner: the game may well get harder, so a player who makes a mistake and loses should be able to go back to an earlier save. Saving is done by hand, as in RimWorld. A hard mode does without: lose the hold, and it is gone.

**As built.** `src/library.ts` holds every save but the running game's own, which stays in the small storage (`src/storage.ts`) because leaving a page leaves no time for the larger one. Loading puts the chosen save in the running game's place and opens the page anew. `src/ui/saves.ts` is the list.

- **Keys:** Shift S saves at once (asked for by the owner, who did not want function keys), Shift L opens the list. Neither fires while something is being placed, nor while S is held to move the view.
- **What is kept for each hold:** every named save; the last three quick saves, dawns and "where you left off". Of holds not being played, one dawn. When there is no room only old dawns give way.
- **Leaving a hold keeps it.** Loading, a new game and an import put the running hold in the list first, and ask again if it cannot be kept.
- **One Fire** is `state.oneFire`, apart from endless and peaceful, so either can be played with it. Its list shows other holds only. Leaving it for another hold keeps it as a single save, which moves back out of the list when it is carried on.
- **The shelf** has one story for each hold. It is put there when the hold falls, not only when let go as planned below, so that closing the page at the end loses nothing; falling again replaces it.

The plan it was built from:

- **Save when you like.** From the pause menu, under a name of your own or one made for you ("Day 23, 18 people"). As many as there is room for.
- **A list to choose from.** On the title screen and in the pause menu: name, day, people, age, when it was saved, and a small picture of the hold. Load, rename, overwrite, delete and export each. Overwriting and deleting ask first, and so does loading over a game that has moved on since.
- **The dawn save stays**, in a place of its own beside those made by hand, so that a closed tab or a crash never costs more than a day. It never overwrites a save made by hand.
- **When the hold falls**, the end screen offers the saves of that hold as well as a new game. Losing no longer deletes anything.
- **Hard mode is called One Fire** (settled with the owner). No harder than any other hold (agreed with the owner): raids and winters are the same, there is just no going back. Chosen when a hold is founded, said plainly there, and fixed for that hold. It keeps one save, written at dawn, on leaving and whenever the player asks, always over the last. It can only be carried on from, never gone back to. When the hold falls that save is deleted, and only the story remains, marked as a hold with one life.
- **The story keeps up.** Going back also takes the story book back to that day. A hold goes on the shelf of past stories once, when the player lets it go, not at every loss.
- **Room.** Saves move from the browser's small text storage to its larger one (IndexedDB), as a few would fill the first. When there is no room, say so, and never drop a save made by hand to make some.
- **Honest limits.** Somebody determined can copy files in their own browser. Hard mode is a promise to oneself, not a lock. Its export moves the hold elsewhere, and stays in hard mode.

Best built before or with round eight, so that harder nights arrive together with a way back.

**Settled with the owner:** going back to a save does not rule out achievements. One Fire gets a few of its own.

## The final balance (done)
Raids stopped being nights to remember and became a grind: from about day 14 nearly every one of them hurt the bots badly. Three things in `src/sim/raids.ts` and `enemies.ts` were behind it, and are changed.

- **The most a raid can be worth** now applies to what the hold draws, before the sort of night and how the last nights went are counted in, and again at the end. Before, a hold of fifty overshot it so far that easing off did nothing, and a small raid could come close to a great one.
- **Raids ease off further** for a hold that keeps being badly hurt (`PRESSURE.least` from 0.55 to 0.35). They grow with good nights as before.
- **Mines draw raiders far less.** They stand far out, fell in nearly every raid, and without steel no gun is built again.

Bots on 40 fresh maps, 8 for each style, before and after:

| Kind of hold | Alive on day 50 | Buildings lost, days 31 to 40, storehouses aside |
|---|---|---|
| Grows steadily | 5, now 8 | 69, now 30 |
| Explores as well | 6, now 6 | 34, now 27 |
| Walls, guards on top | 5, now 6 | 30, now 6 |
| Stays at about twelve people | 3, now 5 | 17, now 10 |
| People find their own work | 6, now 6 | 64, now 38 |
| All | 25, now 31 | |

Eight games a style is few: only the total and the buildings say much. The buildings are for holds still standing. Still so: bots rarely have a night without any damage after day 10, small holds are the likeliest to fall, and no bot reached the Aurora Age by day 60, for which the King has to be beaten.

## Round eleven: more to study (done)
Asked for by the owner. Six more studies, each one seen in the hold once it is known. Numbers are in `RESEARCH`, `NIGHT_STOVES`, `STEAM_MAINS`, `SICKBAY`, `SEARCHLIGHT`, `braceShare` and `HOT_WALLS` in `src/shared/config.ts`.

| Study | Age | What it does | What you see |
|---|---|---|---|
| Night stoves | Furnace | A home that loses its heat stays warm for 75 seconds, one night, then needs 90 seconds of warmth to bank up again | A brick stove outside every home, red while they live on it |
| Nursing | Furnace | Opens the Sickbay: four beds where the ill and badly hurt go by themselves, mend twice as fast and pass no fever on. Nobody has to work there | A white house with a lamp and a green eave |
| Steam mains | Lantern | Roads that touch warm ground carry warmth up to 12 tiles on, less and less | Brass hatches in the road, breathing steam |
| Searchlights | Lantern | Trees hide nobody within 14 tiles of an Autocannon, and it reaches 1 tile further | A lamp on every Autocannon |
| Timber braces | Lantern | Walls and gates take half the harm from breakers and four fifths from the rest | Struts behind every wall |
| Heated faces | Fusion | Each blow at a wall burns the raider for 4% of its health, down to half, for 0.3 coal. Guards on top stay warm. Goes cold at 80 coal | Glowing grilles along every wall |

- **Aurora still asks for 21 studies.** There were 22 to be had before it, so hardly a choice; now there are 28.
- **Barriers keep their place.** They burn deeper, cost no coal, mend themselves and let your people through.
- **People told to stay in bed by day now do.** They were not lying down before, so fevers healed more slowly than the text promised.
- **Saves** of version 8 to 10 still open; this is version 11.

**Measured** with bots. 40 walled holds to day 35, on the same maps: 38 alive before, 38 after. Few of those reach Fusion, so walls were also tried on one great raid on day 38, 40 times each:

| Known | Harm to walls and gates, half the cannons | One cannon in eight |
|---|---|---|
| Neither | 3930 | 4774 |
| Heated faces | 3878 | 4542 |
| Braces | 2600 | 3477 |
| Both | 2560 | 3313 |

Braces do a good deal, the burning little: few raiders last long enough at a wall. No hold was lost and no wall fell in any of these, so none of it decides a raid. The bot never builds a Sickbay, and warm guards were not measured.

Beside this, small things for the hand: leafing through people one by one with [ and ] or the arrows on their card (done).

## Round twelve: after the first playtest (built)
Asked for by the owner after playing.

- **Sleep means something.** Everyone has rest, 0 to 100, on their card. Below 25 they work slower and take themselves to bed at any hour, and get up by themselves once rested. A bed is quickest, a floor or the fireside slower. An order given to somebody already tired keeps them up, until at 0 they pass out: in the warm they sleep it off where they lie, in the cold they go down and have to be fetched. Standing watch and fighting hardly tire anyone, and guards sleep by day so as to last the night. Rules in `src/sim/sleep.ts`, numbers in `REST`.
- **A Build menu.** B or the button in the corner, with nobody selected. The best builder free comes, skill counting for more against distance than before. Whoever happens to be selected is never taken for it; right-clicking a site still sends somebody in particular. If everyone is on the player's own orders, the game says so. Roads and woods work alike, except far out, where those selected have to be sent.
- **Blizzards no longer wear down buildings.** Guns still wear from firing.
- **The Furnace Age has to be earned**, with nine people or three places searched beside the goods. Its price stays: bots, which never save for it, reached it a week or more later for only a little more steel.
- **Saves** of version 8 to 11 still open; this is version 12.

**Measured** with bots to day 20, 20 maps for each style, before and after:

| Kind of hold | Alive | People lost | Passed out | Middle day of the Furnace Age |
|---|---|---|---|---|
| Grows steadily | 20, now 20 | 4.0, now 3.4 | 4.2 | 5, now 11 or 12 |
| Explores as well | 20, now 20 | 14.0, now 9.6 | 8.7 | 4 or 5, now 6 |
| People find their own work | 20, now 20 | 2.5, now 1.8 | 1.3 | 13 or 14, unchanged |

Bots never try for the Furnace Age before day 4 and give orders without looking at who is tired, so neither column is quite what a player will see. Not measured: anything past day 20.
