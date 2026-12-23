import { canSee, findsOut } from '@axe/domain/rules5e/conditions';
import { inflict } from '@axe/domain/rules5e/harm';
import type { ConditionName } from '@axe/domain/rules5e/rules-data';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

describe('Blindsense', () => {
  /** A rogue of a level, and a foe so many cells off that nobody finds out. */
  function near(level: number, cells: number, own: readonly ConditionName[] = [], foes: readonly ConditionName[] = []) {
    const battle = battleOf(
      [
        ['me', heroOf('rogue', level, '5.1'), 5, 5],
        ['foe', dummy({ hp: 200 }), 5 + cells, 5],
      ],
      { edition: '5.1' }
    );
    const me = fighterIn(battle, 'me');
    const foe = fighterIn(battle, 'foe');
    foe.hidden = 99;
    for (const [on, conditions] of [
      [me, own],
      [foe, foes],
    ] as const) {
      inflict(
        battle,
        foe,
        on,
        { conditions: conditions.map((is) => ({ is })) },
        { name: 'Haze', by: 'foe' },
        {},
        rolls()
      );
    }
    return { found: findsOut(battle, me, foe), seen: canSee(battle, me, foe) };
  }

  it('has nobody hide from it within 10 feet from level 14', () => {
    expect([near(13, 2).found, near(14, 2).found, near(14, 3).found]).toEqual([false, true, false]);
  });

  it('works by hearing alone, and shows it nothing of what is invisible', () => {
    expect(near(14, 2, ['deafened']).found).toBe(false);
    expect(near(14, 2, [], ['invisible'])).toEqual({ found: true, seen: false });
  });
});
