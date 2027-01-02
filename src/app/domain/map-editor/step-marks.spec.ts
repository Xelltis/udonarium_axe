import { stepMarksOf } from '@axe/domain/map-editor/step-marks';
import { groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import type { GroundTread } from '@axe/domain/tabletop/ground/ground-treads';
import { layTreads, overlaid, type TreadPlace } from '@axe/domain/tabletop/ground/tread-laying';

/** The treads of a box of cells. */
function* placesIn(x0: number, y0: number, x1: number, y1: number): Generator<TreadPlace> {
  for (let b = y0 * 4; b < y1 * 4; b++) for (let a = x0 * 4; a < x1 * 4; a++) yield [a, b];
}
const flat = (height: number): GroundTread => ({ height, face: 'rock', dressed: false });

describe('stepMarksOf()', () => {
  it('writes the height of each stretch once, in the middle of it', () => {
    const low = layTreads([], placesIn(2, 2, 6, 4), () => flat(1.5));
    const both = overlaid(
      low,
      layTreads(low, placesIn(10, 2, 12, 4), () => flat(-1))
    );
    const marks = stepMarksOf(groundSurfaceOf(both).treads!);
    expect(marks).toEqual([
      { kind: 'height', x: 4, y: 3, height: 1.5 },
      { kind: 'height', x: 11, y: 3, height: -1 },
    ]);
  });

  it('is told of a terrace as wide as a great map in no more than a moment', () => {
    const wide = layTreads([], placesIn(2, 2, 102, 102), () => flat(2));
    expect(stepMarksOf(groundSurfaceOf(wide).treads!)).toEqual([{ kind: 'height', x: 52, y: 52, height: 2 }]);
  }, 5000);

  it('is told of a slope as wide as a great map, whose treads are too many to be given at once', () => {
    const wide = layTreads([], placesIn(0, 0, 100, 100), (a) => ({ ...flat(a / 100), sloped: true }));
    const [mark] = stepMarksOf(groundSurfaceOf(wide).treads!);
    expect(mark).toMatchObject({ kind: 'climb', way: { x: 1, y: 0 }, length: 100 });
  }, 8000);

  it('writes it where there is the most room, beside a stair that cuts into the stretch', () => {
    const pit = [...placesIn(0, 0, 6, 6)].filter(([a, b]) => a < 12 || b < 10 || b >= 14);
    const [mark] = stepMarksOf(groundSurfaceOf(layTreads([], pit, () => flat(-1))).treads!);
    expect(mark.x).toBeLessThan(2.5);
  });

  it('writes it on the ground it is of, where the middle of that lies outside it', () => {
    const ring = [...placesIn(0, 0, 8, 8)].filter(([a, b]) => a < 4 || b < 4 || a >= 28 || b >= 28);
    const [mark] = stepMarksOf(groundSurfaceOf(layTreads([], ring, () => flat(1))).treads!);
    expect(ring).toContainEqual([Math.floor(mark.x * 4), Math.floor(mark.y * 4)]);
  });

  it.each([
    ['a stair', { dressed: true }],
    ['a slope', { dressed: false, sloped: true }],
    ['a slope that is paved', { dressed: true, sloped: true }],
  ])('tells which way %s climbs and how far it goes', (_, look) => {
    const chunks = layTreads([], placesIn(2, 2, 4, 6), (_a, b) => ({ ...flat((24 - b) / 8), ...look }));
    const [mark, ...others] = stepMarksOf(groundSurfaceOf(chunks).treads!);
    expect(others).toEqual([]);
    expect(mark).toMatchObject({ kind: 'climb', x: 3, y: 4, way: { x: 0, y: -1 }, length: 4 });
  });

  it('writes it in the middle of a stretch in the corner of the board, counting nothing past the rim', () => {
    const corner = layTreads([], placesIn(0, 0, 2, 2), () => flat(1));
    expect(stepMarksOf(groundSurfaceOf(corner).treads!)).toEqual([{ kind: 'height', x: 1, y: 1, height: 1 }]);
  });

  it('says nothing of a scrap too small to write on, nor of ground levelled to the board', () => {
    const chunks = layTreads([], [...placesIn(2, 2, 6, 4)], () => flat(0));
    const scrap = overlaid(
      chunks,
      layTreads(chunks, [[40, 40]], () => flat(2))
    );
    expect(stepMarksOf(groundSurfaceOf(scrap).treads!)).toEqual([]);
  });
});
