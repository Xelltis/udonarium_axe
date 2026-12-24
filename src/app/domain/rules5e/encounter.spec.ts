import {
  ADVENTURER_ROLES,
  adventurerOf,
  type AdventurerRole,
  levelOf,
  MOST_LEVEL,
  nextLevelXp,
} from '@axe/domain/rules5e/adventurers';
import { budgetOf, canBeMet, pickEncounter, xpEach } from '@axe/domain/rules5e/encounter';
import { ENCOUNTER_GRADES } from '@axe/domain/rules5e/encounter-grades';
import { clearAfterFight, hitDiceLeft, restLong, restShort } from '@axe/domain/rules5e/resting';
import {
  CELLS_OF_SIZE,
  modifierOf,
  RULES_EDITIONS,
  type RulesEdition,
  SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { usesOf } from '@axe/domain/rules5e/uses';
import { heldAs } from '@axe/domain/rules5e/weapons';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { battleOf, fighterIn, rolls, rulesNames, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';

describe('what a fight may be worth', () => {
  it('adds up the table of the book for each of the party', () => {
    expect(budgetOf([1, 1, 1, 1], 'low')).toBe(200);
    expect(budgetOf([3, 3, 3, 3, 3], 'moderate')).toBe(1125);
    expect(budgetOf([15, 15, 15, 15, 15, 15], 'high')).toBe(46800);
    expect(budgetOf([1, 5], 'high')).toBe(1200);
  });

  it.each(RULES_EDITIONS)('is never gone over by the band picked for it, %s', (edition) => {
    const { monsters } = rulesShelf(edition);
    for (let seed = 1; seed <= 40; seed++) {
      const level = 1 + (seed % 5);
      const levels = [level, level, level, level];
      const grade = ENCOUNTER_GRADES[seed % 3];
      const budget = budgetOf(levels, grade);
      const types = ['undead', 'beast', 'fey'] as const;
      const band = pickEncounter(monsters, { budget, levels, types, span: 2, boss: seed % 4 === 0 }, seededDraw(seed));
      expect(band.length).toBeGreaterThan(0);
      expect(band.length).toBeLessThanOrEqual(8);
      expect(new Set(band.map((one) => one.id)).size).toBeLessThanOrEqual(3);
      const worth = band.reduce((sum, one) => sum + one.xp, 0);
      expect(worth).toBeLessThanOrEqual(budget);
      expect(worth).toBeGreaterThanOrEqual(budget * 0.2);
      for (const one of band) {
        expect(types).toContain(one.type);
        expect(CELLS_OF_SIZE[one.size]).toBeLessThanOrEqual(2);
        expect(canBeMet(one)).toBe(true);
      }
    }
  });

  it('picks the same band for the same draws', () => {
    const { monsters } = rulesShelf('5.2.1');
    const wish = { budget: 1000, levels: [3, 3, 3, 3], types: ['undead'], span: 2 } as const;
    expect(pickEncounter(monsters, wish, seededDraw(9))).toEqual(pickEncounter(monsters, wish, seededDraw(9)));
  });

  it('leaves out what cannot get about on dry land or has nothing to fight with', () => {
    const { monster } = rulesShelf('5.2.1');
    for (const id of ['seahorse', 'shrieker-fungus', 'giant-octopus', 'reef-shark']) {
      expect(canBeMet(monster(id)), id).toBe(false);
    }
    for (const id of ['ghoul', 'sahuagin-warrior', 'ghost']) expect(canBeMet(monster(id)), id).toBe(true);
  });

  it('shares what a band is worth among the party', () => {
    expect(xpEach([{ xp: 200 }, { xp: 50 }], 4)).toBe(62);
    expect(xpEach([{ xp: 200 }], 0)).toBe(0);
  });
});

describe.each(RULES_EDITIONS)('the adventurers, %s', (edition) => {
  it.each(ADVENTURER_ROLES)('%s has what it fights with written and named', (role) => {
    const names = rulesNames();
    const { spellOf } = rulesShelf(edition);
    for (let level = 1; level <= MOST_LEVEL; level++) {
      const made = adventurerOf(role, level, edition);
      expect(names.monsters[made.id]).toBeTruthy();
      for (const action of [...(made.actions ?? []), ...(made.bonus ?? [])]) {
        if (action.kind !== 'spells') expect(names.actions[heldAs(action.name)], action.name).toBeTruthy();
        if (action.kind === 'spells')
          for (const { spell } of action.spells) expect(spellOf(spell), spell).toBeDefined();
        if (action.kind === 'multi') {
          for (const name of action.steps.flatMap((one) => one.of)) {
            expect([...(made.actions ?? []), ...(made.bonus ?? [])].some((one) => one.name === name)).toBe(true);
          }
        }
      }
      for (const trait of made.traits ?? []) expect(names.traits[trait.name], trait.name).toBeTruthy();
      const battle = battleOf(
        [
          ['a', made, 1, 1],
          ['foe', rulesShelf(edition).monster('ghoul'), 2, 1],
        ],
        { edition }
      );
      expect(usesOf(battle, fighterIn(battle, 'a'), 'action').length).toBeGreaterThan(0);
    }
  });

  it('grows by the tables of the book', () => {
    const hp = ADVENTURER_ROLES.map((role) => [1, 5].map((level) => adventurerOf(role, level, edition).hp));
    expect(hp).toEqual(
      edition === '5.2.1'
        ? [
            [12, 49],
            [11, 43],
            [10, 43],
            [8, 32],
            [14, 55],
            [9, 33],
            [10, 43],
            [10, 38],
            [12, 44],
            [12, 44],
            [8, 37],
            [10, 38],
          ]
        : [
            [12, 44],
            [11, 43],
            [10, 38],
            [7, 27],
            [14, 55],
            [10, 38],
            [10, 43],
            [10, 38],
            [11, 39],
            [11, 44],
            [9, 42],
            [10, 38],
          ]
    );
    const slots = (level: number): unknown => {
      const list = adventurerOf('cleric', level, edition).actions ?? [];
      return list.find((one): one is SpellsAction => one.kind === 'spells')?.slots;
    };
    expect([1, 2, 3, 4, 5].map(slots)).toEqual([
      { '1': 2 },
      { '1': 3 },
      { '1': 4, '2': 2 },
      { '1': 4, '2': 3 },
      { '1': 4, '2': 3, '3': 2 },
    ]);
  });
});

describe('growing and resting', () => {
  it('reaches a level at the experience the book gives it', () => {
    const xp = [0, 299, 300, 899, 900, 2700, 6500, 99999, 100000, 354999, 355000, 9999999];
    expect(xp.map(levelOf)).toEqual([1, 1, 2, 2, 3, 4, 5, 11, 12, 19, 20, 20]);
    expect([1, 4, 5, 19, 20].map(nextLevelXp)).toEqual([300, 6500, 14000, 355000, null]);
  });

  it('spends hit dice at a short rest only for what is missing, and nothing on one who lies fallen', () => {
    const battle = battleOf([['a', adventurerOf('fighter', 3, '5.2.1'), 1, 1]]);
    const a = fighterIn(battle, 'a');
    restShort(a, rolls());
    a.hp = a.maxHp - 3;
    restShort(a, rolls());
    expect(hitDiceLeft(a)).toBe(3);
    a.hp = a.maxHp - 4;
    restShort(a, rolls());
    expect([hitDiceLeft(a), a.hp]).toEqual([2, a.maxHp]);
    a.hp = 0;
    a.used['Second Wind'] = 2;
    expect(restShort(a, rolls())).toEqual([]);
    expect([a.hp, hitDiceLeft(a), a.used['Second Wind']]).toEqual([0, 2, 2]);
    a.hp = 1;
    restShort(a, rolls());
    expect(a.hp).toBeGreaterThan(1);
    expect(hitDiceLeft(a)).toBeLessThan(2);
    expect(a.used['Second Wind']).toBe(1);
  });

  it('tells what was rolled on the hit dice a short rest took, one bad roll on poor health still worth a point', () => {
    const battle = battleOf([['a', adventurerOf('fighter', 3, '5.2.1'), 1, 1]]);
    const a = fighterIn(battle, 'a');
    const con = modifierOf(a.creature.scores[2]);
    expect(restShort(a, rolls())).toEqual([]);
    a.hp = a.maxHp - 12;
    expect(restShort(a, rolls([4, 10], [7, 10]))).toEqual([{ sides: 10, faces: [4, 7], plus: 2 * con }]);
    expect(a.hp).toBe(Math.min(a.maxHp, a.maxHp - 1 + 2 * con));
    a.creature = { ...a.creature, scores: [10, 10, 6, 10, 10, 10] };
    a.hp = a.maxHp - 2;
    expect(restShort(a, rolls([1, 10]))).toEqual([{ sides: 10, faces: [1], plus: 0 }]);
    a.dead = true;
    expect(restShort(a, rolls())).toEqual([]);
  });

  it('has a short rest give back one use of what the later rules say so of, and all of it by the earlier ones', () => {
    const rested = (role: AdventurerRole, edition: RulesEdition, used: Record<string, number>) => {
      const battle = battleOf([['a', adventurerOf(role, 5, edition), 1, 1]], { edition });
      const a = fighterIn(battle, 'a');
      a.used = { ...used };
      restShort(a, rolls());
      return a.used;
    };
    expect(rested('fighter', '5.2.1', { 'Second Wind': 3, 'Action Surge': 1 })).toEqual({ 'Second Wind': 2 });
    expect(rested('fighter', '5.1', { 'Second Wind': 1, 'Action Surge': 1 })).toEqual({});
    expect(rested('cleric', '5.2.1', { 'Channel Divinity': 2 })).toEqual({ 'Channel Divinity': 1 });
    expect(rested('cleric', '5.1', { 'Channel Divinity': 1 })).toEqual({});
  });

  it('has a wizard alone get slots back at a short rest, by half its level and once a day', () => {
    const battle = battleOf([
      ['a', adventurerOf('wizard', 5, '5.2.1'), 1, 1],
      ['b', adventurerOf('cleric', 5, '5.2.1'), 2, 1],
    ]);
    const [a, b] = ['a', 'b'].map((id) => fighterIn(battle, id));
    a.used = { 'slot:1': 4, 'slot:2': 3 };
    b.used = { 'slot:1': 4, 'slot:2': 3 };
    restShort(a, rolls());
    restShort(b, rolls());
    expect(a.used).toMatchObject({ 'slot:1': 3, 'slot:2': 2 });
    expect(b.used).toEqual({ 'slot:1': 4, 'slot:2': 3 });
    restShort(a, rolls());
    expect(a.used).toMatchObject({ 'slot:1': 3, 'slot:2': 2 });
  });

  it('gives back at a long rest what was drained, and leaves what a hand made of the rest', () => {
    const battle = battleOf([['a', adventurerOf('fighter', 1, '5.2.1'), 1, 1]]);
    const a = fighterIn(battle, 'a');
    Object.assign(a, { hp: 4, maxHp: 8, sapped: [{ name: 'Life Drain', from: 'b', amount: 7, till: 'rest' }] });
    a.effects.push({ name: 'Aid', from: 'b', boon: { hp: 5 } });
    clearAfterFight([a]);
    expect([a.hp, a.maxHp]).toEqual([3, 3]);
    restLong(a, '5.2.1');
    expect([a.hp, a.maxHp, a.sapped]).toEqual([10, 10, undefined]);
  });

  it('takes one level of exhaustion off at a long rest, and leaves the rest of them for the next', () => {
    const battle = battleOf([['a', adventurerOf('fighter', 1, '5.2.1'), 1, 1]]);
    const a = fighterIn(battle, 'a');
    for (const name of ['cold', 'thirst']) a.effects.push({ name, from: 'x', condition: 'exhaustion' });
    const after = (): number => (restLong(a, '5.2.1'), exhaustionOf(a));
    expect([after(), after(), after()]).toEqual([1, 0, 0]);
  });

  it('has everything back after a long rest', () => {
    const battle = battleOf([['a', adventurerOf('wizard', 3, '5.2.1'), 1, 1]]);
    const a = fighterIn(battle, 'a');
    Object.assign(a, { hp: 1, used: { 'slot:1': 3, hitDice: 3 } });
    expect(restLong(a, '5.2.1')).toBe(true);
    expect([a.hp, a.used]).toEqual([a.maxHp, {}]);
  });

  it('has half the hit dice back after a long rest by the earlier rules, one at least, and the rest as by the later', () => {
    const rested = (level: number, spent: number) => {
      const battle = battleOf([['a', adventurerOf('fighter', level, '5.1'), 1, 1]], { edition: '5.1' });
      const a = fighterIn(battle, 'a');
      Object.assign(a, { hp: 1, used: { 'Second Wind': 1, hitDice: spent } });
      restLong(a, '5.1');
      return [a.hp === a.maxHp, hitDiceLeft(a), a.used['Second Wind'] ?? 0];
    };
    expect(rested(5, 5)).toEqual([true, 2, 0]);
    expect(rested(5, 1)).toEqual([true, 5, 0]);
    expect(rested(1, 1)).toEqual([true, 1, 0]);
  });

  it('has nothing of a long rest for one who lies fallen as it begins, by either edition', () => {
    for (const edition of ['5.2.1', '5.1'] as const) {
      const battle = battleOf([['a', adventurerOf('cleric', 3, edition), 1, 1]], { edition });
      const a = fighterIn(battle, 'a');
      Object.assign(a, { hp: 0, used: { 'slot:1': 2, hitDice: 1 } });
      expect(restLong(a, edition)).toBe(false);
      expect([a.hp, a.used]).toEqual([0, { 'slot:1': 2, hitDice: 1 }]);
    }
  });
});
