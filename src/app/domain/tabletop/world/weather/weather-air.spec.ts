import { hexChannels } from '@axe/core/util/hex-color';
import { skyDomeAt } from '@axe/domain/tabletop/world/sky-dome';
import { skyLightAt } from '@axe/domain/tabletop/world/sky-light';
import { recoloured, weatheredLight, weatheredSky } from '@axe/domain/tabletop/world/weather/weather-air';
import { weatherLookOf } from '@axe/domain/tabletop/world/weather/weather-looks';

const OWN = { own: '#bcd8f0', chosen: null };
const storm = weatherLookOf('storm')!.air;

describe('the colour of weather another colour was chosen for', () => {
  it('leaves its colours as they are where none was', () => {
    expect(recoloured('#d6e9fb', OWN)).toBe('#d6e9fb');
  });

  it('draws them all in the colour chosen, as much brighter or darker beside each other as they were', () => {
    const red = { own: '#808080', chosen: '#800000' };
    expect(recoloured('#808080', red)).toBe('#800000');
    expect(recoloured('#404040', red)).toBe('#400000');
  });

  it('pales a colour too deep to be as bright as it should be', () => {
    const blue = { own: '#404040', chosen: '#2020ff' };
    const bright = recoloured('#c0c0c0', blue);
    expect(bright).toMatch(/^#[0-9a-f]{4}ff$/);
    expect(parseInt(bright.slice(1, 3), 16)).toBeGreaterThan(0x20 * 3);
  });
});

describe('the light of the sky under weather', () => {
  const noon = skyLightAt(0.5);

  it('is weaker the thicker the weather is laid, and never gone', () => {
    const strengths = [0, 0.3, 0.6, 1].map((density) => weatheredLight(noon, storm, density, OWN).strength);
    expect(strengths[0]).toBeCloseTo(noon.strength, 6);
    expect(strengths[1]).toBeLessThan(strengths[0]);
    expect(strengths[2]).toBeCloseTo(noon.strength * storm.light, 6);
    expect(strengths[3]).toBeGreaterThan(noon.strength * 0.2);
  });

  it('keeps every colour to tell the pieces by, whatever colour is chosen for the weather', () => {
    const lit = weatheredLight(noon, storm, 0.6, { own: '#cfe2f5', chosen: '#c01020' });
    const [r, g, b] = hexChannels(lit.skyColour)!;
    expect(Math.min(g, b)).toBeGreaterThan(r * 0.4);
  });
});

describe('the sky under weather', () => {
  const noon = skyDomeAt(0.5);

  it('is left as it is by weather that does not cloud it', () => {
    expect(weatheredSky(noon, weatherLookOf('petals')!.air, 1, OWN)).toBe(noon);
  });

  it('is lost behind clouds that hide the sun and the stars, as dark as the hour is', () => {
    const day = weatheredSky(noon, storm, 0.6, OWN);
    const night = weatheredSky(skyDomeAt(0), storm, 0.6, OWN);

    expect(day.hidden).toBe(1);
    expect(night.stars).toBe(0);
    expect(hexChannels(night.zenith)![1]).toBeLessThan(hexChannels(day.zenith)![1] / 2);
  });

  it('turns to a starry night for an aurora', () => {
    const sky = weatheredSky(noon, weatherLookOf('aurora')!.air, 0.6, OWN);
    expect(sky.zenith).toBe(skyDomeAt(0).zenith);
    expect(sky.stars).toBe(1);
    expect(sky.hidden).toBe(1);
  });
});
