import { type Battle, type Fighter, hasCondition, isUp } from '@axe/domain/rules5e/battle';
import { cure } from '@axe/domain/rules5e/curing';
import { hurt } from '@axe/domain/rules5e/harm';
import { letTimePass } from '@axe/domain/rules5e/passing-time';
import { drawnFrom, isVialOf, type PoisonId, venomOf, VIALS, wayOfPoison } from '@axe/domain/rules5e/poison-vials';
import { poisonOf, poisonThem, venomIn } from '@axe/domain/rules5e/poisons';
import { ROUNDS_A_DAY } from '@axe/domain/rules5e/rounds';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

/** One who has got a dose, with the dice that came up: those of the harm it does first, and then the save. */
function dosed(id: string, edition: RulesEdition, ...dice: (readonly [number, number])[]): [Battle, Fighter] {
  const battle = battleOf(
    [
      ['hero', dummy(), 1, 1],
      ['foe', dummy({ hp: 200 }), 2, 1],
    ],
    { edition }
  );
  const foe = fighterIn(battle, 'foe');
  poisonThem(battle, fighterIn(battle, 'hero'), [foe], id, rolls(...dice));
  return [battle, foe];
}

const FAILS = [1, 20] as const;
const SAVES = [20, 20] as const;

describe('a dose of poison', () => {
  it('is known for each vial of a book, with the difficulty that book gives', () => {
    const hard = (edition: RulesEdition): Record<string, number | undefined> =>
      Object.fromEntries(
        Object.keys(VIALS)
          .filter((id) => id !== 'basic-poison' && isVialOf(id, edition))
          .map((id) => {
            const asked = poisonOf({ edition }, id);
            return [id, asked?.dc ?? asked?.fail?.midnight?.dc];
          })
      );
    const alike = {
      'assassins-blood': 10,
      'burnt-othur-fumes': 13,
      'crawler-mucus': 13,
      'essence-of-ether': 15,
      malice: 15,
      'midnight-tears': 17,
      'oil-of-taggit': 13,
      'pale-tincture': 16,
      'serpent-venom': 11,
      torpor: 15,
      'truth-serum': 11,
    };
    expect(hard('5.1')).toEqual({ ...alike, 'drow-poison': 13, 'purple-worm-poison': 19, 'wyvern-poison': 15 });
    expect(hard('5.2.1')).toEqual({ ...alike, 'spiders-sting': 13, 'purple-worm-poison': 21, 'wyvern-poison': 14 });
  });

  it('halves its harm for one who saves, and does not poison that one', () => {
    const [, failed] = dosed('assassins-blood', '5.1', [12, 12], FAILS);
    expect([200 - failed.hp, hasCondition(failed, 'poisoned')]).toEqual([12, true]);
    expect(failed.effects[0].turns).toBe(24 * 600);
    const [, saved] = dosed('assassins-blood', '5.1', [12, 12], SAVES);
    expect([200 - saved.hp, hasCondition(saved, 'poisoned')]).toEqual([6, false]);
  });

  it('goes on harming one who breathed in the fumes till three saves are made', () => {
    const [battle, foe] = dosed('burnt-othur-fumes', '5.2.1', [1, 6], [1, 6], [1, 6], FAILS);
    expect(foe.hp).toBe(197);
    beginTurn(battle, foe, rolls(FAILS, [6, 6]));
    expect(foe.hp).toBe(191);
    for (const left of [2, 1]) {
      beginTurn(battle, foe, rolls(SAVES));
      expect(
        foe.effects.some(({ festers }) => festers),
        `${left} saves to go`
      ).toBe(true);
    }
    beginTurn(battle, foe, rolls(SAVES));
    expect([foe.hp, foe.effects.length]).toEqual([191, 0]);
  });

  it('is cured with nothing to show for it yet as whatever ends poison is cast on whoever has it', () => {
    for (const id of ['burnt-othur-fumes', 'midnight-tears']) {
      const [battle, foe] = dosed(id, '5.2.1', [1, 6], [1, 6], [1, 6], FAILS);
      expect(foe.effects).toHaveLength(1);
      expect(hasCondition(foe, 'poisoned')).toBe(false);
      cure(battle, { id: 'lesser-restoration', conditions: ['poisoned'], level: 2 }, foe, rolls(), foe);
      expect(foe.effects, id).toHaveLength(0);
    }
  });

  it('does nothing till midnight where it is said to, and then asks for its save', () => {
    const [battle, foe] = dosed('midnight-tears', '5.1');
    const pass = (rounds: number): unknown =>
      letTimePass(battle, foe, rounds, rolls(FAILS, [1, 6]), { isFighting: false });
    pass(ROUNDS_A_DAY / 2 - 1);
    expect(foe.hp).toBe(200);
    pass(1);
    expect(foe.hp).toBeLessThan(200);
    expect(foe.effects).toHaveLength(0);
  });

  it('wakes one it laid out as that one is harmed, and that one is poisoned still', () => {
    for (const [id, edition] of [
      ['drow-poison', '5.1'],
      ['spiders-sting', '5.2.1'],
      ['essence-of-ether', '5.2.1'],
      ['oil-of-taggit', '5.1'],
    ] as const) {
      const [battle, foe] = dosed(id, edition, FAILS);
      expect(hasCondition(foe, 'unconscious'), id).toBe(true);
      hurt(battle, foe, [{ type: 'fire', amount: 1 }], { name: 'x', by: 'hero' }, rolls());
      expect([hasCondition(foe, 'unconscious'), hasCondition(foe, 'poisoned')], id).toEqual([false, true]);
    }
  });

  it('lays nobody out who fails but by little, where only failing by five does', () => {
    const [, foe] = dosed('drow-poison', '5.1', [9, 20]);
    expect([hasCondition(foe, 'unconscious'), hasCondition(foe, 'poisoned')]).toEqual([false, true]);
  });

  it('keeps one torpid for hours, helpless by one book and slow by the other', () => {
    const dice = [FAILS, [2, 6], [2, 6], [2, 6], [2, 6]] as const;
    const [, older] = dosed('torpor', '5.1', ...dice);
    expect([hasCondition(older, 'incapacitated'), older.effects[0].turns]).toEqual([true, 8 * 600]);
    const [, newer] = dosed('torpor', '5.2.1', ...dice);
    expect(hasCondition(newer, 'incapacitated')).toBe(false);
    expect(newer.effects.some(({ boon }) => boon?.speedTimes === 0.5)).toBe(true);
  });

  it('takes what no healing gives back till seven saves have been made, a day apart', () => {
    const [battle, foe] = dosed('pale-tincture', '5.2.1', [4, 6], FAILS);
    expect([foe.hp, foe.maxHp]).toEqual([196, 196]);
    const nextDay = (...dice: (readonly [number, number])[]): unknown =>
      letTimePass(battle, foe, ROUNDS_A_DAY, rolls(...dice), { isFighting: false });
    nextDay(FAILS, [3, 6]);
    expect([foe.hp, foe.maxHp]).toEqual([193, 193]);
    for (let day = 0; day < 6; day++) nextDay(SAVES);
    expect([foe.maxHp, hasCondition(foe, 'poisoned')]).toEqual([193, true]);
    nextDay(SAVES);
    expect([foe.hp, foe.maxHp, hasCondition(foe, 'poisoned')]).toEqual([193, 200, false]);
  });

  it('is that of the creature it was drawn from, by the name of the vials where there is one', () => {
    expect([venomOf('wyvern'), venomOf('giant-venomous-snake'), venomOf('giant-spider')]).toEqual([
      'wyvern-poison',
      'serpent-venom',
      'venom-of-giant-spider',
    ]);
    expect([drawnFrom('venom-of-giant-spider'), wayOfPoison('venom-of-giant-spider')]).toEqual([
      'giant-spider',
      'injury',
    ]);
    const [, older] = dosed('venom-of-giant-spider', '5.1', [8, 8], [8, 8], FAILS);
    expect(200 - older.hp).toBe(16);
    const [, newer] = dosed('venom-of-giant-spider', '5.2.1', [8, 8], [8, 8]);
    expect(200 - newer.hp).toBeGreaterThan(0);
    expect(isUp(newer)).toBe(true);
  });

  it('is drawn from no creature that has no poison', () => {
    const { monster } = rulesShelf('5.2.1');
    expect(venomIn(monster('ogre'))).toBeUndefined();
    expect(venomIn(monster('pseudodragon'))).toMatchObject({ save: 'con', dc: 12 });
    expect(venomIn(rulesShelf('5.1').monster('wyvern'))).toMatchObject({ dc: 15, half: true });
  });

  it('gets at somebody the way its kind does', () => {
    const ways = (Object.keys(VIALS) as (PoisonId | 'basic-poison')[]).map((id) => wayOfPoison(id));
    expect(ways.filter((way) => way === undefined)).toHaveLength(1);
    expect(ways.filter((way) => way === 'injury')).toHaveLength(5);
    expect(ways.filter((way) => way === 'inhaled')).toHaveLength(3);
    expect(ways.filter((way) => way === 'contact')).toHaveLength(2);
    expect(wayOfPoison('acid')).toBeUndefined();
  });
});
