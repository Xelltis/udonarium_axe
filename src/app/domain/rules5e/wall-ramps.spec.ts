import { letFall } from '@axe/domain/rules5e/aloft';
import { type Battle, freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs, openGround } from '@axe/domain/rules5e/battle-ground';
import { clingsOn } from '@axe/domain/rules5e/climbing';
import { cellsDown, goDown } from '@axe/domain/rules5e/descending';
import { doByHand, HAND_CLIMB, handUsesOf } from '@axe/domain/rules5e/hand';
import type { Creature, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { groundAfter, type Snare } from '@axe/domain/rules5e/snares';
import { spellSeen } from '@axe/domain/rules5e/standing-looks';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { drawWall, wallChoicesOf, wallStartsOf } from '@axe/domain/rules5e/wall-hand';
import { rampAlong, rampUnder } from '@axe/domain/rules5e/wall-ramps';
import { layWall, type WallLaid } from '@axe/domain/rules5e/walls';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
/** Down from the brink on the west of the pit over all three cells of it that way. */
const DOWN: WallLaid = { points: [at(5, 8), at(8, 8)], slopes: true };

/** A caster by a pit three cells by three, so deep, with somebody down in the far corner of it. */
function byPit(deep: number, { edition = '5.2.1' as RulesEdition, down = {} as Partial<Creature> } = {}) {
  const battle = battleOf(
    [
      ['a', casterOf({ 'wall-of-stone': 5, 'wall-of-force': 5 }, { hp: 200 }), 3, 8],
      ['b', dummy({ hp: 200, ...down }), 8, 10],
    ],
    { edition, ground: openGround(COLS, COLS) }
  );
  const cells = [8, 9, 10].flatMap((row) => [6, 7, 8].map((col) => at(col, row)));
  const pit: Snare = { id: 'p', kind: 'pit', cells, tier: 0, deep, sprung: 1, known: true };
  battle.snares = [pit];
  battle.ground = groundAfter(battle.ground, [pit]);
  battle.turn = 'a';
  const b = fighterIn(battle, 'b');
  b.up = -deep;
  return { battle, a: fighterIn(battle, 'a'), b, cells };
}

function stoneOf(battle: Battle, way = 'thick'): Spell {
  const spell = battle.spellOf('wall-of-stone')!;
  return { ...spell, wall: spell.ways!.find(({ id }) => id === way)!.wall };
}

function cast(battle: Battle, wall: WallLaid = DOWN): void {
  const a = fighterIn(battle, 'a');
  const use = handUsesOf(battle, a).find((one) => one.name === 'wall-of-stone' && one.way === 'thick')!;
  doByHand(battle, a, { key: use.key, wall }, rolls());
}

describe('a ramp of stone down into a pit', () => {
  it('goes from the brink down over cells of one open pit alone, twice as hard to go up where it is steep', () => {
    const { battle } = byPit(15);
    const run = (...cols: number[]) =>
      rampAlong(
        battle,
        cols.map((col) => at(col, 9))
      );
    expect(run(5, 6, 7, 8)).toEqual({ feet: Math.hypot(15, 15), each: 1 });
    expect(run(5, 6, 7)?.each).toBe(2);
    expect([run(5, 6, 7, 8, 9), run(6, 7, 8), run(5), run(12, 13)]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    battle.ground.cells[at(5, 9)] = GROUND.solid;
    expect(run(5, 6, 7, 8)).toBeUndefined();
  });

  it('is of no other pit than the one it goes down into', () => {
    const { battle, b } = byPit(15);
    const other: Snare = { id: 'q', kind: 'pit', cells: [at(9, 9), at(10, 9)], tier: 0, deep: 15, sprung: 1 };
    battle.snares!.push(other);
    battle.ground = groundAfter(battle.ground, [other]);
    expect(
      rampAlong(
        battle,
        [5, 6, 7, 8, 9].map((col) => at(col, 9))
      )
    ).toBeUndefined();
    cast(battle);
    expect([at(8, 10), at(10, 9)].map((cell) => rampUnder(battle, { ...b, at: cell }))).toEqual([1, undefined]);
  });

  it('is offered with stone alone, and where there is a pit', () => {
    const { battle, a } = byPit(15);
    const stone = stoneOf(battle);
    const spell = battle.spellOf('wall-of-force')!;
    const force = { ...spell, wall: spell.ways!.find(({ id }) => id === 'panels')!.wall };
    expect(wallChoicesOf(stone, battle.ground)).toMatchObject({ lies: true, slopes: true });
    expect(wallChoicesOf(stone, openGround(COLS, COLS))?.slopes).toBe(false);
    expect(wallChoicesOf(force, battle.ground)?.slopes).toBe(false);
    expect([stone, force].map((one) => layWall(battle, a, one, DOWN).slopes?.each)).toEqual([1, undefined]);
  });

  it('is begun on the brink, and drawn over as many whole panels as it is long', () => {
    const { battle, a } = byPit(15);
    const stone = stoneOf(battle);
    const starts = wallStartsOf(battle, a, stone, { slopes: true });
    expect(starts).toEqual(expect.arrayContaining([at(5, 8), at(5, 7), at(9, 11)]));
    expect([at(4, 8), at(6, 8)].filter((cell) => starts.includes(cell))).toEqual([]);
    const drawn = drawWall(battle, a, stone, { points: [at(5, 8)], slopes: true }, at(8, 8));
    expect(drawn).toMatchObject({ left: 7, isReady: true, pushed: [], caught: [], laid: DOWN });
    expect([...drawn.cells].sort((x, y) => x - y)).toEqual(
      [8, 9].flatMap((row) => [6, 7, 8].map((col) => at(col, row)))
    );
    expect(drawWall(battle, a, stone, { points: [at(5, 8)], slopes: true }, at(10, 8))).toMatchObject({
      stop: 'ground',
      isReady: true,
      laid: DOWN,
    });
    expect(drawWall(battle, a, stone, { points: [at(5, 8)], slopes: true }).isReady).toBe(false);
  });

  it('is no longer than there is stone for, from where its caster sees, and off stone that is there', () => {
    const { battle, a } = byPit(60);
    expect(drawWall(battle, a, stoneOf(battle), DOWN)).toMatchObject({ left: 3, isReady: true });
    expect(drawWall(battle, a, stoneOf(battle, 'thin'), DOWN).left).toBe(6);
    const deep = byPit(120);
    expect(drawWall(deep.battle, deep.a, stoneOf(deep.battle), DOWN)).toMatchObject({ stop: 'long', isReady: false });
    const wild = byPit(15);
    wild.battle.ground = { ...wild.battle.ground, outdoors: true };
    expect(drawWall(wild.battle, wild.a, stoneOf(wild.battle), DOWN).stop).toBe('loose');
  });

  it('leaves the pit open, and has whoever is down in it walk out, up walls too smooth for it', () => {
    const { battle, b, cells } = byPit(15);
    const out = (): number => reachFor(battle, b, 200, 0).feet[at(9, 10)];
    expect(out()).toBe(Infinity);
    cast(battle);
    expect(battle.standing[0].wall).toMatchObject({ flat: true, slopes: { each: 1, from: at(5, 8) }, high: 0 });
    expect(cells.every((cell) => groundIs(battle.ground, cell, GROUND.gap))).toBe(true);
    expect(groundIs(battle.ground, at(6, 8), GROUND.lidded | GROUND.solid)).toBe(false);
    expect(rampUnder(battle, b)).toBe(1);
    expect(out()).toBe(20);
    battle.turn = 'b';
    b.spent = freshTurn();
    const beats = walk(battle, b, [at(8, 10), at(9, 10)], 30, rolls());
    expect(beats).toContainEqual({ is: 'climb', who: 'b', feet: 15, left: 0 });
    expect([b.at, b.up, b.spent.feet]).toEqual([at(9, 10), undefined, 20]);
  });

  it('is walked down from its top alone, up walls too smooth for whoever goes down, lying down too', () => {
    const { battle, b } = byPit(15);
    b.spent = freshTurn();
    Object.assign(b, { at: at(5, 9), up: undefined });
    expect(cellsDown({ ...battle, turn: 'b' }, b, 'climbs')).toEqual([]);
    cast(battle);
    battle.turn = 'b';
    expect(cellsDown(battle, b, 'climbs')).toEqual([8, 9].map((row) => at(6, row)));
    expect(cellsDown(battle, b, 'jumps').length).toBeGreaterThan(2);
    b.at = at(9, 9);
    expect(cellsDown(battle, b, 'climbs')).toEqual([]);
    b.at = at(5, 9);
    expect(goDown(battle, b, 'climbs', at(6, 9), rolls())).toContainEqual(
      expect.objectContaining({ is: 'climb', feet: 15, left: 0, down: true })
    );
    expect([b.at, b.up, b.spent.feet]).toEqual([at(6, 9), -15, 20]);
    Object.assign(b, { at: at(5, 9), up: undefined, spent: freshTurn() });
    b.effects.push({ name: 'x', from: 'a', condition: 'prone' });
    goDown(battle, b, 'climbs', at(6, 9), rolls());
    expect([b.up, b.climbing, b.spent.feet]).toEqual([-10, true, 30]);
  });

  it('is twice as hard where it is steep, and crawled up for a foot more', () => {
    const { battle, b } = byPit(20);
    cast(battle);
    const out = (): number => reachFor(battle, b, 200, 0).feet[at(9, 10)];
    expect(battle.standing[0].wall?.slopes?.each).toBe(2);
    expect(out()).toBe(45);
    b.effects.push({ name: 'x', from: 'a', condition: 'prone' });
    expect(out()).toBeGreaterThanOrEqual(65);
    expect(out()).toBeLessThan(Infinity);
  });

  it('bears whoever stops part way up it, whatever becomes of them, till it is gone', () => {
    const { battle, b } = byPit(60);
    cast(battle);
    battle.turn = 'b';
    b.spent = freshTurn();
    expect(doByHand(battle, b, { key: HAND_CLIMB }, rolls())).not.toBeNull();
    expect(b).toMatchObject({ up: -45, climbing: true });
    b.effects.push({ name: 'x', from: 'a', condition: 'unconscious' });
    expect([letFall(battle, rolls()), b.up]).toEqual([[], -45]);
    b.effects = [];
    battle.standing[0].wall!.sections![0].hp = 0;
    expect(rampUnder(battle, b)).toBeUndefined();
    expect(letFall(battle, rolls()).some(({ is }) => is === 'fall')).toBe(true);
    expect(b.up).toBe(-60);
  });

  it('leaves whoever has all but come up it holding on to the brink as it goes, and nobody lower down', () => {
    const left = [5, 10].map((down) => {
      const { battle, b } = byPit(15);
      cast(battle);
      Object.assign(b, { up: -down, climbing: true });
      battle.standing[0].wall!.sections![0].hp = 0;
      return clingsOn(battle, b);
    });
    expect(left).toEqual([true, false]);
  });

  it('is seen as steps going down from the brink', () => {
    const { battle } = byPit(15);
    cast(battle);
    const [wall] = spellSeen(battle, battle.standing[0])!.walls;
    expect(wall).toMatchObject({ stuff: 'stone', as: 'steps', from: at(5, 8), feet: 2.4 });
    expect(wall.run[0]).toBe(at(6, 8));
  });
});
