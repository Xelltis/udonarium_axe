import { AFTER_HIT } from '@axe/domain/rules5e/after-hit-spells';
import type { Spell } from '@axe/domain/rules5e/rules-data';

/** What one descended from fire giants adds to a hit of its own, by the id it goes by. */
export const FIRES_BURN = 'fires-burn';
/** What one descended from frost giants adds to one, and what it brings on whom it hit. */
export const FROSTS_CHILL = 'frosts-chill';
/** What one descended from hill giants does to whom it hit. */
export const HILLS_TUMBLE = 'hills-tumble';
/** What one descended from storm giants does back at whoever hurt it. */
export const STORMS_THUNDER = 'storms-thunder';

const BOONS: Readonly<Record<string, Spell>> = {
  [FIRES_BURN]: {
    ...AFTER_HIT,
    id: FIRES_BURN,
    name: 'Fire’s Burn',
    school: 'evocation',
    kind: 'gives',
    on: 'self',
    afterHit: { by: 'any', harming: true },
    gives: { hits: [{ dice: '1d10', type: 'fire' }], once: true },
  },
  [FROSTS_CHILL]: {
    ...AFTER_HIT,
    id: FROSTS_CHILL,
    name: 'Frost’s Chill',
    school: 'evocation',
    kind: 'gives',
    on: 'self',
    afterHit: { by: 'any', harming: true },
    gives: { hits: [{ dice: '1d6', type: 'cold' }], once: true, onHit: { speed: -10, until: 'sourceStart' } },
  },
  [HILLS_TUMBLE]: {
    ...AFTER_HIT,
    id: HILLS_TUMBLE,
    name: 'Hill’s Tumble',
    school: 'transmutation',
    kind: 'gives',
    afterHit: { by: 'any', creature: true, harming: true, noLarger: 'large' },
    hit: { conditions: [{ is: 'prone' }] },
  },
  [STORMS_THUNDER]: {
    id: STORMS_THUNDER,
    name: 'Storm’s Thunder',
    level: 0,
    school: 'evocation',
    cast: 'reaction',
    range: 60,
    lasts: 0,
    kind: 'save',
    sure: true,
    blindly: true,
    fail: { damage: [{ dice: '1d8', type: 'thunder' }] },
    notSpell: true,
    text: '',
  },
};

/**
 * What a boon of its ancestry lets one descended from giants do as part of a hit, or back at whoever hurt it, told of
 * as spells are so that it is offered, chosen and done as those are. None of these is a spell.
 */
export function giantBoonOf(id: string): Spell | undefined {
  return Object.hasOwn(BOONS, id) ? BOONS[id] : undefined;
}
