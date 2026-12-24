import { weatherStrikeAt } from '@axe/domain/tabletop/world/weather/weather-strike';

/** Every moment of a while, ten milliseconds apart. */
const MOMENTS = Array.from({ length: 1560 }, (_, at) => at * 10);

describe('the lightning of a storm', () => {
  it('flashes hard now and then, and is dark most of the time', () => {
    const powers = MOMENTS.map((time) => weatherStrikeAt(time, 0.6).power);
    expect(Math.max(...powers)).toBeGreaterThan(0.3);
    expect(powers.filter((power) => power > 0.02).length).toBeLessThan(MOMENTS.length / 5);
  });

  it('strikes once in each turn, each strike told from the last', () => {
    const struck = new Set(
      MOMENTS.map((time) => weatherStrikeAt(time, 0.6))
        .filter(({ power }) => power > 0)
        .map(({ nth }) => nth)
    );
    expect([...struck]).toEqual([0, 1, 2]);
  });

  it('flashes the same at the same moment, and not at all where the storm is laid at nothing', () => {
    expect(weatherStrikeAt(4321, 0.6)).toEqual(weatherStrikeAt(4321, 0.6));
    expect(MOMENTS.every((time) => weatherStrikeAt(time, 0).power === 0)).toBe(true);
  });
});
