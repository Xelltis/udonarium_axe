import { partOf, wholeOfPart } from '@axe/domain/rules5e/item-stores';
import { ROUNDS_WITHOUT_END, type Spell } from '@axe/domain/rules5e/rules-data';
import { blowOfItem } from '@axe/domain/rules5e/weapons';

/** What a sword does tossed into the air, as a part of what that goes by. */
const DANCE = 'dance';

/** How far it flies at a time, and how far from whoever tossed it it may be, in feet; and how often it strikes. */
const FLOWN = 30;
const STRIKES = 4;

/** What tossing a sword into the air goes by, by the name of the sword (see {@link danceOf}). */
export function danceNamed(id: string): string {
  return partOf(id, DANCE);
}

/**
 * What a sword is cast as that is tossed into the air to hover and strike by itself, and strikes on for a bonus action,
 * by what that goes by; nothing for anything else.
 */
export function danceOf(name: string): Spell | undefined {
  const { id, part } = wholeOfPart(name);
  if (part !== DANCE || !id.startsWith('dancing-sword/')) return undefined;
  return {
    id: name,
    name,
    level: 0,
    school: 'transmutation',
    cast: 'bonus',
    range: FLOWN,
    lasts: ROUNDS_WITHOUT_END,
    kind: 'attack',
    to: 'melee',
    stays: { as: 'bonus', speed: FLOWN, leash: FLOWN, strikes: STRIKES },
    releases: blowOfItem(id),
    notSpell: true,
    item: true,
    text: '',
  };
}
