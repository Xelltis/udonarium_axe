import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { strike } from '@axe/domain/rules5e/blows';
import { takeStep } from '@axe/domain/rules5e/choose';
import type { ClassPicks } from '@axe/domain/rules5e/class-choices';
import { FAVORED_FOES, favoredFrom, isFavoredFoe } from '@axe/domain/rules5e/favored-foes';
import { foundBy, outlook, takenBy } from '@axe/domain/rules5e/hand';
import type { AttackAction, Creature } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { type Faced, facing, handDoes, heroOf, knowing, offered } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const HIT: [number, number] = [15, 20];
const SURE_MISS: [number, number] = [1, 20];
const SLAYER = 'Foe Slayer';

const ranger = (level: number, picks: ClassPicks = {}): Creature => heroOf('ranger', level, '5.1', picks);

/** A ranger at the start of its turn beside a foe of a kind. */
function faced(level: number, foe: Partial<Creature>, picks: ClassPicks = {}): Faced {
  const at = facing(ranger(level, picks), '5.1', foe);
  at.friend.at = 0;
  beginTurn(at.battle, at.me, rolls());
  return at;
}

/** Strikes once with the shortsword, the picks answering all the ranger is asked. */
function struck(picks: string[], draw: Draw, foe: Partial<Creature> = { type: 'undead' }, level = 20) {
  return askedThrough(
    () => faced(level, foe).battle,
    (battle, draws) => handDoes(battle, fighterIn(battle, 'me'), 'Shortsword', { targets: ['foe'] }, draws),
    draw,
    picks
  );
}

const total = (beats: readonly Beat[], who = 'foe'): number =>
  Object.values(dealtTo([...beats], who)).reduce((sum: number, one) => sum + Number(one), 0);
const wisdomOf = ({ scores }: Creature): number => Math.floor(((scores?.[4] ?? 10) - 10) / 2);

describe('the favored enemies of a ranger by the older rules', () => {
  const favors = (level: number, foe: Partial<Creature>, picks: ClassPicks = {}): boolean => {
    const { me, foe: at } = faced(level, foe, picks);
    return isFavoredFoe(me, at);
  };

  it('are a kind of creature at first, and one more at each of levels 6 and 14', () => {
    const kinds = ['undead', 'monstrosity', 'fiend'] as const;
    const known = (level: number) => kinds.filter((type) => favors(level, { type }));
    expect([known(5), known(6), known(14)]).toEqual([kinds.slice(0, 1), kinds.slice(0, 2), kinds]);
  });

  it('are two peoples in place of a kind where that is chosen, and none of the others', () => {
    const picks = { 'favored-enemy': 'orc+goblinoid' };
    const is = (tags: string[]) => favors(1, { type: 'humanoid', tags }, picks);
    expect([is(['orc']), is(['goblinoid']), is(['gnoll'])]).toEqual([true, true, false]);
    expect(favors(1, { type: 'undead' }, picks)).toBe(false);
  });

  it('take one of a people of anybody’s choosing for a human', () => {
    const is = (choice: string) => favors(1, { type: 'humanoid', tags: ['any race'] }, { 'favored-enemy': choice });
    expect([is('human+elf'), is('elf+dwarf')]).toEqual([true, false]);
  });

  it('are thirteen kinds, humanoids being no kind of them, and every two peoples there are', () => {
    expect(FAVORED_FOES.filter((one) => !one.includes('+'))).toHaveLength(13);
    expect(FAVORED_FOES).not.toContain('humanoid');
    expect(new Set(FAVORED_FOES).size).toBe(FAVORED_FOES.length);
    expect(favoredFrom('fiend')).toHaveLength(FAVORED_FOES.length);
  });
});

describe('Foe Slayer by the older rules', () => {
  const add = wisdomOf(ranger(20));

  it('is asked about as the damage has come up, and adds the wisdom of the ranger to it', () => {
    const kept = struck(['pass'], rolls(HIT));
    const { asked, done, battle } = struck([SLAYER], rolls(HIT));
    expect(asked.map(({ about }) => about.is)).toContain('damage');
    expect(add).toBeGreaterThan(0);
    expect(total(done) - total(kept.done)).toBe(add);
    expect(fighterIn(battle, 'me').used[SLAYER]).toBe(1);
  });

  it('adds it to an attack roll that misses by no more than that, and not to the damage as well', () => {
    const foe = { type: 'undead', ac: attackOf(ranger(20)) + 15 } as const;
    const { asked, battle } = struck([SLAYER], rolls([15 - add, 20]), foe);
    expect(asked).toHaveLength(1);
    expect(fighterIn(battle, 'foe').hp).toBeLessThan(200);
    expect(fighterIn(battle, 'me').used[SLAYER]).toBe(1);
  });

  it('is nothing against one that is no such enemy', () => {
    const { asked } = struck([], rolls(HIT), { type: 'beast' });
    expect(asked).toHaveLength(0);
  });

  it('is not asked about in the turn of somebody else', () => {
    const { asked } = askedThrough(
      () => {
        const { battle, foe } = faced(20, { type: 'undead' });
        battle.turn = foe.id;
        return battle;
      },
      (battle, draws) => {
        const me = fighterIn(battle, 'me');
        const sword = me.creature.actions?.find(({ name }) => name === 'Shortsword') as AttackAction;
        return strike(battle, me, sword, fighterIn(battle, 'foe'), draws);
      },
      rolls(HIT),
      []
    );
    expect(asked).toHaveLength(0);
  });

  it('is there once in a turn and comes back at the start of the next', () => {
    const { battle } = struck([SLAYER], rolls(HIT));
    const me = fighterIn(battle, 'me');
    battle.asking = undefined;
    beginTurn(battle, me, rolls());
    expect(me.used[SLAYER] ?? 0).toBe(0);
  });

  it('is kept by one left to itself while it has a blow left, and used with the last', () => {
    const { battle, me } = facing(knowing(ranger(20), []), '5.1', { type: 'undead', ac: 5 });
    beginTurn(battle, me, rolls());
    const beats: Beat[] = [];
    for (let at = 0; at < 12; at++) beats.push(...(takeStep(battle, me, rolls()) ?? []));
    const used = beats.findIndex((one) => one.is === 'use' && one.name === SLAYER);
    const blows = beats.slice(0, Math.max(0, used)).filter(({ is }) => is === 'attack');
    expect(blows.length).toBeGreaterThanOrEqual(2);
  });
});

/** What a ranger adds to an attack roll with its shortsword. */
function attackOf(me: Creature): number {
  const sword = me.actions?.find(({ name }) => name === 'Shortsword');
  if (sword?.kind !== 'attack') throw new Error('no sword');
  return sword.bonus;
}

describe('a ranger that attacks many at once by the older rules', () => {
  /** Three foes in a clump far off, one away from them, and a friend in their midst. */
  function many(option: string, foes: readonly (readonly [string, number, number])[], level = 11) {
    const battle = battleOf(
      [
        ['me', ranger(level, { multiattack: option }), 5, 5],
        ...foes.map(([id, col, row]): [string, Creature, number, number] => [id, dummy({ hp: 60 }), col, row]),
      ],
      { edition: '5.1' }
    );
    const me = fighterIn(battle, 'me');
    beginTurn(battle, me, rolls());
    return { battle, me };
  }
  const CLUMP = [
    ['foe1', 12, 5],
    ['foe2', 13, 5],
    ['foe3', 12, 6],
    ['pal', 13, 6],
    ['foe4', 18, 18],
  ] as const;

  const isStruck = (one: Fighter): boolean => one.hp < one.maxHp;

  it('looses at each foe within 10 feet of a point, with a roll for each', () => {
    const { battle, me } = many('volley', CLUMP);
    const beats = handDoes(
      battle,
      me,
      'Volley',
      { at: fighterIn(battle, 'foe1').at },
      rolls(HIT, [4, 8], SURE_MISS, HIT)
    );
    expect(beats.filter(({ is }) => is === 'attack')).toHaveLength(3);
    expect(battle.fighters.filter(isStruck).map(({ id }) => id)).toEqual(['foe1', 'foe3']);
    expect(me.spent.action).toBe(true);
  });

  it('strikes at each foe within 5 feet of it, and at nobody of its own', () => {
    const around = [
      ['foe1', 6, 5],
      ['foe2', 4, 4],
      ['pal', 5, 4],
      ['foe3', 8, 5],
    ] as const;
    const { battle, me } = many('whirlwind-attack', around);
    expect(offered(battle, me, 'Volley')).toHaveLength(0);
    handDoes(battle, me, 'Whirlwind Attack', {}, rolls(HIT, [3, 6], HIT, [3, 6]));
    expect(battle.fighters.filter(isStruck).map(({ id }) => id)).toEqual(['foe1', 'foe2']);
  });

  it('is there from level 11 alone, and by the older rules alone', () => {
    const { battle, me } = many('volley', CLUMP, 10);
    expect(offered(battle, me, 'Volley')).toHaveLength(0);
    expect(heroOf('ranger', 11).actions?.some(({ name }) => name === 'Volley')).toBe(false);
  });

  it('shows whom it is about to strike at and the chance of each blow', () => {
    const { battle, me } = many('volley', CLUMP);
    const [{ key }] = offered(battle, me, 'Volley');
    const foe = fighterIn(battle, 'foe1');
    expect(takenBy(battle, me, key, foe.at)?.caught.map(({ who }) => who)).toEqual(['foe1', 'foe2', 'foe3']);
    const found = foundBy(battle, me, key);
    const bow = foundBy(battle, me, offered(battle, me, 'Longbow')[0].key);
    if (!found || !bow) throw new Error('nothing there');
    expect(outlook(battle, me, found, foe)).toEqual(outlook(battle, me, bow, foe));
  });

  it('does it by itself where there are more to strike at than it has blows', () => {
    const { battle, me } = many('volley', CLUMP);
    const beats: Beat[] = [];
    for (let at = 0; at < 6 && !me.spent.action; at++) beats.push(...(takeStep(battle, me, rolls()) ?? []));
    expect(beats.some((one) => one.is === 'use' && one.name === 'Volley')).toBe(true);
  });
});
