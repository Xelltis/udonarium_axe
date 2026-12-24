import {
  MAX_WEATHER_FALL,
  weatherFallCount,
  weatherFallSeeds,
  weatherFallSpanPx,
  weatherFallSquarePx,
} from '@axe/domain/tabletop/world/weather-fall';

describe('the weather falling through the scene', () => {
  it('drops more over a wider square, never more than the scene draws at once', () => {
    expect(weatherFallCount(500, 2000)).toBe(weatherFallCount(500, 1000) * 4);
    expect(weatherFallCount(500, 100_000)).toBe(MAX_WEATHER_FALL);
    expect(weatherFallCount(500, 0)).toBe(0);
    expect(weatherFallCount(0, 1000)).toBe(0);
  });

  it('keeps them falling over a square as wide as the camera takes in, in steps that double', () => {
    expect(weatherFallSpanPx(600)).toBe(1024);
    expect(weatherFallSpanPx(700)).toBe(2048);
    expect(weatherFallSpanPx(10)).toBe(256);
    expect(weatherFallSpanPx(1e9)).toBe(8192);
    expect(weatherFallSquarePx(1100)).toBe(2048);
    expect(weatherFallSquarePx(1024)).toBe(1024);
  });

  it('starts the same drops in the same places on every screen', () => {
    const seeds = weatherFallSeeds(3);

    expect(seeds).toHaveLength(12);
    expect([...weatherFallSeeds(3)]).toEqual([...seeds]);
    expect([...seeds].every((value) => value >= 0 && value < 1)).toBe(true);
  });
});
