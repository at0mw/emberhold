import { TIERS } from '../../shared/config';
import type { NextTier, BuildingKind, EnemyKind, Fallen, Person, SiteKind, SkillKind, Stockpile, Vec2 } from '../../shared/types';
import { CENTRE, distance } from '../geometry';
import { sicknessDeath } from './later';
import { bearing, buildings, capital, child, count, full, horde, list, names, number, ordinal, past, pronouns, sides } from './words';

/**
 * Every function gives several ways of telling the same thing, all of them true whenever it is called:
 * plain sentences about people by name, one or two at a time.
 */

const isAre = (n: number) => (n === 1 ? 'is' : 'are');

const bestSkill = ({ skills }: Person) => (Object.keys(skills) as SkillKind[]).reduce((a, b) => (skills[b] > skills[a] ? b : a));
const TRADE: Record<SkillKind, { does: string; noun: string }> = {
  labour: { does: 'digs', noun: 'digger' }, building: { does: 'builds', noun: 'builder' },
  farming: { does: 'grows things', noun: 'grower' }, shooting: { does: 'keeps watch', noun: 'guard' }, learning: { does: 'reads', noun: 'scholar' },
};

/** "to the north of the Core", or further out "in the wilds to the north". */
function whereabouts(at: Vec2) {
  const d = distance(at, CENTRE);
  if (d < 6) return 'beside the Core';
  return d < 26 ? `to the ${bearing(at)} of the Core` : d < 45 ? `out past the lights to the ${bearing(at)}` : `far out in the wilds to the ${bearing(at)}`;
}

export const founding = (people: Person[], guard: Person | null) => {
  const watch = guard ? ` ${guard.first} took the rifle.` : '';
  const others = people.filter((p) => p !== guard);
  return [
    `Five people came down in the snow and lit the Core: ${list(people.map(full))}.${watch}`,
    `The Core caught on the first try. Around it stood ${list(people.map(full))}, and nobody else for a very long way.`,
    `${list(people.map(full))} landed at first light with one fire between them.${guard ? ` ${guard.first} stood guard while ${names(others)} unpacked.` : ' They had it burning before they had unpacked.'}`,
  ];
};

const headcount = (n: number) => `That makes ${number(n)} in the hold.`;

export const arrival = (p: Person, population: number) => {
  const { he, his } = pronouns(p);
  const skill = bestSkill(p);
  return [
    `${full(p)} came down in a pod and asked where to put ${his} bag. ${past(p)}`,
    `A pod landed, and out climbed ${full(p)}. ${past(p)}`,
    `${full(p)} joined the hold. ${headcount(population)}`,
    `The hold has a new ${TRADE[skill].noun}: ${full(p)}, fresh out of orbit. ${past(p)}`,
    `${full(p)} spent ${his} first hour on the ground shaking hands with everyone. ${headcount(population)}`,
    `There is somebody new at the table, ${full(p)}. ${past(p)}`,
    `${full(p)} stepped out of the pod, looked at the snow, and put ${his} second coat on. ${capital(he)} ${TRADE[skill].does}, so there will be plenty to do.`,
  ];
};

interface Find { finder: Person; at: Vec2; loot: Partial<Stockpile> }

const GOODS: Record<keyof Stockpile, string> = { food: 'food', wood: 'wood', coal: 'coal', steel: 'steel' };
const haul = (loot: Partial<Stockpile>) => list((Object.keys(loot) as (keyof Stockpile)[]).filter((k) => loot[k]! > 0).map((k) => GOODS[k]));

export const survivor = ({ finder, at, person, population }: Find & { person: Person; population: number }) => {
  const { him, he } = pronouns(person);
  return [
    `${finder.first} opened a crashed pod to the ${bearing(at)} and found ${full(person)} alive inside. ${past(person)}`,
    `There was a knocking from the wreck to the ${bearing(at)}, and ${finder.first} followed it to ${full(person)}. ${headcount(population)}`,
    `${full(person)} had been alone in a broken pod to the ${bearing(at)} until ${finder.first} came. The first thing ${he} asked for was soup.`,
    `${finder.first} went ${bearing(at)} for scrap and came across ${full(person)}, cold, cross and alive. The hold found ${him} a coat.`,
  ];
};

export const discovery: Record<Exclude<SiteKind, 'survivor'>, (find: Find) => string[]> = {
  shelter: ({ finder, at }) => [
    `${finder.first} got the stove going in an old shelter to the ${bearing(at)}. There is one more light out there now.`,
    `An old shelter to the ${bearing(at)} is warm again. ${finder.first} left dry kindling by the door for whoever comes next.`,
    `Someone had scratched a calendar into the wall of the shelter to the ${bearing(at)}. ${finder.first} lit the stove and left the calendar alone.`,
    `${finder.first} relit a shelter to the ${bearing(at)}, so nobody walking that way has to turn back so soon.`,
    `The stove in the shelter to the ${bearing(at)} was full of old letters. ${finder.first} read them all before lighting it with something else.`,
    `${finder.first} swept the snow out of a shelter to the ${bearing(at)} and lit its stove. It could almost be somebody's home.`,
    `Smoke is rising to the ${bearing(at)}, and it is ours. ${finder.first} has the old shelter there warm again.`,
  ],
  supplies: ({ finder, at, loot }) => [
    `${finder.first} dug a supply crate out of the snow to the ${bearing(at)}. Inside there was ${haul(loot)}.`,
    `A crate to the ${bearing(at)} gave up its ${haul(loot)}, once ${finder.first} had kicked the lid hard enough.`,
    `${finder.first} came upon a crate to the ${bearing(at)}, still sealed. It held ${haul(loot)}, and a thank-you card to somebody else.`,
    `More ${haul(loot)} for the stores, from a crate ${finder.first} found to the ${bearing(at)}.`,
    `${finder.first} marked another crate off the map, this one to the ${bearing(at)}. It was full of ${haul(loot)}.`,
  ],
  mast: ({ finder, at }) => [
    `${finder.first} climbed the radio mast to the ${bearing(at)} and drew what ${pronouns(finder).he} saw on the back of a ration card. The map has grown.`,
    `From the top of the mast to the ${bearing(at)}, ${finder.first} could see for miles. There was no other light.`,
    `The mast to the ${bearing(at)} no longer sends anything, but it holds a person's weight. ${finder.first} came down with half a new map.`,
  ],
  tower: ({ finder, at }) => [
    `${finder.first} got the old heat tower to the ${bearing(at)} turning over. By nightfall there was water running somewhere under the snow.`,
    `The tower to the ${bearing(at)} had been dead for a hundred years. ${finder.first} fed it our coal, and it took a breath.`,
    `There is a sound to the ${bearing(at)} like a long breath out. The heat tower is lit, and ${finder.first} came home with wet boots.`,
    `${finder.first} relit the heat tower to the ${bearing(at)} and stayed until the first bare stones showed.`,
  ],
  den: ({ finder, at, loot }) => [
    `The den to the ${bearing(at)} is empty now. ${finder.first} brought out ${haul(loot)} and did not stay to look around.`,
    `With the pack to the ${bearing(at)} dead, ${finder.first} went into its den and found ${haul(loot)}.`,
    `${finder.first} walked into the den to the ${bearing(at)} and walked out again with ${haul(loot)}.`,
  ],
};

export const pairing = (a: Person, b: Person) => {
  const [mine, theirs] = [bestSkill(a), bestSkill(b)];
  return [
    `${a.first} and ${b.first} are a couple. The rest of the hold says it knew before they did.`,
    `${a.first} asked and ${b.first} said yes. They told everyone separately, and at the same time.`,
    mine === theirs ? `${a.first} and ${b.first} have found each other, and neither has stopped talking shop.` : `${a.first} ${TRADE[mine].does}, ${b.first} ${TRADE[theirs].does}, and from today they come home to each other.`,
    `${b.first} has started saving ${a.first} the seat by the fire. They are together now, and it suits them.`,
    `${full(a)} and ${full(b)} have moved their cups to the same shelf.`,
    `Good news for once: ${a.first} and ${b.first} are together.`,
  ];
};

interface Birth { person: Person; mother: Person; father: Person; isFirst: boolean; sibling: Person | null; isRaid: boolean; isStorm: boolean; population: number }

export const birth = ({ person, mother, father, isFirst, sibling, isRaid, isStorm, population }: Birth) => {
  const { he, him, his } = pronouns(person);
  const parents = `${mother.first} and ${father.first}`;
  const when = isRaid ? ' while the frozen were still at the walls' : isStorm ? ' in the middle of a blizzard' : '';
  const kind = child(person);
  if (isFirst) {
    return [
      `${person.first} was born to ${parents}${when}, the first child of the hold. Everyone came to look at ${him}, one at a time, with clean hands.`,
      `The first child of the hold is here: ${person.first}, ${kind} of ${parents}, born${when || ' safe and loud'}.`,
      `${parents} have a ${kind}, ${person.first}${when && `, born${when}`}. Nobody had ever been from here before.`,
    ];
  }
  const kin = sibling ? ` ${sibling.first} has a ${person.sex === 'female' ? 'sister' : 'brother'} now.` : ` ${headcount(population)}`;
  return [
    `${person.first} was born to ${parents}${when}.${kin}`,
    `${parents} have a ${kind}, ${person.first}${when && `, born${when}`}. ${sibling ? `${sibling.first} was allowed to hold ${him}, sitting down.` : `${capital(he)} has ${his} ${person.sex === 'female' ? "mother's" : "father's"} frown already.`}`,
    `A ${kind} for ${parents}: ${person.first}, small, cross and healthy${isRaid || isStorm ? `, born${when}` : ''}.${kin}`,
    `${mother.first} had a ${kind}${when} and named ${him} ${person.first}. ${father.first} has told everybody twice.`,
  ];
};

export const grownUp = (p: Person, parents: Person[]) => {
  const { he, his, him } = pronouns(p);
  const skill = bestSkill(p);
  const watched = parents.length > 0 ? `${names(parents)} watched ${him} do up the buttons.` : `${capital(his)} parents did not live to see it, and everyone thought of them.`;
  return [
    `${p.first} was given a yellow coat today and put on the work list. ${watched}`,
    `${p.first} is grown. ${parents.length > 0 ? `${names(parents)} still ${parents.length === 1 ? 'packs' : 'pack'} ${his} lunch.` : `${capital(he)} did a good part of it without ${his} parents.`}`,
    `Born here and never anywhere else, ${p.first} starts work this morning. ${capital(he)} has the makings of a good ${TRADE[skill].noun}.`,
    `${full(p)} is too tall for the children's bench and too proud to say so. ${watched}`,
  ];
};

interface Death {
  person: Person; cause: Fallen['cause']; isArmed: boolean; isRaid: boolean; at: Vec2;
  /** The night it is, by its number, or null by day. */
  night: number | null; home: Vec2 | null; housemates: Person[];
  partner: Person | null; children: Person[]; parents: Person[];
}

export const death = (d: Death) => {
  const { person: p } = d;
  if (d.cause === 'sickness') return sicknessDeath(p, remembrance(d, 1));
  const when = d.night === null ? '' : ` on the ${ordinal(d.night)} night`;
  const where = whereabouts(d.at);
  const openings = d.cause === 'frozen' ? [
    `${full(p)} froze to death ${where}${when}.`,
    `${full(p)} died of the cold ${where}${when}, before anyone could reach ${pronouns(p).him}.`,
    `The cold was too much for ${full(p)}, who died ${where}${when}.`,
    `${full(p)} lay down in the snow ${where}${when} and did not get up.`,
  ] : d.isArmed ? [
    `${full(p)} was killed ${where}${when}, rifle in hand.`,
    `${full(p)} held ${pronouns(p).his} ground ${where}${when} and died there.`,
    `We lost ${full(p)}${when}, killed in the fighting ${where}.`,
    `${full(p)} was killed standing guard ${where}${when}.`,
  ] : [
    `The frozen killed ${full(p)} ${where}${when}.`,
    `${full(p)} was caught in the open ${where}${when} and killed.`,
    `${full(p)} did not make it back inside${when}, and died ${where}.`,
    `We lost ${full(p)}${when}. The frozen reached ${pronouns(p).him} ${where}.`,
  ];
  return openings.map((opening, i) => `${opening} ${remembrance(d, i)}`);
};

/** What is left behind: family first, then a home, then whatever else there is to say of them. */
function remembrance({ person: p, home, housemates, partner, children, parents }: Death, turn: number): string {
  const { he, his } = pronouns(p);
  const offspring = children.length === 0 ? '' : children.length === 1 ? `their ${child(children[0])} ${children[0].first}` : `their children ${names(children)}`;
  const lived = home ? `${capital(he)} lived ${homeward(home)}` : '';
  if (partner || children.length > 0) {
    const left = partner ? list([partner.first, ...(offspring ? [offspring] : [])]) : offspring.replace(/^their/, his);
    return home ? `${lived} and leaves ${left}.` : `${capital(he)} leaves ${left}.`;
  }
  if (parents.length > 0) return `${capital(he)} was ${parents.length === 1 ? `${parents[0].first}'s` : `${list(parents.map((o) => o.first))}'s`} ${child(p)}${home ? `, and ${his} bed is still made up at home` : ''}.`;
  const manner = turn % 2 === 0 && p.kills >= 3 ? `${capital(he)} had put down ${number(p.kills)} of the frozen since ${he} came.` : null;
  if (manner) return manner;
  if (home && housemates.length > 0 && turn % 2 === 0) return `${lived} with ${names(housemates)}, who ${housemates.length === 1 ? 'has' : 'have'} not touched ${his} things.`;
  // Pasts mix what was with what still is, so they are quoted as written rather than told.
  return `The hold's roll says of ${pronouns(p).him}: "${p.story}"`;
}

const homeward = (home: Vec2) => (distance(home, CENTRE) < 9 ? 'beside the Core' : `on the ${bearing(home)} side`);

export const manyDeaths = (people: Person[]) => [
  `There was no time to stop for each of them. We also lost ${list(people.map(full))}.`,
  `${list(people.map(full))} died as well. Their names are cut into the wall by the Core.`,
];

export const rescue = ({ patient, helper, cause, isFamily, at }: { patient: Person; helper: Person; cause: Fallen['cause']; isFamily: boolean; at: Vec2 }) => {
  const { him, his } = pronouns(patient);
  const where = whereabouts(at);
  const after = isFamily ? ` Nobody could have held ${pronouns(helper).him} back.` : '';
  if (cause === 'sickness') {
    return [
      `${patient.first} collapsed with the fever ${where}. ${helper.first} carried ${him} in and would not leave.${after}`,
      `The fever nearly had ${patient.first}. ${helper.first} sat with ${him} until it let go.${after}`,
    ];
  }
  return cause === 'frozen' ? [
    `${patient.first} went down in the cold ${where}, and ${helper.first} got to ${him} in time.${after}`,
    `${helper.first} found ${patient.first} face down in the snow ${where} and rubbed the life back into ${his} hands.${after}`,
    `${patient.first} nearly froze ${where}. ${helper.first} gave ${him} a coat, a scarf and a talking-to.`,
    `Another minute in the snow and ${patient.first} would have been gone. ${helper.first} reached ${him} first.${after}`,
  ] : [
    `${patient.first} was cut down ${where}. ${helper.first} ran out and got ${him} back on ${his} feet.${after}`,
    `${helper.first} knelt in the snow ${where} until ${patient.first} opened ${his} eyes.${after}`,
    `${patient.first} is alive because ${helper.first} went back for ${him}.${after}`,
    `The frozen left ${patient.first} for dead ${where}. ${helper.first} did not.`,
    `${helper.first} patched ${patient.first} up ${where}, and ${pronouns(patient).he} was standing again before ${pronouns(helper).he} had put the bandages away.`,
  ];
};

export const raid = (night: number, enemies: Record<EnemyKind, number>, entries: Vec2[]) => {
  const total = Object.values(enemies).reduce((a, b) => a + b, 0);
  const from = sides(entries);
  const many = capital(number(total));
  if (night === 1) {
    return [
      `At nightfall the ground opened to ${from}, and ${horde(enemies)} climbed out. So that is what the holes are for.`,
      `The first night. ${capital(horde(enemies))} came up out of a burrow to ${from} and made straight for the light.`,
    ];
  }
  if (enemies.stalker > 0 && night === 3) {
    return [
      `Something new came up with the husks on the third night, low and very fast. We are calling them stalkers, and they came from ${from}.`,
      `The third night brought ${horde(enemies)} from ${from}. The stalkers do not bother with walls. They look for people.`,
    ];
  }
  if (enemies.breaker > 0 && night === 5) {
    return [
      `On the fifth night the burrows gave up something the size of a shed. The breaker came from ${from} with ${number(total - enemies.breaker)} others around it.`,
      `The cups rattled before anyone saw it: a breaker, come up out of the ground on the fifth night with ${horde({ ...enemies, breaker: 0 })}. They came from ${from}.`,
    ];
  }
  return [
    `Night ${number(night)}. ${many} came up out of the ground to ${from}.`,
    `The burrows to ${from} rumbled at dusk, and ${horde(enemies)} climbed out.`,
    `They came from ${from} on the ${ordinal(night)} night, ${number(total)} of them.`,
    `${capital(horde(enemies))} tonight, from ${from}. The lamps were turned up and the doors shut.`,
    `The snow to ${from} broke open after dark. We counted ${horde(enemies)}.`,
    `On the ${ordinal(night)} night ${number(total)} raiders climbed out to ${from} and started walking.`,
  ];
};

interface Outcome {
  number: number; enemies: number; lost: Person[]; saved: Person[]; razed: BuildingKind[];
  hero: { person: Person; kills: number; isAlive: boolean } | null;
  /** Still about at first light, when they ran. */
  fled: number; isRobbed: boolean; isLight: boolean;
}

export const outcome = ({ number: night, enemies, lost, saved, razed, hero, isLight, fled, isRobbed }: Outcome) => {
  const until = fled > 0 ? ['We held until the sun came up, and then they ran', 'First light sent the rest of them running for their holes'][night % 2]
    : isLight ? ['It was daylight before the last of them fell', 'The sun was up by the time it was over'][night % 2]
    : ['The last of them fell before dawn', 'It was over while it was still dark', 'The shooting stopped well before morning'][night % 3];
  const deed = hero ? `${hero.person.first} put down ${number(hero.kills)} of them` : null;
  const ruins = razed.length > 0 ? `They tore down ${buildings(razed)}` : null;
  if (lost.length > 0) {
    const toll = `${lost.length > 6 ? `${number(lost.length)} people` : list(lost.map((p) => p.first))}`;
    return [
      `The ${ordinal(night)} night is over, and it cost us ${toll}.${ruins ? ` ${ruins}.` : ''}`,
      `${until}. We won, if that is the word, without ${toll}.`,
      `The hold still stands. ${capital(toll)} ${isAre(lost.length)} not here to see it${deed && hero!.isAlive ? `. ${deed}` : ''}.`,
      `${until}. ${ruins ? `${ruins}, and we` : 'We'} buried ${toll} where the ground was soft enough, next to the Core.`,
    ];
  }
  if (saved.length > 0) {
    return [
      `${until}. ${capital(names(saved))} went down and got up again, and nobody was lost.`,
      `Everyone lived through the ${ordinal(night)} night, though it was close for ${names(saved)}.${ruins ? ` ${ruins}.` : ''}`,
      `${deed ?? until}, ${saved.length === 1 ? `${saved[0].first} was` : `${names(saved)} were`} carried in, and by the end of it all of us were still here.`,
      `A hard night for ${names(saved)}, but not the last. ${deed ? `${deed}.` : fled > 0 ? 'What was left of them ran from the sun.' : `All ${number(enemies)} of the frozen are dead.`}`,
    ];
  }
  if (isRobbed) {
    return [
      `${until}. Everybody is here, but the stores are lighter than they were at dusk.`,
      `They came for the stores on the ${ordinal(night)} night, and got away with some of them. Nobody was lost.${ruins ? ` ${ruins}.` : ''}`,
      `There were tracks from the stores to the burrows in the morning, deep ones, from carrying.${deed ? ` ${deed}, or there would have been more.` : ''}`,
    ];
  }
  if (razed.length > 0) {
    return [
      `${ruins}. ${deed ? `${deed}, and n` : 'N'}obody was lost.`,
      `${until}. ${ruins}, which can be built again. Everyone is accounted for.`,
      `The ${ordinal(night)} night cost us ${buildings(razed)} and nobody at all. We have had worse bargains.`,
    ];
  }
  return [
    `${until}. ${deed ? `${deed}, and n` : 'N'}obody went down.`,
    fled > 0 ? `${until}. All of us are here to see it.` : `All ${number(enemies)} are dead and all of us are not.${deed ? ` ${deed}.` : ''}`,
    `The ${ordinal(night)} night passed without a loss.${deed ? ` ${deed} and asked for seconds at supper.` : ''}`,
    `${deed ? `${deed}. ` : ''}By the end there was only trampled snow, and everybody answered the roll.`,
    `Not one person fell on the ${ordinal(night)} night.${hero && hero.kills > enemies * 0.4 ? ` That is mostly thanks to ${hero.person.first}, who put down ${number(hero.kills)}.` : ''}`,
    `${until}. ${deed ? `${deed}. ` : ''}The kettle was on before the guns had cooled.`,
    `${capital(number(enemies))} came and none of them got what they wanted.${deed ? ` ${deed}.` : ''}`,
    `Night ${number(night)} is behind us, and nobody had to be carried in.`,
    `${until}. The morning's work is shovelling, and everybody is here to do it.`,
  ];
};

export const firstStorm = (isRaid: boolean) => [
  `The first blizzard rolled in${isRaid ? ' with the frozen still at the door' : ''}. The snow around the hold crept a few steps closer to the Core.`,
  `The first blizzard came down${isRaid ? ' in the middle of the fighting' : ''}. For a while nobody could see from one door to the next.`,
];
export const stormInRaid = () => [
  'A blizzard came down on top of the fighting. People aimed at sounds.',
  'The wind got up in the middle of the raid, and after that friend and foe were both just shapes.',
  'As if the frozen were not enough, a blizzard came in behind them.',
];
export const badStorm = (people: Person[]) => [
  `The blizzard has passed. ${names(people)} went down in it and ${people.length === 1 ? 'was' : 'were'} brought back.`,
  `It was a bad storm. We came close to losing ${names(people)}.`,
  `When the wind dropped, ${names(people)} ${isAre(people.length)} still with us, which had not looked likely.`,
];

export const dark = (isNight: boolean) => [
  `The coal ran out${isNight ? ' in the middle of the night' : ''}, and the Core began to die down. It gets very quiet when it does that.`,
  `There was no coal left, and the fire sank${isNight ? ' with the night still ahead' : ''}. Everybody who could hold a pick went to dig.`,
  `The last of the coal went into the Core${isNight ? ' after dark' : ''}. People came and stood close to what was left of the fire.`,
];
export const saved = (bed: number) => [
  `Coal reached the Core while there was still ${bed > 0.4 ? 'a good red glow' : 'a last red glow'} in it, and the fire took. Nobody has let go of their shovel yet.`,
  `The fire was saved with ${bed > 0.4 ? 'time in hand' : 'very little time in hand'}. People stood around it with black hands and did not say much.`,
];
export const relit = () => [
  'The Core had gone quite cold before there was coal to light it again. It caught, and people came back to it from every corner.',
  'They lit the Core again from nothing, with coal dug in the cold.',
];

export const hunger = (population: number) => [
  `The larder is empty. Supper for ${number(population)} was hot water.`,
  'There was nothing left to eat today. Nobody complained, which was worse.',
  `The last of the food is gone, and ${number(population)} people went to bed talking about bread.`,
];

const AGES: Record<NextTier, string[]> = {
  2: [
    `The Core was opened up, relined and lit again, and it burns twice as bright. This is the start of the ${TIERS[2].name}.`,
    `The ${TIERS[2].name} has begun. The snow drew back three paces all around, and people went out to stand where it had been.`,
  ],
  3: [
    `Somebody hung a lamp over every door tonight, and nobody took them down again. They are calling it the ${TIERS[3].name}.`,
    `The ${TIERS[3].name} has begun. For the first time the streets were lit just because it looked nice.`,
  ],
  4: [
    `The Core no longer burns so much as shines. The ${TIERS[4].name} has begun, and for the first time there are bare stones to sit on.`,
    `The ${TIERS[4].name} has begun. The light from the Core went white, and the whole hold came outside to look at its own shadow.`,
  ],
  5: [
    `The sky lit up green over the Core, and stayed. The ${TIERS[5].name} has begun, and the children think it has always been like this.`,
    `The ${TIERS[5].name} has begun. Nobody went to bed. They sat out on the walls and watched the winter give a little ground.`,
  ],
};
export const age = (tier: NextTier) => AGES[tier];

const FIRSTS: Record<BuildingKind, (at: Vec2, who: string | null) => string[]> = {
  core: () => ['The Core is lit.'],
  habitat: (_at, who) => [
    `The first home is up. ${who ? `${who} tested the door, the stove and all four beds.` : 'It has a door, a stove and four beds.'}`,
    `${who ? `${who} finished the first home` : 'The first home is finished'}. It is a small room with a warm floor, and people keep finding reasons to go in.`,
  ],
  depot: (at, who) => [
    `${who ? `${who} put up` : 'The hold has'} a storehouse to the ${bearing(at)}, which takes a good few steps off every load.`,
    `There is a storehouse to the ${bearing(at)} now. The path to it was trodden flat by evening.`,
  ],
  greenhouse: (_at, who) => [
    `The first greenhouse is standing.${who ? ` ${who} fitted the last pane.` : ''} It smells of earth in there, and people breathe in twice.`,
    `${who ? `${who} finished the greenhouse` : 'The greenhouse is finished'}, and the first seeds went in the same day. Something here will be green.`,
  ],
  pylon: (at) => [
    `The first heat pylon was lit to the ${bearing(at)}. The snow around it was gone within the hour.`,
    `A heat pylon stands to the ${bearing(at)} now, and the warm ground reaches out to meet it.`,
  ],
  barracks: (_at, who) => [
    `${who ? `${who} hung the door on the armoury` : 'The armoury is open'}. There is a rack for the rifles and a hook for everyone's scarf.`,
    `The armoury is finished. Nobody is glad to need it, and everybody has been in to look.`,
  ],
  workshop: (_at, who) => [
    `The workshop is up${who ? `, thanks to ${who}` : ''}. Something very large is going to walk out of it.`,
    `The workshop is finished. The doors are twice the height of anybody here, and there is a reason for that.`,
  ],
  turret: (at, who) => [
    `${who ? `${who} bolted down` : 'The hold has'} the first autocannon, on the ${bearing(at)} side. It turns its head when you walk past.`,
    `The first autocannon stands to the ${bearing(at)}. It never sleeps, so perhaps somebody else can.`,
  ],
  barrier: (at) => [
    `The first barrier went up to the ${bearing(at)}. It hums, and lets our own people walk straight through.`,
    `There is a wall of light to the ${bearing(at)} now. Everyone has been told not to lick it.`,
  ],
  park: (_at, who) => [
    `${who ? `${who} finished a park today` : 'There is a park now'}: a few benches, some lanterns and living green. People sat down in it and did nothing at all.`,
    `The hold has a park. It is three benches and some ferns, and nobody wants to be the first to leave.`,
  ],
  hearth: (_at, who) => [
    `The foundations of the Great Hearth are laid${who ? `, and ${who} set the last stone` : ''}. It is warm already, and nobody has put any coal in it.`,
    `${who ? `${who} closed the first ring` : 'The first ring is closed'} of the Great Hearth. It is only knee high, and people have begun to lower their voices near it.`,
  ],
  mine: (at, who) => [
    `${who ? `${who} set the last beam of` : 'The hold has'} a mine to the ${bearing(at)}. The first bucket came up full, and so did the second, and nobody could find the bottom.`,
    `There is a mine on the vein to the ${bearing(at)} now. It is cold, dull work, and there will be steel for as long as anyone wants it.`,
  ],
  sickbay: (_at, who) => [
    `The sickbay is open.${who ? ` ${who} made up the four beds and would not let anybody sit on them.` : ' Four beds are made up, and nobody is allowed to sit on them.'}`,
    `There is a sickbay now, white all through, with a lamp over the door. People lower their voices when they walk past.`,
  ],
  wall: (at) => [
    `The first stretch of wall went up to the ${bearing(at)}. People keep walking over to lean on it.`,
    `There is a wall to the ${bearing(at)} now. It hums at nobody and burns nothing. It is simply in the way, which is all anyone asked of it.`,
  ],
  gate: (at) => [
    `The hold has a gate, to the ${bearing(at)}. It has been opened and shut a great many times already, mostly to hear the bolt.`,
    `A gate was hung in the wall to the ${bearing(at)}. Everybody going out says good luck to it.`,
  ],
  study: (_at, who) => [
    `${who ? `${who} hung the door of the study` : 'The study has its door'}. Inside there are three desks, a stove, and every book that came down in the pods, which is not many.`,
    'There is a study now, with a telescope poking out of the roof. The first thing written on the wall was a list of everything that could be better.',
  ],
  arboretum: (_at, who) => [
    `${who ? `${who} finished the arboretum` : 'The arboretum is finished'}. There are oaks in it no taller than a boot, and people have already begun to argue over names for them.`,
    `The arboretum is up${who ? `, thanks to ${who}` : ''}: a whole wood under one roof. Nobody has to walk into the snow for a plank any more, though some still do.`,
  ],
  tree: (at) => [
    `A little evergreen was planted to the ${bearing(at)} and hung with lanterns. It does nothing useful, and everyone approves of it.`,
    `The first lantern tree is lit. Several people walked home the long way round to see it.`,
  ],
};
export const building = (kind: BuildingKind, crew: Person[], at: Vec2) => FIRSTS[kind](at, crew.length > 0 ? names(crew) : null);
export const road = (at: Vec2) => [
  `The hold has its first proper path, laid board by board to the ${bearing(at)} of the Core. Boots sound different on it.`,
  `There are boards underfoot to the ${bearing(at)} now, and people have begun to say "the street".`,
];
export const moreBuilding = (kinds: BuildingKind[]) => [
  `It was a busy day for the builders. The hold also has ${buildings(kinds)} now.`,
  `Also finished today: ${buildings(kinds)}.`,
];

interface Ending { isCoreLost: boolean; day: number; isNight: boolean; people: Person[]; fallen: Person[] }

export const ending = ({ isCoreLost, day, isNight, people, fallen }: Ending) => {
  const lost = fallen.length === 0 ? 'Until then not one person had been lost.' : fallen.length <= 6 ? `We remember ${list(fallen.map((p) => p.first))}.` : `We remember all ${number(fallen.length)} we lost on the way.`;
  const when = isNight ? `on the ${ordinal(day)} night` : `on the ${ordinal(day)} day`;
  if (!isCoreLost) {
    return [
      `There was nobody left to tend the Core ${when}. It burned on for a while by itself. ${lost}`,
      `The last of us fell ${when}. The Core was still warm. ${lost}`,
    ];
  }
  return [
    `The Core went out ${when}, and the hold with it. ${capital(count(people.length, 'person', 'people'))} walked away from it into the snow, carrying what they could. ${lost}`,
    `The frozen put out the Core ${when}. ${capital(count(people.length, 'person', 'people'))} got out, and took this book with them. ${lost}`,
  ];
};
