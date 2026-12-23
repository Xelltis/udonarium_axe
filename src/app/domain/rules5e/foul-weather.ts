import { type Battle, spellLeft } from '@axe/domain/rules5e/battle';
import { type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { blownOver } from '@axe/domain/rules5e/winds';

/**
 * What the weather does to those out in it by the newer rules, and the winds the spells raise with it: rain and snow
 * that come down in masses hide what is there, and a strong wind has what is shot go astray. The older rules have nothing
 * of the kind but what the spells say themselves.
 */

/** Whether so much falls, or so much sand is driven about, that everything is hard to make out. */
export function isThickAir({ edition, ground: { weather } }: Pick<Battle, 'edition' | 'ground'>): boolean {
  return edition === '5.2.1' && (weather?.falls !== undefined || weather?.sand === true);
}

/** Whether something falls so thickly that everything there is lightly obscured, whoever looks. */
export function isPouring({ edition, ground: { weather } }: Pick<Battle, 'edition' | 'ground'>): boolean {
  return edition === '5.2.1' && weather?.falls !== undefined;
}

/** Whether the wind blows strongly out of doors. */
export function isStorming({ edition, ground: { weather } }: Pick<Battle, 'edition' | 'ground'>): boolean {
  return edition === '5.2.1' && weather?.wind === true;
}

/** Whether what comes down or blows there puts out every flame that is out in the open. */
export function isFlameless(battle: Pick<Battle, 'edition' | 'ground'>): boolean {
  return isStorming(battle) || (battle.edition === '5.2.1' && battle.ground.weather?.falls === 'rain');
}

/** Whether a space is in a strong wind, that of the weather or one a spell raised. */
export function isInStrongWind(battle: Battle, spot: Footing): boolean {
  if (battle.edition !== '5.2.1' || spot.within !== undefined) return false;
  if (battle.ground.weather?.wind) return true;
  const winds = battle.standing.filter((one) => spellLeft(battle.spellOf, one)?.wind);
  if (winds.length < 1) return false;
  const cells = footprintOf(battle.ground.grid, spot);
  return winds.some((one) => {
    const over = blownOver(battle, one);
    return cells.some((cell) => over.has(cell));
  });
}
