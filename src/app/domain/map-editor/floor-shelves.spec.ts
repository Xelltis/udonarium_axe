import { FLOOR_SHELVES } from '@axe/domain/map-editor/floor-shelves';
import { TEXTURE_IDS } from '@axe/domain/media/texture-catalog';

describe('the shelves of the floors', () => {
  it('offers every floor once, on one shelf', () => {
    const offered = FLOOR_SHELVES.flatMap(([, ids]) => ids);
    expect([...offered].sort()).toEqual([...TEXTURE_IDS].sort());
  });
});
