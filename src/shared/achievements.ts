import { RESEARCH, SEASONS } from './config';
import type { AchievementKind, GameState, SiteKind } from './types';

export type AchievementTheme = 'holding' | 'people' | 'building' | 'wilds' | 'raids' | 'oneFire';
export const THEMES: Record<AchievementTheme, string> = { holding: 'Holding on', people: 'People', building: 'Building', wilds: 'Wilds and woods', raids: 'Raids, and what sends them', oneFire: 'One Fire' };

export interface AchievementDef {
  theme: AchievementTheme;
  name: string;
  /** What it takes, in a sentence. */
  about: string;
  icon: string;
  /** Not told of until somebody has done it. */
  hidden?: boolean;
  /** For those that count something: how far this hold is, and how far there is to go. */
  count?(state: Readonly<GameState>): [have: number, need: number];
}

type State = Readonly<GameState>;
export const YEAR = Object.values(SEASONS).reduce((sum, { days }) => sum + days, 0);
const FORTY = 40, TREES = 40;

const sites = (kind: SiteKind) => ({ sites: all }: State): [number, number] => {
  const of = [...all.values()].filter((site) => site.kind === kind);
  return [of.filter(({ progress }) => progress >= 1).length, of.length];
};
const nights = ({ weather }: State): [number, number] => [weather.day - 1, FORTY];
/** Whole days since anyone was lost to anything but old age. */
const unharmed = ({ fallen, weather }: State): [number, number] =>
  [Math.max(0, weather.day - 1 - Math.max(0, ...fallen.filter(({ cause }) => cause !== 'age').map(({ day }) => day))), YEAR];

/** Honours for playing in different ways. They change nothing in the game. */
export const ACHIEVEMENTS: Record<AchievementKind, AchievementDef> = {
  firstLight: { theme: 'holding', name: 'First light', about: 'See the sun come up on a hold of your own.', icon: 'sunrise' },
  winter: { theme: 'holding', name: 'The far side of winter', about: 'Come through the first Deep Winter.', icon: 'deepWinter' },
  forty: { theme: 'holding', name: 'Forty nights', about: 'Keep the hold standing for forty nights.', icon: 'flag', count: nights },
  longDark: { theme: 'holding', name: 'The long dark', about: 'Come through a long dark without losing anyone.', icon: 'moon' },
  relit: { theme: 'holding', name: 'Not out yet', about: 'Light the fires again after the coal ran out.', icon: 'overdrive', hidden: true },

  wedding: { theme: 'people', name: 'Two rings', about: 'Hold a wedding.', icon: 'rings' },
  fullHouse: { theme: 'people', name: 'A full house', about: 'Have a couple and two children of theirs live under one roof.', icon: 'home' },
  cameOfAge: { theme: 'people', name: 'One of our own', about: 'See a child of the hold grow up.', icon: 'child' },
  unharmed: { theme: 'people', name: 'A year without a grave', about: `Go ${YEAR} days without losing anyone, except to old age.`, icon: 'heart', count: unharmed },
  thriving: { theme: 'people', name: 'Somewhere to live', about: 'Reach the great goal of a hold that thrives.', icon: 'population' },
  master: { theme: 'people', name: 'Nobody does it better', about: 'Have someone become a master of their trade.', icon: 'labour', hidden: true },

  park: { theme: 'building', name: 'Somewhere to sit', about: 'Build a park.', icon: 'park' },
  snug: { theme: 'building', name: 'Every window lit', about: 'In Deep Winter, have a bed in a warm home for everyone in a hold of forty or more.', icon: 'bed' },
  hearth: { theme: 'building', name: 'A fire for good', about: 'Finish the Great Hearth.', icon: 'hearth' },
  aurora: { theme: 'building', name: 'Northern lights', about: 'Reach the Aurora Age.', icon: 'upgrade' },
  scholars: { theme: 'building', name: 'Nothing left to look up', about: 'Study everything there is to study.', icon: 'study', count: ({ research }) => [Object.values(research.steps).filter((step) => step >= 1).length, Object.keys(RESEARCH).length] },

  shelters: { theme: 'wilds', name: 'Stoves at the end of the world', about: 'Relight every old shelter.', icon: 'shelter', count: sites('shelter') },
  masts: { theme: 'wilds', name: 'How small we are', about: 'Climb every radio mast.', icon: 'mast', count: sites('mast') },
  broughtHome: { theme: 'wilds', name: 'Brought home', about: 'Answer a light in the wilds, and get there in time.', icon: 'visitor' },
  spring: { theme: 'wilds', name: 'Water running somewhere', about: 'Bring back spring.', icon: 'tower' },
  forest: { theme: 'wilds', name: 'A wood of our own', about: `Plant ${TREES} trees.`, icon: 'pine', count: ({ deeds }) => [deeds.planted, TREES] },
  noAxe: { theme: 'wilds', name: 'Put down the axe', about: 'Get through a whole Deep Winter with an Arboretum at work and not one tree felled.', icon: 'arboretum' },

  greatRaid: { theme: 'raids', name: 'Everyone at breakfast', about: 'Beat a great raid without losing anyone.', icon: 'barracks' },
  champion: { theme: 'raids', name: 'Cut down to size', about: 'Have one of your people bring down a champion, with no help from the guns at the end.', icon: 'attack' },
  fromWall: { theme: 'raids', name: 'The view from up here', about: 'Bring down a raider from the top of a wall.', icon: 'wall' },
  putBack: { theme: 'raids', name: 'That is ours', about: 'Pick up again what a thief had carried off.', icon: 'depot', hidden: true },
  collapse: { theme: 'raids', name: 'Shut the door', about: 'Bring a burrow down.', icon: 'burrow' },
  king: { theme: 'raids', name: 'What sent them', about: 'Face what lies below, and win.', icon: 'king' },

  fireWinter: { theme: 'oneFire', name: 'One Fire, one winter', about: 'Come through the first Deep Winter in a hold with One Fire.', icon: 'deepWinter' },
  fireForty: { theme: 'oneFire', name: 'One Fire, forty nights', about: 'Keep a hold with One Fire standing for forty nights.', icon: 'flag', count: nights },
  fireHearth: { theme: 'oneFire', name: 'One Fire, and it is this one', about: 'Finish the Great Hearth in a hold with One Fire.', icon: 'hearth' },
};
export const ACHIEVEMENT_KINDS = Object.keys(ACHIEVEMENTS) as AchievementKind[];
