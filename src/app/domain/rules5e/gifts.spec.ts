import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { rollSave, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { castsOf, strike } from '@axe/domain/rules5e/blows';
import { outlookOf } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { handReach, prospectsOf } from '@axe/domain/rules5e/hand';
import { bring, saveAgainstDeath } from '@axe/domain/rules5e/harm';
import { rollInitiative } from '@axe/domain/rules5e/initiative';
import {
  type AttackAction,
  type Creature,
  type CreatureTrait,
  RULES_EDITIONS,
  type RulesEdition,
  type TraitName,
} from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { doPlain, perform } from '@axe/domain/rules5e/uses';
import { othersInTheWay, reachFor } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cellAt = (col: number, row: number) => row * COLS + col;
const club = (dummy().actions ?? [])[0] as AttackAction;
const trait = (does: TraitName): CreatureTrait[] => [{ name: does, text: '', does }];
const one = (does: TraitName, more: Partial<Creature> = {}): Creature => dummy({ traits: trait(does), ...more });

function told<K extends Beat['is']>(beats: Beat[], is: K): Extract<Beat, { is: K }>[] {
  return beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);
}

function pair(a: Creature, foe: Creature = dummy({ hp: 100 }), edition?: RulesEdition): Battle {
  return battleOf(
    [
      ['a', a, 5, 5],
      ['foe', foe, 6, 5],
    ],
    { edition }
  );
}

function hits(battle: Battle, draw: Draw, by = 'a', at = 'foe') {
  return told(strike(battle, fighterIn(battle, by), club, fighterIn(battle, at), draw), 'attack')[0];
}

describe('a die rolled again', () => {
  it('is rolled by the lucky for a 1, and for nothing else', () => {
    const battle = pair(one('luck'));
    const first = hits(battle, rolls([1, 20], [17, 20]));
    expect(first).toMatchObject({ hit: true, roll: { faces: [17], again: { by: 'luck', from: 1 } } });
    const second = hits(battle, rolls([2, 20], [17, 20]));
    expect(second).toMatchObject({ hit: false, roll: { faces: [2] } });
    expect(second.roll.again).toBeUndefined();
  });

  it('is the 1 of the two, where two were rolled', () => {
    const battle = pair(one('luck'));
    bring(battle, fighterIn(battle, 'a'), { is: 'poisoned' }, { name: 'x', by: 'foe' });
    const { roll } = hits(battle, rolls([1, 20], [15, 20], [9, 20]));
    expect(roll).toMatchObject({ faces: [9, 15], total: 13, again: { by: 'luck', from: 1 } });
  });

  it('is spent by the inspired on a blow that missed, once until the next long rest', () => {
    const battle = pair(one('inspired'));
    const { used } = fighterIn(battle, 'a');
    expect(hits(battle, rolls([8, 20])).roll.again).toBeUndefined();
    expect(used).toEqual({});
    const missed = hits(battle, rolls([7, 20], [8, 20]));
    expect(missed).toMatchObject({ hit: true, roll: { again: { by: 'Heroic Inspiration', from: 7 } } });
    expect(used).toEqual({ 'Heroic Inspiration': 1 });
    expect(hits(battle, rolls([7, 20], [8, 20]))).toMatchObject({ hit: false });
  });

  it('is kept where the next one would hardly do better', () => {
    expect(hits(pair(one('inspired'), dummy({ ac: 17 })), rolls([12, 20], [20, 20])).roll.again).toBeDefined();
    expect(hits(pair(one('inspired'), dummy({ ac: 18 })), rolls([12, 20], [20, 20])).roll.again).toBeUndefined();
  });

  it('is spent on a save only where failing it would be grave, and on a death save', () => {
    const battle = pair(one('inspired'));
    const a = fighterIn(battle, 'a');
    const saved = (grave: boolean) =>
      rollSave(battle, a, 'wis', 12, { name: 'x', by: undefined, grave }, rolls([5, 20], [12, 20]));
    expect(saved(false).made).toBe(false);
    expect(a.used).toEqual({});
    expect(saved(true)).toMatchObject({ made: true, beat: { roll: { again: { by: 'Heroic Inspiration', from: 5 } } } });

    a.used = {};
    a.hp = 0;
    const again = { by: 'Heroic Inspiration', from: 9 };
    expect(saveAgainstDeath(battle, a, rolls([9, 20], [10, 20]))).toMatchObject([
      { is: 'deathSave', who: 'a', roll: { total: 10, again }, made: true, saved: 1, failed: 0 },
    ]);
    expect(saveAgainstDeath(battle, a, rolls([1, 20]))).toMatchObject([{ made: false, saved: 1, failed: 2 }]);
  });

  it('counts for who acts first and for hiding too', () => {
    const battle = battleOf([['a', one('luck', { initiative: 2 }), 5, 5]]);
    const a = fighterIn(battle, 'a');
    expect(rollInitiative(battle, [a], [], rolls([1, 20], [14, 20]))).toEqual([
      { who: 'a', faces: [14], mode: 'plain', bonus: 2, total: 16, again: { by: 'luck', from: 1 } },
    ]);
    doPlain(battle, a, 'hide', 'action', rolls([1, 20], [15, 20]));
    expect(a.hidden).toBe(15);
  });
});

describe('what somebody is by birth', () => {
  it('acts sooner for being quick to, and as anybody where that meets being caught off guard', () => {
    const battle = battleOf([['a', one('quickToAct'), 5, 5]]);
    const modeOf = (caught: Fighter[]) => rollInitiative(battle, battle.fighters, caught, rolls([4, 20], [15, 20]))[0];
    expect(modeOf([])).toMatchObject({ mode: 'advantage', faces: [4, 15], total: 15 });
    expect(modeOf(battle.fighters)).toMatchObject({ mode: 'plain', faces: [4] });
  });

  it('is harder to charm, and to poison by the words of each edition', () => {
    const modes = (edition: RulesEdition, does: TraitName) => {
      const battle = pair(one(does), dummy(), edition);
      const modeOf = (against: object) =>
        saveOddsOf(battle, fighterIn(battle, 'a'), 'con', { name: 'x', by: undefined, ...against }).mode;
      return [
        modeOf({ brings: ['charmed'] }),
        modeOf({ brings: ['poisoned'] }),
        modeOf({ deals: ['poison'] }),
        modeOf({ brings: ['stunned'], deals: ['fire'] }),
      ];
    };
    for (const edition of RULES_EDITIONS) {
      expect(modes(edition, 'feyAncestry')).toEqual(['advantage', 'plain', 'plain', 'plain']);
    }
    expect(modes('5.2.1', 'dwarvenResilience')).toEqual(['plain', 'advantage', 'plain', 'plain']);
    expect(modes('5.1', 'dwarvenResilience')).toEqual(['plain', 'advantage', 'advantage', 'plain']);
  });

  it('has it as well at the save that ends what it is under', () => {
    const battle = pair(one('brave'));
    const a = fighterIn(battle, 'a');
    bring(
      battle,
      a,
      { is: 'frightened', saveEnds: true },
      { name: 'Roar', by: 'foe', save: { ability: 'wis', dc: 15 } }
    );
    const [save] = told(endTurn(battle, a, rolls([3, 20], [16, 20])), 'save');
    expect(save).toMatchObject({ made: true, roll: { mode: 'advantage', faces: [3, 16] } });
    expect(hasCondition(a, 'frightened')).toBe(false);
  });

  it('slips past an enemy larger than it, if it is nimble, or two sizes off', () => {
    const shut = (mover: Creature, foe: Creature, edition?: RulesEdition) => {
      const battle = pair(mover, foe, edition);
      const { shut: cells, slow } = othersInTheWay(battle, fighterIn(battle, 'a'));
      return [cells.has(cellAt(6, 5)), slow.has(cellAt(6, 5))];
    };
    const small = { size: 'small' } as const;
    expect(shut(dummy(small), dummy())).toEqual([true, true]);
    expect(shut(one('halflingNimbleness', small), dummy())).toEqual([false, true]);
    expect(shut(one('halflingNimbleness', small), dummy(small))).toEqual([true, true]);
    expect(shut(dummy(small), dummy({ size: 'large' }))).toEqual([false, true]);
    expect(shut(dummy({ size: 'huge' }), dummy())).toEqual([false, true]);
    expect(shut(dummy(small), dummy({ size: 'tiny' }))).toEqual([false, false]);
    expect(shut(dummy(small), dummy({ size: 'tiny' }), '5.1')).toEqual([true, true]);
    expect(shut(dummy(), dummy({ size: 'tiny' }), '5.1')).toEqual([false, true]);
  });

  it('goes by a friend at its own pace by the later rules, and slowly by the earlier', () => {
    const feet = (edition: RulesEdition) => {
      const wall = openGround(COLS, 1);
      const battle = battleOf(
        [
          ['a', dummy(), 0, 0],
          ['b', dummy(), 1, 0],
        ],
        { edition, ground: wall }
      );
      return reachFor(battle, fighterIn(battle, 'a'), 30, 0).feet[2];
    };
    expect([feet('5.2.1'), feet('5.1')]).toEqual([10, 15]);
  });

  it('hides behind somebody larger if it is quiet by nature, and in plain sight never', () => {
    const hides = (creature: Creature, size: Creature['size'], col = 7) => {
      const battle = battleOf([
        ['a', creature, 5, 5],
        ['b', dummy({ size }), col, 5],
        ['foe', dummy(), 10, 5],
      ]);
      doPlain(battle, fighterIn(battle, 'a'), 'hide', 'action', rolls([15, 20]));
      return fighterIn(battle, 'a').hidden !== undefined;
    };
    const small = { size: 'small' } as const;
    expect(hides(one('naturallyStealthy', small), 'medium')).toBe(true);
    expect(hides(one('naturallyStealthy', small), 'small')).toBe(false);
    expect(hides(one('naturallyStealthy', small), 'medium', 4)).toBe(false);
    expect(hides(dummy(small), 'medium')).toBe(false);
  });
});

describe('what somebody has learnt', () => {
  it('throws the dice of a weapon twice for the better, once in a turn and never of a spell', () => {
    const battle = pair(one('savageAttacker'));
    const armed = { ...club, weapon: true } as const;
    const harm = (...faces: [number, number][]) =>
      told(strike(battle, fighterIn(battle, 'a'), armed, fighterIn(battle, 'foe'), rolls(...faces)), 'hurt')[0].amount;
    const average = () => outlookOf(battle, fighterIn(battle, 'a'), armed, fighterIn(battle, 'foe')).harm;
    expect(average()).toBeCloseTo(161 / 36 + 2);
    expect(harm([15, 20], [2, 6], [5, 6])).toBe(7);
    expect(average()).toBe(5.5);
    expect(harm([15, 20], [2, 6], [5, 6])).toBe(4);
    beginTurn(battle, fighterIn(battle, 'foe'), rolls());
    expect(harm([15, 20], [1, 6], [5, 6])).toBe(7);
  });

  it('deals the dice of a sneak attack again in somebody else’s turn', () => {
    const thief = dummy({ traits: [{ name: 'Sneak Attack', text: '', does: 'sneakAttack', dice: '2d6' }] });
    const battle = battleOf([
      ['a', thief, 5, 5],
      ['b', dummy(), 6, 6],
      ['foe', dummy({ hp: 200 }), 6, 5],
    ]);
    const parts = () =>
      told(strike(battle, fighterIn(battle, 'a'), club, fighterIn(battle, 'foe'), rolls([15, 20])), 'hurt')[0].parts
        .length;
    expect([parts(), parts()]).toEqual([2, 1]);
    beginTurn(battle, fighterIn(battle, 'b'), rolls());
    expect([parts(), parts()]).toEqual([2, 1]);
  });

  it('hurts by half with a cantrip that is saved against, and not with any other spell', () => {
    const spells = [{ spell: 'sacred-flame' }, { spell: 'scorching-ray', slot: 2 }];
    const casting = {
      kind: 'spells',
      name: 'Spellcasting',
      text: '',
      dc: 12,
      bonus: 5,
      slots: { '2': 1 },
      spells,
    } as const;
    const battle = battleOf([
      ['a', one('potentCantrip', { actions: [{ ...casting, spells }] }), 5, 5],
      ['foe', dummy({ hp: 100, ac: 15 }), 10, 5],
    ]);
    const a = fighterIn(battle, 'a');
    const casts = castsOf(battle, a, 'action');
    const harm = (at: number, ...faces: [number, number][]) =>
      told(perform(battle, a, casts[at], { targets: ['foe'] }, rolls(...faces)), 'hurt').map(({ amount }) => amount);
    const key = 'action/spell/sacred-flame/0';
    expect(prospectsOf(battle, a, key, handReach(battle, a))[0].amount).toBeCloseTo(4.5 * (0.55 + 0.45 * 0.5));
    expect(harm(0, [6, 8], [19, 20])).toEqual([3]);
    a.spent = freshTurn();
    expect(harm(1, [2, 20], [2, 20], [2, 20])).toEqual([]);
  });
});
