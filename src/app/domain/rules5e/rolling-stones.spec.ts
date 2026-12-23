import { type Battle, type Beat, freshTurn, winnerOf } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { cellsAhead, cellsOfStone, cellsUnderStones, rollStonesBetween } from '@axe/domain/rules5e/rolling-stones';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { disarm } from '@axe/domain/rules5e/snare-stops';
import type { Snare } from '@axe/domain/rules5e/snares';
import { dodgeStones } from '@axe/domain/rules5e/stone-dodging';
import { passTurns } from '@axe/domain/rules5e/turn-bounds';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const COLS = 20;
const cellAt = (col: number, row: number): number => row * COLS + col;
const stoneAt = (from: number, plate: number, over: Partial<Snare> = {}): Snare => ({
  id: 't',
  kind: 'stone',
  cells: [plate],
  from,
  tier: 0,
  known: true,
  ...over,
});
const told = <K extends Beat['is']>(beats: Beat[], is: K): Extract<Beat, { is: K }>[] =>
  beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);

/** Somebody a step short of the plate of a stone that hangs four cells behind it, in a passage two cells across. */
function inPassage(over: Partial<Creature> = {}): Battle {
  const battle = battleOf([['a', dummy({ hp: 200, ...over }), 9, 5]]);
  for (let col = 0; col < COLS; col++)
    for (const row of [4, 7]) battle.ground.cells[cellAt(col, row)] |= GROUND.solid | GROUND.opaque;
  battle.snares = [stoneAt(cellAt(4, 5), cellAt(8, 5))];
  delete battle.snares[0].known;
  return battle;
}

/** The same with the stone let go, by a roll of 10 for its turn. */
function letGo(over: Partial<Creature> = {}): { battle: Battle; beats: Beat[]; stone: Snare } {
  const battle = inPassage(over);
  const beats = walk(battle, fighterIn(battle, 'a'), [cellAt(9, 5), cellAt(8, 5)], 30, rolls([10, 20]));
  return { battle, beats, stone: battle.snares![0] };
}

describe('the stone of a trap that rolls', () => {
  it('drops out of its trapdoor where the plate is trodden on, with a place of its own in the order', () => {
    const { battle, beats, stone } = letGo();
    expect(stone.rolling).toEqual({ at: cellAt(4, 5), step: [1, 0], feet: 60, initiative: 18 });
    expect(told(beats, 'rolls')).toMatchObject([{ who: 't', way: [cellAt(4, 5)], span: 2, initiative: 18 }]);
    expect(cellsOfStone(battle.ground, stone)).toEqual([cellAt(4, 5), cellAt(5, 5), cellAt(4, 6), cellAt(5, 6)]);
    expect(told(beats, 'save')).toEqual([]);
  });

  it('rolls sixty feet on its turn over whoever is in the way, who is crushed and knocked down or gets clear', () => {
    const crushed = letGo();
    const beats = rollStonesBetween(crushed.battle, ['a'], 'a', 'a', () => 0.2);
    expect(told(beats, 'save')).toMatchObject([{ who: 'a', ability: 'dex', dc: 15, made: false }]);
    expect(told(beats, 'hurt')).toHaveLength(1);
    expect(hasCondition(fighterIn(crushed.battle, 'a'), 'prone')).toBe(true);
    expect(crushed.stone.rolling).toMatchObject({ at: cellAt(16, 5), feet: 60 });
    const clear = letGo();
    expect(
      told(
        rollStonesBetween(clear.battle, ['a'], 'a', 'a', () => 0.8),
        'hurt'
      )
    ).toEqual([]);
  });

  it.each([
    ['a wall', GROUND.solid],
    ['a shut door', GROUND.door],
    ['a pit', GROUND.gap],
  ])('comes to rest at %s, and lies there', (_, kind) => {
    const { battle, stone } = letGo();
    battle.ground.cells[cellAt(12, 5)] |= kind;
    const beats = rollStonesBetween(battle, ['a'], 'a', 'a', rolls([15, 20]));
    expect(told(beats, 'rolls').at(-1)).toMatchObject({ stops: true });
    expect(stone.rolling).toMatchObject({ at: cellAt(10, 5), feet: 0 });
    expect(rollStonesBetween(battle, ['a'], 'a', 'a', rolls())).toEqual([]);
    expect([cellsAhead(battle).size, cellsUnderStones(battle)]).toEqual([0, []]);
  });

  it('has its turn after whoever rolled as much, and once in a round', () => {
    const { battle } = letGo();
    const others = battleOf([
      ['a', dummy({ hp: 200 }), 1, 1],
      ['b', dummy(), 2, 1],
      ['c', dummy(), 3, 1],
    ]);
    battle.fighters = others.fighters;
    const [a, b, c] = battle.fighters;
    [a.initiative, b.initiative, c.initiative] = [20, 18, 5];
    const due = (after: string, next: string): boolean => {
      const [snare] = battle.snares!;
      const was = snare.rolling;
      const did = rollStonesBetween(battle, ['a', 'b', 'c'], after, next, rolls()).length > 0;
      snare.rolling = was;
      return did;
    };
    expect([due('a', 'b'), due('b', 'c'), due('c', 'a')]).toEqual([false, true, false]);
    battle.snares![0].rolling = { ...battle.snares![0].rolling!, initiative: 2 };
    expect([due('a', 'b'), due('b', 'c'), due('c', 'a')]).toEqual([false, false, true]);
  });

  it('rolls between the turns of a fight as they pass, and keeps that from being won', () => {
    const { battle, stone } = letGo();
    battle.fighters[0].initiative = 3;
    expect(winnerOf(battle)).toBeNull();
    battle.turn = 'a';
    battle.order = ['a'];
    passTurns(battle, 'a', 'a', () => 0.8);
    expect(stone.rolling!.at).toBe(cellAt(16, 5));
    stone.rolling = { ...stone.rolling!, feet: 0 };
    expect(winnerOf(battle)).toBe('party');
  });

  it('is gone through slowly, and strikes whoever comes into it', () => {
    const { battle } = letGo({ speed: { walk: 60 } });
    const who = fighterIn(battle, 'a');
    who.at = cellAt(6, 5);
    expect(reachFor(battle, who, 60, 0).feet[cellAt(5, 5)]).toBe(10);
    const beats = walk(battle, who, [cellAt(6, 5), cellAt(5, 5)], 60, rolls([15, 20]));
    expect(told(beats, 'save')).toMatchObject([{ dc: 15 }]);
  });

  it('passes under whoever is higher than it stands', () => {
    const { battle } = letGo();
    const who = fighterIn(battle, 'a');
    who.creature = { ...who.creature, speed: { walk: 30, fly: 30 } };
    who.up = 10;
    expect(rollStonesBetween(battle, ['a'], 'a', 'a', rolls()).map(({ is }) => is)).toEqual(['rolls']);
  });

  it('is slowed by a quarter of its way at a time by whoever is strong enough beside it, till it lies still', () => {
    const { battle, stone } = letGo();
    const who = fighterIn(battle, 'a');
    who.at = cellAt(6, 5);
    expect(disarm(battle, stone, who, rolls([19, 20]), 'hold-back')).toMatchObject([{ dc: 20, made: false }]);
    expect(stone.rolling!.feet).toBe(60);
    const feet = [1, 2, 3, 4].map(() => {
      disarm(battle, stone, who, rolls([20, 20]), 'hold-back');
      return stone.rolling!.feet;
    });
    expect(feet).toEqual([45, 30, 15, 0]);
    expect(disarm(battle, stone, who, rolls([20, 20]), 'hold-back')).toEqual([]);
  });
});

describe('one that plays for itself with a stone about', () => {
  it('gets out of the way of it, running where it has to', () => {
    const battle = battleOf([['a', dummy(), 8, 5]]);
    battle.snares = [
      stoneAt(cellAt(2, 5), cellAt(8, 5), { rolling: { at: cellAt(2, 5), step: [1, 0], feet: 60, initiative: 5 } }),
    ];
    const who = fighterIn(battle, 'a');
    const beats = dodgeStones(battle, who, rolls());
    expect(told(beats!, 'walk')).toHaveLength(1);
    expect(cellsAhead(battle).has(who.at)).toBe(false);
    expect(dodgeStones(battle, who, rolls())).toBeNull();
  });

  it('runs first where it does not get clear by walking', () => {
    const { battle } = letGo();
    const who = fighterIn(battle, 'a');
    who.at = cellAt(11, 5);
    who.spent = freshTurn();

    expect(told(dodgeStones(battle, who, rolls())!, 'walk')).toEqual([]);
    expect(who.spent.action).toBe(true);
    expect(told(dodgeStones(battle, who, rolls())!, 'walk')).toHaveLength(1);
    expect(who.at % COLS).toBe(18);
  });

  it('minds none that lies still, and none while it is in the air', () => {
    const battle = battleOf([['a', dummy({ speed: { walk: 30, fly: 30 } }), 8, 5]]);
    const rolling = { at: cellAt(2, 5), step: [1, 0] as const, feet: 60, initiative: 5 };
    battle.snares = [stoneAt(cellAt(2, 5), cellAt(8, 5), { rolling })];
    fighterIn(battle, 'a').up = 20;
    expect(dodgeStones(battle, fighterIn(battle, 'a'), rolls())).toBeNull();
    fighterIn(battle, 'a').up = undefined;
    battle.snares[0].rolling = { ...rolling, feet: 0 };
    expect(dodgeStones(battle, fighterIn(battle, 'a'), rolls())).toBeNull();
  });
});
