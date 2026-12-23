import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, flies, hasCondition } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, hasLine, isUnderground } from '@axe/domain/rules5e/battle-ground';
import { knowsAbout } from '@axe/domain/rules5e/closed-minds';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { hasLinePastDoors } from '@axe/domain/rules5e/floor-facts';
import { metalsOf } from '@axe/domain/rules5e/heated';
import { isHushedAt } from '@axe/domain/rules5e/hushed';
import { isUnderwater } from '@axe/domain/rules5e/immersion';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import type { BoonGiven, Creature } from '@axe/domain/rules5e/rules-data';

type Senses = NonNullable<Creature['senses']>;

/** The senses that are told by how far they go. */
type SenseByFeet = Exclude<keyof Senses, 'blindBeyond' | 'deafBlindsight'>;

/**
 * The senses a creature has, with those something on it gives it for a while (see `BoonGiven.senses`). The blindsight
 * of one that makes others out by hearing them is gone while it is deafened, or goes but as far as it does then.
 */
export function sensesOf(fighter: Fighter): Senses {
  const { deafBlindsight, ...senses } = { ...fighter.creature.senses };
  const heard = traitOf(fighter, 'echolocation') ? 0 : deafBlindsight;
  if (heard !== undefined && hasCondition(fighter, 'deafened')) senses.blindsight = heard;
  for (const { senses: more = {} } of boonsOf(fighter)) {
    for (const [name, feet] of Object.entries(more) as [SenseByFeet, number][]) {
      senses[name] = Math.max(senses[name] ?? 0, feet);
    }
  }
  return senses;
}

/** Whether a creature hears nothing at all, being deaf or where no sound is made. */
function isDeafAt(battle: Battle, fighter: Fighter): boolean {
  return hasCondition(fighter, 'deafened') || isHushedAt(battle, fighter);
}

/** Those that are of iron themselves. */
const OF_IRON: readonly string[] = ['iron-golem', 'animated-armor', 'flying-sword', 'animated-flying-sword'];

/** Whether somebody has iron about it: what it wears or holds, or what it is made of. */
function bearsIron(battle: Battle, other: Fighter): boolean {
  return OF_IRON.includes(other.creature.id) || metalsOf(battle, other).length > 0;
}

/** What lets a creature know where another is, as it stands to it now (see `isKnownTo`). */
function knownBy(battle: Battle, fighter: Fighter, other: Fighter): NonNullable<BoonGiven['knows']>[] {
  const { ground } = battle;
  return knowsAbout(battle, fighter, other).flatMap(({ knows }) =>
    knows &&
    (!knows.kinds || countsAsOneOf(other.creature, knows.kinds)) &&
    (!knows.bears || bearsIron(battle, other)) &&
    !(knows.heard && isDeafAt(battle, fighter)) &&
    (!knows.unseen || hasCondition(other, 'invisible')) &&
    (!knows.foes || other.side !== fighter.side) &&
    (!knows.within || isAmid(battle, knows.within, other)) &&
    feetBetween(ground.grid, fighter, other) <= knows.feet &&
    (knows.through === true ||
      (knows.through === 'doors' ? hasLinePastDoors(battle, fighter, other) : hasLine(ground, fighter, other)))
      ? [knows]
      : []
  );
}

/** Whether a creature is in the area something left, by the spell that is of and the cells it is over. */
function isAmid({ standing, ground: { grid } }: Battle, spell: string, other: Fighter): boolean {
  const under = footprintOf(grid, other);
  return standing.some((left) => left.spell === spell && under.some((cell) => left.cells?.includes(cell)));
}

/**
 * Whether a creature knows where another is by what lets it know where those of some kinds are (see `BoonGiven.knows`),
 * whatever that one does to go unnoticed: past walls too, or only with no total cover between them.
 */
export function isKnownTo(battle: Battle, fighter: Fighter, other: Fighter): boolean {
  return knownBy(battle, fighter, other).length > 0;
}

/** Whether a creature knows of what sort another is by the same, which it does of what is felt for by its kind. */
export function knowsKindOf(battle: Battle, fighter: Fighter, other: Fighter): boolean {
  return knownBy(battle, fighter, other).some(({ kinds }) => kinds !== undefined);
}

/**
 * Whether a creature knows where another is by feeling it stir through what both of them are on or in, whatever is
 * between them: the ground, or the water both are under. Nothing in the air is felt so, nor by the older rules anything
 * without a body; and this is no kind of sight, so that what is felt is not seen for that.
 */
export function feelsStir(battle: Battle, fighter: Fighter, other: Fighter): boolean {
  const { tremorsense = 0 } = sensesOf(fighter);
  if (tremorsense < 1 || other.gone || ![fighter, other].every(isOnGround)) return false;
  if (battle.edition === '5.1' && traitOf(other, 'incorporeal')) return false;
  const [here, there] = [fighter, other].map(({ at, span, up }) => ({ at, span, up }));
  const isNear = feetBetween(battle.ground.grid, here, there) <= tremorsense;
  return isNear && isUnderwater(battle, fighter) === isUnderwater(battle, other);
}

/** Whether a creature is on the ground or in it, or in water: not in the air, inside of another or off the plane. */
function isOnGround(one: Fighter): boolean {
  return isUnderground(one) || ((one.up ?? 0) <= 0 && !flies(one) && one.within === undefined);
}

/** How far a creature perceives what is about it without seeing it, in feet. */
export function perceivesWithin(fighter: Fighter): number {
  return sensesOf(fighter).blindsight ?? 0;
}

/**
 * Whether a creature perceives another where it is by what no illusion takes in: a sense that is none of sight, or a
 * sight that sees through them.
 */
export function seesPastIllusions(battle: Battle, fighter: Fighter, other: Fighter): boolean {
  const { blindsight = -1, truesight = -1 } = sensesOf(fighter);
  const feet = feetBetween(battle.ground.grid, fighter, other);
  return feet <= blindsight || (feet <= truesight && !hasCondition(fighter, 'blinded'));
}

/** Whether a creature has anything to make out others by that it does not see: see `isKnownTo`, `feelsStir`. */
export function sensesUnseen(fighter: Fighter): boolean {
  const { blindsight = 0, tremorsense = 0 } = sensesOf(fighter);
  return Math.max(blindsight, tremorsense) > 0 || boonsOf(fighter).some(({ knows }) => knows);
}
