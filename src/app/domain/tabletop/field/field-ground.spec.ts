import { FIELD_ATMOSPHERE_IDS, FIELD_ATMOSPHERES } from '@axe/domain/tabletop/field/field-atmosphere';
import { planField } from '@axe/domain/tabletop/field/field-generator';
import {
  dressField,
  dressingsInSeason,
  type FieldDressing,
  fieldPaint,
  layTrail,
} from '@axe/domain/tabletop/field/field-ground';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { GROUND_PAINT_FULL } from '@axe/domain/tabletop/ground/ground-chunk-data';

const NATURAL = ['woodland', 'meadow', 'coast', 'marsh', 'snowfield', 'wasteland'] as const;
const GRIDS = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];

describe('what the land of open country wears', () => {
  it('is what its band wears, running into the next where one gives way to the other', () => {
    const paint = fieldPaint(
      {
        bands: [
          [12, 0, 0, 0],
          [0, 0, 0, 12],
        ],
      },
      { heightAt: (x) => x, cuts: [10, 20], span: 20 },
      null,
      GridType.SQUARE,
      1,
      ''
    );

    expect(paint(2, 5)).toEqual([12, 0, 0, 0]);
    expect(paint(18, 5)).toEqual([0, 0, 0, 12]);
    const between = Array.from({ length: 200 }, (_, at) => paint(8 + at / 50, 5));
    expect(between.some(([grass, , , sand]) => grass > 1 && sand > 1)).toBe(true);
    for (const [grass, , , sand] of between) expect(grass + sand).toBeCloseTo(12);
  });

  it('names what every band wears, and no more than ground may be painted', () => {
    for (const id of FIELD_ATMOSPHERE_IDS) {
      const { bands, wear } = FIELD_ATMOSPHERES[id];
      if (!wear) continue;
      expect(wear.bands, id).toHaveLength(bands.length);
      const all = [...wear.bands, ...(wear.mottles ?? []).map(({ wears }) => wears), wear.trail?.wears ?? [0]];
      for (const shares of all) {
        expect(
          shares.reduce((sum: number, share) => sum + share, 0),
          id
        ).toBeLessThanOrEqual(GROUND_PAINT_FULL);
      }
    }
  });

  it.each(NATURAL)('is painted all over the board of a %s, on every grid, the same for the same seed', (atmosphere) => {
    for (const gridType of GRIDS) {
      const asked = { atmosphere, size: 30, density: 50, seed: 11, relief: 2, gridType };
      const { layout } = planField(asked);

      expect(layout.relief!.paint!.some((share) => share > 0)).toBe(true);
      expect(planField(asked).layout.relief!.paint).toEqual(layout.relief!.paint);
    }
  });
});

describe('a trail across the land', () => {
  it('runs from side to side over dry ground alone', () => {
    const size = { width: 30, height: 20 };
    const isDry = (_x: number, y: number) => y >= 10;
    const trail = layTrail(size, 2, 3, isDry)!;

    const worn: number[][] = [];
    for (let y = 0; y < size.height; y++) for (let x = 0; x < size.width; x++) if (trail(x, y) < 1) worn.push([x, y]);
    expect(worn.every(([x, y]) => isDry(x, y))).toBe(true);
    expect(new Set(worn.map(([x]) => x)).size).toBe(size.width);
  });

  it('is laid nowhere where there is no dry way across', () => {
    expect(layTrail({ width: 30, height: 20 }, 2, 3, (x, y) => x % 9 !== 4 && y % 7 !== 3)).toBeNull();
  });

  it('is kept clear of whatever grows', () => {
    const { layout } = planField({ atmosphere: 'woodland', size: 40, density: 100, seed: 2024 });

    expect(layout.props.filter((prop) => prop === 'clearing').length).toBeGreaterThan(layout.width);
    for (const { x, y, prop } of layout.objects) {
      if (prop === 'tree') expect(layout.props[y * layout.width + x]).toBe('tree');
    }
  });
});

describe('the effects laid over the land', () => {
  const size = { width: 20, height: 12 };
  const grass = { kind: 'grass', bands: [1], share: 0.3, across: 3, density: 0.5, most: 6 } as const;
  const bandOf = (index: number) => (index % size.width < 10 ? 0 : 1);

  it('lie over open cells of their own bands, in no more areas than asked, more of them the more grows', () => {
    const cellsAt = (growth: number, most: number = grass.most) =>
      dressField([{ ...grass, most }], size, bandOf, (index) => index % 7 !== 0, growth, GridType.SQUARE, 5);
    const areaOf = (laid: ReturnType<typeof cellsAt>) => laid.reduce((sum, { rect }) => sum + rect.w * rect.h, 0);

    expect(cellsAt(1).length).toBeLessThanOrEqual(6);
    for (const { rect, kind } of cellsAt(1, 99)) {
      expect(kind).toBe('grass');
      for (let y = rect.y; y < rect.y + rect.h; y++) {
        for (let x = rect.x; x < rect.x + rect.w; x++) {
          expect(x).toBeGreaterThanOrEqual(10);
          expect((y * size.width + x) % 7).not.toBe(0);
        }
      }
    }
    expect(cellsAt(0)).toEqual([]);
    expect(areaOf(cellsAt(2, 99))).toBeGreaterThan(areaOf(cellsAt(1, 99)));
  });

  it('are gone under the snow, and in autumn past their flower, the grass dry', () => {
    const flowers = { ...grass, kind: 'flowers' } as const;
    const whirl = { ...grass, kind: 'whirlwind' } as const;
    const kindsIn = (season: '' | 'autumn' | 'winter') =>
      dressingsInSeason<FieldDressing>([grass, flowers, whirl], season).map(({ kind }) => kind);

    expect(kindsIn('')).toEqual(['grass', 'flowers', 'whirlwind']);
    expect(kindsIn('autumn')).toEqual(['grass', 'whirlwind']);
    expect(kindsIn('winter')).toEqual(['whirlwind']);
    expect(dressingsInSeason<FieldDressing>([grass], 'autumn')[0].color).toBeTruthy();
  });

  it('hurt nobody and slow nobody', () => {
    const { blocks, layout } = planField({ atmosphere: 'meadow', size: 40, density: 50, seed: 3 });

    expect(layout.dressings.length).toBeGreaterThan(0);
    expect(blocks.ambiences).toEqual(expect.arrayContaining([...layout.dressings]));
    expect(blocks.slows).toBeUndefined();
    expect(blocks.harms).toBeUndefined();
    expect(blocks.paint.every(({ kind }) => kind === 'floor')).toBe(true);
  });
});

describe('snow on a field', () => {
  it('lies over the land in winter, and over a snowfield the year round, but over no open water', () => {
    const tintsOf = (atmosphere: 'woodland' | 'snowfield' | 'coast', season: '' | 'winter') =>
      planField({ atmosphere, size: 30, density: 50, seed: 7, season });

    expect(tintsOf('woodland', '').blocks.tints).toBeUndefined();
    expect(tintsOf('woodland', '').atmosphere.weatherKind).toBe('sunbeams');
    expect(tintsOf('woodland', 'winter').atmosphere.weatherKind).toBe('snow');
    expect(tintsOf('snowfield', '').blocks.tints!.length).toBeGreaterThan(0);
    const { blocks, layout, atmosphere } = tintsOf('coast', 'winter');
    for (const { rect } of blocks.tints!) {
      for (let y = rect.y; y < rect.y + rect.h; y++) {
        for (let x = rect.x; x < rect.x + rect.w; x++) {
          expect(atmosphere.bands[layout.ground[y * layout.width + x]].water).toBeUndefined();
        }
      }
    }
  });
});
