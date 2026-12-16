import { existsSync } from 'node:fs';

import { lookOf } from '@axe/application/adventure/creature-look';
import { ADVENTURER_ROLES, adventurerOf } from '@axe/domain/rules5e/adventurers';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

describe('lookOf', () => {
  it('has a picture for every monster of both editions and for every adventurer', () => {
    const creatures = RULES_EDITIONS.flatMap((edition) => [
      ...rulesShelf(edition).monsters,
      ...ADVENTURER_ROLES.map((role) => adventurerOf(role, 1, edition)),
    ]);
    const missing = creatures.filter((one) => !existsSync(lookOf(one).url.replace('./', 'src/')));
    expect(missing.map(({ id }) => id)).toEqual([]);
  });

  it('draws a creature as a figure of its own kind, and one without any by the crest of its type', () => {
    const { monster } = rulesShelf('5.2.1');
    expect(lookOf(monster('goblin-boss')).model).toBe('goblin');
    expect(lookOf(monster('hobgoblin-captain')).model).toBeUndefined();
    expect(lookOf(monster('skeleton'))).toEqual({ url: './assets/images/creatures/undead.webp' });
    const figures = ADVENTURER_ROLES.map((role) => lookOf(adventurerOf(role, 1, '5.2.1')).model);
    expect(figures).toEqual(['knight', 'warrior', 'thief', 'wizard']);
  });
});
