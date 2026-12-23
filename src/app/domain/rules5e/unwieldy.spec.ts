import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { isTooHeavy, unwieldinessOf } from '@axe/domain/rules5e/unwieldy';
import type { WeaponId } from '@axe/domain/rules5e/weapons';
import { weaponNameOf, weaponOf } from '@axe/domain/rules5e/weapons';
import { armedHero, blowOf, dueling } from '@axe/testing/rules5e-weapons';

/** How unwieldy a weapon is to a fighter of some scores and a size, against a foe so many cells off. */
function unwieldy(
  edition: RulesEdition,
  of: WeaponId,
  { size = 'medium', scores, cells = 1 }: { size?: 'small' | 'medium'; scores?: number[]; cells?: number } = {}
): number {
  const hero = armedHero('fighter', edition, [{ of, count: 1 }]);
  const { battle, me, foe } = dueling({ ...hero, size, ...(scores ? { scores } : {}) }, edition, cells);
  return unwieldinessOf(battle, me, blowOf(me.creature, weaponNameOf(of)), foe);
}

const WEAK = [12, 16, 10, 10, 10, 10];
const SLOW = [16, 12, 10, 10, 10, 10];

describe('heavy weapons', () => {
  it('are too much for anybody small by the older rules', () => {
    expect([unwieldy('5.1', 'greatsword', { size: 'small' }), unwieldy('5.1', 'greatsword')]).toEqual([1, 0]);
    expect(unwieldy('5.1', 'longsword', { size: 'small' })).toBe(0);
    expect(unwieldy('5.1', 'greatsword', { scores: WEAK })).toBe(0);
  });

  it('take a strength of 13 to strike with and a dexterity of 13 to shoot with by the newer', () => {
    expect(unwieldy('5.2.1', 'greatsword', { size: 'small' })).toBe(0);
    expect([unwieldy('5.2.1', 'greatsword', { scores: WEAK }), unwieldy('5.2.1', 'longbow', { scores: WEAK })]).toEqual(
      [1, 0]
    );
    expect([unwieldy('5.2.1', 'greatsword', { scores: SLOW }), unwieldy('5.2.1', 'longbow', { scores: SLOW })]).toEqual(
      [0, 1]
    );
    const maul = weaponOf('5.2.1', 'maul');
    const { battle, me } = dueling(armedHero('fighter', '5.2.1', []), '5.2.1');
    me.creature = { ...me.creature, scores: [13, 10, 10, 10, 10, 10] };
    expect(maul && isTooHeavy(battle, me, maul)).toBe(false);
  });
});

describe('a lance', () => {
  it('is unwieldy against whoever is within 5 feet by the older rules alone', () => {
    expect([unwieldy('5.1', 'lance'), unwieldy('5.1', 'lance', { cells: 2 })]).toEqual([1, 0]);
    expect(unwieldy('5.2.1', 'lance')).toBe(0);
    expect(unwieldy('5.1', 'glaive')).toBe(0);
  });
});
