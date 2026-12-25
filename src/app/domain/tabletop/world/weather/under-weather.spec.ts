import { skyDomeAt } from '@axe/domain/tabletop/world/sky-dome';
import { skyLightAt } from '@axe/domain/tabletop/world/sky-light';
import { lightUnder, skyUnder, type WeatherOverhead } from '@axe/domain/tabletop/world/weather/under-weather';

const storm: WeatherOverhead = { kind: 'storm', density: 0.6, tint: { own: '#cfe2f5', chosen: null } };

describe('the light and the sky under the weather over a table', () => {
  it('dims the light and hides the sun under a storm', () => {
    const noon = skyLightAt(0.5);
    expect(lightUnder(storm, noon).skyStrength).toBeLessThan(noon.skyStrength * 0.6);
    expect(skyUnder(storm, skyDomeAt(0.5))!.hidden).toBe(1);
  });

  it('leaves both as they are under none, and draws no sky over a table that shows none', () => {
    const [light, sky] = [skyLightAt(0.5), skyDomeAt(0.5)];
    expect(lightUnder(null, light)).toBe(light);
    expect(skyUnder(null, sky)).toBe(sky);
    expect(skyUnder(storm, null)).toBeNull();
  });
});
