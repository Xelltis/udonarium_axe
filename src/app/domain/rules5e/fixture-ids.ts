/**
 * What stands about a place that is no creature and no spell: its doors and the locks of them, what may be opened, and
 * what there is to the traps the party knows of. All of it may be struck and broken, by what either book has objects of
 * a stuff and a size stand, and the most of it burst open by strength.
 */
export const FIXTURE_SORTS = ['door', 'lock', 'thing', 'lid', 'statue', 'stone', 'face'] as const;
export type FixtureSort = (typeof FIXTURE_SORTS)[number];

const FIXTURE_ID = /^fix:([a-z]+):(.+)$/;

/** The name something of a place goes by as a target. */
export function fixtureIdOf(sort: FixtureSort, key: string | number): string {
  return `fix:${sort}:${key}`;
}

/**
 * What the name of something of a place tells of it, or nothing for the name of anything else: a door by the cell of a
 * leaf of it, a lock by the first cell of its door, a thing by its kind and its id, and the rest by the id of the trap.
 */
export function fixtureOfId(id: string): { sort: FixtureSort; key: string; kind?: string } | undefined {
  const found = FIXTURE_ID.exec(id);
  const sort = FIXTURE_SORTS.find((one) => one === found?.[1]);
  if (!found || !sort) return undefined;
  if (sort !== 'thing') return { sort, key: found[2] };
  const [kind, ...rest] = found[2].split(':');
  return { sort, key: rest.join(':'), kind };
}
