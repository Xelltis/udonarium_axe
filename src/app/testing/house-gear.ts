import type { GearBook } from '@axe/domain/rules5e/gear-kit';
import { GEAR } from '@axe/domain/rules5e/magic-gear';

/**
 * Has the books have some magic things of a test's own in them besides, by what they go by, for as long as the tests
 * told of right where this is called run: for what no book has a thing to show.
 */
export function withHouseGear(books: Readonly<Record<string, GearBook>>): void {
  const all = GEAR as Record<string, GearBook>;
  beforeAll(() => {
    for (const [id, book] of Object.entries(books)) {
      if (Object.hasOwn(all, id)) throw new Error(`${id} is in the books already`);
      all[id] = book;
    }
  });
  afterAll(() => {
    for (const id of Object.keys(books)) delete all[id];
  });
}
