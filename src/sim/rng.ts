/** Seeded PRNG (mulberry32); the only source of randomness in the simulation. */
export interface Rng {
  next(): number;
  range(min: number, max: number): number;
  int(maxExclusive: number): number;
  /** Seed for a generator that would carry on from here. */
  state(): number;
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + (max - min) * next(),
    int: (max) => Math.floor(next() * max),
    state: () => a >>> 0,
  };
}
