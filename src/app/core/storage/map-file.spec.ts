import { isMapFileName } from '@axe/core/storage/map-file';

describe('isMapFileName', () => {
  it('knows the maps by the endings the tools give them', () => {
    expect(['cave.dd2vtt', 'cave.UVTT', 'cave.df2vtt', 'cave.json', 'uvtt.png'].map(isMapFileName)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });
});
