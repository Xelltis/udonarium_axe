import type { CompassWay } from '@axe/domain/rules5e/compelled';
import type { Spell } from '@axe/domain/rules5e/rules-data';

/** What the caster of a spell that rules water settles of it: no more than what its book lets it have (see `Tide`). */
export interface WaterRuled {
  /** How many feet long each side of its area is. */
  across?: number;
  /** How many feet the water rises. */
  rise?: number;
  /** Which way the water runs. */
  toward?: CompassWay;
}

/** A spell that rules water as its caster has settled it; any other as it is. */
export function ruledSpell(spell: Spell, water: WaterRuled | undefined): Spell {
  const { tide, area } = spell;
  if (!water || !tide) return spell;
  const { across, rise, toward } = water;
  return {
    ...spell,
    ...(across !== undefined && area ? { area: { ...area, size: across } } : {}),
    tide: {
      ...tide,
      ...(rise !== undefined && tide.rise !== undefined ? { rise } : {}),
      ...(toward && tide.does === 'runs' ? { toward } : {}),
    },
  };
}
