import type { AchievementKind, Person } from '../../shared/types';
import { names } from './words';

/** What is written when something has been achieved that the book does not tell of anyway. */
export const feat = (kind: AchievementKind, people: Person[]): string[] | null => {
  const who = people.length > 0 ? names(people.slice(0, 4)) : 'Somebody';
  switch (kind) {
    case 'firstLight': return [
      'The sun came up, small and late, and found us still here. Somebody cheered, and then everybody did.',
      'Our first morning. The Core ticked and the kettle sang, and nobody had thought to bring any milk.',
    ];
    case 'forty': return [
      'Forty nights. Somebody has cut a notch for each into the door of the Core, and has run out of door.',
      'We have been here for forty nights. The first cup we ever chipped is still in use.',
    ];
    case 'longDark': return [
      'The sun came back this morning, after the longest night anyone could remember. We counted heads, and then counted again for the pleasure of it. Everyone was there.',
      'The long dark is over, and it took nobody. People stood in the yard with their eyes shut and their faces to the light.',
    ];
    case 'fullHouse': return [
      `${who} all live under one roof now. There are not enough hooks for the coats, and nobody will hear of moving.`,
      `There is a house here with a family in it: ${who}. You can hear them from the Core, and people walk that way on purpose.`,
    ];
    case 'unharmed': return [
      'It is a whole year since we last had to dig a grave. Nobody wanted to be the one to say it out loud, so it is written here instead.',
      'A year has gone by, all the seasons of it, and everyone who began it sat down to supper tonight.',
    ];
    case 'master': return [
      `There is nothing left that anyone here can teach ${who}. People stop to watch, and pretend that they were passing.`,
      `${who} made it look easy today, and it is not easy. That is what a master is, somebody said, and the word has stuck.`,
    ];
    case 'snug': return [
      'Every home is warm tonight, and there is nobody without one. From the wall you can count the windows, and not one of them is dark.',
      'It is the deep of winter, and everybody has a bed and a stove beside it. The night watch walked all the way round, just to look.',
    ];
    case 'scholars': return [
      'The last page has been turned in the Study. There is a sign on the door that says "Ask us anything", and a queue of children.',
      'Nothing is left to look up. The scholars have started to write a book of their own, and it is mostly about beans.',
    ];
    case 'shelters': return [
      'Every one of the old shelters has a fire in it again. You could walk to the end of the world now, and dry your socks on the way.',
      'The last of the old stoves is lit. On a clear night their smoke goes up all round us, like neighbours.',
    ];
    case 'masts': return [
      'The last of the masts has been climbed. There is a map on the wall now with no blank corner big enough to rest a cup on.',
      'We have been up every mast there is. The hold looks smaller from each of them, and warmer.',
    ];
    case 'forest': return [
      'We planted the fortieth tree today. They come up to the knee, and people have begun to call it the wood.',
      'Forty trees stand where we put them. Nobody here will sit in their shade for years, and nobody seems to mind.',
    ];
    case 'noAxe': return [
      'We came through the deep of the winter without felling a tree. The axes hung on their nails, and the timber came out from under glass.',
      'Not one tree came down this winter. The woods stood there with snow on them and let us be, and we did the same.',
    ];
    case 'greatRaid': return [
      'They came with everything they had, and in the morning every chair at breakfast was taken.',
      'It was the big one, and it took nobody. Everyone has a story about it, and for once everyone is here to tell theirs.',
    ];
    case 'champion': return [
      `One of the big ones went down tonight, and it was ${who} who did it. The guns were busy elsewhere, as ${who} will tell you.`,
      `${who} brought down a champion. It took a while to fall, there was so much of it.`,
    ];
    case 'fromWall': return [
      `${who} brought one down from the top of the wall, and says that the view is excellent.`,
      `The first shot from the walkway to tell was fired by ${who}. The wall has more visitors than it has room for now.`,
    ];
    case 'putBack': return [
      `${who} walked out over the snow, picked up what a thief had dropped, and carried it home again. It was ours, after all.`,
      `A thief got away with an armful last time, but not far. ${who} has brought it back, and it is on the shelf where it was.`,
    ];
    default: return null;
  }
};
