import type { SpellSeen } from '@axe/domain/rules5e/standing-looks';
import { SPELL_SIGNS } from '@axe/domain/rules5e/standing-looks';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { signMarks } from '@axe/features/dungeon-run/standing-marks/spell-signs';
import { standingLayers } from '@axe/features/dungeon-run/standing-marks/standing-floors';
import type { FloorMark } from '@axe/ui/tabletop/floor-marks';

const GRID = cellGridOf(10, 10, 50, GridType.SQUARE);
const seenAs = (over: Partial<SpellSeen>): SpellSeen => ({
  id: 'x',
  spell: 'x',
  from: 'a',
  turns: 1,
  walls: [],
  floors: [],
  signs: [],
  breaks: [],
  cells: [],
  ...over,
});
const strokesOf = (marks: readonly FloorMark[]) =>
  marks.flatMap((mark) => (mark.kind !== 'text' && mark.stroke ? [mark.stroke] : []));

describe('standingLayers', () => {
  it('fills the ground in and draws a line round it where it is told one', () => {
    const area = { cells: [11, 12], colour: '#112233', opacity: 0.3 };
    const [plain] = standingLayers(GRID, [seenAs({ floors: [area] })], () => 0);
    expect(plain.marks).toHaveLength(2);
    expect(strokesOf(plain.marks)).toEqual([]);
    const [edged] = standingLayers(GRID, [seenAs({ floors: [{ ...area, edge: 'broken', rim: '#ffffff' }] })], () => 0);
    expect(strokesOf(edged.marks)).toHaveLength(6);
    expect(strokesOf(edged.marks)[0]).toMatchObject({ colour: '#ffffff', dash: [10, 7] });
  });

  it('lays the ground at each height on a layer of its own', () => {
    const area = { cells: [11, 12], colour: '#112233', opacity: 0.3 };
    const layers = standingLayers(GRID, [seenAs({ floors: [area] })], (cell) => (cell === 11 ? 0 : 50));
    expect(layers.map(({ heightPx }) => heightPx)).toEqual([2, 52]);
  });

  it('draws the picture of something in the middle of the space it is over, in a frame round that', () => {
    const sign = { sign: 'shield' as const, at: 22, span: 2, colour: '#ffcc00', framed: true as const };
    const layers = standingLayers(GRID, [seenAs({ signs: [sign] })], () => 0);
    expect(strokesOf(layers[0].marks)).toHaveLength(8);
    const points = layers[1].marks.flatMap((mark) => (mark.kind === 'line' ? mark.points : []));
    const across = points.map(({ x }) => x);
    expect((Math.min(...across) + Math.max(...across)) / 2).toBeCloseTo(150);
  });
});

describe('signMarks', () => {
  it.each(SPELL_SIGNS)('draws a %s within the space it is over, dark under its own colour', (sign) => {
    const marks = signMarks(sign, { x: 100, y: 100 }, 50, '#ff0000');
    const points = marks.flatMap((mark) => (mark.kind === 'line' ? mark.points : []));
    expect(points.length).toBeGreaterThan(3);
    expect(points.every(({ x, y }) => Math.abs(x - 100) <= 25 && Math.abs(y - 100) <= 25)).toBe(true);
    const strokes = strokesOf(marks);
    expect(strokes).toHaveLength(marks.length);
    expect(strokes[0].widthPx).toBeGreaterThan(strokes[strokes.length - 1].widthPx);
    expect(strokes[strokes.length - 1].colour).toBe('#ff0000');
  });
});
