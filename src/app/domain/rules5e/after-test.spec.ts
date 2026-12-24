import { afterTest, type TestRolled } from '@axe/domain/rules5e/after-test';
import { type Battle, canReact } from '@axe/domain/rules5e/battle';
import type { Creature, CreatureTrait, Mending } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

describe('after-test', () => {
  const trait = (name: string, mending: Partial<Mending>, over: Partial<CreatureTrait> = {}): CreatureTrait => ({
    name,
    text: '',
    mends: [{ tests: ['save'], how: 'again', ...mending }],
    ...over,
  });
  const having = (...traits: CreatureTrait[]): Partial<Creature> => ({ traits });
  const fight = (a: Partial<Creature> = {}, b: Partial<Creature> = {}, foe: Partial<Creature> = {}): Battle => {
    const battle = battleOf([
      ['a', dummy(a), 1, 1],
      ['b', dummy(b), 2, 1],
      ['foe', dummy(foe), 3, 1],
    ]);
    battle.fighters[1].initiative = 9;
    return battle;
  };
  const SAVE: TestRolled = {
    kind: 'save',
    mode: 'plain',
    rolled: { faces: [8], face: 8 },
    added: 2,
    dc: 15,
    grave: true,
  };
  const settle =
    (test: Partial<TestRolled> = {}, who = 'a') =>
    (battle: Battle, draw: Draw) =>
      afterTest(battle, fighterIn(battle, who), { ...SAVE, ...test }, draw);
  const never: Draw = () => {
    throw new Error('a die was thrown');
  };

  it('stands as it came up, and throws no die, where nobody has anything to do about it', () => {
    const { done, asked } = askedThrough(() => fight(), settle(), never);
    expect(done).toEqual({
      face: 8,
      made: false,
      chosen: false,
      roll: { faces: [8], mode: 'plain', bonus: 2, total: 10 },
    });
    expect(asked).toEqual([]);
  });

  it.each([
    ['is made already', { dc: 10 }],
    ['is settled and nothing comes of', { settled: true }],
    ['cannot be made whatever it comes to', { lost: true }],
    ['is of another ability', { ability: 'dex' as const }],
    ['is another kind of test', { kind: 'check' as const }],
  ])('asks nobody about a test that %s', (_, test) => {
    const make = () => fight(having(trait('Again', { save: 'wis' }, { perDay: 1 })));
    expect(askedThrough(make, settle({ ability: 'wis', ...test }), never).asked).toEqual([]);
  });

  it('has whoever failed asked, with all they may do, and done what they pick', () => {
    const traits = [
      trait('Again', { plus: 3 }, { perDay: 2 }),
      trait('Dice', { how: 'add', dice: '1d10', keeps: true }, { pool: 'Store', perDay: 1 }),
      trait('Sure', { how: 'comes' }, { perDay: 1 }),
      trait('Twenty', { how: 'twenty' }, { perDay: 1 }),
    ];
    const make = () => fight(having(...traits));
    const pick = (name: string, ...dice: [number, number][]) => askedThrough(make, settle(), rolls(...dice), [name]);
    const { asked } = pick('-');
    expect(asked[0].about).toEqual({ is: 'save', who: 'a', faces: [8], total: 10, dc: 15, made: false });
    expect(asked[0].options).toEqual([
      { id: 'Dice', name: 'Dice', dice: '+1d10', left: 1 },
      { id: 'Again', name: 'Again', left: 2 },
      { id: 'Twenty', name: 'Twenty', left: 1 },
      { id: 'Sure', name: 'Sure', left: 1 },
    ]);

    const again = pick('Again', [12, 20]);
    expect(again.done).toMatchObject({ made: true, roll: { faces: [12], total: 17, again: { by: 'Again', from: 8 } } });
    expect(fighterIn(again.battle, 'a').used).toEqual({ Again: 1 });
    expect(pick('Dice', [5, 10])).toMatchObject({ done: { made: true, roll: { total: 15, aids: [{ adds: 5 }] } } });
    expect(pick('Sure').done).toMatchObject({ made: true, chosen: true, roll: { total: 10, aids: [{ comes: true }] } });
    expect(pick('Twenty').done).toMatchObject({ face: 20, made: true, roll: { aids: [{ from: 8, turned: true }] } });
  });

  it('spends nothing on dice that did not do, where the books say so, and does not add them twice', () => {
    const make = () => fight(having(trait('Dice', { how: 'add', dice: '1d10', keeps: true }, { perDay: 1 })));
    const { done, battle, asked } = askedThrough(make, settle(), rolls([4, 10]), ['Dice', 'Dice']);
    expect(done).toMatchObject({ made: false, roll: { total: 14 } });
    expect([asked.length, fighterIn(battle, 'a').used]).toEqual([1, {}]);
  });

  it('asks those near in the order they act, once each, and again once the test is rolled anew', () => {
    const helps = trait('Help', { whose: 'friends', feet: 5, sees: true, reaction: true });
    const make = () => fight(having(trait('Again', {}, { perDay: 1 })), having(helps));
    const { asked, done, battle } = askedThrough(make, settle(), rolls([3, 20], [19, 20]), ['Again', 'Help']);
    expect(asked.map(({ who, about }) => [who, about.total])).toEqual([
      ['a', 10],
      ['b', 5],
    ]);
    expect(done).toMatchObject({ made: true, roll: { aids: [{ by: 'Help', who: 'b', from: 3 }] } });
    expect(canReact(fighterIn(battle, 'b'))).toBe(false);
    expect(askedThrough(make, settle(), never).asked.map(({ who }) => who)).toEqual(['a', 'b']);
  });

  it('asks nobody too far off, on the other side, or with their reaction gone', () => {
    const helps = (over: Partial<Mending> = {}) => having(trait('Help', { whose: 'friends', reaction: true, ...over }));
    const asks = (b: Partial<Creature>, change: (battle: Battle) => void = () => undefined) =>
      askedThrough(
        () => {
          const battle = fight({}, b);
          change(battle);
          return battle;
        },
        settle(),
        never
      ).asked.length;
    expect(asks(helps())).toBe(1);
    expect(asks(helps({ feet: 5 }), (battle) => (fighterIn(battle, 'b').at += 8))).toBe(0);
    expect(asks(helps({ whose: 'foes' }))).toBe(0);
    expect(asks(helps(), (battle) => (fighterIn(battle, 'b').reacted = true))).toBe(0);
    expect(asks(helps(), (battle) => (fighterIn(battle, 'b').hp = 0))).toBe(0);
  });

  it('counts one of its own that is made to fight for the other side for a friend still, and for a foe as well', () => {
    const asks = (whose: 'friends' | 'foes' | 'any', who = 'a') =>
      askedThrough(
        () => {
          const battle = fight({}, having(trait('Help', { whose })));
          Object.assign(fighterIn(battle, 'a'), { side: 'foes', home: 'party' });
          return battle;
        },
        settle({}, who),
        never
      ).asked.length;
    expect([asks('friends'), asks('foes'), asks('any')]).toEqual([1, 1, 1]);
    expect([asks('friends', 'foe'), asks('foes', 'foe'), asks('foes', 'b')]).toEqual([0, 1, 0]);
  });

  it('takes dice off a test of the other side that came off, and off no other', () => {
    const cuts = having(trait('Cut', { how: 'takes', dice: '1d6', whose: 'foes', reaction: true }, { perDay: 1 }));
    const make = () => fight(cuts);
    const cut = askedThrough(make, settle({ dc: 8 }, 'foe'), rolls([4, 6]), ['Cut']);
    expect(cut.asked[0].options).toEqual([{ id: 'Cut', name: 'Cut', dice: '-1d6', left: 1, reaction: true }]);
    expect(cut.done).toMatchObject({ made: false, roll: { total: 6, aids: [{ by: 'Cut', who: 'a', adds: -4 }] } });
    expect(askedThrough(make, settle({}, 'foe'), never).asked).toEqual([]);
    expect(askedThrough(make, settle({ dc: 2 }, 'foe'), never).asked).toEqual([]);
    expect(askedThrough(make, settle({ dc: 8 }, 'b'), never).asked).toEqual([]);
  });

  it('tells nobody whether it comes off who has to settle on it before, and asks them even where it does', () => {
    const make = () => fight(having(trait('Early', { how: 'add', dice: '1d6', untold: true }, { perDay: 1 })));
    for (const dc of [15, 5]) {
      const [{ about }] = askedThrough(make, settle({ dc }), never).asked;
      expect(about).toEqual({ is: 'save', who: 'a', faces: [8], total: 10 });
    }
  });

  it('knows an attack that hits or misses by its face alone, whatever dice would add', () => {
    const cuts = having(trait('Cut', { tests: ['attack'], how: 'takes', dice: '1d6', whose: 'foes' }));
    const adds = having(trait('Add', { tests: ['attack'], how: 'add', dice: '1d6' }));
    const attack = (face: number) => ({ kind: 'attack' as const, rolled: { faces: [face], face } });
    expect(askedThrough(() => fight(cuts), settle({ ...attack(20), dc: 17 }, 'foe'), never).asked).toEqual([]);
    expect(askedThrough(() => fight(cuts), settle({ ...attack(19), dc: 17 }, 'foe'), never).asked).toHaveLength(1);
    expect(askedThrough(() => fight(adds), settle({ ...attack(1), dc: 5 }), never).asked).toEqual([]);
    expect(askedThrough(() => fight(adds), settle({ ...attack(2), dc: 5 }), never).asked).toHaveLength(1);
  });

  it('leaves one to itself to spend what it has few of on what is grave and likely enough to do', () => {
    const left = (test: Partial<TestRolled>, foe: Partial<Creature> = having(trait('Again', {}, { perDay: 1 }))) => {
      const battle = fight({}, {}, foe);
      settle(test, 'foe')(battle, rolls([20, 20]));
      return fighterIn(battle, 'foe').used;
    };
    expect(left({ dc: 13 })).toEqual({ Again: 1 });
    expect(left({ dc: 13, grave: false })).toEqual({});
    expect(left({ dc: 22 })).toEqual({});
    expect(left({ dc: 22 }, having(trait('Free', { keeps: true }, { perDay: 1 })))).toEqual({ Free: 1 });
  });
});
