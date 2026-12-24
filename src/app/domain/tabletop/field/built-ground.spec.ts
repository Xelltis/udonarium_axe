import { FIELD_ATMOSPHERE_IDS, FIELD_ATMOSPHERES } from '@axe/domain/tabletop/field/field-atmosphere';
import { type FieldPlan, planField } from '@axe/domain/tabletop/field/field-generator';
import { withoutPaintOn } from '@axe/domain/tabletop/field/field-layout';
import type { FieldSeason } from '@axe/domain/tabletop/field/field-models';
import { houseFloorsOf, houseWallsOf } from '@axe/domain/tabletop/field/house-floors';
import { SETTLEMENT_ZONES } from '@axe/domain/tabletop/field/settlement-layout';
import { cellCenterOf, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { GROUND_PAINT_FULL, GROUND_PAINT_LAYERS } from '@axe/domain/tabletop/ground/ground-chunk-data';

const BUILT = FIELD_ATMOSPHERE_IDS.filter((id) => FIELD_ATMOSPHERES[id].built);
const GRIDS = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];

function planOf(atmosphere: (typeof BUILT)[number], gridType = GridType.SQUARE, season: FieldSeason = ''): FieldPlan {
  return planField({ atmosphere, size: 30, density: 50, seed: 11, relief: 2, gridType, season });
}

/** How much of any paint the middle of each cell of a board wears. */
function wornAt({ layout }: FieldPlan, gridType = GridType.SQUARE): number[] {
  const { width, height } = layout;
  const { paint, columns } = layout.relief!;
  const grid = cellGridOf(width, height, 1, gridType);
  const layers = GROUND_PAINT_LAYERS.length;
  return Array.from(layout.ground, (_, index) => {
    const { x, y } = cellCenterOf(grid, index);
    const at = (Math.round(y * 2) * columns + Math.round(x * 2)) * layers;
    return paint!.subarray(at, at + layers).reduce((sum, share) => sum + share, 0);
  });
}

describe('what the ground of a built place wears', () => {
  it('is told of for every village, fort and town of the country and for the streets of a city', () => {
    expect(BUILT).toEqual(['city', 'slum', 'dump', 'village', 'barbarianFort', 'stoneFort', 'castleTown']);
  });

  it('is told band by band, no more of it than ground may be painted with, and snow by the band as well', () => {
    for (const id of BUILT) {
      const { bands, built } = FIELD_ATMOSPHERES[id];
      const known = Object.keys(built!.grounds).map(Number);
      expect(built!.snow, id).toHaveLength(bands.length);
      expect(
        [...known, ...built!.mottles.flatMap(({ on }) => on)].every((band) => band < bands.length),
        id
      ).toBe(true);
      const { grounds, mottles } = built!;
      for (const shares of [...known.map((band) => grounds[band]!), ...mottles.map(({ wears }) => wears)]) {
        expect(
          shares.reduce((sum, share) => sum + share, 0),
          id
        ).toBeLessThanOrEqual(GROUND_PAINT_FULL);
      }
    }
  });

  it('is grass over open ground and nothing over a floor, on every grid, the same for the same seed', () => {
    for (const gridType of GRIDS) {
      const plan = planOf('village', gridType);
      const worn = wornAt(plan, gridType);
      const walls = houseWallsOf(plan.layout.settlement!, plan.layout.width);
      const inZone = (zone: number) => worn.filter((_, index) => plan.layout.ground[index] === zone && !walls[index]);

      expect(Math.min(...inZone(SETTLEMENT_ZONES.ground))).toBeGreaterThan(5);
      expect(Math.min(...inZone(SETTLEMENT_ZONES.road))).toBeGreaterThan(5);
      expect(Math.max(...inZone(SETTLEMENT_ZONES.floor))).toBe(0);
      expect(Math.max(...worn.filter((_, index) => walls[index]))).toBe(0);
      expect(planOf('village', gridType).layout.relief!.paint).toEqual(plan.layout.relief!.paint);
    }
  });

  it('leaves the lots a house of a town stands on as they are', () => {
    const plan = planOf('city');
    const worn = wornAt(plan);
    const built = plan.layout.props.flatMap((prop, index) => (prop === 'building' ? [worn[index]] : []));

    expect(Math.max(...built)).toBe(0);
    expect(Math.max(...worn)).toBeGreaterThan(5);
  });

  it('shows through the snow of a winter, which lies on everything out of doors and under no roof', () => {
    const [summer, winter] = (['', 'winter'] as const).map((season) => planOf('village', GridType.SQUARE, season));
    const total = (plan: FieldPlan) => wornAt(plan).reduce((sum, worn) => sum + worn, 0);
    const snowed = new Uint8Array(winter.layout.ground.length);
    for (const { rect } of winter.blocks.tints ?? []) {
      for (let y = rect.y; y < rect.y + rect.h; y++) {
        for (let x = rect.x; x < rect.x + rect.w; x++) snowed[y * winter.layout.width + x] = 1;
      }
    }

    expect(summer.blocks.tints ?? []).toEqual([]);
    expect(total(winter)).toBeLessThan(total(summer) / 2);
    expect(Array.from(snowed)).toEqual(
      Array.from(winter.layout.ground, (band) => (FIELD_ATMOSPHERES.village.built!.snow[band] > 0 ? 1 : 0))
    );
  });
});

describe('withoutPaintOn', () => {
  it('leaves the ground of the bands given to be seen as its picture, and the rest painted', () => {
    const plan = planOf('village');
    const bare = { ...plan, layout: withoutPaintOn(plan.layout, [SETTLEMENT_ZONES.ground], GridType.SQUARE) };
    const [before, after] = [plan, bare].map((each) => wornAt(each));

    plan.layout.ground.forEach((band, index) => {
      expect(after[index]).toBe(band === SETTLEMENT_ZONES.ground ? 0 : before[index]);
    });
    expect(bare.layout.relief!.heights).toBe(plan.layout.relief!.heights);
  });
});

describe('the floors of the houses of a settlement', () => {
  it('reach in under their walls to the middle of the outer ones, on squares half a cell all round', () => {
    const { layout, atmosphere, blocks } = planField({
      atmosphere: 'castleTown',
      size: 40,
      density: 50,
      seed: 11,
      models: true,
    });
    const floors = houseFloorsOf(layout.settlement!, layout, GridType.SQUARE);
    const covered = (x: number, y: number) =>
      floors.some(({ patches }) =>
        patches.some(
          (patch) => 'w' in patch && x > patch.x && x < patch.x + patch.w && y > patch.y && y < patch.y + patch.h
        )
      );
    const { houses } = layout.settlement!;

    expect(houses.length).toBeGreaterThan(4);
    for (const { x, y, w, h } of houses.filter((house) => house.x > 0 && house.y > 0)) {
      expect(covered(x + 0.75, y + 0.75)).toBe(true);
      expect(covered(x + w - 0.75, y + h - 0.75)).toBe(true);
      expect(covered(x + 0.25, y + 0.25)).toBe(false);
      expect(covered(x + 0.25, y + h / 2)).toBe(false);
    }
    expect(blocks.inlays!.map(({ material }) => material)).toEqual(
      floors.map(({ zone }) => ({
        kind: 'texture',
        id: atmosphere.bands[zone].floor ?? atmosphere.bands[zone].texture,
      }))
    );
  });

  it('are laid on hexes as well, and nowhere where the walls are built of blocks as wide as their cells', () => {
    const asked = { atmosphere: 'castleTown', size: 40, density: 50, seed: 11 } as const;
    const hexes = planField({ ...asked, gridType: GridType.HEX_VERTICAL, models: true });

    expect(hexes.blocks.inlays!.some(({ patches }) => patches.length > 0)).toBe(true);
    expect(planField(asked).blocks.inlays).toBeUndefined();
  });
});
