import {
  type Battle,
  type Beat,
  dropStanding,
  freshTurn,
  type StandingSpell,
  wallStandsOn,
} from '@axe/domain/rules5e/battle';
import { GROUND, groundIs, openGround } from '@axe/domain/rules5e/battle-ground';
import { dispelAt, leftIdOf } from '@axe/domain/rules5e/dispel';
import { doByHand, takenBy } from '@axe/domain/rules5e/hand';
import { passageAimedAt } from '@axe/domain/rules5e/passages';
import type { Creature, RulesEdition, Spell, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { layWall } from '@axe/domain/rules5e/walls';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number) => row * COLS + col;
const WALL = GROUND.solid | GROUND.opaque;
const PASSWALL = 'action/spell/passwall/5/wall';

/** One who knows a way through walls, and what else is cast here. */
function wizard(): Creature {
  const spells: SpellsAction['spells'] = [
    { spell: 'passwall', slot: 5 },
    { spell: 'wall-of-stone', slot: 5 },
    { spell: 'prismatic-wall', slot: 9 },
    { spell: 'dispel-magic', slot: 3 },
    { spell: 'cloudkill', slot: 5 },
    { spell: 'wall-of-ice', slot: 6 },
  ];
  return dummy({
    hp: 200,
    scores: [10, 10, 10, 18, 10, 10],
    actions: [
      { kind: 'spells', name: 'Spellcasting', text: '', dc: 15, bonus: 7, spells, slots: { 3: 3, 5: 4, 6: 1, 9: 1 } },
    ],
  });
}

/**
 * A fight of a caster at a place, and those given, on open ground with a wall of the ground down the eighth column
 * and whatever else is marked.
 */
function fight(
  edition: RulesEdition,
  at: readonly [number, number],
  others: readonly (readonly [string, Creature, number, number])[] = [],
  marked: readonly (readonly [number, number, number])[] = []
): Battle {
  const ground = openGround(COLS, COLS);
  for (let row = 0; row < COLS; row++) ground.cells[cell(8, row)] = WALL;
  for (const [col, row, bits] of marked) ground.cells[cell(col, row)] = bits;
  return battleOf([['a', wizard(), at[0], at[1]], ...others], { edition, ground });
}

/** Has the caster cast a spell at a cell, or as it is laid, afresh this turn, and answers what came of it. */
function cast(battle: Battle, spell: string, aim: Parameters<typeof perform>[3], way?: string): Beat[] {
  const caster = fighterIn(battle, 'a');
  caster.spent = freshTurn();
  const use = usesOf(battle, caster, 'action').find(
    (one) => one.cast?.spell.id === spell && (way === undefined || one.cast.way === way)
  );
  if (!use) throw new Error(`no ${spell}`);
  return perform(battle, caster, use, aim, rolls([15, 20]));
}

const passage = (battle: Battle): StandingSpell | undefined => battle.standing.find((one) => one.passage);

/** The cells a caster would open a way through, aimed at a cell; nothing where it may not. */
function opens(battle: Battle, at: number): number[] | undefined {
  const aimed = passageAimedAt(battle, fighterIn(battle, 'a'), battle.spellOf('passwall')!, at);
  return aimed && 'passage' in aimed ? aimed.passage.cells : undefined;
}

describe('opening a way through a wall', () => {
  it('opens a way through a wall of the ground a cell wide, which shuts again as its hour runs out', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fight(edition, [5, 10]);
      cast(battle, 'passwall', { at: cell(8, 10) });
      const left = passage(battle)!;
      expect(left.passage).toEqual({ mouth: cell(7, 10), cells: [cell(8, 10)], was: [WALL], walls: [] });
      expect(left.turns).toBe(600);
      expect(left.held).toBeUndefined();
      expect(groundIs(battle.ground, cell(8, 10), WALL)).toBe(false);
      expect([cell(8, 9), cell(8, 11)].map((one) => groundIs(battle.ground, one, WALL))).toEqual([true, true]);
      const caster = fighterIn(battle, 'a');
      expect(
        walk(battle, caster, [cell(5, 10), cell(6, 10), cell(7, 10), cell(8, 10), cell(9, 10)], 30, rolls())
      ).not.toEqual([]);
      expect(caster.at).toBe(cell(9, 10));
      left.turns = 1;
      endTurn(battle, caster, rolls());
      expect(passage(battle)).toBeUndefined();
      expect(battle.ground.cells[cell(8, 10)]).toBe(WALL);
    }
  });

  it('goes as deep as the cell it is aimed at, up to twenty feet, from the surface nearest the caster', () => {
    const marked = [9, 10, 11, 12].map((col) => [col, 10, WALL] as const);
    const battle = fight('5.2.1', [5, 10], [], marked);
    expect(opens(battle, cell(9, 10))).toEqual([cell(8, 10), cell(9, 10)]);
    expect(opens(battle, cell(11, 10))).toEqual([cell(8, 10), cell(9, 10), cell(10, 10), cell(11, 10)]);
    expect(opens(battle, cell(12, 10))).toBeUndefined();
    expect(opens(battle, cell(13, 10))).toBeUndefined();
  });

  it('is cast only at a surface within thirty feet whose face the caster sees', () => {
    expect(opens(fight('5.2.1', [2, 10]), cell(8, 10))).toEqual([cell(8, 10)]);
    expect(opens(fight('5.2.1', [1, 10]), cell(8, 10))).toBeUndefined();
    const hidden = [9, 10, 11].map((row) => [6, row, WALL] as const);
    expect(opens(fight('5.2.1', [5, 10], [], hidden), cell(8, 10))).toBeUndefined();
    const blind = fight('5.2.1', [5, 10]);
    fighterIn(blind, 'a').effects.push({ name: 'test', from: 'test', condition: 'blinded' });
    expect(opens(blind, cell(8, 10))).toBeUndefined();
  });

  it('goes through wood, plaster and stone and nothing else: a door shut, but not bars or what is low', () => {
    const door = GROUND.door | GROUND.opaque;
    const bars = GROUND.solid | GROUND.barred;
    const marked = [
      [8, 4, door],
      [8, 6, bars],
      [8, 8, GROUND.solid],
      [7, 2, bars],
    ] as const;
    const battle = fight('5.2.1', [5, 6], [], marked);
    expect([cell(8, 6), cell(8, 8), cell(7, 6), cell(8, 2)].map((one) => opens(battle, one))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    cast(battle, 'passwall', { at: cell(8, 4) });
    expect(passage(battle)?.passage?.was).toEqual([door]);
    expect(battle.ground.cells[cell(8, 4)]).toBe(0);
    passage(battle)!.turns = 1;
    endTurn(battle, fighterIn(battle, 'a'), rolls());
    expect(battle.ground.cells[cell(8, 4)]).toBe(door);
  });

  it('goes in from the side the caster is the further off along, or the other where that will not do', () => {
    const ground = openGround(COLS, COLS);
    for (let col = 0; col < COLS; col++) ground.cells[cell(col, 10)] = WALL;
    const battle = battleOf([['a', wizard(), 6, 6]], { edition: '5.2.1', ground });
    expect(opens(battle, cell(10, 10))).toEqual([cell(10, 10)]);
    const aimed = passageAimedAt(battle, fighterIn(battle, 'a'), battle.spellOf('passwall')!, cell(10, 10));
    expect(aimed && 'passage' in aimed && aimed.passage.mouth).toBe(cell(10, 9));
    const pillar = openGround(COLS, COLS);
    pillar.cells[cell(8, 10)] = WALL;
    const either = battleOf([['a', wizard(), 6, 4]], { edition: '5.2.1', ground: pillar });
    const down = passageAimedAt(either, fighterIn(either, 'a'), either.spellOf('passwall')!, cell(8, 10));
    expect(down && 'passage' in down && down.passage.mouth).toBe(cell(8, 9));
  });

  it('is aimed by hand at the cell it goes in to, which it shows', () => {
    const battle = fight('5.1', [5, 10]);
    const caster = fighterIn(battle, 'a');
    expect(takenBy(battle, caster, PASSWALL, cell(8, 10))).toEqual({ cells: [cell(8, 10)], caught: [] });
    expect(takenBy(battle, caster, PASSWALL, cell(9, 10))).toBeNull();
    expect(doByHand(battle, caster, { key: PASSWALL, at: cell(8, 10) }, rolls())).not.toBeNull();
    expect(passage(battle)?.passage?.cells).toEqual([cell(8, 10)]);
  });
});

describe('a way through a wall of stone', () => {
  it('goes through a wall of stone, which stands whole again when it shuts, and no later wall has its number', () => {
    const battle = fight('5.1', [5, 3], [], []);
    battle.ground.cells.fill(0);
    cast(battle, 'wall-of-stone', { wall: { points: [cell(8, 5), cell(8, 14)] } }, 'thick');
    const stone = battle.standing.find((one) => one.spell === 'wall-of-stone')!;
    fighterIn(battle, 'a').at = cell(5, 8);
    cast(battle, 'passwall', { at: cell(8, 8) });
    expect(passage(battle)?.passage).toEqual({
      mouth: cell(7, 8),
      cells: [cell(8, 8)],
      was: [0],
      walls: [stone.wall!.key],
    });
    expect(groundIs(battle.ground, cell(8, 8), GROUND.solid | GROUND.opaque | GROUND.sealed)).toBe(false);
    expect(groundIs(battle.ground, cell(8, 9), GROUND.solid)).toBe(true);
    expect(opens(battle, cell(8, 8))).toBeUndefined();
    const dropped = battle.standing.filter((one) => one !== stone);
    battle.standing = dropped;
    cast(battle, 'wall-of-stone', { wall: { points: [cell(3, 5), cell(3, 14)] } }, 'thick');
    const later = battle.standing.find((one) => one.spell === 'wall-of-stone')!;
    expect(passage(battle)?.passage?.walls).not.toContain(later.wall!.key);
    battle.standing.push(stone);
    passage(battle)!.turns = 1;
    endTurn(battle, fighterIn(battle, 'a'), rolls());
    expect(groundIs(battle.ground, cell(8, 8), GROUND.solid)).toBe(true);
  });
});

describe('a way through a wall of something else', () => {
  it('goes through no wall a spell raised but one of stone', () => {
    const battle = fight('5.2.1', [5, 8]);
    battle.ground.cells.fill(0);
    cast(battle, 'wall-of-ice', { wall: { points: [cell(8, 5), cell(8, 14)] } }, 'panels');
    expect(battle.standing.some((one) => one.spell === 'wall-of-ice')).toBe(true);
    expect(opens(battle, cell(8, 8))).toBeUndefined();
  });
});

describe('a way through a prismatic wall', () => {
  it('breaks the green layer of a prismatic wall cast at it where that is outermost, and opens nothing', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fight(edition, [3, 10]);
      battle.ground.cells.fill(0);
      cast(battle, 'prismatic-wall', { wall: { points: [cell(6, 4), cell(6, 16)] } }, 'straight');
      const wall = battle.standing.find((one) => one.spell === 'prismatic-wall')!;
      wall.wall!.broken = 2;
      fighterIn(battle, 'a').spent = freshTurn();
      expect(takenBy(battle, fighterIn(battle, 'a'), PASSWALL, cell(6, 10))).toBeNull();
      wall.wall!.broken = 3;
      expect(takenBy(battle, fighterIn(battle, 'a'), PASSWALL, cell(6, 10))?.cells).toEqual(wallStandsOn(wall.wall!));
      fighterIn(battle, 'a').at = cell(0, 0);
      expect(takenBy(battle, fighterIn(battle, 'a'), PASSWALL, cell(6, 10))).toBeNull();
      fighterIn(battle, 'a').at = cell(3, 10);
      const beats = cast(battle, 'passwall', { at: cell(6, 10) });
      expect(beats).toContainEqual(expect.objectContaining({ is: 'peel', by: 'a', name: 'passwall', layer: 'green' }));
      expect(wall.wall!.broken).toBe(4);
      expect(passage(battle)).toBeUndefined();
    }
  });
});

describe('the end of a way through a wall', () => {
  it('puts whoever is still in it out at the space nearest the surface it was opened through', () => {
    const battle = fight(
      '5.2.1',
      [5, 10],
      [
        ['foe', dummy(), 11, 10],
        ['b', dummy(), 3, 3],
      ]
    );
    const marked = [9, 10].map((col) => cell(col, 10));
    for (const one of marked) battle.ground.cells[one] = WALL;
    cast(battle, 'passwall', { at: cell(10, 10) });
    const foe = fighterIn(battle, 'foe');
    const b = fighterIn(battle, 'b');
    foe.at = cell(10, 10);
    b.at = cell(9, 10);
    fighterIn(battle, 'a').at = cell(7, 10);
    passage(battle)!.turns = 1;
    const beats = endTurn(battle, fighterIn(battle, 'a'), rolls());
    const out = beats.filter((beat) => beat.is === 'walk' && beat.how === 'out');
    expect(out.map((beat) => beat.is === 'walk' && beat.who)).toEqual(['foe', 'b']);
    expect([foe.at, b.at]).toEqual([cell(7, 9), cell(7, 11)]);
    expect(out[0]).toMatchObject({ way: [cell(10, 10), cell(7, 9)], feet: 0 });
  });

  it('puts the fallen out too, and one that flies over a drop where that is nearest', () => {
    const drop = GROUND.gap;
    const battle = fight(
      '5.1',
      [5, 10],
      [
        ['bat', dummy({ speed: { walk: 0, fly: 30 } }), 3, 3],
        ['foe', dummy(), 3, 5],
      ],
      [[7, 10, drop]]
    );
    cast(battle, 'passwall', { at: cell(8, 10) });
    const bat = fighterIn(battle, 'bat');
    const foe = fighterIn(battle, 'foe');
    bat.at = cell(8, 10);
    passage(battle)!.turns = 1;
    endTurn(battle, fighterIn(battle, 'a'), rolls());
    expect(bat.at).toBe(cell(7, 10));
    cast(battle, 'passwall', { at: cell(8, 10) });
    foe.at = cell(8, 10);
    foe.dead = true;
    passage(battle)!.turns = 1;
    endTurn(battle, fighterIn(battle, 'a'), rolls());
    expect(foe.at).toBe(cell(7, 9));
  });

  it('has one put out into an area meet it as one moved there otherwise does', () => {
    const deep = [9, 10].map((col) => [col, 10, WALL] as const);
    const battle = fight('5.2.1', [5, 10], [['foe', dummy({ hp: 500 }), 3, 3]], deep);
    cast(battle, 'passwall', { at: cell(10, 10) });
    cast(battle, 'cloudkill', { at: cell(3, 10) });
    const cloud = battle.standing.find((one) => one.spell === 'cloudkill')!;
    expect([cloud.cells?.includes(cell(7, 10)), cloud.cells?.includes(cell(8, 10))]).toEqual([true, false]);
    const foe = fighterIn(battle, 'foe');
    foe.at = cell(10, 10);
    passage(battle)!.turns = 1;
    const beats = endTurn(battle, fighterIn(battle, 'a'), rolls());
    expect(foe.at).toBe(cell(7, 10));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'foe', name: 'cloudkill' }));
  });

  it('shuts when dispelled, putting out whoever is in it, a way of each of a caster told apart', () => {
    const battle = fight('5.2.1', [5, 10], [['foe', dummy(), 3, 3]]);
    cast(battle, 'passwall', { at: cell(8, 10) });
    cast(battle, 'passwall', { at: cell(8, 12) });
    const [first, second] = battle.standing.filter((one) => one.passage);
    expect(leftIdOf(first)).not.toBe(leftIdOf(second));
    const foe = fighterIn(battle, 'foe');
    foe.at = cell(8, 10);
    const caster = fighterIn(battle, 'a');
    const beats = dispelAt(
      battle,
      caster,
      { name: 'dispel-magic', level: 5, plus: 7, dc: 13 },
      leftIdOf(first),
      rolls()
    );
    expect(battle.standing).toEqual([second]);
    expect(foe.at).toBe(cell(7, 10));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'walk', who: 'foe', how: 'out' }));
    expect(groundIs(battle.ground, cell(8, 12), GROUND.solid)).toBe(false);
  });
});

describe.each(['5.1', '5.2.1'] as const)('a way opened down through the floor, by %s', (edition) => {
  const HERE = cell(5, 5);

  /** One dug under a foe, and what else is about, so deep. */
  function dug(foe: Partial<Creature> = {}, deep = 20): { battle: Battle; beats: Beat[] } {
    const battle = fight(edition, [2, 5], [['foe', dummy({ hp: 60, ...foe }), 5, 5]]);
    return { battle, beats: cast(battle, 'passwall', { at: HERE }, `floor-${deep}`) };
  }

  it('is a hole five feet across and as deep as its caster has it, twenty feet at the most', () => {
    const battle = fight(edition, [2, 5]);
    const caster = fighterIn(battle, 'a');
    const ways = usesOf(battle, caster, 'action').flatMap(({ cast: one }) =>
      one?.spell.id === 'passwall' ? [one.way] : []
    );
    expect(ways).toEqual(['wall', 'floor-20', 'floor-15', 'floor-10', 'floor-5']);
    expect(takenBy(battle, caster, 'action/spell/passwall/5/floor-15', HERE)).toEqual({ cells: [HERE], caught: [] });
    expect(takenBy(battle, caster, 'action/spell/passwall/5/floor-15', cell(8, 5))).toBeNull();
    expect(takenBy(battle, caster, 'action/spell/passwall/5/floor-15', cell(2, 12))).toBeNull();
    cast(battle, 'passwall', { at: HERE }, 'floor-15');
    expect(battle.ground.pits).toEqual([{ cells: [HERE], deep: 15 }]);
    expect(groundIs(battle.ground, HERE, GROUND.gap)).toBe(true);
  });

  it('opens in no bare earth, but in open country where that is rock', () => {
    const waysOn = (land?: 'rocky'): number => {
      const battle = fight(edition, [2, 5]);
      battle.ground = { ...battle.ground, outdoors: true, land };
      return usesOf(battle, fighterIn(battle, 'a'), 'action').filter(({ cast: one }) => one?.spell.id === 'passwall')
        .length;
    };
    expect([waysOn(), waysOn('rocky')]).toEqual([1, 5]);
  });

  it('has whoever stands there fall in with no save, but one that flies or is wider than the hole', () => {
    const { battle, beats } = dug();
    expect(beats.some(({ is }) => is === 'save')).toBe(false);
    expect(beats.find(({ is }) => is === 'hurt')).toMatchObject({ who: 'foe', name: 'snare-opening' });
    expect(fighterIn(battle, 'foe').up).toBe(-20);
    expect(fighterIn(dug({ speed: { walk: 30, fly: 30 } }).battle, 'foe').up).toBeUndefined();
    expect(fighterIn(dug({ size: 'large' }).battle, 'foe').up).toBeUndefined();
    expect(fighterIn(dug({}, 5).battle, 'foe')).toMatchObject({ up: -5, hp: 60 });
  });

  it('puts whoever is down in it back on the floor unharmed as it closes, and leaves no hole', () => {
    const { battle } = dug();
    const foe = fighterIn(battle, 'foe');
    const { hp } = foe;
    const by = { name: 'dispel-magic', level: 5, plus: 7, dc: 13 };
    dispelAt(battle, fighterIn(battle, 'a'), by, leftIdOf(battle.standing[0]), rolls());
    expect([battle.standing, battle.snares, battle.ground.pits]).toEqual([[], [], []]);
    expect(groundIs(battle.ground, HERE, GROUND.gap)).toBe(false);
    expect([foe.at, foe.up, foe.hp]).toEqual([HERE, undefined, hp]);
  });

  it('has a wall laid flat over it, and none of stone or ice upright, and leaves no hole under that once it closed', () => {
    const { battle } = dug();
    const caster = fighterIn(battle, 'a');
    const wayOf = (name: string): Spell => {
      const spell = battle.spellOf(name)!;
      return { ...spell, wall: spell.ways![0].wall };
    };
    const across = { points: [cell(5, 4), cell(5, 7)] };
    expect(['wall-of-ice', 'wall-of-stone'].map((name) => layWall(battle, caster, wayOf(name), across).fault)).toEqual([
      'ground',
      'ground',
    ]);
    const foe = fighterIn(battle, 'foe');
    foe.reacted = true;
    cast(battle, 'wall-of-stone', { wall: { ...across, flat: true } }, 'thick');
    expect(groundIs(battle.ground, HERE, GROUND.gap)).toBe(false);
    expect(groundIs(battle.ground, HERE, GROUND.lidded)).toBe(true);
    const [hole, floor] = battle.standing;
    dropStanding(battle, (one) => one !== hole);
    expect(groundIs(battle.ground, HERE, GROUND.gap | GROUND.lidded | GROUND.solid)).toBe(false);
    dropStanding(battle, (one) => one !== floor);
    expect(groundIs(battle.ground, HERE, GROUND.gap | GROUND.lidded | GROUND.solid)).toBe(false);
  });

  it('is there still once a wall laid flat over it is gone', () => {
    const { battle } = dug({ speed: { walk: 30, fly: 30 } });
    cast(battle, 'wall-of-stone', { wall: { points: [cell(5, 4), cell(5, 7)], flat: true } }, 'thick');
    const floor = battle.standing.find(({ wall }) => wall)!;
    dropStanding(battle, (one) => one !== floor);
    expect(groundIs(battle.ground, HERE, GROUND.gap)).toBe(true);
  });
});
