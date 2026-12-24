import { standsAlone, WALL_LOOKS, WALL_LOOKS_SEEN_THROUGH, wallLookOf } from '@axe/domain/tabletop/wall-look';

describe('wallLookOf()', () => {
  it('reads each look it knows, and the plain wall for an empty or an unknown one', () => {
    for (const look of WALL_LOOKS) expect(wallLookOf(look)).toBe(look);
    for (const other of ['', 'lattice', undefined, null, 3]) expect(wallLookOf(other)).toBe('');
  });

  it('sees through every look but a whole pier and a door dressed as its wall', () => {
    expect(WALL_LOOKS.filter((look) => !WALL_LOOKS_SEEN_THROUGH.includes(look))).toEqual(['pier', 'secret']);
  });

  it('stands a pier alone, whole or broken off, and nothing else', () => {
    expect(WALL_LOOKS.filter(standsAlone)).toEqual(['pier', 'stump']);
    expect([standsAlone(''), standsAlone(null), standsAlone(undefined)]).toEqual([false, false, false]);
  });
});
