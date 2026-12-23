import {
  cladBar,
  cladIn,
  cladOff,
  mayBeClad,
  type PouchWithGoods,
  thingsOfThose,
} from '@axe/domain/adventure/run-clad';
import { cladBy, readRunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

const EMPTY: PouchWithGoods = { gold: 0, items: {}, worn: {}, goods: {} };
const HORSE = 'horse-1';

function field() {
  const animal = (id: string) => rulesShelf('5.2.1').monster(id);
  return battleOf([
    ['me', dummy(), 1, 1],
    ['horse', animal('riding-horse'), 3, 1],
    ['griffon', animal('griffon'), 6, 1],
    ['foe-horse', animal('riding-horse'), 12, 1],
  ]);
}

describe('what may go on an animal of the party', () => {
  const barOf = (who: string, id: string, change: (battle: ReturnType<typeof field>) => void = () => undefined) => {
    const battle = field();
    change(battle);
    return cladBar(battle, fighterIn(battle, who), id);
  };

  it('is tack, on one with a back to it, and no saddle to sit in on one that flies but a special one', () => {
    expect([barOf('horse', 'saddle-riding'), barOf('horse', 'saddle-exotic'), barOf('horse', 'rope')]).toEqual([
      null,
      null,
      'unfit',
    ]);
    const saddles = ['saddle-riding', 'saddle-military', 'saddle-exotic', 'saddle-pack', 'saddlebags'];
    expect(saddles.map((id) => barOf('griffon', id))).toEqual(['unfit', 'unfit', null, null, null]);
    expect([barOf('me', 'saddle-riding'), barOf('foe-horse', 'saddle-riding')]).toEqual(['unfit', 'unfit']);
  });

  it('is nothing on one with somebody on it, nor on one that is dead or has only the shape of a horse', () => {
    const rides = (battle: ReturnType<typeof field>) =>
      (fighterIn(battle, 'me').riding = { on: 'horse', at: fighterIn(battle, 'horse').at });
    expect(barOf('horse', 'saddle-riding', rides)).toBe('ridden');
    const battle = field();
    const horse = fighterIn(battle, 'horse');
    expect(mayBeClad(horse)).toBe(true);
    expect(mayBeClad({ ...horse, unshaped: dummy() })).toBe(false);
    expect(mayBeClad({ ...horse, dead: true })).toBe(false);
  });
});

describe('what an animal has on', () => {
  const pouch: PouchWithGoods = { ...EMPTY, goods: { 'saddle-riding': 1, 'saddle-military': 1, saddlebags: 2 } };

  it('comes out of the goods, one thing to a place, what was there going back among them', () => {
    const first = cladIn(pouch, HORSE, 'saddle-riding')!;
    expect(first.goods).toEqual({ 'saddle-military': 1, saddlebags: 2 });
    const bags = cladIn(first, HORSE, 'saddlebags')!;
    const other = cladIn(bags, HORSE, 'saddle-military')!;
    expect([...cladBy(other, HORSE)].sort()).toEqual(['saddle-military', 'saddlebags']);
    expect(other.goods).toEqual({ 'saddle-riding': 1, saddlebags: 1 });
    expect(cladIn(other, HORSE, 'saddle-exotic')).toBeNull();
  });

  it('goes back among them as it is taken off, and nothing it never had on does', () => {
    const on = cladIn(pouch, HORSE, 'saddle-riding')!;
    expect(cladOff(on, HORSE, 'saddle-riding')).toEqual(pouch);
    expect(cladOff(on, HORSE, 'saddlebags')).toBeNull();
    expect(cladOff(on, 'horse-2', 'saddle-riding')).toBeNull();
  });

  it('is written down with the pouch and read as it was', () => {
    const on = cladIn(pouch, HORSE, 'saddle-riding')!;
    expect(readRunPouch(writeRunPouch(on)).clad).toEqual({ [HORSE]: ['saddle-riding'] });
    expect(readRunPouch(writeRunPouch(pouch)).clad).toBeUndefined();
  });

  it('comes back to the party with what is magic of those that are with it no more', () => {
    const shoes = 'horseshoes-of-speed';
    const on = { ...cladIn(pouch, HORSE, 'saddle-riding')!, worn: { [HORSE]: [shoes], hero: ['boots-of-speed'] } };
    expect(thingsOfThose(on, () => true)).toBeNull();
    const after = thingsOfThose(on, (mark) => mark === 'hero')!;
    expect(after.goods).toEqual(pouch.goods);
    expect(after.items).toEqual({ [shoes]: 1 });
    expect([after.worn, after.clad]).toEqual([{ hero: ['boots-of-speed'] }, undefined]);
    const shod = thingsOfThose({ ...pouch, worn: { [HORSE]: [shoes] } }, () => false)!;
    expect([shod.items, shod.worn]).toEqual([{ [shoes]: 1 }, {}]);
  });
});
