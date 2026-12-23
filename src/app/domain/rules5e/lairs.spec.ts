import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { pickEncounter } from '@axe/domain/rules5e/encounter';
import { askSaves } from '@axe/domain/rules5e/harm';
import { isInLair, lairOf, legendaryUsesOf, worthOf } from '@axe/domain/rules5e/lairs';
import type { RulesEdition, SaveAsked } from '@axe/domain/rules5e/rules-data';
import { shapedOf } from '@axe/domain/rules5e/shapes';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';

describe('the lair of a creature', () => {
  /** A creature at the third column and the third row, and somebody well out of its reach. */
  function met(id: string, edition: RulesEdition = '5.2.1'): { battle: Battle; foe: Fighter } {
    const battle = battleOf(
      [
        ['foe', rulesShelf(edition).monster(id), 3, 3],
        ['hero', dummy(), 18, 18],
      ],
      { edition }
    );
    return { battle, foe: fighterIn(battle, 'foe') };
  }

  it('is kept as runs of cells, each cell once', () => {
    expect(lairOf([7, 5, 6, 25, 26, 6, 40])).toEqual([
      [5, 3],
      [25, 2],
      [40, 1],
    ]);
    expect(lairOf([])).toEqual([]);
  });

  it('holds a creature with any of its space in it, wherever that is where all of the floor is one', () => {
    const { battle, foe } = met('aboleth');
    const { grid } = battle.ground;
    const inIt = (lair: Fighter['lair'], at = foe.at) => isInLair(grid, { ...foe, lair, at });
    expect(inIt(undefined)).toBe(false);
    expect(inIt([])).toBe(false);
    expect(inIt(true)).toBe(true);
    expect(inIt(lairOf([foe.at + 1]))).toBe(true);
    expect(inIt(lairOf([foe.at + foe.span]))).toBe(false);
    expect(inIt(lairOf([foe.at - 1]))).toBe(false);
  });

  it('has a legend take one more legendary action between its turns there, and none more away from it', () => {
    const { battle, foe } = met('adult-red-dragon');
    const { grid } = battle.ground;
    expect(legendaryUsesOf(grid, foe)).toBe(3);
    battle.turn = 'hero';
    foe.legendaryUsed = 3;
    expect(usesOf(battle, foe, 'legendary')).toEqual([]);
    foe.lair = lairOf([foe.at]);
    expect(legendaryUsesOf(grid, foe)).toBe(4);
    expect(usesOf(battle, foe, 'legendary').length).toBeGreaterThan(0);
    foe.at += 100;
    expect(legendaryUsesOf(grid, foe)).toBe(3);
  });

  it('has a legend come off so many more saves a day there', () => {
    const failed = (lair: Fighter['lair']) => {
      const { battle, foe } = met('ancient-white-dragon');
      const hero = fighterIn(battle, 'hero');
      foe.lair = lair;
      foe.used = { 'Legendary Resistance': 4 };
      const save: SaveAsked = { save: 'dex', dc: 40, fail: { conditions: [{ is: 'paralyzed' }] } };
      askSaves(battle, hero, [foe], save, { name: 'Hold', by: hero.id, origin: hero }, seededDraw(3));
      return foe.effects.some(({ condition }) => condition === 'paralyzed');
    };
    expect(failed(undefined)).toBe(true);
    expect(failed(true)).toBe(false);
  });

  it('makes no more of a creature of the older rules, whose book tells of nothing of the kind', () => {
    const { battle, foe } = met('adult-red-dragon', '5.1');
    foe.lair = true;
    expect(legendaryUsesOf(battle.ground.grid, foe)).toBe(3);
    expect(worthOf(foe.creature, true)).toBe(18000);
  });

  it('makes beating one there worth more', () => {
    const { creature } = met('kraken').foe;
    expect([worthOf(creature, false), worthOf(creature, true)]).toEqual([50000, 62000]);
    const plain = met('ogre').foe.creature;
    expect(worthOf(plain, true)).toBe(plain.xp);
  });

  it('counts what one that keeps a lair is worth there against what the fight may be', () => {
    const monsters = [rulesShelf('5.2.1').monster('mummy-lord')];
    const pick = (budget: number, boss: boolean) =>
      pickEncounter(monsters, { budget, levels: [15, 15], types: ['undead'], span: 3, boss }, () => 0).length;
    expect([pick(14000, false), pick(14000, true), pick(15000, true)]).toEqual([1, 0, 1]);
  });

  it('goes with what makes it a legend as it changes, and with neither as it is another creature whole', () => {
    const shelf = rulesShelf('5.2.1');
    const [own, form] = [shelf.monster('adult-gold-dragon'), shelf.monster('ancient-red-dragon')];
    const into = (keeps?: 'calling' | 'couatl' | 'spells') =>
      shapedOf(own, form, { mind: true, ...(keeps ? { keeps } : {}) }, '5.2.1').lair;
    expect(into()).toBeUndefined();
    expect(into('couatl')).toEqual(own.lair);
    expect(into('spells')).toBeUndefined();
  });
});
