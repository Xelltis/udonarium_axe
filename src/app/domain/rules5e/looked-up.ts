/** What is found for an id, kept as it was found the first time that id is asked for: nothing as well as something. */
export function lookedUp<T>(find: (id: string) => T): (id: string) => T {
  const known = new Map<string, T>();
  return (id) => {
    if (known.has(id)) return known.get(id)!;
    const found = find(id);
    known.set(id, found);
    return found;
  };
}
