import type { TerrainLightSpec } from '@axe/domain/tabletop/function-paint';
import { LIGHT_PRESETS, LightPreset } from '@axe/domain/tabletop/vision-types';

/** The light of a lamp of a kind, lit. */
export function lightOfPreset(preset: LightPreset, was: TerrainLightSpec): TerrainLightSpec {
  if (preset === LightPreset.CUSTOM) return { ...was, enabled: true, preset };
  const { brightRadius, dimRadius, color, angle, pitch, animation } = LIGHT_PRESETS[preset];
  return { ...was, enabled: true, preset, brightRadius, dimRadius, color, angle, pitch, animation };
}
