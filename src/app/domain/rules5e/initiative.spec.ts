import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { orderOf, rollInitiative } from '@axe/domain/rules5e/initiative';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const foesIn = ({ fighters }: Battle): Fighter[] => fighters.filter(({ side }) => side === 'foes');

describe('rollInitiative', () => {
  it('rolls one die for each with its own bonus, and writes it on them', () => {
    const battle = battleOf([
      ['hero', dummy({ initiative: 3 }), 1, 1],
      ['foe', dummy({ initiative: -1 }), 5, 1],
    ]);
    const told = rollInitiative(battle, battle.fighters, [], rolls([12, 20], [17, 20]));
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
    const told = rollInitiative(battle, battle.fighters, foesIn(battle), rolls([9, 20], [18, 20], [4, 20]));
    expect(told[0]).toMatchObject({ faces: [9], mode: 'plain' });
    expect(told[1]).toMatchObject({ faces: [18, 4], mode: 'disadvantage', total: 4 });
    expect(fighterIn(battle, 'foe').effects).toEqual([]);
  });

  it('rolls nothing for a mount that somebody leads, which acts right after that one, and for one left to itself does', () => {
    const actsIn = (leads: boolean): string[] => {
      const battle = battleOf([
        ['horse', dummy({ size: 'large' }), 1, 1],
        ['hero', dummy(), 1, 1],
        ['foe', dummy(), 8, 1],
      ]);
      fighterIn(battle, 'hero').riding = {
        on: 'horse',
        at: fighterIn(battle, 'horse').at,
        ...(leads ? { leads } : {}),
      };
      const drawn = leads ? rolls([12, 20], [5, 20]) : rolls([3, 20], [12, 20], [5, 20]);
      rollInitiative(battle, battle.fighters, [], drawn);
      return orderOf(battle).map(({ id }) => id);
    };
    expect([actsIn(true), actsIn(false)]).toEqual([
      ['hero', 'horse', 'foe'],
      ['hero', 'foe', 'horse'],
    ]);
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
    expect(rollInitiative(battle, battle.fighters, foesIn(battle), rolls())[1].faces).toHaveLength(1);
    expect(foe.reacted).toBe(true);

    beginTurn(battle, foe, rolls());
    expect([foe.spent.action, foe.spent.bonus]).toEqual([true, true]);
    endTurn(battle, foe, rolls());
    beginTurn(battle, foe, rolls());
    expect(foe.spent.action).toBeUndefined();
  });

  it('rolls once for each kind of foe, which every one of that kind acts on, by either book', () => {
    for (const edition of ['5.2.1', '5.1'] as const) {
      const battle = battleOf(
        [
          ['hero-a', dummy({ id: 'scout', initiative: 2 }), 1, 1],
          ['foe-1', dummy({ id: 'goblin', initiative: 2 }), 5, 1],
          ['hero-b', dummy({ id: 'scout', initiative: 2 }), 2, 1],
          ['foe-2', dummy({ id: 'wolf', initiative: 2 }), 6, 1],
          ['foe-3', dummy({ id: 'goblin', initiative: 2 }), 7, 1],
        ],
        { edition }
      );
      const told = rollInitiative(battle, battle.fighters, [], rolls([5, 20], [11, 20], [8, 20], [16, 20]));

      expect(told, edition).toEqual([
        { who: 'hero-a', faces: [5], mode: 'plain', bonus: 2, total: 7 },
        { who: 'foe-1', with: ['foe-3'], faces: [11], mode: 'plain', bonus: 2, total: 13 },
        { who: 'hero-b', faces: [8], mode: 'plain', bonus: 2, total: 10 },
        { who: 'foe-2', faces: [16], mode: 'plain', bonus: 2, total: 18 },
      ]);
      expect(orderOf(battle).map(({ id, initiative }) => `${id} ${initiative}`)).toEqual([
        'foe-2 18',
        'foe-1 13',
        'foe-3 13',
        'hero-b 10',
        'hero-a 7',
      ]);
    }
  });

  it('has a kind of foe caught off its guard roll the worse of two once, for all of them', () => {
    const battle = battleOf([
      ['hero', dummy(), 1, 1],
      ['foe-1', dummy({ id: 'goblin' }), 5, 1],
      ['foe-2', dummy({ id: 'goblin' }), 6, 1],
    ]);
    const told = rollInitiative(battle, battle.fighters, foesIn(battle), rolls([9, 20], [18, 20], [4, 20]));

    expect(told[1]).toEqual({
      who: 'foe-1',
      with: ['foe-2'],
      faces: [18, 4],
      mode: 'disadvantage',
      bonus: 0,
      total: 4,
    });
    expect(battle.fighters.map(({ initiative }) => initiative)).toEqual([9, 4, 4]);
  });

  it('keeps the foes of one kind on the same roll together, though another rolled the same', () => {
    const battle = battleOf([
      ['foe-a', dummy({ id: 'orc' }), 1, 1],
      ['foe-b', dummy({ id: 'bandit' }), 2, 1],
      ['foe-c', dummy({ id: 'orc' }), 3, 1],
    ]);
    for (const fighter of battle.fighters) fighter.initiative = 12;
    expect(orderOf(battle).map(({ id }) => id)).toEqual(['foe-b', 'foe-a', 'foe-c']);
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
