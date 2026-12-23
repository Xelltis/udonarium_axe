import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { conditionsOf } from '@axe/domain/rules5e/conditions';
import { healingShared, isDivided, missingOf, mostShareOf } from '@axe/domain/rules5e/divided-healing';
import { doByHand, foundBy, type HandOrder, handUsesOf } from '@axe/domain/rules5e/hand';
import { settleImmersed } from '@axe/domain/rules5e/immersion';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 40;
const at = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];

type Placed = readonly [id: string, col: number, row: number, hp: number, creature?: Partial<Creature>];

/** One who casts a healing spell near the end of a hall, with others about who have so many of 100 hit points left. */
function ward(edition: RulesEdition, spell: string, others: readonly Placed[]): Battle {
  const battle = battleOf(
    [
      ['me', casterOf({ [spell]: spell === 'mass-heal' ? 9 : 5 }, { hp: 100 }), 2, 10],
      ...others.map(([id, col, row, , over]) => [id, dummy({ hp: 100, ...over }), col, row] as const),
    ],
    { edition, ground: openGround(COLS, 20) }
  );
  for (const [id, , , hp] of others) fighterIn(battle, id).hp = hp;
  settleImmersed(battle);
  return battle;
}

const useOf = (battle: Battle) => handUsesOf(battle, fighterIn(battle, 'me')).find(({ sort }) => sort === 'spell')!;
const casts = (battle: Battle, order: Omit<HandOrder, 'key'>) =>
  doByHand(battle, fighterIn(battle, 'me'), { key: useOf(battle).key, ...order }, rolls());
const hpOf = (battle: Battle, ...ids: string[]): number[] => ids.map((id) => fighterIn(battle, id).hp);
const bestOf = (battle: Battle) => {
  const me = fighterIn(battle, 'me');
  const { targets, shares, at } = bestAim(battle, me, foundBy(battle, me, useOf(battle).key)!.use!, temperOf(me)).aim;
  return { targets, shares, at };
};

describe('a wave of healing about a point', () => {
  const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, nth): Placed => [id, 12 + nth, 10, 10]);

  it.each(BOOKS)('mends up to six its caster picks out of the 30 feet about a point within 60 (%s)', (edition) => {
    const battle = ward(edition, 'mass-cure-wounds', [...six, ['g', 14, 12, 10], ['out', 21, 10, 10]]);
    expect(useOf(battle)).toMatchObject({ asks: 'place', picks: { by: 'choose', most: 6 } });
    expect(casts(battle, { at: at(14, 10), targets: ['a', 'b', 'g'] })).not.toBeNull();
    const [mended, left] = [hpOf(battle, 'a', 'b', 'g'), hpOf(battle, 'c', 'd', 'e', 'f', 'out')];
    expect(mended.every((hp) => hp > 10)).toBe(true);
    expect(left).toEqual([10, 10, 10, 10, 10]);
  });

  it.each(BOOKS)('is put at no point farther than 60 feet, nor turned on more than six (%s)', (edition) => {
    const battle = ward(edition, 'mass-cure-wounds', [...six, ['g', 14, 12, 10]]);
    casts(battle, { at: at(14, 10), targets: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] });
    expect(hpOf(battle, 'a', 'b', 'c', 'd', 'e', 'f', 'g').filter((hp) => hp > 10)).toHaveLength(6);
    const far = ward(edition, 'mass-cure-wounds', six);
    expect(casts(far, { at: at(15, 10), targets: ['a'] })).toBeNull();
  });

  it('may mend a foe where its caster picks one', () => {
    const battle = ward('5.2.1', 'mass-cure-wounds', [['foe', 12, 10, 10]]);
    casts(battle, { at: at(12, 10), targets: ['foe'] });
    expect(hpOf(battle, 'foe')[0]).toBeGreaterThan(10);
  });

  it('does nothing for the undead and constructs by the older rules alone', () => {
    const mendedIn = (edition: RulesEdition): number[] => {
      const battle = ward(edition, 'mass-cure-wounds', [
        ['a', 12, 10, 10, { type: 'undead' }],
        ['b', 13, 10, 10, { type: 'construct' }],
        ['c', 14, 10, 10],
      ]);
      casts(battle, { at: at(12, 10), targets: ['a', 'b', 'c'] });
      return hpOf(battle, 'a', 'b', 'c').map((hp) => Math.sign(hp - 10));
    };
    expect([mendedIn('5.1'), mendedIn('5.2.1')]).toEqual([
      [0, 0, 1],
      [1, 1, 1],
    ]);
  });

  it('is put by one left to itself where it reaches the most of its own who are hurt, and never on a foe', () => {
    const battle = ward('5.2.1', 'mass-cure-wounds', [
      ['a', 3, 4, 10],
      ['b', 10, 10, 10],
      ['c', 12, 10, 10],
      ['foe', 11, 10, 10],
      ['d', 11, 12, 100],
    ]);
    const aim = bestOf(battle);
    expect(aim.targets).toEqual(expect.arrayContaining(['a', 'b', 'c']));
    expect(aim.targets).toHaveLength(3);
    expect(casts(battle, aim)).not.toBeNull();
  });

  it('is cast by one left to itself on the six it does the most for, and none it does nothing for', () => {
    const hurt = six.map(([id, col, row], nth): Placed => [id, col, row, 5 * (nth + 1)]);
    const battle = ward('5.2.1', 'mass-cure-wounds', [...hurt, ['g', 14, 12, 40], ['shut', 14, 11, 5]]);
    fighterIn(battle, 'shut').effects.push({ name: 'x', from: 'foe', boon: { proofToSpells: ['mass-cure-wounds'] } });
    expect(bestOf(battle).targets).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);

    const older = ward('5.1', 'mass-cure-wounds', [...hurt.slice(0, 2), ['bones', 13, 11, 5, { type: 'undead' }]]);
    expect(bestOf(older).targets).toEqual(['a', 'b']);
  });
});

describe('seven hundred hit points divided', () => {
  const FOUR: readonly Placed[] = [
    ['a', 5, 10, 0],
    ['b', 6, 10, 40],
    ['c', 7, 10, 90],
    ['d', 13, 10, 100],
  ];

  it.each(BOOKS)('go to anybody its caster sees within 60 feet, as many each as it names (%s)', (edition) => {
    const battle = ward(edition, 'mass-heal', FOUR);
    expect(useOf(battle)).toMatchObject({ divides: 700 });
    expect(casts(battle, { targets: ['a', 'b', 'c'], shares: [70, 5, 10] })).not.toBeNull();
    expect(hpOf(battle, 'a', 'b', 'c', 'd')).toEqual([70, 45, 100, 100]);
  });

  it('are divided by themselves as far as each is short, those worst off first, where nothing is named', () => {
    const battle = ward('5.2.1', 'mass-heal', FOUR);
    casts(battle, { targets: ['a', 'b', 'c'] });
    expect(hpOf(battle, 'a', 'b', 'c')).toEqual([100, 100, 100]);
  });

  it('are named for each of those it is turned on, one at the least, and no more than there are', () => {
    const battle = ward('5.2.1', 'mass-heal', FOUR);
    for (const shares of [
      [70, 5],
      [70, 5, 0],
      [70, 5, 2.5],
      [600, 60, 41],
    ]) {
      expect(casts(battle, { targets: ['a', 'b', 'c'], shares })).toBeNull();
    }
    expect(casts(battle, { targets: ['a', 'b', 'c'], shares: [600, 60, 40] })).not.toBeNull();
  });

  it.each([
    ['5.1', ['poisoned']],
    ['5.2.1', []],
  ] as const)('cure whom they mend of what the text says, even one short of nothing (%s)', (edition, left) => {
    const battle = ward(edition, 'mass-heal', FOUR);
    const d = fighterIn(battle, 'd');
    for (const condition of ['blinded', 'deafened', 'poisoned'] as const)
      d.effects.push({ name: 'x', from: 'foe', condition });
    casts(battle, { targets: ['a', 'd'], shares: [100, 1] });
    expect([...conditionsOf(d)]).toEqual(left);
  });

  it.each(BOOKS)('do nothing for the undead by the older rules alone (%s)', (edition) => {
    const battle = ward(edition, 'mass-heal', [['a', 5, 10, 10, { type: 'undead' }]]);
    casts(battle, { targets: ['a'], shares: [50] });
    expect(hpOf(battle, 'a')).toEqual([edition === '5.1' ? 10 : 60]);
  });

  it('go by one left to itself to all of its own who are hurt or ill, and to no other', () => {
    const battle = ward('5.2.1', 'mass-heal', [...FOUR, ['ill', 8, 10, 100], ['foe', 9, 10, 10]]);
    fighterIn(battle, 'ill').effects.push({ name: 'x', from: 'foe', condition: 'blinded' });
    const { targets, shares } = bestOf(battle);
    expect(new Set(targets)).toEqual(new Set(['a', 'b', 'c', 'ill']));
    expect(shares?.reduce((sum, one) => sum + one, 0)).toBeLessThanOrEqual(700);
    casts(battle, { targets, shares });
    expect(hpOf(battle, 'a', 'b', 'c', 'foe')).toEqual([100, 100, 100, 10]);
  });

  it('are worth casting for what they cure alone', () => {
    const worthWith = (...conditions: readonly ('blinded' | 'poisoned')[]): number => {
      const battle = ward('5.2.1', 'mass-heal', [['ill', 8, 10, 100]]);
      const [me, ill] = [fighterIn(battle, 'me'), fighterIn(battle, 'ill')];
      for (const condition of conditions) ill.effects.push({ name: 'x', from: 'foe', condition });
      return bestAim(battle, me, foundBy(battle, me, useOf(battle).key)!.use!, temperOf(me)).worth;
    };
    expect(worthWith('blinded', 'poisoned')).toBeGreaterThan(worthWith('poisoned'));
  });
});

describe('healingShared, isDivided and mostShareOf', () => {
  const one = (id: string, hp: number): Fighter => ({
    ...fighterIn(ward('5.2.1', 'mass-heal', [['a', 5, 5, 1]]), 'a'),
    id,
    hp,
  });
  const [low, half, well] = [one('low', 0), one('half', 50), one('well', 100)];

  it('gives what is left over after those named to the worst off, one at least to everybody', () => {
    expect([...healingShared(120, [half, low, well])]).toEqual([
      ['half', 19],
      ['low', 100],
      ['well', 1],
    ]);
    expect([...healingShared(60, [half, low, well], new Map([['half', 30]]))]).toEqual([
      ['half', 30],
      ['low', 29],
      ['well', 1],
    ]);
  });

  it('goes by how much of what one has at most is left, and by nothing one has over that', () => {
    const [big, small] = [
      { ...one('big', 50), maxHp: 200 },
      { ...one('small', 40), maxHp: 50 },
    ];
    expect([...healingShared(20, [small, big])]).toEqual([
      ['small', 1],
      ['big', 19],
    ]);
    expect([missingOf({ hp: 12, maxHp: 10, effects: [] }), missingOf({ hp: 4, maxHp: 10, effects: [] })]).toEqual([
      0, 6,
    ]);
  });

  it('takes as many shares as there are whole ones to divide', () => {
    expect([isDivided(10, 2, [4, 6]), isDivided(10, 2, [4, 7]), isDivided(10, 2, [10]), isDivided(10, 1, [0])]).toEqual(
      [true, false, false, false]
    );
  });

  it('names no more for one than it is short of, nor than the others leave', () => {
    const all = [low, half, well];
    expect(mostShareOf(700, half, all, new Map())).toBe(50);
    expect(mostShareOf(700, well, all, new Map())).toBe(1);
    expect(mostShareOf(120, half, all, new Map([['low', 90]]))).toBe(29);
  });
});

describe('what a cleric of life divides', () => {
  const NAME = 'Preserve Life';

  /** A cleric of life with 15 hit points to divide, near others who have so many of 100. */
  function healer(edition: RulesEdition, others: readonly Placed[]): Battle {
    const battle = battleOf(
      [
        ['me', heroOf('cleric', 3, edition, { 'domain@3': 'life', 'domain@1': 'life' }), 2, 10],
        ...others.map(([id, col, row, , over]) => [id, dummy({ hp: 100, ...over }), col, row] as const),
      ],
      { edition, ground: openGround(COLS, 20) }
    );
    for (const [id, , , hp] of others) fighterIn(battle, id).hp = hp;
    return battle;
  }

  const FOUR: readonly Placed[] = [
    ['a', 3, 10, 45],
    ['b', 4, 10, 40],
    ['half', 5, 10, 50],
    ['off', 9, 10, 10],
  ];
  const done = (battle: Battle, order: Omit<HandOrder, 'key'>) => {
    const me = fighterIn(battle, 'me');
    const [{ key }] = offered(battle, me, NAME);
    return doByHand(battle, me, { key, ...order }, rolls());
  };

  it.each(BOOKS)('goes to those of its picking within 30 feet, as many each as it names (%s)', (edition) => {
    const battle = healer(edition, FOUR);
    expect(offered(battle, fighterIn(battle, 'me'), NAME)[0]).toMatchObject({ divides: 15, toHalf: true, most: 15 });
    expect(done(battle, { targets: ['a', 'b'], shares: [2, 13] })).not.toBeNull();
    expect(hpOf(battle, 'a', 'b', 'half', 'off')).toEqual([47, 50, 50, 10]);
    const [a, b] = ['a', 'b'].map((id) => fighterIn(healer(edition, FOUR), id));
    expect([mostShareOf(15, a, [a, b], new Map(), true), mostShareOf(15, a, [a, b], new Map())]).toEqual([5, 14]);
  });

  it('is turned on nobody with half of theirs already or too far off, and is no more than there is', () => {
    const refused = [
      { targets: ['half'] },
      { targets: ['off'] },
      { targets: ['a', 'b'], shares: [5, 11] },
      { targets: ['a', 'b'], shares: [5] },
      { targets: [] },
    ];
    for (const order of refused) expect(done(healer('5.2.1', FOUR), order)).toBeNull();
  });

  it('goes by one left to itself to all of its own it does anything for, by need', () => {
    const battle = healer('5.2.1', [...FOUR, ['foe', 6, 10, 10]]);
    const me = fighterIn(battle, 'me');
    const use = foundBy(battle, me, offered(battle, me, NAME)[0].key)!.use!;
    expect(bestAim(battle, me, use, temperOf(me)).aim).toEqual({ targets: ['a', 'b'], shares: [5, 10] });
  });
});
