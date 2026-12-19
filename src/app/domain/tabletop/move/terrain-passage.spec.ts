import {
  asTerrainPassage,
  encodeTerrainPassage,
  TERRAIN_PASSAGES,
  terrainPassageOf,
} from '@axe/domain/tabletop/move/terrain-passage';

describe('how a block takes a piece walking at it', () => {
  it('reads a block that never said as one that goes by its walls', () => {
    expect(asTerrainPassage('')).toBe('auto');
    expect(asTerrainPassage(undefined)).toBe('auto');
    expect(asTerrainPassage('wide open')).toBe('auto');
    expect(asTerrainPassage(0)).toBe('auto');
  });

  it('reads the two ways a block may say', () => {
    expect(asTerrainPassage('shut')).toBe('shut');
    expect(asTerrainPassage('open')).toBe('open');
  });

  it('keeps nothing for a block that goes by its walls, so a saved block stays as it was', () => {
    expect(encodeTerrainPassage('auto')).toBe('');
    for (const passage of TERRAIN_PASSAGES) {
      expect(terrainPassageOf({ passage: encodeTerrainPassage(passage) })).toBe(passage);
    }
  });

  it('reads a block with no say at all as one that goes by its walls', () => {
    expect(terrainPassageOf({})).toBe('auto');
  });
});
