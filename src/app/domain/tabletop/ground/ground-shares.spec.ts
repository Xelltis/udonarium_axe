import { type GroundShares, meanShares, mixShares, sharesInSeason } from '@axe/domain/tabletop/ground/ground-shares';

const GRASS: GroundShares = [10, 0, 0, 0];
const ROCK: GroundShares = [0, 0, 10, 0];

describe('what painted ground wears', () => {
  it('is mixed from one to the other by as much as is laid over it', () => {
    expect(mixShares(GRASS, ROCK, 0)).toEqual(GRASS);
    expect(mixShares(GRASS, ROCK, 0.25)).toEqual([7.5, 0, 2.5, 0]);
    expect(mixShares(GRASS, ROCK, 1)).toEqual(ROCK);
    expect(meanShares([GRASS, ROCK])).toEqual([5, 0, 5, 0]);
  });

  it('withers its grass in autumn, lies under snow in winter, and is as in summer in any other season', () => {
    const [grass, dirt, , sand] = sharesInSeason(GRASS, 'autumn');

    expect(grass).toBeLessThan(10);
    expect(grass + dirt + sand).toBeCloseTo(10);
    expect(sharesInSeason(ROCK, 'autumn')).toEqual(ROCK);
    expect(sharesInSeason(ROCK, 'winter')[2]).toBeLessThan(5);
    for (const season of ['', 'spring', 'summer'] as const) expect(sharesInSeason(GRASS, season)).toEqual(GRASS);
  });
});
