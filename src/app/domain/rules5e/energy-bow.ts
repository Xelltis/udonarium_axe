import { withAction } from '@axe/domain/rules5e/gear-kit';
import { partOf, wholeOfPart } from '@axe/domain/rules5e/item-stores';
import { struckAnew } from '@axe/domain/rules5e/magic-arms';
import type { AttackAction, Creature, SaveAsked, SmallAction, Spell } from '@axe/domain/rules5e/rules-data';

/** What a bow of energy does besides shooting, as parts of what that goes by (see `partOf`). */
const TRANSPORT = 'transport';
const FETCH = 'fetch';
const LADDER = 'ladder';

/** How far off it takes whom or what it transports, and a wall, and how near its bearer it brings them, in feet. */
const RANGE = 60;
const NEAR = 10;

/** The rounds of a minute. */
const MINUTE = 10;

/** What its arrow of restraint does in place of any harm: whoever it hits is held till they break loose. */
const RESTRAINT: SaveAsked = {
  save: 'str',
  dc: 15,
  byMagic: true,
  fail: { conditions: [{ is: 'restrained', until: 'minute', escape: 20, escapes: { by: 'str', skilled: true } }] },
};

/** A shot of the bow that is to hold a creature, and does it no harm. */
function restraining({ hit: { damage: _, ...hit } = {}, ...shot }: AttackAction): AttackAction {
  return { ...shot, hit, harmless: true, creaturesOnly: true, asks: [...(shot.asks ?? []), RESTRAINT] };
}

/**
 * What a bow of energy lets whoever holds it do, by the name of its shots and its own: shoot to restrain, whenever they
 * shoot; bring a willing creature of medium size or smaller to a place near them with an arrow, or a thing that nobody
 * wears or carries; and put up a ladder of arrows at a wall.
 */
export function shootingEnergy(creature: Creature, holding: string, id: string): Creature {
  const common = { text: '', magic: true, holding } as const;
  const brings = { ...common, range: RANGE, near: NEAR, sighted: true } as const;
  const deeds: SmallAction[] = [
    { ...brings, kind: 'step', name: partOf(id, TRANSPORT), on: 'others', noLarger: 'medium' },
    { ...brings, kind: 'fetches', name: partOf(id, FETCH) },
  ];
  const ladder = partOf(id, LADDER);
  return withAction(
    deeds.reduce((all, deed) => withAction(all, deed), struckAnew(creature, holding, restraining)),
    { ...common, kind: 'spells', name: ladder, spells: [{ spell: ladder }] }
  );
}

/** The ladder of arrows a bow of energy puts up at a wall for a minute, by what that goes by; nothing for anything else. */
export function energyLadderOf(name: string): Spell | undefined {
  const { id, part } = wholeOfPart(name);
  if (part !== LADDER || !id.startsWith('energy-bow/')) return undefined;
  return {
    id: name,
    name,
    level: 0,
    school: 'evocation',
    cast: 'action',
    range: RANGE,
    lasts: MINUTE,
    kind: 'zone',
    area: { shape: 'cube', size: 5 },
    ladders: true,
    stays: { as: 'zone' },
    notSpell: true,
    item: true,
    text: '',
  };
}
