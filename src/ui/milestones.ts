/** Skill levels worth telling the player about. */
export const MILESTONES: Readonly<Record<number, string>> = { 5: 'skilled', 8: 'expert', 10: 'master' };
export const isMilestone = (level: number) => level in MILESTONES;
