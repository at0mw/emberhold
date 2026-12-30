import type { GoalKind, Person, QuestKind, ResearchKind, SeasonKind, Vec2 } from '../../shared/types';
import { bearing, capital, count, full, list, names, number, ordinal, pronouns } from './words';

/** What there is to tell of a hold that lasts. As in lines.ts, every way of telling a thing is true whenever it is called. */

const wasWere = (people: unknown[]) => (people.length === 1 ? 'was' : 'were');

export const quietNight = (nights: number, population: number) => [
  'Dusk came and the burrows stayed shut. People stood at the wall anyway, and then one by one they went in to bed.',
  'Nothing came up out of the ground tonight. It took everybody a while to believe it.',
  `A quiet night. ${capital(number(population))} people slept, or lay awake listening to how quiet it was.`,
  'No raid. Somebody brought a guitar out, and it turned out to have only four strings, and nobody minded.',
  'The guns stayed cold tonight. The watch played cards with their gloves on.',
  `The ${ordinal(nights)} night came and went, and all it brought was snow.`,
];

export const omen = () => [
  'The ground hummed all morning, too low to hear, and the tea shivered in the cups. Something very big is coming up, not tonight but tomorrow.',
  'There are cracks in the ice around four of the burrows that were not there yesterday. Tomorrow night will be a bad one, and everybody has a day to get ready for it.',
  'The snow above the burrows has started to sink. The old hands know what that means: they will come in force tomorrow at nightfall.',
  'Nobody could sleep for the knocking under the floor. Tomorrow night they mean to come all at once.',
];

export const greatRaid = (horde: string, from: string, champions: number) => {
  const led = champions > 0 ? ` ${capital(count(champions, 'champion'))} walked in front, half as tall again as the rest.` : '';
  return [
    `They came in force tonight, out of the ground to ${from}: ${horde}.${led}`,
    `This was the big one. ${capital(horde)} climbed out to ${from}, and the snow went dark with them.${led}`,
    `The burrows to ${from} opened all at once at dusk. We counted ${horde}, and then we stopped counting.${led}`,
  ];
};

interface Turning { season: SeasonKind; year: number; population: number; born: number; came: number; died: number; raids: number }
export const season = ({ season: kind, year, population, born, came, died, raids }: Turning) => {
  const news = [
    ...(born > 0 ? [`${count(born, 'child was', 'children were')} born`] : []), ...(came > 0 ? [`${count(came, 'stranger')} joined us`] : []),
    ...(died > 0 ? [`${count(died, 'grave was', 'graves were')} dug`] : []), ...(raids > 0 ? [`${count(raids, 'raid was', 'raids were')} beaten back`] : []),
  ];
  const past = news.length > 0 ? ` Since the seasons last turned ${list(news)}.` : ' It has been a quiet stretch, with little to put in this book.';
  const here = ` There are ${number(population)} of us now.`;
  const turns: Record<SeasonKind, string[]> = {
    mild: [
      `The worst of the winter has let go. The ${ordinal(year)} year in the hold begins with dripping eaves.${past}${here}`,
      `Somebody hung their coat outside this morning and it did not freeze stiff. The mild days are back, for the ${ordinal(year)} year running.${past}${here}`,
    ],
    cold: [
      `The mild days are over. The wind has gone round to the north and found every gap in the walls.${past}${here}`,
      `There was ice on the inside of the water barrels at dawn. The cold season has begun, and the coal heap looks smaller than it did yesterday.${past}${here}`,
    ],
    deepWinter: [
      `Deep winter is here. Breath freezes and falls, and metal burns the hand.${past}${here}`,
      `The sun came up small and white and gave no warmth at all. This is the deep of the winter, and we will see who counted the coal right.${past}${here}`,
    ],
  };
  return turns[kind];
};

export const goal = (kind: GoalKind, population: number, isPeaceful: boolean): string[] => {
  const all = capital(count(population, 'person', 'people'));
  switch (kind) {
    case 'winter': return isPeaceful ? [
      `The first Deep Winter is over, and the Core has not gone out once. ${all} sat down to supper together, and nobody made a speech until the second pot.`,
    ] : [
      `Deep Winter has let go of us. Nobody who dug the first post hole thought we would see the far side of it, and here it is, pink and very cold. ${all} came out to look. Then the kettle went on, because there is work to do.`,
      `The first Deep Winter is behind us, and the hold is still here. ${all} stood around the Core at sunrise and somebody started to sing. It is not a landing any more. It is a place.`,
    ];
    case 'thriving': return [
      `Somebody counted this morning: ${count(population, 'person', 'people')}, a bed for each, and stores for days. Nobody could think what to worry about, and it made everyone uneasy until lunch.`,
      `There was a queue for the soup today, and an argument about curtains. ${all} live here now, warm and fed, and we have started to talk about next year as if it were ours.`,
    ];
    case 'hearth': return [
      `The last ring of the Great Hearth closed today, and the light went up through it and did not stop. ${all} put a hand to the stone, one after another. It holds the name of everyone who kept the fire, and it burns by itself.`,
      `The Great Hearth is finished. It can be seen from the edge of the map, and it wants no coal and no watching. ${all} stood under it with their coats open.`,
    ];
    case 'spring': return [
      `Eight towers are lit, and the green has run together between them. This morning it rained. ${all} stood out in it with their faces up, and nobody went in until they were soaked.`,
      `There is no white left on the map worth the name. The last tower's thaw met the first one's today, and a bird sat down on the Core as if it always had. ${all} saw it, and nobody breathed.`,
    ];
    case 'deep': return [
      `The Hollow King is dead. It lay down in the snow like a wall coming down, and everything that had come up with it turned and went. ${all} have heard the story by now, and it is already getting longer. What happens to the burrows is for us to say.`,
      `It is over. The thing that sent them, all those nights, is dead at the mouth of its own hole. The kettle went on, because nobody knew what else one does. There are ${count(population, 'person', 'people')} here with a choice to make about the burrows.`,
    ];
  }
};

export const hearthStage = (stage: number) => ({
  2: ['The second ring of the Great Hearth is up, and people have started to carve names in it. There is room for a good many.', 'The Hearth stands taller than a person now. Its warmth reaches the far doors, and it does not ask for coal.'],
  3: ['The third ring is closed. The Great Hearth throws shadows at noon, and the snow has given up the whole of the yard.', 'Half of the Great Hearth is behind us and more. On a clear night the light of it lies on the hills.'],
  4: ['The fourth ring of the Great Hearth took everyone who could lift. One more, and it will be done.', 'The Hearth has four of its five rings. Those who started it are teaching those who will finish it.'],
}[stage] ?? ['Another ring of the Great Hearth is closed.']);

export const cracked = (stage: number) => [
  `They got to the Great Hearth and brought its top ring down. ${capital(number(stage))} ${stage === 1 ? 'stands' : 'still stand'}, and the stone is where it fell, so it can be raised again.`,
  'The frozen broke the highest ring of the Great Hearth. It rang like a bell when it hit the ground. The rest of it burns on.',
];

/** A life that ran its course. */
export const oldAge = ({ person: p, partner, children, isFounder }: { person: Person; partner: Person | null; children: Person[]; isFounder: boolean }) => {
  const { he, his } = pronouns(p);
  const years = number(Math.floor(p.age));
  const kin = [...(partner ? [partner.first] : []), ...children.slice(0, 4).map((c) => c.first)];
  const left = kin.length > 0 ? ` ${list(kin)} ${wasWere(kin)} there.` : ' Half the hold had looked in to say goodnight.';
  const role = isFounder ? ` ${capital(he)} was one of the five who lit the Core.` : '';
  return [
    `${full(p)} died in the night, asleep, at ${years}.${role}${left} It is a long time since anyone here got to do that.`,
    `${full(p)} did not wake this morning. ${capital(he)} was ${years}, and warm, and in ${his} own bed.${role}`,
    `We buried ${full(p)} today, who was ${years}.${role} There was more laughing than crying, which ${he} would have liked.`,
    `Old ${p.first} is gone, in ${his} sleep, at ${years}.${left}${role}`,
  ];
};

export const sicknessDeath = (p: Person, remembrance: string) => [
  `The fever took ${full(p)}. ${remembrance}`,
  `${full(p)} did not get over the fever. ${remembrance}`,
];

export const fever = (what: 'quarantine' | 'treat' | 'carryOn' | 'over', people: Person[], caught: number, died: number): string[] => {
  const who = names(people), be = people.length === 1 ? 'is' : 'are', has = people.length === 1 ? 'has' : 'have';
  switch (what) {
    case 'quarantine': return [
      `There is fever in the hold. ${who} ${be} shut in with a pot of soup, and the rest of us talk to them through the door.`,
      `${who} ${has} the grey fever and ${be} staying apart until it passes. Somebody has painted a rude picture on the door to cheer things up.`,
    ];
    case 'treat': return [
      `${who} ${has} the grey fever. The best of the food and a whole bin of coal went into getting ${people.length === 1 ? pronouns(people[0]).him : 'them'} through it.`,
      `There is fever in the hold, and nobody has been left to it alone. ${who} ${be} being fed broth by the spoon.`,
    ];
    case 'carryOn': return [
      `${who} ${has} the grey fever and ${be} working all the same. You can tell where by the coughing.`,
      `There is fever in the hold, and no time for it. ${who} went out with everyone else this morning.`,
    ];
    case 'over': return [
      `The fever is over. ${capital(count(caught, 'person', 'people'))} had it${died > 0 ? `, and ${number(died)} did not come through` : ', and everybody came through'}.`,
      `Nobody is coughing any more. ${died > 0 ? `The fever cost us ${number(died)} of the ${number(caught)} who caught it.` : `All ${caught === 1 ? 'is well with the one' : `${number(caught)} are well`} who had the fever.`}`,
    ];
  }
};

export const wedding = (a: Person, b: Person, isFeast: boolean) => (isFeast ? [
  `${a.first} and ${b.first} were married today, and the whole hold sat down to eat at once for the first time. The dancing went on until the lamps ran dry.`,
  `There was a wedding. ${a.first} forgot the words, ${b.first} knew them for both, and the feast afterwards will be talked about until the next one.`,
  `${full(a)} and ${full(b)} are married. We had pudding. There are people here who had never had pudding.`,
] : [
  `${a.first} and ${b.first} were married by the Core this evening. It took five minutes, and everyone was back at work with something in their eye.`,
  `${a.first} and ${b.first} said it out loud with the hold for a witness. There was no feast. There were two rings, cut out of a hull plate.`,
]);

export interface Visit { name: string; others?: string; full?: string[]; helper?: string; where?: string; give?: string; get?: string; population?: number }
export type VisitKind = 'trade' | 'chart' | 'all' | 'one' | 'parcel' | 'refuse' | 'send' | 'leave';
export const visit = (kind: VisitKind, v: Visit): string[] => {
  const many = (v.full?.length ?? 1) > 1;
  switch (kind) {
    case 'trade': return [
      `A trader called ${v.name} came through with a sledge. We gave ${v.give} and got ${v.get}, and both sides think they won.`,
      `${v.name} stopped by the Core long enough to swap ${v.get} for ${v.give} and to say that our coffee is terrible.`,
    ];
    case 'chart': return [`${v.name}, who trades between the last fires, stayed for supper and drew us a corner of the map to the ${v.where} on the tablecloth.`];
    case 'all': return [
      `${capital(list(v.full!))} walked in out of the snow and asked if there was room. There was. That makes ${number(v.population!)} of us.`,
      `We opened the door to ${list(v.full!)}, whose own hold is gone. ${many ? 'They' : v.name} slept for a day, and then asked what needed doing.`,
    ];
    case 'one': return [`There were more of them at the edge of the light, and we took in only ${v.full![0]}. ${v.others} walked on. Nobody has said much about it.`];
    case 'parcel': return [`${v.name} came to the edge of the light, and we gave ${many ? 'them' : 'what we could'}${many ? ' bread' : ''} and pointed out the road. It is not the same as a door.`];
    case 'refuse': return [
      `${v.name} asked to come in, and we said no. ${many ? 'They' : 'Whoever it was'} stood there for an hour, and in the morning there were only tracks.`,
      `We turned ${v.name} away tonight. The larder is what it is. The fire did not seem as warm.`,
    ];
    case 'send': return [
      `There was a light to the ${v.where}, going on and off in threes, and ${v.helper} has gone out after it alone. ${v.name} is waiting at the other end.`,
      `Somebody called ${v.name} is stranded to the ${v.where}. ${v.helper} did not wait to be asked twice, or once.`,
    ];
    case 'leave': return [`There was a light to the ${v.where}, and we did not go. ${v.helper ? `${v.helper} watched it until it went out.` : 'It went out after dark.'}`];
  }
};

export const tooLate = (p: Person, at: Vec2) => [
  `The light to the ${bearing(at)} has gone out. ${full(p)} waited for us as long as anyone could have.`,
  `Nobody reached ${full(p)} in time. The stove out to the ${bearing(at)} is cold.`,
];


export const runningOut = (isWreck: boolean, at: Vec2, left: number, hasTools: boolean) => {
  const what = isWreck ? 'wreck' : 'seam', where = `to the ${bearing(at)}`;
  const rest = left === 0 ? `It was the last good one near home.` : left === 1 ? 'There is one good one left near home.' : `There are ${number(left)} good ones left near home.`;
  const advice = isWreck ? 'A Mine on an iron vein would never leave us short.'
    : hasTools ? `A storehouse beside it would let us go down after the rest.` : `The rest lies deeper than our tools go. They say a Furnace Age forge could make better ones.`;
  return [
    isWreck ? `The hauler ${where} is stripped nearly to the ribs. ${rest} ${advice}` : `The seam ${where} is more stone than coal now. ${rest} ${advice}`,
    `There is not much more to be had from the ${what} ${where}. ${rest} ${advice}`,
  ];
};

export const deepSeam = (at: Vec2) => [
  `The drill at the storehouse broke through the floor of the seam to the ${bearing(at)}, and there is coal below it as far down as a lamp will go. It is slow work, but it will not run out.`,
];

export const collapse = (at: Vec2, crew: Person[], nights: number) => {
  const who = crew.length > 0 ? names(crew.slice(0, 4)) : 'The party';
  return [
    `${who} brought the burrow to the ${bearing(at)} down on itself. It will take them ${number(nights)} nights to dig it open again, and they will be in a temper when they do.`,
    `There was a thump to the ${bearing(at)} that rattled the plates. ${who} came home grey with dust and very pleased. Nothing will climb out of that hole for ${number(nights)} nights.`,
    `The burrow to the ${bearing(at)} is shut. ${who} said the roof of it was held up with ribs, and nobody asked whose.`,
  ];
};

export const king = (what: 'risen' | 'gone', at: Vec2, crew: Person[]) => (what === 'risen' ? [
  `${crew.length > 0 ? names(crew.slice(0, 4)) : 'The party'} let a light down the burrow to the ${bearing(at)}, further than anyone had, and it went out. Then something took hold of the rope. The Hollow King is awake.`,
  `We always said that something sends them. Today it climbed out of the ground to the ${bearing(at)} to see who was asking.`,
] : [
  `The Hollow King went back down to the ${bearing(at)} when there was nobody left to chase. It was limping. It will not be as strong if we are quick.`,
  `It has gone under again. We hurt it, and it hurt us, and now both sides know that it can be done.`,
]);

export const sealed = (isSealed: boolean) => (isSealed ? [
  'We sealed the burrows, all of them, and stood about afterwards not knowing what to do with our hands. There will be no more raids. Somebody asked what the guns are for now.',
  'The last of the burrows was sealed this morning. Tonight the watch will be kept by whoever cannot sleep, and for no other reason.',
] : [
  'We have opened the burrows again. It was put to the whole hold, and nobody could quite say why, but the watch looks happier than it has in days. They will find their way up before long.',
  'The seals are off. What is left down there has no king, but it has plenty of teeth, and we have grown used to being ready for it.',
]);

export const quest = (what: 'begun' | 'done' | 'failed', title: string, giver: string, kind: QuestKind): string[] => {
  const deed: Record<QuestKind, string> = {
    hunt: 'The den is empty, and the road past it is only cold', convoy: 'The load is in, down to the last sack',
    burrow: 'The burrow is down, and a hold we have never seen will sleep tonight', grove: 'The seeds are in the ground, in rows that are nearly straight',
  };
  switch (what) {
    case 'begun': return [`We gave our word to ${giver} today. In the hold they call it "${title}", and there are opinions about how it should be done.`];
    case 'done': return [`${deed[kind]}. ${giver} sent thanks, and something better than thanks.`, `${deed[kind]}. We told ${giver} that we would, and we did.`];
    case 'failed': return [`We told ${giver} that we would, and we have not. Nobody has come to complain. That is almost worse.`, `The days we promised ${giver} have run out. There was always something else to do.`];
  }
};

const FOUND: Record<ResearchKind, string> = {
  stoves: 'how to cast a stove that keeps its heat till morning. By evening there was an iron flue on every roof',
  insulation: 'that turf packed against timber keeps out nearly anything. Every home has been banked up to the sills',
  tallPylons: 'how to stack a second crown of coils on a pylon. The warm ground reaches two paces further than it did yesterday',
  bankedFires: 'how to bank a fire so that it burns slow and even. The coal heaps are going down more slowly already',
  steelPicks: 'how to put a proper steel edge on a tool. People keep stopping to look at their own axes',
  sledges: 'that a load slides more easily than it lifts. Nobody will say how long it took to think of sledges',
  longBarrels: 'how to bore a longer barrel. The guns can see further into the dark now, and so can everyone behind them',
  blastShells: 'how to make a shell that bursts. The first one was tried a long way from the hold, and still broke a window',
  stoneWalls: 'how to lay stone in the frost so that it holds. The old palisades came down for firewood, and nobody was sorry',
  platedWalls: 'how to hang steel plate on a stone wall, with a light along the top. It is the first wall anyone has called handsome',
  kitchens: 'how to bake for twenty with the flour for sixteen. The whole hold smells of bread, and nobody has complained about supper since',
  stormglass: 'how to set a ring of light turning around a pylon. The next blizzard leaned on it, thought better of it, and went around',
  cobbles: 'how to lay stone so that the frost cannot lift it. People have started to say "the street"',
  lamplight: 'how to set a lamp into a paving stone. The children walk home along them as if the snow between were deep water',
  causeways: 'how to put warmth into the stone itself. Snow that lands on it does not stay, and neither do the cats leave',
  skyways: 'how to catch a little of the northern lights and lay it in the road. Nobody walks with their head down any more',
  growLamps: 'which colour of light a bean likes best. It is pink, and the domes can be seen from a long way off',
  doubleGlass: 'that two panes with nothing between them are warmer than one thick one. The beds will not notice winter now',
  synthesis: 'how to press beans and coal dust into something a carpenter will accept as wood. It took a while to get the smell out',
  winches: 'how to put a boiler to work on a winch. The miners stood around it with their hands in their pockets, rather moved',
  borers: 'how to make a drill that glows and does not melt. The mines go down further than anyone likes to think about',
  nightStoves: 'how to bank a stove with brick so that it glows until morning. If the pylons go dark, nobody has to get up',
  steamMains: 'that steam will follow a road if somebody lays it a pipe. There is warm ground now where there has never been a fire',
  nursing: 'that the ill get well sooner in a quiet room of their own, and so does everybody else. There are plans for a sickbay',
  braces: 'that a wall falls the way it is pushed, and what to put behind it. There is a strut as thick as a waist every few steps',
  hotWalls: 'how to run fire along the face of a wall. The snow in front of it is gone, and there are claw marks that stop halfway',
  searchlights: 'how to hang a lamp on a gun so that both look the same way. The edge of the woods is not as dark as it was',
  furCoats: 'how to line a coat so that the wind gives up. Everyone looks a little rounder, and much happier',
  dressings: 'what to do in the first minute after somebody falls. There is a white satchel on every belt now',
  breastplates: 'how to beat a plate thin enough to run in. The first dent in one was shown around like a medal',
  heavyWalkers: 'how to hang twice the plate on a Walker without its knees giving way. The ground knows when one goes by',
  piercingBolts: 'how to make a bolt that does not stop at the first thing it meets. There is a very neat hole through three trees',
};
export const research = (kind: ResearchKind, scholars: Person[]) => [`${scholars.length > 0 ? names(scholars) : 'The study'} worked out ${FOUND[kind]}.`];
