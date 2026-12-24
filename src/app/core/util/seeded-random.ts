/** A mulberry32 generator. The same seed always gives the same sequence. */
export function seededRandom(seed: number): () => number {
  let state = Math.floor(Math.abs(seed)) % 4294967296 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** The seed of a name with nothing in it. */
const UNTOLD = 0x811c9dc5;

/**
 * A seed told by a name, the same for the same name wherever it is worked out. The seed of a name that goes on from
 * another is told by the rest of it and the seed of that: `seedOf('ab')` is `seedOf('b', seedOf('a'))`.
 */
export function seedOf(name: string, before = UNTOLD): number {
  let seed = before;
  for (let at = 0; at < name.length; at++) seed = Math.imul(seed ^ name.charCodeAt(at), 0x01000193);
  return seed >>> 0;
}
