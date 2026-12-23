import { openGround } from '@axe/domain/rules5e/battle-ground';
import { placesChosen } from '@axe/domain/rules5e/choose-places';
import { coversOf, placesFit } from '@axe/domain/rules5e/places';
import { battleOf, casterOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

const COLS = 40;
const at = (col: number, row: number): number => row * COLS + col;

type Worth = readonly [col: number, row: number, worth: number];

/**
 * Where a spell is put by its caster out of some aims, with somebody worth so much at some cells and every other cell
 * worth as much as the rest, and only some cells open to it where those are told.
 */
function chosen(
  spell: 'fire-storm' | 'meteor-swarm',
  aims: readonly number[],
  worths: readonly Worth[],
  { rest = 0, open }: { rest?: number; open?: readonly number[] } = {}
): { points: number[]; covers: number[][]; isFit: boolean } {
  const level = spell === 'fire-storm' ? 7 : 9;
  const battle = battleOf(
    [
      ['a', casterOf({ [spell]: level }), 2, 10],
      ...worths.map(([col, row], nth) => [`one${nth}`, dummy(), col, row] as const),
    ],
    { edition: '5.2.1', ground: openGround(COLS, 20) }
  );
  const caster = fighterIn(battle, 'a');
  const cast = battle.spellOf(spell)!;
  const covered = (one: number): number[] => coversOf(battle.ground.grid, cast, level, one);
  const worthAt = new Map(worths.map(([col, row, worth]) => [at(col, row), worth]));
  const points = placesChosen(battle, caster, cast, level, {
    aims,
    worthOf: (ones) => [...new Set(ones.flatMap(covered))].reduce((sum, cell) => sum + (worthAt.get(cell) ?? rest), 0),
    isBarred: (one) => open !== undefined && !open.includes(one),
  });
  return { points, covers: points.map(covered), isFit: placesFit(battle, caster, cast, level, points) };
}

describe('where a spell that comes in several places is put by one left to itself', () => {
  it('begins where there is the most to be had, of the cells it may be put at', () => {
    const [low, high, best] = [at(10, 4), at(20, 10), at(30, 16)];
    const worths: Worth[] = [
      [10, 4, 2],
      [20, 10, 5],
      [30, 16, 9],
    ];
    expect(chosen('meteor-swarm', [low, high, best], worths).points.slice(0, 3)).toEqual([best, high, low]);
    const open = [low, high, at(20, 11), at(20, 12)];
    expect(chosen('meteor-swarm', [low, high, best], worths, { open }).points.slice(0, 2)).toEqual([high, low]);
  });

  it('puts those there have to be more of than do any good beside the others, rather than on a friend', () => {
    const [foe, other, friend] = [at(10, 4), at(20, 10), at(30, 16)];
    const { points, isFit } = chosen(
      'meteor-swarm',
      [foe, friend, other],
      [
        [10, 4, 5],
        [20, 10, 2],
        [30, 16, -3],
      ]
    );
    expect([points.slice(0, 2), points.length, points.includes(friend), isFit]).toEqual([[foe, other], 4, false, true]);
  });

  it('is put nowhere where the rest of them do more harm than good, nor where there is no room for them', () => {
    const [foe, other] = [at(10, 4), at(20, 10)];
    const worths: Worth[] = [
      [10, 4, 5],
      [20, 10, 2],
    ];
    expect(chosen('meteor-swarm', [foe, other], worths, { rest: -4 }).points).toEqual([]);
    expect(chosen('meteor-swarm', [foe, other], worths, { open: [foe, other] }).points).toEqual([]);
    expect(chosen('meteor-swarm', [], worths).points).toEqual([]);
  });

  it('reaches out first to whoever is worth the most of those as near', () => {
    const { points, covers, isFit } = chosen(
      'fire-storm',
      [at(10, 10)],
      [
        [10, 10, 9],
        [12, 10, 2],
        [9, 10, 7],
      ]
    );
    expect([points.length, covers[1].includes(at(9, 10)), covers[2].includes(at(12, 10)), isFit]).toEqual([
      3,
      true,
      true,
      true,
    ]);
  });

  it('lays no cube over another to get at somebody it gets at no other way', () => {
    const friends = [10, 11, 12].map((col): Worth => [col, 13, -3]);
    const { points, covers, isFit } = chosen(
      'fire-storm',
      [at(10, 10)],
      [[10, 10, 9], [13, 10, 9], [11, 12, 5], ...friends]
    );
    expect([points.length, covers.flat().includes(at(13, 10)), isFit]).toEqual([2, true, true]);
  });

  it('goes no way to somebody that would come back over itself', () => {
    const [first, second, third, last] = [at(10, 10), at(12, 10), at(14, 11), at(13, 9)];
    const worths: Worth[] = [
      [10, 10, 9],
      [14, 9, 9],
    ];
    expect(chosen('fire-storm', [first], worths, { open: [first, second, third, last] }).points).toEqual([first]);
    const round = at(11, 8);
    expect(chosen('fire-storm', [first], worths, { open: [first, second, third, last, round] }).points).toEqual([
      first,
      round,
      last,
    ]);
  });
});
