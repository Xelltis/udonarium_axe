import type { Battle } from '@axe/domain/rules5e/battle';
import { type BattleGround, openGround } from '@axe/domain/rules5e/battle-ground';
import { headroomOf } from '@axe/domain/rules5e/ceilings';
import { takeStep } from '@axe/domain/rules5e/choose';
import { doByHand } from '@axe/domain/rules5e/hand';
import { bring, highestFlungTo, mayBeFlungTo } from '@axe/domain/rules5e/harm';
import { heightsOf } from '@axe/domain/rules5e/levitating';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

/** Open ground of twenty cells by twenty under a ceiling so high, but for the cells the test leaves open to the sky. */
function under(high: number, open: readonly number[] = []): BattleGround {
  return { ...openGround(20, 20), ceiling: { high, cells: { get: (cell) => !open.includes(cell) } } };
}

const pair = (ground: BattleGround): Battle =>
  battleOf(
    [
      ['me', dummy(), 5, 5],
      ['foe', dummy({ hp: 100 }), 8, 5],
    ],
    { ground }
  );

describe('what is over the ground', () => {
  it('leaves room for a creature up to the ceiling, as high as it is across, by whole steps', () => {
    expect([1, 2, 3].map((span) => headroomOf(under(12.5), { at: 0, span }))).toEqual([5, 0, 0]);
    expect(headroomOf(under(20), { at: 0, span: 1 })).toBe(15);
    expect(headroomOf(openGround(20, 20), { at: 0, span: 1 })).toBe(Infinity);
  });

  it('is over a creature that has any of its space under it', () => {
    const ground = under(20, [0, 1]);
    expect(headroomOf(ground, { at: 0, span: 1 })).toBe(Infinity);
    expect(headroomOf(ground, { at: 0, span: 2 })).toBe(10);
  });

  it('leaves no more room than a slab hung beneath it does', () => {
    const raised = [{ high: 15, low: 15, marks: new Map([[0, 0]]), roof: new Set([0]) }];
    const ground = { ...under(30), raised };
    expect([0, 1].map((at) => headroomOf(ground, { at, span: 1 }))).toEqual([10, 25]);
    expect(headroomOf(ground, { at: 0, span: 1, up: 15 })).toBe(25);
  });

  it('lets magic raise somebody no higher', () => {
    const battle = pair(under(20));
    const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
    expect(heightsOf(battle, me, foe, 20, 60)).toEqual([5, 10, 15]);
    expect(highestFlungTo(battle, me, foe, 30, 60, foe.at)).toBe(15);
    expect(mayBeFlungTo(battle, me, foe, 30, 60, { at: foe.at, up: 20 })).toBe(false);
    battle.ground = openGround(20, 20);
    expect(highestFlungTo(battle, me, foe, 30, 60, foe.at)).toBe(30);
  });

  it('has one that lets go of what it carries do so from no higher', () => {
    const battle = battleOf(
      [
        ['me', rulesShelf('5.2.1').monster('roc'), 4, 5],
        ['foe', dummy({ hp: 100 }), 3, 5],
      ],
      { ground: under(50) }
    );
    const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
    bring(battle, foe, { is: 'grappled', escape: 19 }, { name: 'Talons', by: 'me' });
    const beats = doByHand(battle, me, { key: 'bonus/deed/Swoop', at: me.at }, rolls());
    expect(beats).toContainEqual({ is: 'rise', who: 'me', up: 50 - me.span * 5 });
    expect(beats).toContainEqual({ is: 'fall', who: 'foe', feet: 50 - me.span * 5 });
  });

  it('keeps one left to itself from letting go of what it carries where that would not be harmed', () => {
    const falls = [50, 25].map((high) => {
      const battle = battleOf(
        [
          ['me', rulesShelf('5.2.1').monster('roc'), 4, 5],
          ['foe', dummy({ hp: 100 }), 3, 5],
        ],
        { ground: under(high) }
      );
      const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
      bring(battle, foe, { is: 'grappled', escape: 19 }, { name: 'Talons', by: 'me' });
      me.spent.action = true;
      return (takeStep(battle, me, rolls()) ?? []).some(({ is }) => is === 'fall');
    });
    expect(falls).toEqual([true, false]);
  });
});
