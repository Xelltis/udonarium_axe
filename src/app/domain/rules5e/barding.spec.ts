import { barded, bardingAmong } from '@axe/domain/rules5e/barding';
import { goodOf, goodsOf } from '@axe/domain/rules5e/gear-goods';
import { bardingOf, tackPlaceOf } from '@axe/domain/rules5e/tack';
import { animalWare, wareOf } from '@axe/domain/rules5e/wares';
import { walkOf } from '@axe/domain/rules5e/wearing';
import { rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;

describe('armour made for an animal', () => {
  it('is any there is for people but a shield, for four times the price and twice as heavy', () => {
    for (const edition of EDITIONS) {
      const [plate, barding] = ['plate', 'barding/plate'].map((id) => goodOf(id, edition)!);
      expect([barding.cost / plate.cost, barding.weight / plate.weight]).toEqual([4, 2]);
      expect(goodsOf(edition).filter(({ id }) => bardingOf(id))).toHaveLength(12);
      expect(goodOf('barding/shield', edition)).toBeUndefined();
      expect(wareOf('barding/leather', edition, () => undefined)?.shelf).toBe(
        wareOf(animalWare('pony'), edition, () => undefined)?.shelf
      );
    }
  });

  it('goes on it in a place of its own, beside a saddle', () => {
    expect(['barding/plate', 'barding/rope', 'plate', 'saddle-riding'].map(tackPlaceOf)).toEqual([
      ...['armour', undefined],
      ...[undefined, 'saddle'],
    ]);
    expect(bardingAmong(['saddle-riding', 'barding/hide'])).toBe('hide');
    expect(bardingAmong(['saddle-riding'])).toBeUndefined();
  });

  it('gives it the armour class of that, and slows it down where that is too heavy for it', () => {
    for (const edition of EDITIONS) {
      const { monster } = rulesShelf(edition);
      const [horse, dog] = [monster('warhorse'), monster('mastiff')];
      const plated = barded(horse, ['barding/plate'], edition);
      expect([plated.ac, plated.wears, walkOf(plated)]).toEqual([18, 'plate', horse.speed.walk]);
      const slow = barded(dog, ['barding/plate'], edition);
      expect([slow.ac, walkOf(slow)]).toEqual([18, dog.speed.walk - 10]);
      expect(barded(horse, ['saddle-riding'], edition)).toBe(horse);
    }
  });
});
