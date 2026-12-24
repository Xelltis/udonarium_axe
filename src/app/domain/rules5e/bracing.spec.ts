import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { type Answer, type AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { armourOf } from '@axe/domain/rules5e/conditions';
import { shove } from '@axe/domain/rules5e/harm';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const PLATE = 'dwarven-plate/plate';

describe.each(EDITIONS)('armour that braces whoever is moved in it, by the %s rules', (edition) => {
  /** Somebody in dwarven plate at the fifth cell of a row, a foe beside them, and a friend of theirs further off. */
  function stood(worn: string[] = [PLATE]): { battle: Battle; me: Fighter; foe: Fighter } {
    const { spells } = rulesShelf(edition);
    const clothes = { armour: 'plate', shield: false } as const;
    const hero = withGear(adventurerOf('fighter', 9, edition, { spells, seed: 'braced', clothes }), worn, edition);
    const battle = battleOf(
      [
        ['foe', dummy(), 4, 5],
        ['me', hero, 5, 5],
        ['friend', dummy(), 5, 12],
      ],
      { edition }
    );
    return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
  }

  const colOf = ({ at }: Fighter): number => at % 20;
  const pushed = (at: ReturnType<typeof stood>, feet: number, from = at.foe): Beat[] =>
    shove(at.battle, from, at.me, feet, { name: 'Gust' }, rolls());

  it('has one left to itself be moved ten feet less, with its reaction, to stay beside whom it fights', () => {
    const at = stood();
    expect(armourOf(at.me) - armourOf(stood([]).me)).toBe(2);
    const beats = pushed(at, 15);
    expect([colOf(at.me), at.me.reacted]).toEqual([6, true]);
    expect(beats[0]).toEqual({ is: 'use', who: 'me', name: PLATE, as: 'reaction', targets: [] });
    pushed(at, 15);
    expect(colOf(at.me)).toBe(9);
    const plain = stood([]);
    pushed(plain, 15);
    expect(colOf(plain.me)).toBe(8);
  });

  it('is not moved at all where that would be no farther, and no less through the air or by a friend', () => {
    const still = stood();
    expect(pushed(still, 10).map(({ is }) => is)).toEqual(['use']);
    expect(colOf(still.me)).toBe(5);
    const up = stood();
    up.me.up = 10;
    pushed(up, 10);
    expect(colOf(up.me)).toBe(7);
    const thrown = stood();
    shove(thrown.battle, thrown.foe, thrown.me, 10, { name: 'Gust', isHurled: true }, rolls());
    expect(colOf(thrown.me)).toBe(7);
    const friendly = stood();
    pushed(friendly, 10, { ...friendly.foe, side: friendly.me.side });
    expect(colOf(friendly.me)).toBe(7);
  });

  it('may be braced by five feet alone, or not, as whoever plays it has it', () => {
    const asked = (at: ReturnType<typeof stood>, answers: readonly Answer[]): AskedNow | undefined => {
      at.battle.asking = askingWith(() => false, answers);
      try {
        pushed(at, 15);
      } catch (error) {
        return error as AskedNow;
      }
      return undefined;
    };
    const { asked: put } = asked(stood(), [])!;
    expect(put.about).toMatchObject({ is: 'braces', who: 'foe', at: 'me', name: 'Gust' });
    expect(put.options.map(({ id }) => id)).toEqual(['brace-10', 'brace-5']);
    const ends = ['brace-10', 'brace-5', PASS].map((pick) => {
      const at = stood();
      asked(at, [{ key: put.key, pick }]);
      return [colOf(at.me), at.me.reacted ?? false];
    });
    expect(ends).toEqual([
      [6, true],
      [7, true],
      [8, false],
    ]);
  });
});
