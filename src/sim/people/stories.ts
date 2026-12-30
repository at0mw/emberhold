import type { SkillKind } from '../../shared/types';

/** A past. `skill` is what it made someone good at, `side` what rubbed off along the way; the `learned` are good with books too. */
export interface Background { skill: SkillKind; side: SkillKind; story: string; learned: boolean }

/** Pasts that meant a good deal of reading. */
const LEARNED = /polar relay|survey team|Taught|playgrounds|old clocks|evacuation beacon|seed vault|submarine|army engineer|wildlife census|documentaries|research station/;

const of = (skill: SkillKind, entries: [SkillKind, string][]): Background[] =>
  entries.map(([side, story]) => ({ skill, side, story, learned: LEARNED.test(story) }));

export const BACKGROUNDS: Background[] = [
  ...of('labour', [
    ['building', 'Kept the lights on at a polar relay for nine winters.'],
    ['building', 'Dug the same mine out twice, once for the owners and once for the survivors.'],
    ['shooting', 'Hauled freight across the ice road until the ice road left.'],
    ['farming', 'Carried a grandmother and her piano down eleven flights during the evacuation.'],
    ['building', 'Broke ships for scrap on a beach that no longer exists.'],
    ['shooting', 'Felled timber in Karelia and still apologises to every tree.'],
    ['farming', 'Unloaded grain barges by day and out-lifted the crane operators for bets.'],
    ['building', 'Cut coal for a decade and can tell the seam by the taste of the dust.'],
    ['farming', 'Worked every night shift at the salt works, by choice, for the quiet.'],
    ['shooting', 'Pulled sleds for a survey team after the dogs went on strike.'],
    ['building', 'Rang the bell at a quarry and has a very loud indoor voice.'],
    ['farming', 'Moved house for a living and has never once dropped a wardrobe.'],
    ['shooting', 'Swam out to three wrecks for fuel and only talks about two of them.'],
    ['building', 'Shovelled the runway clear so the last flight could leave, then waved it off.'],
  ]),
  ...of('building', [
    ['labour', 'Rebuilt the same bridge four times and is still fond of it.'],
    ['farming', 'Made violins, and later made doors that kept the wind out.'],
    ['labour', 'Welded hulls in orbit and distrusts anything held up by gravity.'],
    ['shooting', 'Patched field hospitals together faster than they could be shelled.'],
    ['labour', 'Ran the lift in a forty-storey tower through three winters without a spare part.'],
    ['farming', 'Taught woodwork to teenagers and has all ten fingers to show for it.'],
    ['labour', 'Laid stone walls in the hills and will quietly redo yours.'],
    ['shooting', 'Fixed searchlights on the sea wall, usually while they were in use.'],
    ['farming', 'Built a boat in the back garden forty miles from any water.'],
    ['labour', 'Kept a failing dam standing for six extra days, which was enough.'],
    ['farming', 'Designed playgrounds, and still knocks twice on everything to hear it ring.'],
    ['shooting', 'Rewired the evacuation beacon with a butter knife.'],
    ['labour', 'Thatched roofs in the rain and considers snow an improvement.'],
    ['farming', 'Restored old clocks, and is the only one here who is never late.'],
  ]),
  ...of('farming', [
    ['labour', 'Smuggled forty kinds of tomato seed out in the lining of a coat.'],
    ['building', 'Grew lettuce on a submarine and won over a very doubtful crew.'],
    ['labour', 'Kept bees until the last summer, and still hums while working.'],
    ['building', 'Ran a rooftop garden that fed a whole street through the first winter.'],
    ['shooting', 'Herded reindeer and could name every one of the two hundred.'],
    ['labour', 'Lost the family orchard to frost and saved a single cutting.'],
    ['building', 'Looked after the seed vault, alone, for longer than anyone meant.'],
    ['labour', 'Baked for a town of six thousand and remembers every order.'],
    ['shooting', 'Chased foxes off a hill farm for thirty lambing seasons in a row.'],
    ['building', 'Taught botany to people who wanted to be doing something else.'],
    ['labour', 'Won a prize for a pumpkin and mentions it about once a day.'],
    ['building', 'Mended glasshouses in the wind, talking to the seedlings throughout.'],
    ['labour', 'Planted rice in three countries and complained about the mud in all of them.'],
    ['shooting', 'Walked out of the flood carrying a chicken, which lived to be nine.'],
  ]),
  ...of('shooting', [
    ['labour', 'Guarded the last convoy north and brought every truck in.'],
    ['farming', 'Shot for the national biathlon team and came fourth, which still stings.'],
    ['building', 'Stood watch on a sea fort where nothing happened for six years, until it did.'],
    ['labour', 'Tracked wolves for a wildlife census and never harmed one.'],
    ['farming', 'Protected a village harvest with one rifle and a great deal of bluffing.'],
    ['building', 'Served as an army engineer and was a better shot than the snipers.'],
    ['labour', 'Escorted doctors through the pass and learned to sleep standing up.'],
    ['farming', 'Ran the shooting gallery at a travelling fair and knows every trick in it.'],
    ['labour', 'Held a rail bridge overnight so that two more trains could cross.'],
    ['building', 'Fired avalanche guns at mountains for a living and usually won.'],
    ['farming', 'Drove off looters from the food bank by reading them the volunteer rota.'],
    ['labour', 'Deserted from a pointless war and carried two wounded out along the way.'],
    ['building', 'Filmed eagles for documentaries and has the steadiest hands in the hold.'],
    ['farming', 'Kept polar bears away from a research station, mostly with saucepans.'],
  ]),
];
