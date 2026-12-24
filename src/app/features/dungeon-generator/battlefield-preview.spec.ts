import { BATTLEFIELD_SIDE_COLORS } from '@axe/domain/tabletop/battlefield/battlefield-blocks';
import { BATTLEFIELD_GROUNDS } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import { BATTLEFIELD_BUILDING_LOOKS } from '@axe/domain/tabletop/battlefield/battlefield-models';
import { type BattlefieldPlan, planBattlefield } from '@axe/domain/tabletop/battlefield/battlefield-plan';
import {
  BATTLEFIELD_COMPOSITIONS,
  type BattlefieldCompositionId,
  type BattlefieldRequest,
} from '@axe/domain/tabletop/battlefield/battlefield-request';
import { battlefieldNumbers } from '@axe/domain/tabletop/battlefield/battlefield-summary';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { battlefieldKeyColors, buildBattlefieldPreview } from '@axe/features/dungeon-generator/battlefield-preview';
import type { MapPreview } from '@axe/features/dungeon-generator/map-preview';

const GRIDS = [GridType.SQUARE, GridType.NONE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];

function planOf(id: BattlefieldCompositionId, asked: Partial<BattlefieldRequest> = {}): BattlefieldPlan {
  return planBattlefield({ makeup: BATTLEFIELD_COMPOSITIONS[id], size: 20, seed: 4, ...asked });
}

function areaOf({ rects }: MapPreview, matches: (fill: string) => boolean): number {
  return rects.filter(({ fill }) => matches(fill)).reduce((total, { w, h }) => total + w * h, 0);
}

function marksIn({ marks = [] }: MapPreview): number {
  return marks.reduce((total, { d }) => total + d.split('M').length - 1, 0);
}

describe('buildBattlefieldPreview', () => {
  it.each(GRIDS)('draws every cell once in the colour of its ground, on grid %s', (gridType) => {
    const plan = planOf('coast', { gridType });
    const { rects } = buildBattlefieldPreview(plan, false);
    const roofs = Object.values(BATTLEFIELD_BUILDING_LOOKS).map(({ color }) => color);
    const ground = rects.filter(({ fill }) => !roofs.includes(fill));

    expect(ground.reduce((total, { w, h }) => total + w * h, 0)).toBeCloseTo(plan.ground.length);
    if (isHexGrid(gridType)) expect(rects.every(({ w, h }) => w === 1 && h === 1)).toBe(true);
    else expect(rects.length).toBeLessThan(plan.ground.length);
    for (const { ground: id, cells } of battlefieldNumbers(plan).shares) {
      if (['house', 'street', 'plaza'].includes(id)) continue;
      const shown = ground.filter(({ fill }) => fill === BATTLEFIELD_GROUNDS[id].color);
      expect(
        shown.reduce((total, { w, h }) => total + w * h, 0),
        id
      ).toBeCloseTo(cells);
    }
  });

  it('draws a tiled house in the colour of its roof, within its lot so that two are told apart', () => {
    const plan = planOf('town');
    const preview = buildBattlefieldPreview(plan, false);
    const { rect, kind } = plan.towns[0].buildings[0];
    const { color } = BATTLEFIELD_BUILDING_LOOKS[kind];
    const roof = preview.rects.find(({ x, y, fill }) => fill === color && x >= rect.x && y >= rect.y);

    expect(roof!.x).toBeGreaterThan(rect.x);
    expect(roof!.x + roof!.w).toBeLessThan(rect.x + rect.w);
    expect(roof!.y + roof!.h).toBeLessThan(rect.y + rect.h);
  });

  it('draws the blocks of a town that is not tiled in one colour', () => {
    const plan = planOf('town', { townStyle: 'modern' });

    expect(battlefieldKeyColors('house', plan)).toEqual([BATTLEFIELD_GROUNDS.house.color]);
    expect(
      areaOf(buildBattlefieldPreview(plan, false), (fill) => fill === BATTLEFIELD_GROUNDS.house.color)
    ).toBeGreaterThan(0);
  });

  it.each(GRIDS)(
    'shows where the sides come up so that the ground shows through, or not at all, on grid %s',
    (gridType) => {
      const plan = planOf('river', { gridType });
      const zoneArea = (showsZones: boolean) =>
        Object.values(BATTLEFIELD_SIDE_COLORS).map((color) =>
          areaOf(buildBattlefieldPreview(plan, showsZones), (fill) => fill === color)
        );
      const { ally, enemy } = battlefieldNumbers(plan).zoneCells;
      const zones = buildBattlefieldPreview(plan, true).rects.filter(({ opacity }) => opacity !== undefined);

      expect(zoneArea(true).map(Math.round)).toEqual([ally, enemy]);
      expect(zoneArea(false)).toEqual([0, 0]);
      expect(zones.length).toBeGreaterThan(0);
      expect(zones.every(({ opacity = 1 }) => opacity < 1)).toBe(true);
    }
  );

  it.each(GRIDS)(
    'marks every cell of a wood and of a peak, and each thing in a square once, on grid %s',
    (gridType) => {
      for (const id of ['fort', 'town'] as const) {
        const plan = planOf(id, { gridType });
        const { shares } = battlefieldNumbers(plan);
        const cellsOf = (ground: string) => shares.find((share) => share.ground === ground)?.cells ?? 0;
        const inSquares = plan.towns.reduce((total, { fixtures }) => total + fixtures.length, 0);

        expect(marksIn(buildBattlefieldPreview(plan, false))).toBe(cellsOf('forest') + cellsOf('peak') + inSquares);
      }
    }
  );

  it('marks a fountain round the middle of its cells and within them', () => {
    const plan = planOf('town');
    const fountain = plan.towns[0].fixtures.find(({ kind }) => kind === 'fountain')!;
    const { x, y, w, h } = fountain.rect;
    const { d } = buildBattlefieldPreview(plan, false).marks!.find(
      ({ fill }) => fill === BATTLEFIELD_GROUNDS.fixture.color
    )!;
    const [, left, middle, radius] = d.match(/^M([\d.]+) ([\d.]+)a([\d.]+)/)!.map(Number);

    expect([left + radius, middle]).toEqual([x + w / 2, y + h / 2]);
    expect(radius).toBeGreaterThan(w / 4);
    expect(radius).toBeLessThan(w / 2);
  });

  it('is drawn in the same colours whatever the season, which its key is read by', () => {
    const summer = buildBattlefieldPreview(planOf('coast'), true);

    expect(buildBattlefieldPreview(planOf('coast', { season: 'winter' }), true)).toEqual(summer);
  });
});

describe('battlefieldKeyColors', () => {
  it('are those of the roofs there are for the houses, and one for any other ground', () => {
    const plan = planOf('town');
    const kinds = new Set(plan.towns[0].buildings.map(({ kind }) => BATTLEFIELD_BUILDING_LOOKS[kind].color));

    expect(new Set(battlefieldKeyColors('house', plan))).toEqual(kinds);
    expect(battlefieldKeyColors('sea', plan)).toEqual([BATTLEFIELD_GROUNDS.sea.color]);
  });
});
