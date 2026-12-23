import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { type Battle, type Beat } from '@axe/domain/rules5e/battle';
import { castsOf, doSave, type Use } from '@axe/domain/rules5e/blows';
import { takeStep } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { grant } from '@axe/domain/rules5e/harm';
import {
  type Creature,
  RULES_EDITIONS,
  type RulesEdition,
  type SaveAction,
  type SmallAction,
} from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { actionNamed, perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cellAt = (col: number, row: number) => row * COLS + col;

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

describe('what each is by birth and by calling', () => {
  it.each(RULES_EDITIONS)('is not put to sleep as an elf, %s', (edition) => {
    const { monster } = rulesShelf(edition);
    const sleep = { kind: 'spells', name: 'Spellcasting', text: '', dc: 30, spells: [{ spell: 'sleep' }] } as const;
    const battle = battleOf(
      [
        ['foe', dummy({ actions: [{ ...sleep, spells: [...sleep.spells] }] }), 2, 5],
        ['a', adventurerOf('wizard', 1, edition), 8, 5],
        ['b', adventurerOf('rogue', 1, edition), 8, 6],
      ],
      { edition }
    );
    const foe = fighterIn(battle, 'foe');
    const [use] = castsOf(battle, foe, 'action');
    perform(battle, foe, use, { at: cellAt(8, 5) }, seededDraw(3));
    const under = (id: string) => fighterIn(battle, id).effects.some(({ condition }) => condition !== undefined);
    expect([under('a'), under('b')]).toEqual([false, true]);
    if (edition === '5.1') expect(monster('elf-drow').traits?.some(({ does }) => does === 'feyAncestry')).toBe(true);
  });

  it('strikes with the other hand once the first has struck, as part of the action or after it', () => {
    const ways = (edition: RulesEdition) => {
      const battle = pair(adventurerOf('rogue', 3, edition), dummy({ hp: 100 }), edition);
      const a = fighterIn(battle, 'a');
      const key = (as: string, name: string) => `${as}/blow/${name}`;
      const ready = () =>
        handUsesOf(battle, a)
          .filter(({ sort, isReady }) => sort === 'blow' && isReady)
          .map((use) => use.key)
          .sort();
      const before = ready();
      doByHand(battle, a, { key: key('action', 'Shortsword'), targets: ['foe'] }, seededDraw(1));
      const after = ready();
      const shown = handUsesOf(battle, a).map((use) => use.key);
      return { before, after, shown };
    };
    const newer = ways('5.2.1');
    const any = ['action/blow/Dagger', 'action/blow/Shortbow', 'action/blow/Shortsword'];
    expect(newer.before).toEqual(any);
    expect(newer.after).toEqual(['action/blow/Off-Hand Dagger']);
    expect(newer.shown).toContain('bonus/deed/Cunning Action: Hide');
    const older = ways('5.1');
    expect(older.before).toEqual(any);
    expect(older.after).toEqual(['bonus/blow/Off-Hand Dagger']);
    const still = pair(adventurerOf('rogue', 3, '5.1'), dummy(), '5.1');
    expect(handUsesOf(still, fighterIn(still, 'a'))).toContainEqual(
      expect.objectContaining({ key: 'bonus/blow/Off-Hand Dagger', isReady: false })
    );
  });

  it.each(RULES_EDITIONS)('strikes with both hands left to itself, %s', (edition) => {
    const battle = pair(adventurerOf('rogue', 1, edition), dummy({ hp: 100 }), edition);
    const a = fighterIn(battle, 'a');
    beginTurn(battle, a, rolls());
    const names: string[] = [];
    const draw = seededDraw(2);
    for (let step = takeStep(battle, a, draw); step; step = takeStep(battle, a, draw)) {
      names.push(...told(step, 'attack').map(({ name }) => name));
    }
    expect(names).toEqual(['Shortsword', 'Off-Hand Dagger']);
  });

  it('does not strike with the other hand after a bow', () => {
    const battle = pair(adventurerOf('rogue', 1, '5.1'), dummy({ hp: 100 }), '5.1');
    const a = fighterIn(battle, 'a');
    doByHand(battle, a, { key: 'action/blow/Shortbow', targets: ['foe'] }, seededDraw(1));
    expect(usesOf(battle, a, 'bonus').map(({ action }) => action.name)).not.toContain('Off-Hand Dagger');
  });

  it('never strikes with the other hand for an action of its own', () => {
    const battle = pair(adventurerOf('rogue', 1, '5.2.1'), dummy({ hp: 100 }));
    const a = fighterIn(battle, 'a');
    const names = () => usesOf(battle, a, 'action').flatMap(({ action }) => (action.anybodys ? [] : [action.name]));
    a.spent.light = true;
    expect(names()).toEqual(['Two-Weapon Fighting', 'Shortsword', 'Dagger', 'Shortbow', 'pick-a-pocket']);
    a.spent.action = true;
    grant(battle, a, { extraAttack: true }, { name: 'haste', by: 'a' }, rolls());
    expect(names()).toEqual(['Shortsword', 'Dagger', 'Shortbow']);
  });

  it('hurts by half with a cantrip that misses or is resisted, and with nothing more of it', () => {
    const cast = (level: number, spell: string, ...faces: [number, number][]) => {
      const battle = battleOf([
        ['a', adventurerOf('wizard', level, '5.2.1'), 5, 5],
        ['foe', dummy({ hp: 100, ac: 15 }), 10, 5],
      ]);
      const a = fighterIn(battle, 'a');
      const use = castsOf(battle, a, 'action').find((found) => found.cast?.spell.id === spell) as Use;
      const beats = perform(battle, a, use, { targets: ['foe'] }, rolls(...faces));
      const [hurt] = told(beats, 'hurt');
      return [hurt?.amount ?? 0, fighterIn(battle, 'foe').effects.length];
    };
    expect(cast(3, 'ray-of-frost', [2, 20], [7, 8])).toEqual([3, 0]);
    expect(cast(2, 'ray-of-frost', [2, 20], [7, 8])).toEqual([0, 0]);
    expect(cast(3, 'ray-of-frost', [19, 20], [7, 8])).toEqual([7, 1]);
  });

  it('counts the half of a cantrip that misses in what may be looked forward to', () => {
    const amount = (level: number) => {
      const battle = battleOf([
        ['a', adventurerOf('wizard', level, '5.2.1'), 5, 5],
        ['foe', dummy({ hp: 100, ac: 15 }), 10, 5],
      ]);
      const a = fighterIn(battle, 'a');
      return prospectsOf(battle, a, 'action/spell/fire-bolt/0', handReach(battle, a))[0];
    };
    expect(amount(3)).toMatchObject({ is: 'hit', amount: amount(2).amount });
  });
});

describe('what a cleric channels', () => {
  const cleric = (level: number, edition: RulesEdition): Creature => adventurerOf('cleric', level, edition);
  const turnOf = (creature: Creature): SaveAction =>
    creature.actions!.find((found) => found.name === 'Turn Undead') as SaveAction;

  function turned(level: number, edition: RulesEdition, id: string) {
    const battle = pair(cleric(level, edition), rulesShelf(edition).monster(id), edition);
    const [a, foe] = ['a', 'foe'].map((found) => fighterIn(battle, found));
    const beats = doSave(battle, a, turnOf(a.creature), {}, 'action', rolls([1, 20], [5, 8], [5, 8], [5, 8], [5, 8]));
    return { foe, beats };
  }

  it.each([
    ['5.1', [false, false, 'turned']],
    ['5.2.1', [true, true, 'far']],
  ] as const)('turns the undead as the book has it, %s', (edition, shown) => {
    const { foe } = turned(2, edition, 'skeleton');
    const flight = foe.effects.find((one) => one.flees)?.flees;
    expect([hasCondition(foe, 'frightened'), hasCondition(foe, 'incapacitated'), flight]).toEqual(shown);
  });

  it('burns them as well from the fifth level on by the later rules, the turn going on', () => {
    const { foe, beats } = turned(5, '5.2.1', 'ghast');
    expect(told(beats, 'hurt')[0].parts[0].type).toBe('radiant');
    expect(hasCondition(foe, 'incapacitated')).toBe(true);
  });

  it('destroys the weak of them from the fifth level on by the earlier rules', () => {
    expect(turned(4, '5.1', 'skeleton').foe.dead).toBeFalsy();
    expect(turned(5, '5.1', 'skeleton').foe.dead).toBe(true);
    expect(turned(5, '5.1', 'ghoul').foe.dead).toBeFalsy();
  });

  it('divides what it heals among those it is turned on, up to half, by need where nothing is named', () => {
    const friend = dummy({ hp: 20 });
    const battle = battleOf([
      ['a', cleric(3, '5.2.1'), 5, 5],
      ['b', friend, 6, 5],
      ['c', friend, 7, 5],
      ['d', friend, 8, 5],
      ['e', friend, 15, 5],
      ['foe', dummy(), 18, 5],
    ]);
    const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map((id) => fighterIn(battle, id));
    Object.assign(b, { hp: 4 });
    Object.assign(c, { hp: 7 });
    Object.assign(d, { hp: 2 });
    Object.assign(e, { hp: 1 });
    a.hp = 12;
    const action = actionNamed(a, 'Preserve Life') as SmallAction;
    const beats = perform(battle, a, { as: 'action', action }, { targets: ['b', 'c', 'd'] }, rolls());
    expect([a, b, c, d, e].map(({ hp }) => hp)).toEqual([12, 10, 8, 10, 1]);
    expect(told(beats, 'use')[0].targets).toEqual(['b', 'c', 'd']);
  });

  it('sparks life into somebody else and never itself, whoever decides it', () => {
    const battle = battleOf([
      ['a', cleric(2, '5.2.1'), 5, 5],
      ['b', dummy({ hp: 20 }), 8, 5],
    ]);
    const [a, b] = ['a', 'b'].map((id) => fighterIn(battle, id));
    a.hp = 1;
    b.hp = 5;
    const key = 'action/deed/Divine Spark (Healing)';
    expect(prospectsOf(battle, a, key, handReach(battle, a)).map(({ who }) => who)).toEqual(['b']);
    expect(doByHand(battle, a, { key, targets: ['a'] }, rolls())).toBeNull();
    doByHand(battle, a, { key, targets: ['b'] }, rolls([4, 8]));
    expect(b.hp).toBe(12);
    expect(a.used).toEqual({ 'Channel Divinity': 1 });
  });

  it('is spent on friends by one left to itself, and kept where there are none', () => {
    const doings = (friends: boolean) => {
      const bare = { ...cleric(2, '5.2.1'), bonus: [] };
      const healer = { ...bare, actions: bare.actions!.filter(({ kind }) => kind !== 'spells') };
      const battle = battleOf([
        ['a', healer, 5, 5],
        ...(friends ? [['b', dummy({ hp: 20 }), 6, 5] as const] : []),
        ['foe', dummy(), 9, 5],
      ]);
      const a = fighterIn(battle, 'a');
      a.hp = 1;
      if (friends) fighterIn(battle, 'b').hp = 0;
      const beats: Beat[] = [];
      beginTurn(battle, a, rolls());
      const draw = seededDraw(1);
      for (let step = takeStep(battle, a, draw); step; step = takeStep(battle, a, draw)) beats.push(...step);
      return told(beats, 'use')
        .filter(({ name }) => name === 'Divine Spark (Healing)')
        .map(({ targets }) => targets);
    };
    expect(doings(true)).toEqual([['b']]);
    expect(doings(false)).toEqual([]);
  });

  it('draws all of it out of one store', () => {
    const names = (edition: RulesEdition, role: AdventurerRole = 'cleric') => {
      const battle = pair(adventurerOf(role, 3, edition), dummy(), edition);
      const a = fighterIn(battle, 'a');
      a.used['Channel Divinity'] = edition === '5.2.1' ? 2 : 1;
      return usesOf(battle, a, 'action').map(({ action }) => action.name);
    };
    for (const edition of RULES_EDITIONS) {
      for (const name of ['Turn Undead', 'Preserve Life', 'Divine Spark (Healing)', 'Divine Spark (Harm)']) {
        expect(names(edition)).not.toContain(name);
      }
    }
  });
});
