import type { Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { cure } from '@axe/domain/rules5e/curing';
import { averageHarm } from '@axe/domain/rules5e/harm';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const ROLLED = 14 * 4;
const AN_HOUR = 600;

/** A mage who harms a foe with so many hit points, by its save as it comes up. */
function harmed(edition: RulesEdition, foe: Partial<Creature>, face: number) {
  const battle = battleOf(
    [
      ['mage', casterOf({ harm: 6 }), 4, 5],
      ['foe', dummy(foe), 5, 5],
    ],
    { edition }
  );
  const [mage, one] = battle.fighters;
  const again = (rolled: number, sides = 4): Beat[] => {
    Object.assign(mage, { spent: freshTurn(), used: {} });
    const use = usesOf(battle, mage, 'action').find(({ cast }) => cast?.spell.id === 'harm')!;
    const dice = Array.from({ length: 14 }, () => [sides, 6] as const);
    return perform(battle, mage, use, { targets: ['foe'] }, rolls(...dice, [rolled, 20]));
  };
  again(face);
  return { battle, mage, foe: one, again };
}

describe('the harm of a virulent disease', () => {
  it('takes no less of a creature than the last of its hit points by the older rules', () => {
    const left = [1, 20].map((face) => {
      const { foe } = harmed('5.1', { hp: 20 }, face);
      return [foe.hp, foe.maxHp, !!foe.dead];
    });
    expect(left).toEqual([
      [1, 1, false],
      [1, 20, false],
    ]);
  });

  it('leaves one in a shape that has its own the last hit point of that, and the shape', () => {
    const { foe, again } = harmed('5.1', { hp: 200 }, 20);
    foe.form = { id: 'wolf', hp: 20, maxHp: 20 };
    const before = foe.hp;
    again(20);
    expect([foe.form?.hp, foe.hp]).toEqual([1, before]);
  });

  it('may bring one down by the newer rules, whose most hit points are 1 at the least', () => {
    const { foe } = harmed('5.2.1', { hp: 20 }, 20);
    expect(foe.hp).toBe(0);
    const { foe: hardy } = harmed('5.2.1', { hp: 57 }, 1);
    expect([hardy.hp, hardy.maxHp, !!hardy.dead]).toEqual([1, 1, false]);
  });

  it('takes as much of the most hit points one has as the damage it took, where it fails the save', () => {
    for (const edition of EDITIONS) {
      const { foe } = harmed(edition, { hp: 200 }, 1);
      expect([foe.hp, foe.maxHp]).toEqual([200 - ROLLED, 200 - ROLLED]);
      const { foe: spared } = harmed(edition, { hp: 200 }, 20);
      expect([spared.hp, spared.maxHp]).toEqual([200 - ROLLED / 2, 200]);
    }
  });

  it('gives them back in an hour by the older rules, and with a long rest alone by the newer', () => {
    const back = EDITIONS.map((edition) => {
      const { battle, foe } = harmed(edition, { hp: 200 }, 1);
      wearBetweenFights(battle, AN_HOUR - 1, rolls());
      const before = foe.maxHp;
      wearBetweenFights(battle, 2, rolls());
      return [before, foe.maxHp, foe.hp];
    });
    expect(back).toEqual([
      [144, 200, 144],
      [144, 144, 144],
    ]);
  });

  it('gives them back at once by the older rules as something cures a disease', () => {
    const back = EDITIONS.map((edition) => {
      const { battle, foe } = harmed(edition, { hp: 200 }, 1);
      cure(battle, { id: 'lesser-restoration', lifts: ['disease'] }, foe, rolls());
      return foe.maxHp;
    });
    expect(back).toEqual([200, 144]);
  });

  it('does not add up by the older rules, where the worse of two does it alone', () => {
    const { foe, again } = harmed('5.1', { hp: 400 }, 1);
    again(1, 2);
    expect(foe.maxHp).toBe(400 - ROLLED);
    again(1, 6);
    expect(foe.maxHp).toBe(400 - 14 * 6);
    const newer = harmed('5.2.1', { hp: 400 }, 1);
    newer.again(1);
    expect(newer.foe.maxHp).toBe(400 - 2 * ROLLED);
  });

  it('is not counted on by the older rules to bring one down', () => {
    const looked = EDITIONS.map((edition) => {
      const { battle, mage, foe } = harmed(edition, { hp: 200 }, 20);
      Object.assign(foe, { hp: 10 });
      const spell = battle.spellOf('harm')!;
      return averageHarm(battle, spell.fail!, mage, foe, { magical: true });
    });
    expect(looked).toEqual([9, 49]);
  });
});
