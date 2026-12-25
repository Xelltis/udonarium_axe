/** So many of a list spread evenly along it, or all of it where there are no more. */
export function thinned<T>(list: readonly T[], most: number): readonly T[] {
  if (list.length <= most) return list;
  const left = Math.max(0, most);
  return list.filter((_, at) => Math.floor(((at + 1) * left) / list.length) > Math.floor((at * left) / list.length));
}
