import { orderWithSecond, secondDue, secondOf, twiceIn } from '@axe/domain/rules5e/acting-twice';
import type { Battle } from '@axe/domain/rules5e/battle';
import { rollInitiative } from '@axe/domain/rules5e/initiative';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

/** A thief of the seventeenth level that goes at 20 among others that go at what is told. */
function fight(others: Readonly<Record<string, number>>, edition: RulesEdition = '5.2.1'): Battle {
  const battle = battleOf(
    [
      ['me', heroOf('rogue', 17, edition), 5, 5],
      ...Object.keys(others).map((id, at): [string, ReturnType<typeof dummy>, number, number] => [id, dummy(), at, 0]),
    ],
    { edition }
  );
  fighterIn(battle, 'me').initiative = 20;
  for (const [id, initiative] of Object.entries(others)) fighterIn(battle, id).initiative = initiative;
  battle.order = ['me', ...Object.keys(others)];
  return battle;
}

describe('one that takes two turns in the first round of a fight', () => {
  const next = (battle: Battle, id: string) => secondDue(battle, ['me'], fighterIn(battle, id));

  it('has the second ahead of whoever goes at less than 10 below it, and not ahead of the rest', () => {
    const battle = fight({ foe: 15, foe2: 9 });
    expect([next(battle, 'foe'), next(battle, 'foe2')]).toEqual([undefined, 'me']);
  });

  it('has it before the round is over where everybody else goes ahead of it, and in no round but the first', () => {
    const battle = fight({ foe: 15 });
    expect(secondDue(battle, ['me'], undefined)).toBe('me');
    battle.round = 2;
    expect(secondDue(battle, ['me'], undefined)).toBeUndefined();
  });

  it('takes its place in the order for what goes by turns', () => {
    const battle = fight({ foe: 15, foe2: 9 });
    expect(orderWithSecond(battle, 'me')).toEqual(['me', 'foe', secondOf('me'), 'foe2']);
    expect(orderWithSecond(fight({ foe: 15 }), 'me')).toEqual(['me', 'foe', secondOf('me')]);
  });

  it('has none while it is surprised by the older rules, and has it all the same by the newer', () => {
    const twice = (edition: RulesEdition, isSurprised: boolean): string[] => {
      const battle = fight({ foe: 15 }, edition);
      const me = fighterIn(battle, 'me');
      rollInitiative(battle, battle.fighters, isSurprised ? [me] : [], rolls());
      return twiceIn(battle.fighters);
    };
    expect([twice('5.1', false), twice('5.1', true), twice('5.2.1', true)]).toEqual([['me'], [], ['me']]);
  });
});
