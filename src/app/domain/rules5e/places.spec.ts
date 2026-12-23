import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import {
  doByHand,
  foundBy,
  type HandOrder,
  handUsesOf,
  likeliestPlaces,
  takenAtPlaces,
  takenIn,
} from '@axe/domain/rules5e/hand';
import {
  areBeside,
  caughtOver,
  cellsOver,
  coversOf,
  placeOver,
  placesFit,
  strayPlaces,
} from '@axe/domain/rules5e/places';
import type { Creature, CreatureTrait, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { kegAt } from '@axe/domain/rules5e/snares';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 40;
const at = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const SCULPT: CreatureTrait = { name: 'Sculpt Spells', text: '', does: 'sculptSpells' };

type Placed = readonly [id: string, col: number, row: number, creature?: Creature];

/** A caster of a spell at the near end of a hall, with others about. */
function hall(edition: RulesEdition, spell: string, slot: number, others: readonly Placed[], traits?: CreatureTrait[]) {
  const caster = casterOf({ [spell]: slot }, traits ? { traits } : {});
  return battleOf(
    [['a', caster, 2, 10], ...others.map(([id, col, row, one]) => [id, one ?? dummy({ hp: 200 }), col, row] as const)],
    { edition, ground: openGround(COLS, 20) }
  );
}

const useOf = (battle: Battle, way?: string) =>
  handUsesOf(battle, fighterIn(battle, 'a')).find((one) => one.sort === 'spell' && (!way || one.way === way))!;
const byHand = (battle: Battle, order: Omit<HandOrder, 'key'>, way?: string): Beat[] | null =>
  doByHand(battle, fighterIn(battle, 'a'), { key: useOf(battle, way).key, ...order }, rolls());
const hurtBy = (battle: Battle, points: readonly number[], way?: string): string[] => {
  byHand(battle, { points }, way);
  return battle.fighters.filter((one) => one.hp < one.maxHp).map(({ id }) => id);
};
const bestOf = (battle: Battle): readonly number[] => {
  const a = fighterIn(battle, 'a');
  return bestAim(battle, a, foundBy(battle, a, useOf(battle).key)!.use!, temperOf(a)).aim.points ?? [];
};

describe('a storm of fire laid out of cubes', () => {
  const storm = (edition: RulesEdition, ...others: Placed[]) => hall(edition, 'fire-storm', 7, others);
  const fits = (battle: Battle, points: readonly number[]): boolean =>
    placesFit(battle, fighterIn(battle, 'a'), battle.spellOf('fire-storm')!, 7, points);

  it('takes one cube up to ten, each with a face on another by the older book and touching another by the newer', () => {
    const [older, newer] = BOOKS.map((edition) => storm(edition));
    const row = Array.from({ length: 11 }, (_, nth) => at(4 + nth * 2, 10));
    for (const battle of [older, newer]) {
      expect([row.slice(0, 1), row.slice(0, 10), row, []].map((points) => fits(battle, points))).toEqual([
        true,
        true,
        false,
        false,
      ]);
      expect(useOf(battle)).toMatchObject({ asks: 'places', most: 10 });
    }
    const beside = [at(4, 10), at(6, 11)];
    const cornered = [at(4, 10), at(6, 12)];
    const apart = [at(4, 10), at(7, 10)];
    const pairs = [...[at(4, 10), at(6, 10)], ...[at(20, 2), at(20, 4)]];
    expect([beside, cornered, apart, pairs].map((points) => fits(older, points))).toEqual([true, false, false, true]);
    expect([beside, cornered, apart, pairs].map((points) => fits(newer, points))).toEqual([true, true, false, true]);
  });

  it('lays no cube over another, nor in a wall, nor past its range', () => {
    const [battle, walled] = [storm('5.2.1'), storm('5.2.1')];
    walled.ground.cells[at(10, 10)] = GROUND.solid | GROUND.opaque;
    const asked = [[at(4, 10), at(5, 10)], [at(10, 10)], [at(32, 10)], [at(33, 10)], [at(32, 10), at(34, 10)]];
    expect(asked.map((points) => fits(walled, points))).toEqual([false, false, false, false, false]);
    expect(asked.map((points) => fits(battle, points))).toEqual([false, true, true, false, false]);
    expect(fits(battle, [at(4, 10), at(5, 10), at(4, 12)])).toBe(false);
  });

  it('has a cube over another be against it no more than one far off is', () => {
    const { ground, spellOf } = storm('5.2.1');
    const spell = spellOf('fire-storm')!;
    const isBeside = (other: number): boolean => areBeside(ground.grid, spell, 7, at(4, 10), other);
    expect([at(5, 10), at(5, 11), at(6, 10), at(7, 10)].map(isBeside)).toEqual([false, false, true, false]);
    expect(strayPlaces(ground.grid, spell, 7, [at(4, 10), at(5, 10)])).toEqual([at(4, 10), at(5, 10)]);
  });

  it.each(BOOKS)('burns whoever is in any of the cubes, once and all alike, and nobody else (%s)', (edition) => {
    const battle = storm(edition, ['foe1', 6, 10], ['foe2', 9, 11], ['foe3', 8, 9], ['b', 10, 10], ['foe4', 7, 12]);
    const [use, ...then] = byHand(battle, { points: [at(6, 10), at(8, 10)] })!;
    expect(use).toMatchObject({ is: 'use', aim: at(6, 10), points: [at(6, 10), at(8, 10)] });
    expect(use.is === 'use' && [...use.cells!].sort((a, b) => a - b)).toEqual(
      [6, 7, 8, 9].flatMap((col) => [at(col, 10), at(col, 11)]).sort((a, b) => a - b)
    );
    const dealt = ['foe1', 'foe2'].map((id) => dealtTo(then, id)['fire']);
    expect(dealt[0]).toBeGreaterThan(0);
    expect(dealt[1]).toBe(dealt[0]);
    expect(['foe3', 'foe4', 'b'].map((id) => dealtTo(then, id))).toEqual([{}, {}, {}]);
  });

  it('is asked in the older book alone whether it burns plants, and leaves them be where it does not', () => {
    const plant = dummy({ type: 'plant', hp: 200 });
    const with1 = (): Battle => storm('5.1', ['foe1', 6, 10], ['foe2', 7, 11, plant]);
    expect(
      handUsesOf(with1(), fighterIn(with1(), 'a')).flatMap(({ name, way }) => (name === 'fire-storm' ? [way] : []))
    ).toEqual(['plants-burn', 'plants-spared']);
    expect(hurtBy(with1(), [at(6, 10)], 'plants-burn')).toEqual(['foe1', 'foe2']);
    expect(hurtBy(with1(), [at(6, 10)], 'plants-spared')).toEqual(['foe1']);
    expect(useOf(storm('5.2.1')).way).toBeUndefined();
  });

  it('is laid by a caster left to itself from foe to foe, round a friend between them', () => {
    const battle = storm('5.2.1', ['foe1', 10, 10], ['b', 13, 10], ['b2', 13, 11], ['foe2', 16, 10], ['foe3', 16, 13]);
    const points = bestOf(battle);
    expect(fits(battle, points)).toBe(true);
    expect(hurtBy(battle, points)).toEqual(['foe1', 'foe2', 'foe3']);
  });

  it('reaches out to nobody past the cubes there are', () => {
    const battle = storm('5.2.1', ['foe1', 6, 10], ['foe2', 30, 10]);
    expect(bestOf(battle).length).toBe(1);
  });

  it('covers as many cells each way as a cube is long, from the cell it is put at on', () => {
    const { ground, spellOf } = storm('5.2.1');
    const spell = spellOf('fire-storm')!;
    const covered = (cell: number): number[] => coversOf(ground.grid, spell, 7, cell);
    expect(covered(at(4, 4))).toEqual([at(4, 4), at(5, 4), at(4, 5), at(5, 5)]);
    expect(covered(at(COLS - 1, 19))).toEqual([at(COLS - 1, 19)]);
    const longer = { ...spell, area: { ...spell.area!, size: 20 } };
    expect(coversOf(ground.grid, longer, 7, at(0, 0))).toEqual(
      [0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => at(col, row)))
    );
  });

  it('is begun by hand where it does the most good', () => {
    const battle = storm('5.2.1', ['foe', 12, 10], ['foe2', 20, 10]);
    const a = fighterIn(battle, 'a');
    const use = foundBy(battle, a, useOf(battle).key)!.use!;
    expect([likeliestPlaces(battle, a, use), bestOf(battle).length > 0]).toEqual([bestOf(battle), true]);
  });

  it('is told with what goes up at the fire of it', () => {
    const battle = storm('5.2.1', ['foe', 15, 10]);
    const a = fighterIn(battle, 'a');
    const caughtAt = (point: number): string[] =>
      takenAtPlaces(battle, a, useOf(battle).key, [point])!.caught.map(({ who }) => who);
    expect(caughtAt(at(12, 10))).toEqual([]);
    battle.snares = [kegAt('keg', at(13, 10), 0)];
    expect(caughtAt(at(12, 10))).toEqual(['foe']);
  });

  it('is laid by one left to itself on nobody about who is no part of the fight', () => {
    const battle = storm('5.2.1', ['foe', 12, 10]);
    const around = [at(13, 9), at(13, 10), at(13, 11)];
    const laidOn = (): number[] =>
      bestOf(battle).flatMap((point) => coversOf(battle.ground.grid, battle.spellOf('fire-storm')!, 7, point));
    expect([laidOn().includes(at(12, 10)), laidOn().some((cell) => around.includes(cell))]).toEqual([true, true]);
    battle.about = around.map((cell, nth) => ({ ...fighterIn(battle, 'foe'), id: `about${nth}`, at: cell }));
    expect([laidOn().includes(at(12, 10)), laidOn().some((cell) => around.includes(cell))]).toEqual([true, false]);
  });
});

describe('a swarm of meteors', () => {
  const swarm = (edition: RulesEdition, ...others: Placed[]) => hall(edition, 'meteor-swarm', 9, others);
  const FOUR = [at(12, 10), at(20, 10), at(28, 10), at(36, 10)];

  it.each(BOOKS)('comes down at four different points, no fewer (%s)', (edition) => {
    const battle = swarm(edition, ['foe', 12, 10]);
    expect(useOf(battle)).toMatchObject({ asks: 'places', most: 4 });
    for (const points of [FOUR.slice(0, 3), [...FOUR.slice(0, 3), FOUR[0]], [...FOUR, at(30, 2)]]) {
      expect(byHand(battle, { points })).toBeNull();
    }
    expect(byHand(battle, { at: FOUR[0] })).toBeNull();
    expect(byHand(battle, { points: FOUR })).not.toBeNull();
  });

  it('takes up the cell of each of its points alone, and tells each cell of its spheres once', () => {
    const battle = swarm('5.2.1');
    const { ground, fighters } = battle;
    const spell = battle.spellOf('meteor-swarm')!;
    const under = (cell: number): number | undefined => placeOver(ground.grid, spell, 9, FOUR, cell);
    expect([at(12, 10), at(13, 10), at(20, 10)].map(under)).toEqual([at(12, 10), undefined, at(20, 10)]);
    const cells = cellsOver(ground, spell.area!, fighters[0], FOUR);
    expect(cells.length).toBe(new Set(cells).size);
    expect(caughtOver(battle, fighters[0], spell.area!, FOUR, spell, false).cells).toEqual(cells);
  });

  it('comes down nowhere its caster does not see', () => {
    const battle = swarm('5.2.1');
    battle.ground.cells[FOUR[3]] = GROUND.dark;
    const a = fighterIn(battle, 'a');
    const isTaken = (points: readonly number[]): boolean =>
      placesFit(battle, a, battle.spellOf('meteor-swarm')!, 9, points);
    expect([isTaken(FOUR), isTaken([...FOUR.slice(0, 3), at(34, 10)])]).toEqual([false, true]);
  });

  it.each(BOOKS)('catches one in several of its spheres once, with both kinds of its harm (%s)', (edition) => {
    const tough = dummy({ hp: 400 });
    const battle = swarm(edition, ['foe', 16, 10, tough]);
    const beats = byHand(battle, { points: FOUR })!;
    expect(beats.filter((beat) => beat.is === 'save' && beat.who === 'foe')).toHaveLength(1);
    expect(Object.keys(dealtTo(beats, 'foe')).sort()).toEqual(['bludgeoning', 'fire']);
  });

  it('has cover told from the nearest of the spheres that catch one', () => {
    const battle = swarm('5.2.1', ['foe', 20, 4, dummy({ hp: 400 })]);
    battle.ground.cells[at(16, 3)] = GROUND.solid | GROUND.opaque;
    const bonusOf = (points: readonly number[]): number => {
      const beats = byHand({ ...battle, fighters: structuredClone(battle.fighters) }, { points }) ?? [];
      const save = beats.find((beat) => beat.is === 'save' && beat.who === 'foe');
      return save?.is === 'save' ? (save.roll?.bonus ?? 0) : NaN;
    };
    const far = [at(12, 0), at(12, 1), at(12, 2), at(12, 3)];
    expect(bonusOf(far)).toBeGreaterThan(0);
    expect(bonusOf([...far.slice(0, 3), at(22, 4)])).toBe(0);
  });

  it('spares those an evoker picks of all it catches at any of its points', () => {
    const others: Placed[] = [
      ['foe', 12, 10],
      ['b', 13, 10],
      ['c', 36, 10],
    ];
    const battle = hall('5.2.1', 'meteor-swarm', 9, others, [SCULPT]);
    const a: Fighter = fighterIn(battle, 'a');
    const { key, picks } = useOf(battle);
    expect(picks).toEqual({ by: 'spare', most: 10 });
    expect(takenIn(battle, a, { key, points: FOUR, spared: ['b'] }, a.at).sort()).toEqual(['c', 'foe']);
    byHand(battle, { points: FOUR, spared: ['b'] });
    expect(battle.fighters.filter((one) => one.hp < one.maxHp).map(({ id }) => id)).toEqual(['foe', 'c']);
  });

  it('is put by a caster left to itself at four points, on as many foes as it gets and on no friend', () => {
    const battle = swarm('5.2.1', ['foe1', 14, 3], ['foe2', 36, 16], ['b', 2, 12]);
    const points = bestOf(battle);
    expect(new Set(points).size).toBe(4);
    expect(hurtBy(battle, points)).toEqual(['foe1', 'foe2']);
  });
});
