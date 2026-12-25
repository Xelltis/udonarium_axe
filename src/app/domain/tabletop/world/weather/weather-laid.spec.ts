import { weatherGroundOf, weatherWindOf } from '@axe/domain/tabletop/world/weather/weather-laid';

describe('how weather is laid, read from what was stored', () => {
  it('changes the ground as much as was said, and as usual where nothing readable was', () => {
    expect([0, 0.3, 5, -1].map(weatherGroundOf)).toEqual([0, 0.3, 1, 0]);
    expect([undefined, null, '', 'much'].map(weatherGroundOf)).toEqual([0.5, 0.5, 0.5, 0.5]);
  });

  it('blows the way it was told to, turned into one round, and to the right where it was not', () => {
    expect([0, 180, 450, -45, '270'].map(weatherWindOf)).toEqual([0, 180, 90, 315, 270]);
    expect([undefined, null, '', 'north'].map(weatherWindOf)).toEqual([90, 90, 90, 90]);
  });
});
