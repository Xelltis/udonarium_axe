import { partOf, wholeOfPart } from '@axe/domain/rules5e/item-stores';
import type { BoonGiven, DamageRoll, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { blowOfItem } from '@axe/domain/rules5e/weapons';

/** What lights a weapon is called by, as a part of what that does. */
const LIGHT = 'light';

/** What the light of a magic weapon goes by, by the name of that (see `kindledWeaponOf`). */
export function lightOf(id: string): string {
  return partOf(id, LIGHT);
}

/** The rounds of a day, which is how long what is lit burns that nobody puts out. */
const DAY = 14400;

/** What a weapon does for as long as it burns or shines. */
interface Kindled {
  /** What lighting it takes, and putting it out: a bonus action, or a word alone. */
  cast: 'bonus' | 'free';
  sheds: BoonGiven['sheds'];
  /** What it deals besides in the meantime. */
  adds?: DamageRoll;
}

/** The weapons lit by a word of whoever holds them, by what they are called and by the rules that have them do so. */
const KINDLED: Readonly<Record<string, Partial<Record<RulesEdition, Kindled>>>> = {
  'flame-tongue': {
    '5.1': { cast: 'bonus', sheds: { bright: 40, dim: 40 }, adds: { dice: '2d6', type: 'fire' } },
    '5.2.1': { cast: 'bonus', sheds: { bright: 40, dim: 40 }, adds: { dice: '2d6', type: 'fire' } },
  },
  'sword-of-sharpness': { '5.1': { cast: 'free', sheds: { bright: 10, dim: 10 } } },
  'quarterstaff-of-the-acrobat': { '5.2.1': { cast: 'bonus', sheds: { bright: 0, dim: 10 } } },
};

/**
 * What a weapon lit by a word of whoever holds it is cast as, by what its light goes by (see `lightOf`): it is put out the way it is
 * lit, and goes out as it is put away, dropped or thrown (see `Imbued.whileHeld`). Nothing for any other.
 */
export function kindledWeaponOf(name: string, edition: RulesEdition): Spell | undefined {
  const { id, part } = wholeOfPart(name);
  const lit = part === LIGHT ? KINDLED[id.split('/')[0]]?.[edition] : undefined;
  if (!lit) return undefined;
  const { cast, sheds, adds } = lit;
  return {
    id: name,
    name,
    level: 0,
    school: 'evocation',
    cast,
    range: 0,
    lasts: DAY,
    kind: 'gives',
    on: 'self',
    gives: { sheds },
    imbues: { with: [blowOfItem(id)], whileHeld: true, ...(adds ? { adds: [adds] } : {}) },
    toggles: true,
    notSpell: true,
    item: true,
    text: '',
  };
}
