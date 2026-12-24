import { clamp01 } from '@axe/core/util/clamp';
import { hexChannels } from '@axe/core/util/hex-color';
import { DEFAULT_AMBIENCE_DENSITY } from '@axe/domain/effect/ambience/ambience-kind';
import { mixHex, type SkyDome, skyDomeAt } from '@axe/domain/tabletop/world/sky-dome';
import type { SkyLight } from '@axe/domain/tabletop/world/sky-light';
import type { WeatherAir } from '@axe/domain/tabletop/world/weather/weather-parts';

/** The weather's own colour, and the one chosen in its place, or null where none was. */
export interface WeatherTint {
  readonly own: string;
  readonly chosen: string | null;
}

/** How much further than at the usual density the light and the sky are changed, laid at its thickest. */
const MOST_CHANGED = 1.3;
/** How far a colour chosen for the weather tinges the light and the clouds, which would lose the pieces in it whole. */
const CHOSEN_TINGES = 0.3;
const CHOSEN_CLOUDS = 0.6;
/** How much of its brightness a colour may fall short by, which is no more than its channels are rounded by. */
const SEEN_MISSING = 0.01;
/** The least of its light the sky keeps, however thick the weather. */
const LEAST_LIGHT = 0.25;
/** How bright clouds stay by night, beside how bright they are by day. */
const LEAST_CLOUD = 0.12;

/** How far weather laid this thick has changed what it changes, 1 at the usual density. */
export function weatherShare(density: number): number {
  return Math.min(Math.max(density, 0) / DEFAULT_AMBIENCE_DENSITY, 1 / DEFAULT_AMBIENCE_DENSITY);
}

/**
 * A colour of the weather as it is drawn once another colour has been chosen for it: the colour
 * chosen, as much brighter or darker as this one is beside the weather's own, paler where the colour is
 * too deep to be as bright as that by itself. As it is, where none was.
 */
export function recoloured(colour: string, { own, chosen }: WeatherTint): string {
  const wanted = chosen === null ? null : hexChannels(chosen);
  if (!wanted) return colour;
  const scale = brightnessOf(colour) / Math.max(brightnessOf(own), 0.02);
  const deep = hexOf(wanted.map((channel) => channel * scale));
  const missing = Math.min(brightnessOf(hexOf(wanted)) * scale, 1) - brightnessOf(deep);
  return missing > SEEN_MISSING ? mixHex(deep, '#ffffff', missing / (1 - brightnessOf(deep))) : deep;
}

/** The light of the sky as the weather lets it through: weaker and tinged, the more the thicker the weather is laid. */
export function weatheredLight(light: SkyLight, air: WeatherAir, density: number, tint: WeatherTint): SkyLight {
  const share = Math.min(weatherShare(density), MOST_CHANGED);
  const kept = Math.max(LEAST_LIGHT, 1 + (air.light - 1) * share);
  const tinge = mixHex('#ffffff', partly(air.tinge, tint, CHOSEN_TINGES), clamp01(share));
  return {
    ...light,
    strength: light.strength * kept,
    skyStrength: light.skyStrength * kept,
    colour: timesHex(light.colour, tinge),
    skyColour: timesHex(light.skyColour, tinge),
  };
}

/**
 * The sky drawn over a table as the weather leaves it: turned to night, or lost behind clouds, which
 * hide the sun, the moon and the stars, and are as dark as the hour is.
 */
export function weatheredSky(sky: SkyDome, air: WeatherAir, density: number, tint: WeatherTint): SkyDome {
  const share = clamp01(weatherShare(density));
  const night = clamp01((air.night ?? 0) * share);
  const clouds = clamp01((air.overcast?.share ?? 0) * share);
  if (night <= 0 && clouds <= 0) return sky;
  const dark = skyDomeAt(0);
  const nightly = {
    zenith: mixHex(sky.zenith, dark.zenith, night),
    horizon: mixHex(sky.horizon, dark.horizon, night),
  };
  const lit = Math.max(LEAST_CLOUD, Math.min(1, brightnessOf(nightly.horizon) / brightnessOf(skyDomeAt(0.5).horizon)));
  const cloud = timesHex(partly(air.overcast?.colour ?? '#ffffff', tint, CHOSEN_CLOUDS), greyOf(lit));
  return {
    ...sky,
    zenith: mixHex(nightly.zenith, timesHex(cloud, greyOf(0.82)), clouds),
    horizon: mixHex(nightly.horizon, cloud, clouds),
    glowStrength: sky.glowStrength * (1 - Math.max(night, clouds)),
    stars: Math.max(sky.stars, night) * (1 - clouds),
    hidden: Math.max(clouds, night),
  };
}

/** A colour some share of the way to what it is once another colour has been chosen for the weather. */
function partly(colour: string, tint: WeatherTint, share: number): string {
  return mixHex(colour, recoloured(colour, tint), share);
}

function brightnessOf(hex: string): number {
  const [r, g, b] = hexChannels(hex) ?? [255, 255, 255];
  return (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255;
}

function timesHex(colour: string, by: string): string {
  const [a, b] = [hexChannels(colour), hexChannels(by)];
  return a && b ? hexOf(a.map((channel, at) => (channel * b[at]) / 255)) : colour;
}

function greyOf(share: number): string {
  return hexOf([share * 255, share * 255, share * 255]);
}

function hexOf(channels: readonly number[]): string {
  return `#${channels
    .map((channel) =>
      Math.round(Math.min(Math.max(channel, 0), 255))
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}
