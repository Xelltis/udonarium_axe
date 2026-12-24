import { contestOdds } from '@axe/domain/rules5e/ability-checks';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { getOn, isFitToRide, mayGetOn } from '@axe/domain/rules5e/riding';
import { asksForExoticSaddle, saddleOn, sitsFast, tackPlaceOf } from '@axe/domain/rules5e/tack';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const BOTH = ['5.1', '5.2.1'] as const;

/** Somebody beside a creature of its own side with some tack on. */
function beside(edition: (typeof BOTH)[number], animal: string, ...clad: string[]) {
  const battle = battleOf(
    [
      ['me', dummy(), 5, 5],
      ['animal', rulesShelf(edition).monster(animal), 6, 5],
      ['foe', dummy(), 17, 5],
    ],
    { edition }
  );
  const [me, animalIn] = [fighterIn(battle, 'me'), fighterIn(battle, 'animal')];
  if (clad.length > 0) animalIn.clad = clad;
  me.spent = freshTurn();
  return { battle, me, animal: animalIn };
}

describe('what goes on an animal', () => {
  it('has a place of its own there, and other goods have none', () => {
    const things = ['saddle-riding', 'saddle-exotic', 'bit-and-bridle', 'saddlebags', 'feed', 'rope'];
    expect(things.map(tackPlaceOf)).toEqual(['saddle', 'saddle', 'bridle', 'bags', undefined, undefined]);
    expect(saddleOn({ clad: ['saddlebags', 'saddle-pack'] })).toBe('saddle-pack');
    expect(saddleOn({ clad: ['saddlebags'] })).toBeUndefined();
    expect(saddleOn({})).toBeUndefined();
  });
});

describe.each(BOTH)('the saddle an animal asks for, by the rules of %s', (edition) => {
  it('is a special one for those that fly or live in water, and none for those that go on land', () => {
    const asks = (id: string): boolean => asksForExoticSaddle(rulesShelf(edition).monster(id));
    expect(['griffon', 'pegasus', 'reef-shark', 'crocodile'].map(asks)).toEqual([true, true, true, true]);
    expect(['riding-horse', 'elephant', 'mastiff', 'polar-bear'].map(asks)).toEqual([false, false, false, false]);
  });

  it('keeps anybody off one of those that has not got it on, and tells of that', () => {
    const rides = (...clad: string[]) => {
      const { battle, me, animal } = beside(edition, 'griffon', ...clad);
      const use = handUsesOf(battle, me).find(({ key }) => key === 'ride/animal');
      return [mayGetOn(battle, me, animal), use?.isReady, use?.unsaddled];
    };
    expect(rides()).toEqual([false, false, true]);
    expect(rides('saddle-riding')).toEqual([false, false, true]);
    expect(rides('saddle-exotic')).toEqual([true, true, undefined]);
    const horse = beside(edition, 'riding-horse');
    expect(mayGetOn(horse.battle, horse.me, horse.animal)).toBe(true);
    expect(handUsesOf(horse.battle, horse.me).some(({ unsaddled }) => unsaddled)).toBe(false);
  });

  it('is taken to be on what foes ride, and on a steed a spell has called up', () => {
    const { animal } = beside(edition, 'griffon');
    animal.side = animal.home = 'foes';
    expect(isFitToRide(animal)).toBe(true);
    const called = beside(edition, 'pegasus').animal;
    expect(isFitToRide(called)).toBe(false);
    called.effects.push({ name: 'find-steed', from: 'me', binds: true });
    expect(isFitToRide(called)).toBe(true);
  });

  it('holds its rider fast on a check to stay on where it is one for war, and in no other saddle', () => {
    const against = { name: 'x', by: 'foe', contestBy: 'str', sureFor: undefined } as const;
    const holdsIn = (...clad: string[]) => {
      const { battle, me, animal } = beside(edition, 'riding-horse', ...clad);
      expect(sitsFast(battle, me)).toBe(false);
      getOn(battle, me, animal, true, rolls());
      const odds = (more: { unseats?: true }): number => contestOdds(battle, me, 'str', { ...against, ...more }, 0);
      return [sitsFast(battle, me), odds({ unseats: true }) > odds({})];
    };
    expect(holdsIn('saddle-military')).toEqual([true, true]);
    expect(holdsIn('saddle-riding')).toEqual([false, false]);
  });
});
