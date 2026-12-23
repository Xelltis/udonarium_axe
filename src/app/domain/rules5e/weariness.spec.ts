import { chanceOfCheck, checkOddsOf, rollCheck, rollContest } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { chanceToHit, chanceToSave, modeOfBlow, rollAttack, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { dropEffects, easeExhaustion, passivePerceptionOf, speedOf } from '@axe/domain/rules5e/conditions';
import { givenBackBy } from '@axe/domain/rules5e/curing';
import { bearWorn, bring, sap } from '@axe/domain/rules5e/harm';
import { rollInitiative } from '@axe/domain/rules5e/initiative';
import { restLong } from '@axe/domain/rules5e/resting';
import type { AttackAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const BLOW = dummy().actions?.[0] as AttackAction;
const NEAR = { far: false, long: false };
const FROM = { name: 'Frenzy', by: 'a' };

/** One with so many levels of exhaustion, each laid on it as it is in play, and a foe beside it. */
function worn(edition: RulesEdition, levels: number, hp = 41): { battle: Battle; a: Fighter; foe: Fighter } {
  const battle = battleOf(
    [
      ['a', dummy({ hp }), 5, 5],
      ['foe', dummy(), 6, 5],
    ],
    { edition }
  );
  const a = fighterIn(battle, 'a');
  for (let level = 0; level < levels; level++) bring(battle, a, { is: 'exhaustion' }, FROM);
  return { battle, a, foe: fighterIn(battle, 'foe') };
}

/** How one so exhausted rolls a check, an attack and a save, its speed and the most hit points it has. */
function standing(edition: RulesEdition, levels: number): unknown[] {
  const { battle, a, foe } = worn(edition, levels);
  return [
    checkOddsOf(battle, a, { ability: 'str' }).mode,
    speedOf(battle, a),
    modeOfBlow(battle, a, foe, NEAR, { action: BLOW }),
    saveOddsOf(battle, a, 'wis', { name: 'x', by: undefined }).mode,
    a.maxHp,
  ];
}

describe('exhaustion by the older rules', () => {
  it('does one thing more with each level, with all of those before it', () => {
    expect([0, 1, 2, 3, 4, 5].map((levels) => standing('5.1', levels))).toEqual([
      ['plain', 30, 'plain', 'plain', 41],
      ['disadvantage', 30, 'plain', 'plain', 41],
      ['disadvantage', 15, 'plain', 'plain', 41],
      ['disadvantage', 15, 'disadvantage', 'disadvantage', 41],
      ['disadvantage', 15, 'disadvantage', 'disadvantage', 20],
      ['disadvantage', 0, 'disadvantage', 'disadvantage', 20],
    ]);
  });

  it('takes nothing off what is rolled, and five off what one notices without rolling', () => {
    const { battle, a } = worn('5.1', 3);
    expect(checkOddsOf(battle, a, { ability: 'str' }).bonus).toBe(0);
    expect(rollAttack(battle, a, 4, 12, 'plain', 20, rolls([10, 20])).roll.bonus).toBe(4);
    expect(passivePerceptionOf(battle, a)).toBe(a.creature.passivePerception - 5);
  });

  it('halves the most hit points once, telling of it, and has them no higher for what is dealt till then', () => {
    const { battle, a } = worn('5.1', 3);
    a.hp = 30;
    const beats = bring(battle, a, { is: 'exhaustion' }, FROM);
    expect(beats).toContainEqual({ is: 'sapped', who: 'a', name: 'exhaustion', amount: 21, maxHp: 20 });
    expect([a.hp, a.maxHp]).toEqual([20, 20]);
    bring(battle, a, { is: 'exhaustion' }, FROM);
    expect(a.maxHp).toBe(20);
  });

  it('gives them back as a level is taken off, the hit points it has staying as they are, and tells of it', () => {
    const { battle, a } = worn('5.1', 5);
    expect(easeExhaustion(a).map(({ is }) => is)).not.toContain('restored');
    expect(a.maxHp).toBe(20);
    expect(easeExhaustion(a)).toContainEqual({ is: 'restored', who: 'a', name: 'Frenzy', amount: 21 });
    expect([a.hp, a.maxHp, a.sapped]).toEqual([20, 41, undefined]);
    bring(battle, a, { is: 'exhaustion' }, FROM);
    dropEffects(a, ({ condition }) => condition === 'exhaustion');
    expect(a.maxHp).toBe(41);
  });

  it('is mended by a long rest a level at a time, and by no magic that gives back what was taken otherwise', () => {
    const { battle, a } = worn('5.1', 4);
    sap(battle, a, 5, { name: 'Life Drain', by: 'foe', till: 'magic' }, rolls());
    expect(givenBackBy(battle, a).map(({ name }) => name)).toEqual(['Life Drain']);
    restLong(a, '5.1');
    expect([exhaustionOf(a), a.maxHp, a.hp]).toEqual([3, 36, 36]);
  });
});

describe('exhaustion by the newer rules', () => {
  it('takes two off every d20 and five feet off the speed with each level', () => {
    expect(standing('5.2.1', 5)).toEqual(['plain', 5, 'plain', 'plain', 41]);
    const { battle, a } = worn('5.2.1', 2);
    expect(checkOddsOf(battle, a, { ability: 'str' }).bonus).toBe(-4);
    expect(checkOddsOf(battle, a, { ability: 'str', plus: 7 }).bonus).toBe(3);
    expect(saveOddsOf(battle, a, 'wis', { name: 'x', by: undefined }).bonus).toBe(-4);
    expect(rollAttack(battle, a, 4, 12, 'plain', 20, rolls([10, 20])).roll).toMatchObject({ bonus: 0, total: 10 });
  });

  it('is reckoned with in the odds of what is rolled so', () => {
    const [fresh, tired] = [worn('5.2.1', 0), worn('5.2.1', 2)];
    const oddsOf = ({ battle, a }: typeof fresh): number[] => [
      chanceToHit(battle, a, 4, 12, 'plain'),
      chanceOfCheck(battle, a, { ability: 'str' }, 11),
    ];
    const [before, after] = [oddsOf(fresh), oddsOf(tired)];
    expect(before.map((odds, at) => odds - after[at])).toEqual([expect.closeTo(0.2), expect.closeTo(0.2)]);
  });

  it('is reckoned with in the odds of a contest, on the side of whoever forces it too', () => {
    const odds = (mine: number, theirs: number): number => {
      const { battle, a, foe } = worn('5.2.1', mine);
      for (let level = 0; level < theirs; level++) bring(battle, foe, { is: 'exhaustion' }, FROM);
      return chanceToSave(battle, a, 'str', 0, { name: 'x', by: 'foe', contest: 0 });
    };
    expect(odds(0, 0)).toBeCloseTo(0.525);
    expect(odds(1, 0)).toBeCloseTo(171 / 400);
    expect(odds(0, 1)).toBeCloseTo(247 / 400);
    expect(odds(1, 1)).toBeCloseTo(0.525);
  });

  it('counts on both sides of a contest', () => {
    const { battle, a, foe } = worn('5.2.1', 1);
    const held = rollContest(battle, a, 'str', { name: 'x', by: 'foe' }, 3, rolls([10, 20], [15, 20]));
    expect(held).toMatchObject({ made: true, beat: { dc: 13, roll: { bonus: -2, total: 13 } } });
    const holding = rollContest(
      battle,
      foe,
      'str',
      { name: 'x', by: 'a', contestBy: 'str' },
      3,
      rolls([10, 20], [10, 20])
    );
    expect(holding).toMatchObject({ made: false, by: 1, beat: { dc: 11, contest: { roll: { bonus: 1 } } } });
  });
});

describe('exhaustion by either edition', () => {
  it('kills at six levels', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, a } = worn(edition, 5);
      expect(bearWorn(battle, a, rolls())).toEqual([]);
      bring(battle, a, { is: 'exhaustion' }, FROM);
      expect(bearWorn(battle, a, rolls())).toContainEqual({ is: 'dead', who: 'a' });
    }
  });

  it('bears on who acts first', () => {
    const rolled = (edition: RulesEdition, levels: number): object => {
      const { battle, a } = worn(edition, levels);
      return rollInitiative(battle, [a], [], rolls([12, 20], [15, 20]))[0];
    };
    expect(rolled('5.1', 1)).toMatchObject({ mode: 'disadvantage', total: 12 });
    expect(rolled('5.2.1', 2)).toMatchObject({ mode: 'plain', bonus: -4, total: 8 });
  });
});

describe('an ability check', () => {
  it('is rolled again by luck, with what is for and against it', () => {
    const battle = battleOf([['a', dummy({ traits: [{ name: 'Luck', text: '', does: 'luck' }] }), 5, 5]]);
    const a = fighterIn(battle, 'a');
    const asked = { ability: 'dex' as const, plus: 2 };
    expect(rollCheck(battle, a, asked, rolls([1, 20], [14, 20]))).toEqual({
      faces: [14],
      mode: 'plain',
      bonus: 2,
      total: 16,
      again: { by: 'Luck', from: 1 },
    });
    expect(rollCheck(battle, a, { ...asked, better: 1 }, rolls([3, 20], [9, 20])).total).toBe(11);
    expect(rollCheck(battle, a, { ...asked, worse: 1 }, rolls([3, 20], [9, 20])).total).toBe(5);
  });
});
