/** What is left of the fires. */
export interface Hearth {
  /** 0..1: how long the Core would glow on without coal. Only burning coal builds it up again, more slowly than it fades. */
  bed: number;
  /** Share of their full heat that the Core and the pylons give, as last put on the heat map. */
  core: number; pylon: number;
  /** Warnings given since there was last plenty, as an index into EMBERS.warnings, and the last night checked for. */
  warned: number; night: number;
}
export const createHearth = (): Hearth => ({ bed: 1, core: 1, pylon: 1, warned: 0, night: 0 });
