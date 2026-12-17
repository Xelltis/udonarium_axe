import { existsSync, readdirSync } from 'node:fs';

import { lookOf } from '@axe/application/adventure/creature-look';
import { ADVENTURER_ROLES, adventurerOf } from '@axe/domain/rules5e/adventurers';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const FOES = 'src/assets/images/foes';

describe('lookOf', () => {
  const monsters = RULES_EDITIONS.flatMap((edition) => rulesShelf(edition).monsters);
  const adventurers = ADVENTURER_ROLES.map((role) => adventurerOf(role, 1, '5.2.1'));
  const looks = [...monsters, ...adventurers].map((one) => ({ id: one.id, look: lookOf(one) }));

  it('has a picture for every monster of both editions and for every adventurer', () => {
    const missing = looks.filter(({ look }) => !existsSync(look.url.replace('./', 'src/')));
    expect(missing.map(({ id }) => id)).toEqual([]);
  });

  it('bundles no picture that nothing is drawn as', () => {
    const used = new Set(looks.map(({ look }) => look.url.split('/').pop()));
    expect(readdirSync(FOES).filter((name) => !used.has(name))).toEqual([]);
  });

  it('draws a creature as a figure of its own kind, and one without any by a picture of it', () => {
    const { monster } = rulesShelf('5.2.1');
    expect(lookOf(monster('goblin-boss')).model).toBe('goblin');
    expect(lookOf(monster('hobgoblin-captain')).model).toBeUndefined();
    expect(lookOf(monster('skeleton'))).toEqual({ url: './assets/images/foes/skeleton.webp' });
    expect(adventurers.map((one) => lookOf(one).model)).toEqual(['knight', 'warrior', 'thief', 'wizard']);
  });

  it('draws one that goes by another name in the other edition as the same', () => {
    const [older, newer] = ['5.1', '5.2.1'] as const;
    const pairs = [
      ['tough', 'thug'],
      ['bugbear-warrior', 'bugbear'],
      ['swarm-of-piranhas', 'swarm-of-quippers'],
    ];
    for (const [now, before] of pairs)
      expect(lookOf(rulesShelf(newer).monster(now))).toEqual(lookOf(rulesShelf(older).monster(before)));
  });
});
