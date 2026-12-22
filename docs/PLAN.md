# Emberhold: plan

**Pitch.** Age of Mythology's base-building, in Frostpunk's weather. One hold, one fire, ten nights.
There is no rival base: the frozen walk in from beyond the map edge every nightfall.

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
