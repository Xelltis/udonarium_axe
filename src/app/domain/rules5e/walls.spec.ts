import type { Battle, Beat, StandingSpell } from '@axe/domain/rules5e/battle';
import { dropStanding, groundFilledBy, wallMarks, wallStandsOn } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  coverBetween,
  GROUND,
  groundIs,
  hasLine,
  hasSight,
  openGround,
} from '@axe/domain/rules5e/battle-ground';
import { canSee, stopHolding } from '@axe/domain/rules5e/conditions';
import type { Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { kegAt } from '@axe/domain/rules5e/snares';
import { enterStanding, standIn } from '@axe/domain/rules5e/standing-spells';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { layWall, pushOptions, ringAround, runBetween, type WallLaid } from '@axe/domain/rules5e/walls';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number) => row * COLS + col;
const at = (col: number, row: number) => ({ at: cell(col, row), span: 1 });

/** One who casts a spell from a slot of its own level. */
function casterOf(spell: string, slot: number, over: Partial<Creature> = {}): Creature {
  const spells: SpellsAction['spells'] = [{ spell, slot }];
  return dummy({
    hp: 200,
    ...over,
    actions: [{ kind: 'spells', name: 'Spellcasting', text: '', dc: 13, bonus: 5, spells, slots: { [slot]: 1 } }],
  });
}

/** A fight of a caster at the left and those about it given, by an edition. */
function fight(
  edition: RulesEdition,
  spell: string,
  slot: number,
  others: readonly (readonly [string, Creature, number, number])[] = []
): Battle {
  return battleOf([['a', casterOf(spell, slot), 2, 10], ...others], { edition, ground: openGround(COLS, COLS) });
}

/** Has the caster raise the wall of its spell, the way given, laid as given. */
function raise(battle: Battle, spell: string, way: string | undefined, laid: WallLaid): Beat[] {
  const caster = fighterIn(battle, 'a');
  const use = usesOf(battle, caster, 'action').find(
    (one) => one.cast?.spell.id === spell && (way === undefined || one.cast.way === way)
  );
  if (!use) throw new Error(`no ${spell} ${way ?? ''}`);
  return perform(battle, caster, use, { wall: laid }, rolls());
}

/** The wall a spell left. */
function wallOf(battle: Battle, spell: string): StandingSpell {
  const found = battle.standing.find((one) => one.spell === spell);
  if (!found?.wall) throw new Error(`no wall of ${spell}`);
  return found;
}

/** Who was asked a save, in turn. */
const asked = (beats: readonly Beat[]): string[] => beats.flatMap((beat) => (beat.is === 'save' ? [beat.who] : []));

/** The harm each kind dealt to one. */
const harmTo = (beats: readonly Beat[], who: string): string[] =>
  beats.flatMap((beat) => (beat.is === 'hurt' && beat.who === who ? beat.parts.map((part) => part.type) : []));

describe('the cells a wall is laid along', () => {
  const grid = openGround(COLS, COLS).grid;

  it('runs straight from a cell to another, a cell at a time across sides or corners', () => {
    expect(runBetween(grid, cell(2, 2), cell(5, 2))).toEqual([cell(2, 2), cell(3, 2), cell(4, 2), cell(5, 2)]);
    expect(runBetween(grid, cell(2, 2), cell(5, 5))).toEqual([cell(2, 2), cell(3, 3), cell(4, 4), cell(5, 5)]);
    expect(runBetween(grid, cell(5, 5), cell(2, 4))).toHaveLength(4);
  });

  it('rings a middle with the cells so far from it, going round', () => {
    expect(ringAround(grid, cell(10, 10), 1).sort((a, b) => a - b)).toEqual(
      [cell(9, 9), cell(10, 9), cell(11, 9), cell(9, 10), cell(11, 10), cell(9, 11), cell(10, 11), cell(11, 11)].sort(
        (a, b) => a - b
      )
    );
    const ring = ringAround(grid, cell(10, 10), 2);
    expect(ring).toHaveLength(12);
    expect(ring).not.toContain(cell(12, 12));
    expect(ring).toContain(cell(12, 11));
  });

  it('runs a wall of fire no further than sixty feet, and straight only', () => {
    const battle = fight('5.2.1', 'wall-of-fire', 4);
    const spell = battle.spellOf('wall-of-fire')!;
    const caster = fighterIn(battle, 'a');
    expect(layWall(battle, caster, spell, { points: [cell(6, 2), cell(6, 13)] }).cells).toHaveLength(12);
    const long = layWall(battle, caster, spell, { points: [cell(6, 2), cell(6, 14)] });
    expect(long.fault).toBe('long');
    expect(long.cells).toHaveLength(12);
    expect(layWall(battle, caster, spell, { points: [cell(6, 2), cell(6, 5), cell(9, 5)] }).fault).toBe('bent');
  });

  it('bends a wall of wind along any path of fifty feet', () => {
    const battle = fight('5.1', 'wind-wall', 3);
    const spell = battle.spellOf('wind-wall')!;
    const caster = fighterIn(battle, 'a');
    const bent = layWall(battle, caster, spell, { points: [cell(6, 2), cell(6, 5), cell(11, 5)] });
    expect(bent.fault).toBeUndefined();
    expect(bent.cells).toHaveLength(9);
    expect(layWall(battle, caster, spell, { points: [cell(6, 2), cell(6, 5), cell(13, 5)] }).fault).toBe('long');
  });

  it('turns a wall of panels only where one panel meets another, and leaves none short', () => {
    const battle = fight('5.2.1', 'wall-of-stone', 5);
    const thick = { ...battle.spellOf('wall-of-stone')!, wall: battle.spellOf('wall-of-stone')!.ways![0].wall };
    const thin = { ...thick, wall: battle.spellOf('wall-of-stone')!.ways![1].wall };
    const caster = fighterIn(battle, 'a');
    expect(layWall(battle, caster, thick, { points: [cell(6, 2), cell(6, 5), cell(10, 5)] }).fault).toBeUndefined();
    expect(layWall(battle, caster, thick, { points: [cell(6, 2), cell(6, 5), cell(9, 5)] }).fault).toBe('bent');
    expect(layWall(battle, caster, thick, { points: [cell(6, 2), cell(6, 4), cell(9, 4)] }).fault).toBe('bent');
    expect(layWall(battle, caster, thick, { points: [cell(6, 2), cell(6, 4)] }).fault).toBe('bent');
    expect(layWall(battle, caster, thin, { points: [cell(6, 2), cell(6, 5)] }).fault).toBeUndefined();
    expect(layWall(battle, caster, thin, { points: [cell(6, 2), cell(6, 7)] }).fault).toBe('bent');
    expect(layWall(battle, caster, thick, { points: [cell(1, 1), cell(18, 1), cell(18, 3)] }).fault).toBeUndefined();
    expect(layWall(battle, caster, thick, { points: [cell(1, 1), cell(18, 1), cell(18, 4)] }).fault).toBe('long');
  });

  it('rings no wider than the spell lets it, and a ring of thorns just so wide', () => {
    const battle = fight('5.2.1', 'wall-of-thorns', 6);
    const caster = fighterIn(battle, 'a');
    const thorns = battle.spellOf('wall-of-thorns')!;
    const ring = { ...thorns, wall: thorns.ways![1].wall };
    expect(layWall(battle, caster, ring, { points: [cell(10, 10), cell(11, 10)] }).ring).toEqual({
      centre: cell(10, 10),
      radius: 2,
    });
    const fire = fight('5.2.1', 'wall-of-fire', 4);
    const flame = fire.spellOf('wall-of-fire')!;
    const fireRing = { ...flame, wall: flame.ways![1].wall };
    const caster2 = fighterIn(fire, 'a');
    expect(layWall(fire, caster2, fireRing, { points: [cell(10, 10), cell(11, 10)] }).ring?.radius).toBe(1);
    expect(layWall(fire, caster2, fireRing, { points: [cell(10, 10), cell(13, 10)] }).fault).toBe('long');
    expect(layWall(fire, caster2, fireRing, { points: [cell(10, 10), cell(11, 10), cell(12, 10)] }).fault).toBe('bent');
  });

  it('is laid on open ground only, within range, and where the caster has a clear line to', () => {
    const battle = fight('5.2.1', 'wall-of-force', 5, [['foe', dummy(), 15, 15]]);
    const spell = battle.spellOf('wall-of-force')!;
    const caster = fighterIn(battle, 'a');
    const cells = battle.ground.cells;
    cells[cell(6, 4)] = GROUND.solid | GROUND.opaque;
    expect(layWall(battle, caster, spell, { points: [cell(6, 2), cell(6, 5)] })).toMatchObject({
      fault: 'ground',
      cells: [cell(6, 2), cell(6, 3)],
    });
    cells[cell(6, 4)] = GROUND.gap;
    expect(layWall(battle, caster, spell, { points: [cell(6, 2), cell(6, 5)] }).fault).toBeUndefined();
    const stone = battle.spellOf('wall-of-stone')!;
    const thick = { ...stone, wall: stone.ways![0].wall };
    expect(layWall(battle, caster, thick, { points: [cell(6, 2), cell(6, 5)] }).fault).toBe('ground');
    cells[cell(6, 4)] = 0;
    cells[cell(4, 10)] = GROUND.solid | GROUND.opaque;
    cells[cell(4, 9)] = GROUND.solid | GROUND.opaque;
    cells[cell(4, 11)] = GROUND.solid | GROUND.opaque;
    expect(layWall(battle, caster, spell, { points: [cell(6, 10), cell(6, 13)] }).fault).toBe('unseen');
    const far = fight('5.2.1', 'wall-of-force', 5);
    far.ground = openGround(40, 2);
    far.fighters[0].at = 0;
    const farSpell = far.spellOf('wall-of-force')!;
    expect(layWall(far, far.fighters[0], farSpell, { points: [24, 27] }).fault).toBeUndefined();
    expect(layWall(far, far.fighters[0], farSpell, { points: [25, 28] }).fault).toBe('far');
    const fire = fight('5.2.1', 'wall-of-fire', 4);
    fire.ground = openGround(40, 2);
    fire.fighters[0].at = 0;
    expect(layWall(fire, fire.fighters[0], fire.spellOf('wall-of-fire')!, { points: [22, 26] })).toMatchObject({
      fault: 'far',
      cells: [22, 23, 24],
    });
    const edge = fight('5.2.1', 'wall-of-fire', 4);
    const flame = edge.spellOf('wall-of-fire')!;
    const ring = { ...flame, wall: flame.ways![1].wall };
    expect(layWall(edge, fighterIn(edge, 'a'), ring, { points: [cell(0, 5), cell(1, 5)] }).fault).toBe('ground');
  });

  it('puts a prismatic wall where its middle is in range, wherever it starts', () => {
    const battle = fight('5.2.1', 'prismatic-wall', 9);
    const spell = battle.spellOf('prismatic-wall')!;
    const caster = fighterIn(battle, 'a');
    expect(layWall(battle, caster, spell, { points: [cell(17, 12), cell(0, 12)] }).fault).toBeUndefined();
    expect(layWall(battle, caster, spell, { points: [cell(19, 2), cell(19, 19)] }).fault).toBe('far');
  });

  it('finds a way out on each side of a wall run across corners, and none through them', () => {
    const battle = fight('5.2.1', 'wall-of-ice', 6, [['foe', dummy({ hp: 200 }), 9, 9]]);
    const cut = new Set(runBetween(battle.ground.grid, cell(5, 5), cell(14, 14)));
    expect(pushOptions(battle, cut, fighterIn(battle, 'foe'), new Set())).toHaveLength(2);
  });

  it('stands on no other wall a spell left', () => {
    const battle = fight('5.2.1', 'blade-barrier', 6);
    raise(battle, 'blade-barrier', 'straight', { points: [cell(8, 5), cell(8, 15)] });
    const blades = battle.spellOf('blade-barrier')!;
    expect(layWall(battle, fighterIn(battle, 'a'), blades, { points: [cell(5, 10), cell(10, 10)] }).fault).toBe(
      'ground'
    );
  });
});

describe('what holds a wall of stone up', () => {
  const STONE = GROUND.solid | GROUND.opaque;

  /** What is wrong with a wall of stone laid down the eighth column, from the fifth row to the eighth, on some ground. */
  function faultOn(over: Partial<BattleGround>, marks: readonly (readonly [number, number])[] = []) {
    const battle = fight('5.2.1', 'wall-of-stone', 5);
    battle.ground = { ...battle.ground, ...over };
    for (const [at, bits] of marks) battle.ground.cells[at] = bits;
    const spell = battle.spellOf('wall-of-stone')!;
    const thick = { ...spell, wall: spell.ways!.find(({ id }) => id === 'thick')!.wall };
    return { battle, thick, fault: layWall(battle, fighterIn(battle, 'a'), thick, UPRIGHT).fault };
  }
  const UPRIGHT: WallLaid = { points: [cell(8, 5), cell(8, 8)] };

  it('is a floor of stone: any there is but that of open country, where that is not rocky', () => {
    expect(faultOn({}).fault).toBeUndefined();
    expect(faultOn({ outdoors: true, land: 'rocky' }).fault).toBeUndefined();
    expect(faultOn({ outdoors: true, land: 'snowy' }).fault).toBe('loose');
    expect(faultOn({ outdoors: true }).fault).toBe('loose');
  });

  it('is a wall beside any of it, across a corner too, but no tree', () => {
    const wild = { outdoors: true };
    expect(faultOn(wild, [[cell(9, 7), STONE]]).fault).toBeUndefined();
    expect(faultOn(wild, [[cell(9, 9), STONE]]).fault).toBeUndefined();
    expect(faultOn(wild, [[cell(9, 10), STONE]]).fault).toBe('loose');
    expect(faultOn(wild, [[cell(9, 7), GROUND.solid | GROUND.barred]]).fault).toBe('loose');
    expect(faultOn({ ...wild, trees: [{ at: cell(9, 7), span: 1 }] }, [[cell(9, 7), STONE]]).fault).toBe('loose');
  });

  it('is stone a spell raised, upright or lying flat, and no other wall of one', () => {
    for (const [name, slot, fault, flat] of [
      ['wall-of-stone', 5, undefined, undefined],
      ['wall-of-stone', 5, undefined, true],
      ['wall-of-force', 5, 'loose', undefined],
    ] as const) {
      const raised = fight('5.2.1', name, slot);
      const laid: WallLaid = { points: [cell(9, 9), cell(12, 9)], ...(flat ? { flat } : {}) };
      raise(raised, name, name === 'wall-of-stone' ? 'thick' : 'panels', laid);
      const { battle, thick } = faultOn({});
      battle.standing = raised.standing;
      battle.ground = { ...raised.ground, outdoors: true };
      expect([name, layWall(battle, fighterIn(battle, 'a'), thick, UPRIGHT).fault]).toEqual([name, fault]);
    }
  });

  it('leaves none of it where a thing stands, but for a floor laid over that', () => {
    const { battle, thick } = faultOn({});
    battle.objects = [{ id: 'crate', kind: 'crate', cells: [cell(8, 6)], at: cell(8, 6), span: 1, bars: 0 }];
    const a = fighterIn(battle, 'a');
    expect(layWall(battle, a, thick, UPRIGHT)).toMatchObject({ fault: 'ground', cells: [cell(8, 5)] });
    expect(layWall(battle, a, thick, { ...UPRIGHT, flat: true }).fault).toBeUndefined();
    const ice = battle.spellOf('wall-of-ice')!;
    const panels = { ...ice, wall: ice.ways!.find(({ id }) => id === 'panels')!.wall };
    expect(layWall(battle, a, panels, UPRIGHT).fault).toBeUndefined();
  });
});

describe('a wall about somebody with no part in the fight, or about a drop', () => {
  /** What is wrong with a spell laid down the eighth column with a bystander on it, so high up off the ground. */
  function faultBy(name: string, way: string | undefined, up?: number, flat?: true) {
    const battle = fight('5.2.1', name, 5);
    battle.about = [{ ...fighterIn(fight('5.2.1', name, 5, [['c', dummy(), 8, 6]]), 'c'), up }];
    const spell = battle.spellOf(name)!;
    const wall = spell.ways!.find(({ id }) => id === way)?.wall ?? spell.wall;
    const laid: WallLaid = { points: [cell(8, 5), cell(8, 8)], ...(flat ? { flat } : {}) };
    return layWall(battle, fighterIn(battle, 'a'), { ...spell, wall }, laid).fault;
  }

  it('is laid neither on them nor, a gate, at their feet, but under one higher up than it is', () => {
    expect(faultBy('wall-of-force', 'panels')).toBe('ground');
    expect(faultBy('wall-of-force', 'panels', 30)).toBeUndefined();
    expect(faultBy('wall-of-force', 'panels', undefined, true)).toBeUndefined();
    expect(faultBy('gate', 'opens', undefined, true)).toBe('ground');
    expect(faultBy('gate', 'opens', 30, true)).toBeUndefined();
  });

  it('is no gate laid flat over a drop, being no floor over that', () => {
    const battle = fight('5.2.1', 'gate', 9);
    const laid: WallLaid = { points: [cell(8, 5), cell(8, 6)], flat: true };
    const gate = battle.spellOf('gate')!;
    expect(layWall(battle, fighterIn(battle, 'a'), gate, laid).fault).toBeUndefined();
    battle.ground.cells[cell(8, 6)] = GROUND.gap;
    expect(layWall(battle, fighterIn(battle, 'a'), gate, laid).fault).toBe('ground');
  });
});

describe('what a wall makes of the ground', () => {
  it('marks its cells as each wall is: fire hides and lets through, thorns hide, force shuts and is seen through, stone does all', () => {
    const fire = fight('5.2.1', 'wall-of-fire', 4, [['foe', dummy(), 12, 10]]);
    raise(fire, 'wall-of-fire', 'straight', { points: [cell(8, 5), cell(8, 15)], side: 'left' });
    expect(groundIs(fire.ground, cell(8, 10), GROUND.veiled)).toBe(true);
    expect(groundIs(fire.ground, cell(8, 10), GROUND.opaque | GROUND.solid | GROUND.sealed)).toBe(false);
    expect(hasSight(fire.ground, at(2, 10), at(12, 10))).toBe(false);
    expect(hasLine(fire.ground, at(2, 10), at(12, 10))).toBe(true);

    const thorns = fight('5.2.1', 'wall-of-thorns', 6);
    raise(thorns, 'wall-of-thorns', 'straight', { points: [cell(8, 5), cell(8, 15)] });
    expect(groundIs(thorns.ground, cell(8, 10), GROUND.opaque)).toBe(true);
    expect(groundIs(thorns.ground, cell(8, 10), GROUND.veiled)).toBe(false);

    const force = fight('5.2.1', 'wall-of-force', 5, [['foe', dummy(), 12, 10]]);
    raise(force, 'wall-of-force', 'panels', { points: [cell(8, 5), cell(8, 14)] });
    expect(groundIs(force.ground, cell(8, 10), GROUND.solid | GROUND.sealed)).toBe(true);
    expect(groundIs(force.ground, cell(8, 10), GROUND.opaque)).toBe(false);
    expect(hasSight(force.ground, at(2, 10), at(12, 10))).toBe(true);
    expect(hasLine(force.ground, at(2, 10), at(12, 10))).toBe(false);
    expect(canSee(force, fighterIn(force, 'a'), fighterIn(force, 'foe'))).toBe(true);

    const stone = fight('5.1', 'wall-of-stone', 5);
    raise(stone, 'wall-of-stone', 'thick', { points: [cell(8, 5), cell(8, 14)] });
    expect(groundIs(stone.ground, cell(8, 10), GROUND.solid | GROUND.sealed | GROUND.opaque)).toBe(true);
    expect(hasSight(stone.ground, at(2, 10), at(12, 10))).toBe(false);
  });

  it('marks what the layers of a prismatic wall left unbroken stop, and hides what is behind it all along', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const wall = rulesShelf(edition).spellOf('prismatic-wall')!.wall!;
      const { veiled, noShots, noMagicShots, noSpells } = GROUND;
      expect(wallMarks(wall, {})).toBe(veiled | noShots | noMagicShots | noSpells);
      expect(wallMarks(wall, { broken: 1 })).toBe(veiled | noMagicShots | noSpells);
      expect(wallMarks(wall, { broken: 5 })).toBe(veiled | noSpells);
      expect(wallMarks(wall, { broken: 6 })).toBe(veiled);
    }
  });

  it('gives three-quarters cover behind a wall of blades, which is no wall to walk', () => {
    const battle = fight('5.2.1', 'blade-barrier', 6, [['foe', dummy(), 12, 10]]);
    raise(battle, 'blade-barrier', 'straight', { points: [cell(8, 2), cell(8, 18)] });
    expect(coverBetween(battle.ground, at(2, 10), at(12, 10))).toBe(5);
    expect(groundIs(battle.ground, cell(8, 10), GROUND.solid)).toBe(false);
    expect(hasLine(battle.ground, at(2, 10), at(12, 10))).toBe(true);
  });

  it('gives cover behind a wall of force as behind any wall, though it is seen through', () => {
    const ground = openGround(COLS, COLS);
    ground.cells[cell(5, 11)] = GROUND.solid | GROUND.sealed;
    expect(coverBetween(ground, at(2, 10), at(12, 12))).toBe(2);
  });

  it('opens what a wall stood on as it goes, and leaves what another stands on as it was', () => {
    const battle = fight('5.2.1', 'wall-of-force', 5);
    raise(battle, 'wall-of-force', 'panels', { points: [cell(8, 5), cell(8, 14)] });
    const other = { ...wallOf(battle, 'wall-of-force'), from: 'b', wall: { ...wallOf(battle, 'wall-of-force').wall! } };
    other.wall.cells = [cell(8, 5), cell(12, 5), cell(12, 6)];
    battle.standing.push(other);
    battle.ground = groundFilledBy(battle.ground, [other], battle.spellOf);
    stopHolding(battle, fighterIn(battle, 'a'));
    expect(groundIs(battle.ground, cell(8, 10), GROUND.solid | GROUND.sealed)).toBe(false);
    expect(groundIs(battle.ground, cell(12, 5), GROUND.solid | GROUND.sealed)).toBe(true);
    expect(groundIs(battle.ground, cell(8, 5), GROUND.solid | GROUND.sealed)).toBe(true);
    dropStanding(battle, () => false);
    expect(battle.ground.cells.every((one) => one === 0)).toBe(true);
  });

  it('reads a section with its hit points left out as whole, and one at none as broken', () => {
    const wall = { key: 1, cells: [1, 2, 3, 4], form: 'panels' as const, high: 10 };
    expect(wallStandsOn({ ...wall, sections: [{ cells: [1, 2], hp: 0 }, { cells: [3, 4] } as never] })).toEqual([3, 4]);
    expect(wallStandsOn(wall)).toEqual([1, 2, 3, 4]);
  });
});

describe('what a wall does to those in it and about it', () => {
  it('burns those in a wall of fire as it appears, and those entering it or ending a turn by its burning side with no save', () => {
    const battle = fight('5.2.1', 'wall-of-fire', 4, [
      ['foe', dummy({ hp: 200 }), 8, 10],
      ['foe2', dummy({ hp: 200 }), 7, 7],
      ['foe3', dummy({ hp: 200 }), 10, 12],
    ]);
    const cast = raise(battle, 'wall-of-fire', 'straight', { points: [cell(8, 5), cell(8, 15)], side: 'left' });
    expect(cast.find((beat) => beat.is === 'use')).toMatchObject({
      aim: cell(8, 5),
      cells: runBetween(battle.ground.grid, cell(8, 5), cell(8, 15)),
    });
    expect(asked(cast)).toEqual(['foe']);
    expect(wallOf(battle, 'wall-of-fire').wall?.side).toContain(cell(10, 12));
    expect(wallOf(battle, 'wall-of-fire').wall?.side).not.toContain(cell(7, 7));
    const foe2 = fighterIn(battle, 'foe2');
    const entered = walk(battle, foe2, [cell(7, 7), cell(8, 7)], 30, rolls());
    expect(asked(entered)).toEqual([]);
    expect(harmTo(entered, 'foe2')).toEqual(['fire']);
    const ending = standIn(battle, fighterIn(battle, 'foe3'), 'end', rolls());
    expect(harmTo(ending, 'foe3')).toEqual(['fire']);
    fighterIn(battle, 'foe3').at = cell(6, 12);
    expect(standIn(battle, fighterIn(battle, 'foe3'), 'end', rolls())).toEqual([]);
    fighterIn(battle, 'foe3').at = cell(10, 12);
    expect(standIn(battle, fighterIn(battle, 'foe3'), 'start', rolls())).toEqual([]);
  });

  it('burns those within a ring of fire burning inside, and not those without', () => {
    const battle = fight('5.1', 'wall-of-fire', 4, [
      ['foe', dummy({ hp: 200 }), 10, 10],
      ['foe2', dummy({ hp: 200 }), 13, 10],
    ]);
    raise(battle, 'wall-of-fire', 'ring', { points: [cell(10, 10)], side: 'inside' });
    expect(harmTo(standIn(battle, fighterIn(battle, 'foe'), 'end', rolls()), 'foe')).toEqual(['fire']);
    expect(standIn(battle, fighterIn(battle, 'foe2'), 'end', rolls())).toEqual([]);
    const outside = fight('5.1', 'wall-of-fire', 4);
    raise(outside, 'wall-of-fire', 'ring', { points: [cell(10, 10)], side: 'outside' });
    const ring = wallOf(outside, 'wall-of-fire').wall!;
    expect(ring.side!.length).toBeGreaterThan(0);
    expect(ring.side!.filter((one) => ring.cells.includes(one))).toEqual([]);
  });

  it('sets off the powder a wall of fire stands on', () => {
    const battle = fight('5.2.1', 'wall-of-fire', 4);
    battle.snares = [kegAt('k0', cell(8, 7), 0)];
    const beats = raise(battle, 'wall-of-fire', 'straight', { points: [cell(8, 5), cell(8, 14)] });
    expect(beats.some((beat) => beat.is === 'sprung' && beat.name === 'snare-keg')).toBe(true);
  });

  it('pierces those in a wall of thorns as it appears, slashes those entering it, and costs twenty feet a cell to walk', () => {
    const newer = fight('5.2.1', 'wall-of-thorns', 6, [
      ['foe', dummy({ hp: 200 }), 8, 10],
      ['foe2', dummy({ hp: 200 }), 7, 7],
    ]);
    const cast = raise(newer, 'wall-of-thorns', 'straight', { points: [cell(8, 5), cell(8, 15)] });
    expect(harmTo(cast, 'foe')).toEqual(['piercing']);
    const foe2 = fighterIn(newer, 'foe2');
    expect(reachFor(newer, foe2, 60).feet[cell(8, 7)]).toBe(20);
    expect(reachFor(newer, foe2, 60).feet[cell(9, 7)]).toBe(25);
    const entered = walk(newer, foe2, [cell(7, 7), cell(8, 7)], 30, rolls());
    expect(harmTo(entered, 'foe2')).toEqual(['slashing']);
    expect(standIn(newer, foe2, 'end', rolls())).toEqual([]);

    const older = fight('5.1', 'wall-of-thorns', 6, [['foe2', dummy({ hp: 200 }), 7, 7]]);
    raise(older, 'wall-of-thorns', 'straight', { points: [cell(8, 5), cell(8, 15)] });
    const foe = fighterIn(older, 'foe2');
    walk(older, foe, [cell(7, 7), cell(8, 7)], 30, rolls());
    expect(harmTo(standIn(older, foe, 'end', rolls()), 'foe2')).toEqual(['slashing']);
  });

  it('asks a wall of blades as each book does, and makes it difficult terrain', () => {
    const older = fight('5.1', 'blade-barrier', 6, [['foe', dummy({ hp: 200 }), 8, 10]]);
    expect(asked(raise(older, 'blade-barrier', 'straight', { points: [cell(8, 2), cell(8, 18)] }))).toEqual([]);
    expect(asked(standIn(older, fighterIn(older, 'foe'), 'start', rolls()))).toEqual(['foe']);
    const newer = fight('5.2.1', 'blade-barrier', 6, [
      ['foe', dummy({ hp: 200 }), 8, 10],
      ['foe2', dummy({ hp: 200 }), 7, 7],
    ]);
    const cast = raise(newer, 'blade-barrier', 'straight', { points: [cell(8, 2), cell(8, 18)] });
    expect(harmTo(cast, 'foe')).toEqual(['force']);
    expect(standIn(newer, fighterIn(newer, 'foe'), 'end', rolls())).toEqual([]);
    expect(reachFor(newer, fighterIn(newer, 'foe2'), 60).feet[cell(9, 7)]).toBe(15);
  });

  it('batters those in a wall of wind as it appears, as hard as each book says, and asks nothing after', () => {
    for (const [edition, dice] of [
      ['5.1', 3],
      ['5.2.1', 4],
    ] as const) {
      const battle = fight(edition, 'wind-wall', 3, [['foe', dummy({ hp: 200 }), 8, 10]]);
      const cast = raise(battle, 'wind-wall', undefined, { points: [cell(8, 8), cell(8, 12)] });
      const hurt = cast.find((beat) => beat.is === 'hurt' && beat.who === 'foe');
      expect(hurt?.is === 'hurt' ? hurt.thrown?.[0]?.faces : []).toHaveLength(dice);
      expect(asked(cast)).toEqual(['foe']);
      expect(standIn(battle, fighterIn(battle, 'foe'), 'end', rolls())).toEqual([]);
    }
  });

  it('pushes those a wall of ice cuts out of it, the way the caster tells, and asks its save of them only', () => {
    const battle = fight('5.2.1', 'wall-of-ice', 6, [
      ['foe', dummy({ hp: 200 }), 8, 10],
      ['foe2', dummy({ hp: 200 }), 9, 12],
    ]);
    const cast = raise(battle, 'wall-of-ice', 'panels', {
      points: [cell(8, 5), cell(8, 14)],
      pushes: { foe: cell(9, 10) },
    });
    expect(fighterIn(battle, 'foe').at).toBe(cell(9, 10));
    expect(cast.find((beat) => beat.is === 'walk')).toMatchObject({ who: 'foe', how: 'pushed' });
    expect(asked(cast)).toEqual(['foe']);
    expect(harmTo(cast, 'foe')).toEqual(['cold']);
    expect(wallOf(battle, 'wall-of-ice').cells).toEqual([]);
    expect(wallOf(battle, 'wall-of-ice').wall?.sections).toHaveLength(5);

    const higher = fight('5.2.1', 'wall-of-ice', 7, [['foe', dummy({ hp: 200 }), 12, 10]]);
    raise(higher, 'wall-of-ice', 'panels', { points: [cell(8, 5), cell(8, 14)] });
    wallOf(higher, 'wall-of-ice').cells = [cell(13, 10)];
    const chilled = fighterIn(higher, 'foe');
    chilled.at = cell(13, 10);
    const hurt = enterStanding(higher, chilled, { at: cell(12, 10) }, rolls()).find((beat) => beat.is === 'hurt');
    expect(hurt?.is === 'hurt' ? hurt.thrown?.[0]?.faces : []).toHaveLength(6);
  });

  it('pushes one cut the nearest way where the caster does not tell, and lays no wall where one cut has nowhere to go', () => {
    const battle = fight('5.2.1', 'wall-of-force', 5, [['foe', dummy({ hp: 200 }), 8, 10]]);
    raise(battle, 'wall-of-force', 'panels', { points: [cell(8, 5), cell(8, 14)] });
    expect(fighterIn(battle, 'foe').at).toBe(cell(7, 10));
    const crowded = fight('5.2.1', 'wall-of-force', 5, [
      ['foe', dummy({ hp: 200 }), 8, 10],
      ['friend', dummy({ hp: 200 }), 7, 10],
    ]);
    raise(crowded, 'wall-of-force', 'panels', { points: [cell(8, 5), cell(8, 14)] });
    expect(fighterIn(crowded, 'foe').at).toBe(cell(9, 10));

    const shut = fight('5.2.1', 'wall-of-force', 5, [['foe', dummy({ hp: 200 }), 8, 10]]);
    for (let col = 0; col < COLS; col++) {
      for (const row of [9, 11]) shut.ground.cells[cell(col, row)] = GROUND.solid | GROUND.opaque;
    }
    shut.fighters[0].at = cell(2, 10);
    const lay = layWall(shut, fighterIn(shut, 'a'), shut.spellOf('wall-of-force')!, {
      points: [cell(4, 10), cell(13, 10)],
    });
    expect(lay.fault).toBe('cramped');
    const cast = raise(shut, 'wall-of-force', 'panels', { points: [cell(4, 10), cell(13, 10)] });
    expect(cast.some((beat) => beat.is === 'fade')).toBe(true);
    expect(shut.standing).toEqual([]);
    expect(fighterIn(shut, 'a').holding).toBeUndefined();
  });

  it('breaks a wall of stone into panels of so many hit points, thick or thin', () => {
    const thick = fight('5.1', 'wall-of-stone', 5);
    raise(thick, 'wall-of-stone', 'thick', { points: [cell(8, 5), cell(8, 14)] });
    expect(wallOf(thick, 'wall-of-stone').wall?.sections?.map(({ hp }) => hp)).toEqual([180, 180, 180, 180, 180]);
    const thin = fight('5.1', 'wall-of-stone', 5);
    raise(thin, 'wall-of-stone', 'thin', { points: [cell(8, 4), cell(8, 15)] });
    expect(wallOf(thin, 'wall-of-stone').wall?.sections?.map(({ hp }) => hp)).toEqual([90, 90, 90]);
  });

  it('comes to nothing where a prismatic wall would stand on anybody', () => {
    const battle = fight('5.2.1', 'prismatic-wall', 9, [['foe', dummy({ hp: 200 }), 8, 10]]);
    const cast = raise(battle, 'prismatic-wall', 'straight', { points: [cell(8, 5), cell(8, 14)] });
    expect(cast.some((beat) => beat.is === 'fade')).toBe(true);
    expect(battle.standing).toEqual([]);
    expect(fighterIn(battle, 'a').used['slot:9']).toBe(1);
  });

  it('lets a flier over a wall that is no dome, at twice its height more, and no lower over it than its top, out of the fire', () => {
    const flier = dummy({ hp: 200, speed: { walk: 30, fly: 60 } });
    const battle = fight('5.2.1', 'wall-of-fire', 4, [['foe', flier, 7, 10]]);
    raise(battle, 'wall-of-fire', 'straight', { points: [cell(8, 5), cell(8, 15)], side: 'right' });
    const foe = fighterIn(battle, 'foe');
    const reach = reachFor(battle, foe, 120);
    expect(reach.feet[cell(9, 10)]).toBe(50);
    expect(reach.stops(cell(8, 10))).toBe(false);
    expect(reach.stops(cell(9, 10))).toBe(true);
    const over = walk(battle, foe, [cell(7, 10), cell(8, 10), cell(9, 10)], 60, rolls());
    expect(harmTo(over, 'foe')).toEqual([]);
    expect(foe.at).toBe(cell(9, 10));

    battle.ground.ceiling = { high: 20, cells: { get: () => true } };
    foe.at = cell(7, 10);
    expect(reachFor(battle, foe, 120).feet[cell(9, 10)]).toBe(10);
    battle.ground.ceiling = { high: 25, cells: { get: () => true } };
    expect(reachFor(battle, foe, 120).feet[cell(9, 10)]).toBe(50);

    const force = fight('5.2.1', 'wall-of-force', 5, [['foe', flier, 10, 10]]);
    raise(force, 'wall-of-force', 'dome', { points: [cell(10, 10)] });
    const inside = reachFor(force, fighterIn(force, 'foe'), 120);
    expect(inside.feet[cell(14, 10)]).toBe(Infinity);

    const stone = fight('5.2.1', 'wall-of-stone', 5, [['foe', flier, 7, 10]]);
    raise(stone, 'wall-of-stone', 'thick', { points: [cell(8, 5), cell(8, 14)] });
    const climber = fighterIn(stone, 'foe');
    expect(reachFor(stone, climber, 120).feet[cell(9, 10)]).toBe(30);
    walk(stone, climber, [cell(7, 10), cell(8, 10)], 60, rolls());
    expect([climber.at, climber.up]).toEqual([cell(8, 10), 10]);

    const thorns = fight('5.2.1', 'wall-of-thorns', 6, [['foe', flier, 7, 10]]);
    raise(thorns, 'wall-of-thorns', 'straight', { points: [cell(8, 5), cell(8, 14)] });
    expect(reachFor(thorns, fighterIn(thorns, 'foe'), 120).feet[cell(9, 10)]).toBe(30);
  });

  it('lets a flier that is in the fire already out of it by the shortest way, and over the top of it for more', () => {
    const flier = dummy({ hp: 200, speed: { walk: 30, fly: 60 } });
    const battle = fight('5.2.1', 'wall-of-fire', 4, [['foe', flier, 7, 10]]);
    raise(battle, 'wall-of-fire', 'straight', { points: [cell(8, 5), cell(8, 15)], side: 'right' });
    const foe = fighterIn(battle, 'foe');
    foe.at = cell(8, 10);
    expect(reachFor(battle, foe, 120).feet[cell(9, 10)]).toBe(5);
    foe.up = 30;
    expect(reachFor(battle, foe, 120, 0, false, { aim: 0 }).feet[cell(9, 10)]).toBe(30);
  });

  it('is nothing to one on the ceiling it does not come up to, who goes about over it and stops there', () => {
    const battle = fight('5.2.1', 'wall-of-stone', 5, [['foe', dummy({ hp: 200 }), 7, 10]]);
    raise(battle, 'wall-of-stone', 'thick', { points: [cell(8, 5), cell(8, 14)] });
    battle.ground.ceiling = { high: 25, cells: { get: () => true } };
    const foe = fighterIn(battle, 'foe');
    const across = (): [number, boolean] => {
      const reach = reachFor(battle, foe, 30);
      return [reach.feet[cell(9, 10)], reach.stops(cell(8, 10))];
    };
    expect(across()[0]).toBe(Infinity);
    Object.assign(foe, { up: 20, overhead: true });
    expect(across()).toEqual([10, true]);
    foe.up = 5;
    expect(across()[0]).toBe(Infinity);
  });

  it('counts a step across a corner of a wall one walks through as going into it', () => {
    const battle = fight('5.2.1', 'wall-of-fire', 4, [['foe', dummy({ hp: 200 }), 6, 6]]);
    raise(battle, 'wall-of-fire', 'straight', { points: [cell(5, 5), cell(9, 9)], side: 'left' });
    const foe = fighterIn(battle, 'foe');
    foe.at = cell(7, 6);
    expect(harmTo(enterStanding(battle, foe, { at: cell(6, 6) }, rolls()), 'foe')).toEqual([]);
    const crossed = walk(battle, foe, [cell(7, 6), cell(6, 7)], 30, rolls());
    expect(harmTo(crossed, 'foe')).toEqual(['fire']);

    const thorns = fight('5.2.1', 'wall-of-thorns', 6, [['foe', dummy({ hp: 200 }), 7, 6]]);
    raise(thorns, 'wall-of-thorns', 'straight', { points: [cell(5, 5), cell(9, 9)] });
    expect(reachFor(thorns, fighterIn(thorns, 'foe'), 120).feet[cell(6, 7)]).toBe(20);

    const flier = dummy({ hp: 200, speed: { walk: 30, fly: 60 } });
    const high = fight('5.2.1', 'wall-of-fire', 4, [['foe', flier, 7, 6]]);
    raise(high, 'wall-of-fire', 'straight', { points: [cell(2, 2), cell(13, 13)], side: 'left' });
    expect(reachFor(high, fighterIn(high, 'foe'), 120).feet[cell(6, 7)]).toBe(45);
  });
});
