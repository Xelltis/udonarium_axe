import { bestiaryOf } from '@axe/domain/rules5e/summon-blocks';
import { readTurnedThing, turnedThingOf, turnedThingsFor } from '@axe/domain/rules5e/turned-things';

describe('turned-things', () => {
  it('has the armour of its stuff and the hit points of its size, fragile ones fewer', () => {
    const told = (id: string) => {
      const { ac, hp, hitDice, size, speed, immune } = turnedThingOf(id)!;
      return { ac, hp, hitDice, size, walk: speed.walk, immune };
    };
    const immune = ['poison', 'psychic'];
    expect(told('thing-medium-iron')).toEqual({ ac: 19, hp: 18, hitDice: '4d8', size: 'medium', walk: 0, immune });
    expect(told('thing-large-glass')).toEqual({ ac: 13, hp: 5, hitDice: '1d10', size: 'large', walk: 0, immune });
    expect(told('thing-tiny-adamantine')).toMatchObject({ ac: 23, hp: 5, hitDice: '2d4' });
    expect(told('thing-small-cloth')).toMatchObject({ ac: 11, hp: 3 });
  });

  it('is told from every other id', () => {
    expect(readTurnedThing('thing-small-wood')).toEqual({ size: 'small', stuff: 'wood' });
    for (const id of ['thing-huge-wood', 'thing-small-cheese', 'brown-bear', 'thing', 'giant-small-wood']) {
      expect(readTurnedThing(id), id).toBeNull();
      expect(turnedThingOf(id), id).toBeUndefined();
    }
  });

  it('is no larger than what is turned into it, the hardest to break first', () => {
    const sizesFor = (size: 'tiny' | 'medium' | 'gargantuan') => [
      ...new Set(turnedThingsFor(size).map((one) => one.size)),
    ];
    expect(sizesFor('tiny')).toEqual(['tiny']);
    expect(sizesFor('medium').sort()).toEqual(['medium', 'small', 'tiny']);
    expect(sizesFor('gargantuan').sort()).toEqual(['large', 'medium', 'small', 'tiny']);
    expect(turnedThingsFor('medium')[0].id).toBe('thing-medium-adamantine');
    expect(turnedThingsFor('medium')).toHaveLength(21);
  });

  it('is had by the books somebody is in the shape of it out of', () => {
    expect(bestiaryOf([], '5.1').of({ id: 'thing-medium-stone' })?.ac).toBe(17);
    expect(bestiaryOf([], '5.2.1').of({ id: 'thing-medium-cheese' })).toBeUndefined();
  });
});
