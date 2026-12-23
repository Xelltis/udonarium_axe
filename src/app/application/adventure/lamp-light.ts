import type { LightSkinId } from '@axe/domain/media/light-skins';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { isThrown, type Lamp, type LampId, reachOf } from '@axe/domain/rules5e/lamps';
import {
  applyLightPreset,
  LIGHT_PRESETS,
  LightPreset,
  type MutableLightFields,
} from '@axe/domain/tabletop/vision-types';

/** How each light that burns with a flame shines on the table, and what lies there for one left on the floor. */
const LOOKS: Readonly<
  Record<LampId, { readonly preset: Exclude<LightPreset, LightPreset.CUSTOM>; readonly skin: LightSkinId }>
> = {
  torch: { preset: LightPreset.TORCH, skin: 'light_torch' },
  'hooded-lantern': { preset: LightPreset.LANTERN, skin: 'light_lantern' },
  lamp: { preset: LightPreset.LANTERN, skin: 'light_lamp' },
  'bullseye-lantern': { preset: LightPreset.LANTERN, skin: 'light_lantern' },
  candle: { preset: LightPreset.CANDLE, skin: 'light_candle' },
};

/** How wide a cone opens that is as wide at any point as that is far from where it comes from, in degrees. */
const CONE = Math.round((2 * Math.atan(0.5) * 180) / Math.PI);

/** Something on the table that sheds a light: a piece, or a light standing by itself. */
export interface Shining extends MutableLightFields {
  lightEnabled: boolean;
  lightDirection: number;
  readonly rotate: number;
}

/** The picture of a light that lies on the floor. */
export function skinOfLamp(id: LampId): LightSkinId {
  return LOOKS[id].skin;
}

/**
 * Has something on the table shed the light of a flame as that burns now: as far as the rules have it go, in a cone
 * where it goes only one way, which is told from the way a piece faces. Nothing is written that is so already.
 */
export function shineBy(target: Shining, lamp: Lamp, facing = 0): void {
  const { preset } = LOOKS[lamp.id];
  const { bright, dim } = reachOf(lamp);
  const wish = {
    lightBrightRadius: bright / FEET_A_CELL,
    lightDimRadius: (bright + dim) / FEET_A_CELL,
    lightAngle: isThrown(lamp.id) && lamp.way ? CONE : 360,
  };
  const { brightRadius, dimRadius, angle } = LIGHT_PRESETS[preset];
  const isPreset =
    wish.lightBrightRadius === brightRadius && wish.lightDimRadius === dimRadius && wish.lightAngle === angle;
  const named = isPreset ? preset : LightPreset.CUSTOM;
  const isSo =
    target.lightEnabled &&
    target.lightPreset === named &&
    target.lightBrightRadius === wish.lightBrightRadius &&
    target.lightDimRadius === wish.lightDimRadius &&
    target.lightAngle === wish.lightAngle;
  if (!isSo) {
    applyLightPreset(target, preset);
    Object.assign(target, wish, { lightPreset: named, lightEnabled: true });
  }
  const direction = lamp.way ? wayRound((Math.atan2(lamp.way.y, lamp.way.x) * 180) / Math.PI - facing) : 0;
  if (target.lightDirection !== direction) target.lightDirection = direction;
}

/** An angle in whole degrees, from nought to a whole turn. */
function wayRound(degrees: number): number {
  return ((Math.round(degrees) % 360) + 360) % 360;
}
