import type { Battle } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { modeOfBlowAt } from '@axe/domain/rules5e/battle-rolls';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { isLitBySpell, isOutlinedAt } from '@axe/domain/rules5e/light-sources';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const SPELL = 'faerie-fire';
const cell = (col: number, row: number) => row * 20 + col;

/** A dark floor with a chest, a keg and a fallen club about one place, and a barrel a long way from it. */
function hall(edition: RulesEdition, isEmpty = false): Battle {
  const battle = battleOf(
    [
      ['me', casterOf({ [SPELL]: 1 }), 2, 10],
      ['foe', dummy({ hp: 90 }), 2, 2],
    ],
    { edition }
  );
  battle.ground.cells.fill(GROUND.dark);
  const things = isEmpty
    ? []
    : [
        { id: 'chest', kind: 'treasureChest' as const, cells: [cell(10, 10)] },
        { id: 'barrel', kind: 'barrel' as const, cells: [cell(17, 10)] },
      ];
  battle.floor = { things: () => things, doors: new Set(), natural: false, isKnown: () => true };
  if (isEmpty) return battle;
  battle.snares = [{ id: 'keg', kind: 'keg', cells: [], from: cell(9, 11), tier: 0 }];
  battle.dropped = [
    { who: 'foe', name: 'Club', at: cell(11, 9) },
    { who: 'foe', name: 'Mace', at: cell(11, 11), on: 'foe' },
  ];
  return battle;
}

function cast(battle: Battle): void {
  const me = fighterIn(battle, 'me');
  const { key } = handUsesOf(battle, me).find(({ name }) => name === SPELL)!;
  doByHand(battle, me, { key, at: cell(10, 10) }, rolls());
}

describe('the things a spell outlines in light', () => {
  it.each(BOOKS)('are those in its area nobody has on them, shedding dim light ten feet about, by %s', (edition) => {
    const battle = hall(edition);
    cast(battle);
    const [left] = battle.standing;
    expect([...left.points!].sort((a, b) => a - b)).toEqual([cell(11, 9), cell(10, 10), cell(9, 11)]);
    const lit = [cell(10, 10), cell(12, 10), cell(14, 10), cell(17, 10)].map((at) => isLitBySpell(battle, at));
    expect(lit).toEqual([true, true, false, false]);
    expect(fighterIn(battle, 'me').holding).toBe(SPELL);
  });

  it('are struck with advantage where they lie, by one who sees them alone', () => {
    const battle = hall('5.2.1');
    const me = fighterIn(battle, 'me');
    const spots = [cell(10, 10), cell(12, 12)].map((at) => ({ at, span: 1 }));
    const modes = () => spots.map((spot) => modeOfBlowAt(battle, me, spot, { far: false, long: false }));
    battle.ground.cells.fill(0);
    expect([spots.map((spot) => isOutlinedAt(battle, spot)), modes()]).toEqual([
      [false, false],
      ['plain', 'plain'],
    ]);
    cast(battle);
    expect([spots.map((spot) => isOutlinedAt(battle, spot)), modes()]).toEqual([
      [true, false],
      ['advantage', 'plain'],
    ]);
    me.effects.push({ name: 'blinded', condition: 'blinded', from: 'foe' });
    expect(modes()).toEqual(['disadvantage', 'disadvantage']);
  });

  it('are none, and nothing is left, where there is nothing in its area', () => {
    const battle = hall('5.1', true);
    cast(battle);
    expect(battle.standing).toEqual([]);
  });
});
