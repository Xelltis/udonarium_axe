/**
 * Writes what one object holds under a key over what another holds under it, for keys named in a
 * list: the value keeps the kind the key has on both, so a list of keys of different kinds can be
 * walked without reading every value as any kind at all.
 */
export function copyField<T, K extends keyof T>(to: T, from: Pick<T, K>, key: K): void {
  to[key] = from[key];
}

/** As {@link copyField}, but only where the object read from holds a value under the key at all. */
export function copyFieldIfSet<T, K extends keyof T>(to: T, from: Partial<Pick<T, K>>, key: K): void {
  const value = from[key];
  if (value !== undefined) to[key] = value;
}
