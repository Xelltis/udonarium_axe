import { WEATHER_NOISE_PX, weatherNoiseTile } from '@axe/domain/tabletop/world/weather/weather-noise';

describe('the tile of noise the weather is read from', () => {
  const tile = weatherNoiseTile();
  const at = (x: number, y: number, channel: number) => tile[(y * WEATHER_NOISE_PX + x) * 4 + channel];

  it('is the same on every screen', () => {
    expect(weatherNoiseTile()).toEqual(tile);
  });

  it('has both clouds and gaps in every channel', () => {
    for (let channel = 0; channel < 4; channel++) {
      const values = Array.from({ length: WEATHER_NOISE_PX ** 2 }, (_, pixel) => tile[pixel * 4 + channel]);
      expect(
        values.reduce((least, value) => Math.min(least, value), 255),
        `channel ${channel}`
      ).toBeLessThan(70);
      expect(
        values.reduce((most, value) => Math.max(most, value), 0),
        `channel ${channel}`
      ).toBeGreaterThan(185);
    }
  });

  it('repeats without a seam, its last row and column as near its first as any two side by side', () => {
    const last = WEATHER_NOISE_PX - 1;
    const step = (from: number, to: number) => Math.abs(from - to);
    for (let along = 0; along < WEATHER_NOISE_PX; along++) {
      expect(step(at(last, along, 0), at(0, along, 0))).toBeLessThan(45);
      expect(step(at(along, last, 0), at(along, 0, 0))).toBeLessThan(45);
    }
  });
});
