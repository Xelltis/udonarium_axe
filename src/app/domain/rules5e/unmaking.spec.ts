import { type Battle, type Beat, freshTurn, groundFilledBy } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs, hasLine, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Aim } from '@axe/domain/rules5e/blows';
import { takeStep } from '@axe/domain/rules5e/choose';
import { doByHand, handReach, handUsesOf, prospectsOf, takenBy } from '@axe/domain/rules5e/hand';
import { goneAlong } from '@axe/domain/rules5e/lasting-areas';
import { raises } from '@axe/domain/rules5e/raising';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { bestUnmaking } from '@axe/domain/rules5e/shutting-worth';
import { unmadeAt } from '@axe/domain/rules5e/unmaking';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachFor } from '@axe/domain/rules5e/walking';
import {
  battleOf,
  casterOf,
  dealtTo,
  dummy,
  fighterIn,
  rolls,
  rulesShelf,
  seededDraw,
} from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const WALL = GROUND.solid | GROUND.opaque;
const FAILS: [number, number] = [1, 20];

const slash: AttackAction = {
  kind: 'attack',
  name: 'Slash',
  text: '',
  to: 'melee',
  reach: 5,
  bonus: 5,
  hit: { damage: [{ dice: '6', type: 'slashing' }] },
};
const KNOWN = { disintegrate: 6, forcecage: 7, 'resilient-sphere': 4, 'wall-of-force': 5, 'wall-of-stone': 5 };
const wizard = (over: Partial<Creature> = {}): Creature =>
  casterOf({ ...KNOWN, 'wall-of-ice': 6, 'arcane-sword': 7, passwall: 5 }, { hp: 200, ...over });

/** A caster and a friend of it against a caster and one that strikes from near, about ten cells off one another. */
function room(edition: RulesEdition = '5.2.1', marked: readonly (readonly [number, number])[] = []): Battle {
  const ground = openGround(COLS, COLS);
  for (const at of marked) ground.cells[at[0]] = at[1];
  return battleOf(
    [
      ['a', wizard(), 2, 10],
      ['b', dummy({ hp: 60, actions: [slash] }), 6, 10],
      ['foe', wizard(), 12, 10],
      ['foe2', dummy({ hp: 60, actions: [slash] }), 12, 14],
    ],
    { edition, ground }
  );
}

/** Has one cast a spell of its, some way of it where it has several. */
function cast(
  battle: Battle,
  who: string,
  spell: string,
  aim: Aim,
  dice: [number, number][] = [],
  way?: string
): Beat[] {
  const caster = fighterIn(battle, who);
  caster.spent = freshTurn();
  battle.turn = who;
  const use = usesOf(battle, caster, 'action').find(
    (one) => one.cast?.spell.id === spell && (way === undefined || one.cast.way === way)
  );
  if (!use) throw new Error(`no ${spell}`);
  return perform(battle, caster, use, aim, rolls(...dice));
}

const cube = (battle: Battle, at: number, who = 'a'): Beat[] => cast(battle, who, 'disintegrate', { at }, [], 'cube');
const ray = (battle: Battle, target: string, ...dice: [number, number][]): Beat[] =>
  cast(battle, 'a', 'disintegrate', { targets: [target] }, dice, 'aimed');
const sixes = (many: number, face: number): [number, number][] => Array.from({ length: many }, () => [face, 6]);

/** A wall standing down a column, by the spell that raised it, with the sections it breaks into. */
function wallDown(battle: Battle, spell: string, col: number, way?: string): number[] {
  const cells = Array.from({ length: 8 }, (_, nth) => cell(col, 6 + nth));
  const wall = { form: 'panels' as const, high: 10, key: 1, cells };
  const sections =
    spell === 'wall-of-force'
      ? {}
      : { sections: [0, 2, 4, 6].map((nth) => ({ cells: cells.slice(nth, nth + 2), hp: 180 })) };
  battle.standing.push({
    ...{ spell, from: 'foe', level: 6, dc: 15, bonus: 7, plus: 4, turns: 100, held: true },
    ...(way ? { way } : {}),
    wall: { ...wall, ...sections },
  });
  fighterIn(battle, 'foe').holding = spell;
  battle.ground = groundFilledBy(battle.ground, battle.standing.slice(-1), battle.spellOf);
  return cells;
}

describe('a creature disintegrated', () => {
  it.each(BOOKS)('dies and is dust where the ray leaves it with no hit points, whoever it is (%s)', (edition) => {
    const battle = room(edition);
    const b = fighterIn(battle, 'b');
    b.side = 'foes';
    const beats = ray(battle, 'b', ...sixes(10, 3), FAILS);
    expect(beats.map(({ is }) => is)).toEqual(expect.arrayContaining(['dead', 'dusts']));
    expect([b.dead, b.dust, b.hp]).toEqual([true, true, 0]);
  });

  it('is no worse than dead or down for harm of anything else, nor dust with hit points left', () => {
    const battle = room();
    const foe = fighterIn(battle, 'foe');
    ray(battle, 'foe', ...sixes(10, 3), FAILS);
    expect([foe.hp, foe.dust]).toEqual([130, undefined]);
    const spared = room();
    fighterIn(spared, 'foe2').hp = 1;
    expect(dealtTo(ray(spared, 'foe2', ...sixes(10, 3), [20, 20]), 'foe2')).toEqual({});
    expect(fighterIn(spared, 'foe2').dead).toBeUndefined();
  });

  it('is dust though it lay dying already', () => {
    const battle = room();
    const b = fighterIn(battle, 'b');
    b.side = 'foes';
    b.hp = 0;
    ray(battle, 'b', ...sixes(10, 1), FAILS);
    expect([b.dead, b.dust]).toEqual([true, true]);
  });

  it('is raised by what raises dust alone', () => {
    const battle = room();
    const [a, b] = ['a', 'b'].map((id) => fighterIn(battle, id));
    a.creature = casterOf({ revivify: 3 }, { hp: 200 });
    b.at = cell(3, 10);
    b.dead = true;
    b.hp = 0;
    const spell = rulesShelf('5.2.1').spellOf('revivify')!;
    expect([raises(battle, spell, b), raises(battle, spell, { ...b, dust: true })]).toEqual([true, false]);
    expect(raises(battle, { ...spell, raisesDust: true }, { ...b, dust: true })).toBe(true);
    b.dust = true;
    const { key } = handUsesOf(battle, a).find(({ name }) => name === 'revivify')!;
    expect(prospectsOf(battle, a, key, handReach(battle, a))).toEqual([]);
    cast(battle, 'a', 'revivify', { targets: ['b'] });
    expect(b.dead).toBe(true);
    b.dust = undefined;
    cast(battle, 'a', 'revivify', { targets: ['b'] });
    expect(b.dead).toBeUndefined();
  });
});

describe('a creation of force disintegrated', () => {
  it.each(BOOKS)(
    'is a wall of force, all of it, which nobody sees and which is aimed at for all that (%s)',
    (edition) => {
      const battle = room(edition);
      const cells = wallDown(battle, 'wall-of-force', 8, 'panels');
      expect(hasLine(battle.ground, fighterIn(battle, 'a'), fighterIn(battle, 'foe'))).toBe(false);
      const beats = cube(battle, cell(8, 10));
      expect(beats).toContainEqual({ is: 'unmade', who: 'a', spell: 'wall-of-force', cells });
      expect(battle.standing).toEqual([]);
      expect(fighterIn(battle, 'foe').holding).toBeUndefined();
      expect(hasLine(battle.ground, fighterIn(battle, 'a'), fighterIn(battle, 'foe'))).toBe(true);
    }
  );

  it('is a sphere, with no harm to whoever is in it', () => {
    const battle = room();
    const b = fighterIn(battle, 'b');
    cast(battle, 'foe', 'resilient-sphere', { targets: ['b'] }, [FAILS]);
    expect(battle.standing).toHaveLength(1);
    cube(battle, b.at);
    expect([battle.standing, b.hp]).toEqual([[], 60]);
    expect(battle.ground.shells ?? []).toEqual([]);
  });

  it('is a box of ten feet, all of it, and of a larger cage as much as a cube of ten feet takes in', () => {
    const box = room();
    cast(box, 'foe', 'forcecage', { at: cell(6, 10) }, [], 'box-10');
    cube(box, cell(6, 10));
    expect(box.standing).toEqual([]);
    const battle = room();
    const b = fighterIn(battle, 'b');
    cast(battle, 'foe', 'forcecage', { at: cell(6, 10) }, [], 'cage-20');
    expect(battle.standing[0].shell).toEqual({ at: cell(5, 9), span: 4 });
    const within = reachFor(battle, b, 1000);
    expect(within.stops(cell(4, 10))).toBe(false);
    const beats = cube(battle, cell(5, 10));
    expect(beats).toContainEqual({
      ...{ is: 'unmade', who: 'a', spell: 'forcecage', part: true },
      cells: [cell(5, 9), cell(6, 9), cell(5, 10)],
    });
    expect(battle.standing[0].shell?.gaps).toEqual([cell(5, 9), cell(6, 9), cell(5, 10)]);
    const reach = reachFor(battle, b, 1000);
    expect([cell(4, 10), cell(12, 3)].map((at) => reach.stops(at))).toEqual([true, true]);
    const around = reachFor(battle, b, 10);
    expect(around.stops(cell(9, 10))).toBe(false);
    expect(unmadeAt(battle, fighterIn(battle, 'a'), battle.spellOf('disintegrate')!, cell(5, 10))).toBeUndefined();
    expect(unmadeAt(battle, fighterIn(battle, 'a'), battle.spellOf('disintegrate')!, cell(6, 10))).toBeUndefined();
  });

  it('is a sword of force where it hovers, which the later rules have none of force', () => {
    const battle = room('5.1');
    cast(battle, 'foe', 'arcane-sword', { targets: ['b'] });
    expect(battle.standing[0].at).toBe(cell(6, 10));
    cube(battle, cell(6, 10));
    expect(battle.standing).toEqual([]);
    const later = room();
    cast(later, 'foe', 'arcane-sword', { targets: ['b'] });
    cube(later, cell(6, 10));
    expect(later.standing).toHaveLength(1);
  });
});

describe('what stands on the ground disintegrated', () => {
  const spellOf = rulesShelf('5.2.1').spellOf;
  const down = Array.from({ length: COLS * 3 }, (_, nth): [number, number] => [
    cell(8 + (nth % 3), Math.floor(nth / 3)),
    WALL,
  ]);

  it('is as much of a wall as a cube of ten feet takes in, for good', () => {
    const battle = room('5.2.1', down);
    const a = fighterIn(battle, 'a');
    expect(takenBy(battle, a, handUsesOf(battle, a).find(({ way }) => way === 'cube')!.key, cell(8, 10))).toEqual({
      cells: [cell(8, 10), cell(9, 10), cell(8, 11), cell(9, 11)],
      caught: [],
    });
    cube(battle, cell(8, 10));
    expect(groundIs(battle.ground, cell(9, 11), WALL)).toBe(false);
    expect(groundIs(battle.ground, cell(10, 10), WALL)).toBe(true);
    expect(battle.standing[0].turns).toBeGreaterThan(1e6);
    fighterIn(battle, 'a').used = {};
    cube(battle, cell(10, 10));
    expect(hasLine(battle.ground, a, fighterIn(battle, 'foe'))).toBe(true);
    expect(goneAlong(battle.standing)).toEqual([]);
  });

  it('is a door, which stands open', () => {
    const battle = room('5.2.1', [[cell(5, 5), GROUND.door | GROUND.opaque]]);
    expect(cube(battle, cell(5, 5))).toContainEqual({ is: 'open', who: 'a', cell: cell(5, 5) });
    expect(battle.ground.cells[cell(5, 5)]).toBe(0);
  });

  it('is within range, and before the eyes of whoever does it', () => {
    const battle = room('5.2.1', down);
    const a = fighterIn(battle, 'a');
    const spell = spellOf('disintegrate')!;
    expect(unmadeAt(battle, a, spell, cell(9, 10))).toBeUndefined();
    expect(unmadeAt(battle, a, { ...spell, range: 30 }, cell(8, 10))).toBeDefined();
    expect(unmadeAt(battle, a, { ...spell, range: 25 }, cell(8, 10))).toBeUndefined();
    expect(unmadeAt(battle, a, spell, cell(7, 10))).toBeUndefined();
    a.effects.push({ name: 'x', from: 'foe', condition: 'blinded' });
    expect(unmadeAt(battle, a, spell, cell(8, 10))).toBeUndefined();
  });

  it('is a wall of stone, and no wall of ice nor what a spell has stand there', () => {
    const battle = room();
    wallDown(battle, 'wall-of-stone', 8, 'thick');
    const spell = spellOf('disintegrate')!;
    const a = fighterIn(battle, 'a');
    expect(unmadeAt(battle, a, spell, cell(8, 10))).toMatchObject({ is: 'ground', opens: { walls: [1] } });
    cube(battle, cell(8, 10));
    expect(groundIs(battle.ground, cell(8, 10), GROUND.solid)).toBe(false);
    expect(groundIs(battle.ground, cell(8, 8), GROUND.solid)).toBe(true);
    const icy = room();
    wallDown(icy, 'wall-of-ice', 8, 'panels');
    expect(groundIs(icy.ground, cell(8, 10), GROUND.solid)).toBe(true);
    expect(unmadeAt(icy, fighterIn(icy, 'a'), spell, cell(8, 10))).toBeUndefined();
    const filled = room();
    filled.standing.push({
      ...{ spell: 'guardian-of-faith', from: 'foe', level: 4, dc: 15, bonus: 7, plus: 4, turns: 100 },
      fills: { at: cell(8, 10), span: 2 },
    });
    filled.ground.cells[cell(8, 10)] = GROUND.solid;
    expect(unmadeAt(filled, fighterIn(filled, 'a'), spell, cell(8, 10))).toBeUndefined();
  });
});

describe('a thing disintegrated', () => {
  it('is broken outright, whatever hit points it has, where it has no magic to it', () => {
    const battle = room();
    wallDown(battle, 'wall-of-stone', 8, 'thick');
    const a = fighterIn(battle, 'a');
    const id = 'wall:wall-of-stone:1:2';
    const { key } = handUsesOf(battle, a).find(({ way }) => way === 'aimed')!;
    expect(prospectsOf(battle, a, key, handReach(battle, a)).find(({ who }) => who === id)).toMatchObject({
      chance: 1,
      amount: 180,
    });
    battle.turn = 'a';
    a.spent = freshTurn();
    expect(doByHand(battle, a, { key, targets: [id] }, rolls())).toContainEqual({ is: 'unmade', who: 'a', thing: id });
    expect(battle.standing[0].wall?.sections?.map(({ hp }) => hp)).toEqual([180, 180, 0, 180]);
    expect(groundIs(battle.ground, cell(8, 10), GROUND.solid)).toBe(false);
  });

  it('is nothing with magic to it, nor a part of a creature, though both may be struck', () => {
    const battle = room();
    wallDown(battle, 'wall-of-ice', 8);
    const a = fighterIn(battle, 'a');
    const foe = fighterIn(battle, 'foe');
    foe.creature = { ...foe.creature, things: [{ name: 'Tendril', ac: 20, hp: 10, back: 'turn', part: true }] };
    const foe2 = fighterIn(battle, 'foe2');
    foe2.creature = { ...foe2.creature, things: [{ name: 'Magic Rope', ac: 20, hp: 90, back: 'rest', magic: true }] };
    const { key } = handUsesOf(battle, a).find(({ way }) => way === 'aimed')!;
    const aimable = (): string[] => prospectsOf(battle, a, key, handReach(battle, a)).map(({ who }) => who);
    expect(aimable().filter((id) => id.includes(':'))).toEqual([]);
    battle.turn = 'a';
    a.spent = freshTurn();
    expect(doByHand(battle, a, { key, targets: ['had:foe2|Magic Rope'] }, rolls())).toBeNull();
    foe2.creature = { ...foe2.creature, things: [{ name: 'Rope', ac: 20, hp: 90, back: 'rest' }] };
    expect(aimable().filter((id) => id.includes(':'))).toEqual(['had:foe2|Rope']);
  });
});

describe('one that acts for itself and what may be disintegrated', () => {
  const worth = (battle: Battle, who = 'a', whole = 10) =>
    bestUnmaking(battle, fighterIn(battle, who), battle.spellOf('disintegrate')!, () => whole);

  it('has a friend out of the force a foe shut it in with, and none of its own side’s', () => {
    const battle = room();
    cast(battle, 'foe', 'forcecage', { at: cell(6, 10) }, [], 'box-5');
    expect(worth(battle)).toEqual({ worth: 9, at: cell(6, 10) });
    expect(worth(battle, 'foe2')).toBeUndefined();
    const a = fighterIn(battle, 'a');
    a.creature = casterOf({ disintegrate: 6 }, { hp: 200, speed: { walk: 0 } });
    battle.turn = 'a';
    a.spent = freshTurn();
    fighterIn(battle, 'foe').dead = true;
    fighterIn(battle, 'foe2').at = cell(19, 19);
    takeStep(battle, a, seededDraw(1));
    expect(battle.standing).toEqual([]);
  });

  it('has a wall of force gone that keeps its side from every foe, and one it may go round left', () => {
    const battle = room();
    wallDown(battle, 'wall-of-force', 8, 'panels');
    fighterIn(battle, 'foe2').at = cell(12, 10);
    expect(worth(battle)?.worth).toBe(6);
    fighterIn(battle, 'foe2').at = cell(4, 10);
    expect(worth(battle)).toBeUndefined();
  });

  it('has a sword of force that strikes at it gone', () => {
    const battle = room('5.1');
    cast(battle, 'foe', 'arcane-sword', { targets: ['b'] });
    expect(worth(battle)).toMatchObject({ at: cell(6, 10) });
  });
});
