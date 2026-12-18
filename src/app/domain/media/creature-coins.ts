import { CREATURE_TYPES, type CreatureType } from '@axe/domain/rules5e/creature-types';

/**
 * The tag the coins of the kinds of creature are filed under in the media library. A tag is shared with
 * the room, so it is not one to translate.
 */
export const CREATURE_COIN_TAG = '種別のコイン';

/** Where the coin of a kind of creature is served from, beside the page. */
export function creatureCoinUrl(type: CreatureType): string {
  return `assets/images/creatures/${type}.webp`;
}

/** The coin of every kind of creature, by the kind. */
export const CREATURE_COIN_URLS: Readonly<Record<CreatureType, string>> = Object.fromEntries(
  CREATURE_TYPES.map((type) => [type, creatureCoinUrl(type)])
) as Record<CreatureType, string>;
