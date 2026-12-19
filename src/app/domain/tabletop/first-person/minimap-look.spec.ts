import {
  DEFAULT_MINIMAP_LOOK,
  MAX_MINIMAP_RADIUS_CELLS,
  MINIMAP_RADIUS_CELLS,
  minimapLookOf,
  readMinimapRadius,
  sameMinimapLook,
} from '@axe/domain/tabletop/first-person/minimap-look';
import { describe, expect, it } from 'vitest';

describe('readMinimapRadius', () => {
  it('reads a whole number of cells, kept between nought and the furthest a table may ask', () => {
    expect(readMinimapRadius(10)).toBe(10);
    expect(readMinimapRadius(0)).toBe(0);
    expect(readMinimapRadius(3.6)).toBe(4);
    expect(readMinimapRadius(-2)).toBe(0);
    expect(readMinimapRadius(99)).toBe(MAX_MINIMAP_RADIUS_CELLS);
    expect(readMinimapRadius('12')).toBe(12);
  });

  it('reads the default where the field holds no number, an empty one included', () => {
    expect(readMinimapRadius('')).toBe(MINIMAP_RADIUS_CELLS);
    expect(readMinimapRadius('  ')).toBe(MINIMAP_RADIUS_CELLS);
    expect(readMinimapRadius('far')).toBe(MINIMAP_RADIUS_CELLS);
    expect(readMinimapRadius(undefined)).toBe(MINIMAP_RADIUS_CELLS);
    expect(readMinimapRadius(null)).toBe(MINIMAP_RADIUS_CELLS);
    expect(readMinimapRadius(Number.NaN)).toBe(MINIMAP_RADIUS_CELLS);
  });
});

describe('minimapLookOf', () => {
  it('reads what the table asks', () => {
    expect(minimapLookOf({ minimapRadius: 10, minimapDoorsAsWalls: true, minimapNoEntryAsFloor: true })).toEqual({
      radiusCells: 10,
      doorsAsWalls: true,
      noEntryAsFloor: true,
    });
  });

  it('draws the usual minimap for a table saved before it could ask, or no table at all', () => {
    expect(minimapLookOf({ minimapRadius: '', minimapDoorsAsWalls: '', minimapNoEntryAsFloor: undefined })).toEqual(
      DEFAULT_MINIMAP_LOOK
    );
    expect(minimapLookOf(null)).toEqual(DEFAULT_MINIMAP_LOOK);
  });

  it('tells looks that draw the same minimap from ones that do not', () => {
    expect(sameMinimapLook({ ...DEFAULT_MINIMAP_LOOK }, { ...DEFAULT_MINIMAP_LOOK })).toBe(true);
    expect(sameMinimapLook({ ...DEFAULT_MINIMAP_LOOK }, { ...DEFAULT_MINIMAP_LOOK, doorsAsWalls: true })).toBe(false);
    expect(sameMinimapLook({ ...DEFAULT_MINIMAP_LOOK }, { ...DEFAULT_MINIMAP_LOOK, radiusCells: 6 })).toBe(false);
  });
});
