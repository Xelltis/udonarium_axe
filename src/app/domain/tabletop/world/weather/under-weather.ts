import type { AmbienceKind } from '@axe/domain/effect/ambience/ambience-kind';
import type { SkyDome } from '@axe/domain/tabletop/world/sky-dome';
import type { SkyLight } from '@axe/domain/tabletop/world/sky-light';
import { weatheredLight, weatheredSky, type WeatherTint } from '@axe/domain/tabletop/world/weather/weather-air';
import { weatherLookOf } from '@axe/domain/tabletop/world/weather/weather-looks';

/** What of the weather over a table changes its light and its sky. */
export interface WeatherOverhead {
  readonly kind: AmbienceKind;
  readonly density: number;
  readonly tint: WeatherTint;
}

/** The light of the sky as the weather over the table lets it through, or as it is under none. */
export function lightUnder(weather: WeatherOverhead | null, light: SkyLight): SkyLight {
  const air = weather && weatherLookOf(weather.kind)?.air;
  return air ? weatheredLight(light, air, weather.density, weather.tint) : light;
}

/** The sky as the weather over the table leaves it, or as it is under none; none where the table shows none. */
export function skyUnder(weather: WeatherOverhead | null, sky: SkyDome | null): SkyDome | null {
  const air = weather && weatherLookOf(weather.kind)?.air;
  return sky && air ? weatheredSky(sky, air, weather.density, weather.tint) : sky;
}
