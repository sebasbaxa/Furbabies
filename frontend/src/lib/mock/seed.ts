/**
 * Deterministic pseudo-random source for fixtures.
 *
 * Fixed seed on purpose: the demo data must not reshuffle on every reload, or
 * you can't tell a real UI change from noise. Swap the seed to get a different
 * but equally stable dataset.
 */

const DEFAULT_SEED = 0x5eed_babe;

/** mulberry32 — small, fast, good enough for fixtures. */
export function createRandom(seed: number = DEFAULT_SEED) {
  let state = seed >>> 0;

  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    /** Float in [0, 1). */
    next,
    /** Integer in [min, max] inclusive. */
    int(min: number, max: number) {
      return Math.floor(next() * (max - min + 1)) + min;
    },
    /** Uniform pick. */
    pick<T>(items: readonly T[]): T {
      return items[Math.floor(next() * items.length)];
    },
    /** Pick `count` distinct items (or all of them if count is larger). */
    sample<T>(items: readonly T[], count: number): T[] {
      const pool = [...items];
      const out: T[] = [];
      while (out.length < count && pool.length > 0) {
        out.push(pool.splice(Math.floor(next() * pool.length), 1)[0]);
      }
      return out;
    },
    /** True with the given probability. */
    chance(probability: number) {
      return next() < probability;
    },
  };
}

export type Random = ReturnType<typeof createRandom>;
