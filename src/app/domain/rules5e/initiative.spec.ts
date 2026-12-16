import { orderOf, rollInitiative } from '@axe/domain/rules5e/initiative';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

describe('rollInitiative', () => {
  it('rolls one die for each with its own bonus, and writes it on them', () => {
    const battle = battleOf([
      ['hero', dummy({ initiative: 3 }), 1, 1],
      ['foe', dummy({ initiative: -1 }), 5, 1],
    ]);
    const told = rollInitiative(battle, battle.fighters, null, rolls([12, 20], [17, 20]));
    expect(told).toEqual([
      { who: 'hero', faces: [12], mode: 'plain', bonus: 3, total: 15 },
      { who: 'foe', faces: [17], mode: 'plain', bonus: -1, total: 16 },
    ]);
    expect(orderOf(battle).map(({ id }) => id)).toEqual(['foe', 'hero']);
  });

  it('has a side caught off its guard roll the worse of two by the later rules', () => {
    const battle = battleOf([
      ['hero', dummy(), 1, 1],
      ['foe', dummy(), 5, 1],
    ]);
    const told = rollInitiative(battle, battle.fighters, 'foes', rolls([9, 20], [18, 20], [4, 20]));
    expect(told[0]).toMatchObject({ faces: [9], mode: 'plain' });
    expect(told[1]).toMatchObject({ faces: [18, 4], mode: 'disadvantage', total: 4 });
    expect(fighterIn(battle, 'foe').effects).toEqual([]);
  });

  it('has it go without its first turn by the earlier ones, and without more', () => {
    const battle = battleOf(
      [
        ['hero', dummy(), 1, 1],
        ['foe', dummy(), 5, 1],
      ],
      { edition: '5.1' }
    );
    const foe = fighterIn(battle, 'foe');
    expect(rollInitiative(battle, battle.fighters, 'foes', rolls())[1].faces).toHaveLength(1);
    expect(foe.reacted).toBe(true);

    beginTurn(battle, foe, rolls());
    expect([foe.spent.action, foe.spent.bonus]).toEqual([true, true]);
    endTurn(battle, foe, rolls());
    beginTurn(battle, foe, rolls());
    expect(foe.spent.action).toBeUndefined();
  });

  it('has the quicker of two go first where they rolled the same', () => {
    const battle = battleOf([
      ['a', dummy({ initiative: 1 }), 1, 1],
      ['b', dummy({ initiative: 4 }), 2, 1],
    ]);
    for (const fighter of battle.fighters) fighter.initiative = 12;
    expect(orderOf(battle).map(({ id }) => id)).toEqual(['b', 'a']);
  });
});
