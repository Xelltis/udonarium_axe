import { PASS } from '@axe/domain/rules5e/asking';
import type { Battle } from '@axe/domain/rules5e/battle';
import { orderOf } from '@axe/domain/rules5e/initiative';
import { settleTie, tiedOf } from '@axe/domain/rules5e/initiative-ties';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

/** A fight in which each rolled what is given, those quicker by nature first where that is the same. */
function rolled(numbers: Readonly<Record<string, number>>, edition: RulesEdition = '5.2.1'): Battle {
  const ids = Object.keys(numbers);
  const battle = battleOf(
    ids.map((id, at) => [id, dummy({ initiative: 9 - at }), at, 1]),
    { edition }
  );
  for (const id of ids) fighterIn(battle, id).initiative = numbers[id];
  return battle;
}

const orderIn = (battle: Battle) => orderOf(battle).map(({ id }) => id);
const settled = (numbers: Readonly<Record<string, number>>, picks: readonly string[], edition?: RulesEdition) =>
  askedThrough(
    () => rolled(numbers, edition),
    settleTie,
    () => 0.5,
    picks
  );

describe.each(['5.1', '5.2.1'] as const)('those of the party who rolled the same, %s', (edition) => {
  it('say who of them acts first, one after another', () => {
    const { done, battle, asked } = settled({ a: 12, b: 12, c: 12, d: 9 }, ['c', 'b'], edition);
    expect(asked.map(({ who, about, options }) => [who, about.is, about.at, options.map((one) => one.who)])).toEqual([
      ['a', 'ties', 'a', ['b', 'c']],
      ['a', 'ties', 'a', ['b']],
    ]);
    expect(orderIn(battle)).toEqual(['c', 'b', 'a', 'd']);
    expect(done).toEqual([{ is: 'tied', who: 'c', order: ['c', 'b', 'a'] }]);
    expect(tiedOf(battle)).toEqual([]);
  });
});

describe('a tie for who acts first', () => {
  it('is left as it stands where nobody says otherwise, and is asked of no more', () => {
    const { done, battle } = settled({ a: 12, b: 12 }, [PASS]);
    expect([done, orderIn(battle), tiedOf(battle)]).toEqual([[], ['a', 'b'], []]);
    expect(fighterIn(battle, 'a').initiative).toBe(12);
  });

  it('leaves foes with the same number the places they have among the party', () => {
    const { battle } = settled({ a: 12, foe: 12, b: 12, foe2: 12 }, ['b']);
    expect(orderIn(battle)).toEqual(['b', 'foe', 'a', 'foe2']);
    expect(orderOf(battle).at(-1)!.initiative).toBeGreaterThan(11);
  });

  it('is none between one of the party and foes, nor among foes', () => {
    expect(tiedOf(rolled({ a: 12, foe: 12, foe2: 12, b: 10 }))).toEqual([]);
  });

  it('takes the highest number first, and the next after that', () => {
    const battle = rolled({ a: 9, b: 9, c: 14, d: 14 });
    expect(tiedOf(battle).map(({ id }) => id)).toEqual(['c', 'd']);
    settleTie(battle);
    expect(tiedOf(battle).map(({ id }) => id)).toEqual(['a', 'b']);
  });

  it('is asked of whoever of them is played, where the first of them is not', () => {
    const make = (): Battle => {
      const battle = rolled({ foe: 12, a: 12, b: 12 });
      Object.assign(fighterIn(battle, 'foe'), { side: 'foes', home: 'party' });
      return battle;
    };
    const { asked, battle } = askedThrough(make, settleTie, () => 0.5, ['a']);
    expect(asked[0]).toMatchObject({ who: 'a', about: { at: 'foe' }, options: [{ id: 'a' }, { id: 'b' }] });
    expect(orderIn(battle)[0]).toBe('a');
  });

  it('has one who acts right after whoever called it do so still', () => {
    const make = (): Battle => {
      const battle = rolled({ a: 12, b: 12, pet: 11.95 });
      Object.assign(fighterIn(battle, 'pet'), { follows: true, calledBy: 'b' });
      return battle;
    };
    expect(orderIn(askedThrough(make, settleTie, () => 0.5, ['b']).battle)).toEqual(['b', 'pet', 'a']);
    expect(orderIn(askedThrough(make, settleTie, () => 0.5, [PASS]).battle)).toEqual(['a', 'b', 'pet']);
  });
});
