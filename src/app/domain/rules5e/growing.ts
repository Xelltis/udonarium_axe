import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { othersAbout } from '@axe/domain/rules5e/battle';
import { footprintOf, hasRoom } from '@axe/domain/rules5e/battle-ground';
import { isWeaponBlow } from '@axe/domain/rules5e/dropped-weapons';
import { bringRiders } from '@axe/domain/rules5e/riding';
import type {
  AttackAction,
  BoonGiven,
  Creature,
  DamageKind,
  HitEffect,
  RulesEdition,
} from '@axe/domain/rules5e/rules-data';
import { abilityOfBlow, CELLS_OF_SIZE, CREATURE_SIZES } from '@axe/domain/rules5e/rules-data';
import { diceOf, diceText } from '@axe/domain/rules5e/rules-dice';

/** The dice of a blow, twice as many of them. */
function twiceThrown(hit: HitEffect): HitEffect {
  const damage = hit.damage?.map((roll) => {
    const dice = diceOf(roll.dice);
    return dice ? { ...roll, dice: diceText({ ...dice, count: dice.count * 2 }) } : roll;
  });
  return { ...hit, ...(damage ? { damage } : {}) };
}

/**
 * A creature a size larger than it is, or as large as it was, whose weapons deal twice their dice where it has them by
 * strength.
 */
export function grownOf(creature: Creature, edition: RulesEdition, isLarger: boolean): Creature {
  const isHeavier = (one: AttackAction): boolean =>
    isWeaponBlow(edition, one.name) && abilityOfBlow(creature, one, edition) === 'str';
  return {
    ...(isLarger ? sizedBy(creature, 1) : creature),
    actions: creature.actions?.map((one) =>
      one.kind === 'attack' && one.hit && isHeavier(one) ? { ...one, hit: twiceThrown(one.hit) } : one
    ),
  };
}

/**
 * A creature as large as all it is under has it be, one thing after another (see `BoonGiven.grows`): what has one be
 * Large leaves its blows as they are, and one larger than that as large as it is.
 */
function grownUnder(own: Creature, edition: RulesEdition, effects: readonly EffectOn[]): Creature {
  return effects.reduce((as, { boon }): Creature => {
    if (!boon?.grows) return as;
    if (boon.grows === 'larger' || boon.grows === 'smaller') return sizedBy(as, boon.grows === 'larger' ? 1 : -1);
    if (boon.grows !== 'large') return grownOf(as, edition, boon.grows === true);
    return CREATURE_SIZES.indexOf(as.size) < CREATURE_SIZES.indexOf('large') ? { ...as, size: 'large' } : as;
  }, own);
}

/** A creature so many sizes larger than it is, or smaller, as far as there are any. */
function sizedBy(creature: Creature, by: number): Creature {
  const at = Math.max(0, Math.min(CREATURE_SIZES.length - 1, CREATURE_SIZES.indexOf(creature.size) + by));
  return { ...creature, size: CREATURE_SIZES[at] };
}

/** The kinds of damage a body deals, or what one holds, with nothing of magic about it. */
const BODILY: readonly DamageKind[] = ['bludgeoning', 'piercing', 'slashing'];

/**
 * Whether a blow is struck with what grows and shrinks with whoever strikes it, as the spell for that has it: a weapon,
 * as what a monster is born with is, and by the newer rules bare hands, but nothing that is a spell's alone. What a
 * monster of the newer rules has go far, and that is told of as no weapon, is one only where it harms as a body does,
 * which a ray does not.
 */
export function isSizedBlow(edition: RulesEdition, action: AttackAction): boolean {
  if (action.spell) return false;
  if (/\bUnarmed Strike\b/.test(action.name)) return edition === '5.2.1';
  if (action.plus !== undefined || action.weapon || action.to === 'melee') return true;
  return (action.hit?.damage ?? []).some(({ type }) => BODILY.some((kind) => kind === type));
}

/** Whether there is the space about a fighter that something takes it to have for it to grow by that at all. */
export function hasSpaceToGrow(battle: Battle, fighter: Fighter, grows: BoonGiven['grows']): boolean {
  return grows !== 'large' || spotOfSize(battle, fighter, CELLS_OF_SIZE.large) !== undefined;
}

/**
 * The cell a fighter would stand on as large as so many cells, in room of its own where some of that is its space now.
 */
export function spotOfSize(battle: Battle, fighter: Fighter, span: number): number | undefined {
  if (span <= fighter.span) return fighter.at;
  return spotsAbout(battle, fighter, span).find((at) => hasRoom(battle.ground, { at, span }));
}

/** The cells a space so many cells across may lie on that has all of a fighter's own in it, and nobody else. */
export function spotsAbout(battle: Battle, fighter: Fighter, span: number): number[] {
  const { grid } = battle.ground;
  const taken = new Set(othersAbout(battle, fighter).flatMap((one) => footprintOf(grid, one)));
  const more = Array.from({ length: span - fighter.span + 1 }, (_, nth) => nth);
  const col = fighter.at % grid.cols;
  const cells = more.flatMap((up) => more.flatMap((left) => (left > col ? [] : [fighter.at - left - up * grid.cols])));
  return cells.filter((at) => {
    const space = at < 0 ? [] : footprintOf(grid, { at, span });
    return space.length === span ** 2 && !space.some((cell) => taken.has(cell));
  });
}

/**
 * Has a fighter grow by what it came under last of all it is under (see `BoonGiven.grows`): as much larger as that has
 * it be where there is room for it, and as large as it is where there is none, its weapons growing with it either way.
 */
export function growUp(battle: Battle, fighter: Fighter): Beat[] {
  const grows = fighter.effects.filter(({ boon }) => boon?.grows).pop();
  if (!grows?.boon || (fighter.ungrown && fighter.unshaped)) return [];
  const { size } = fighter.creature;
  const before = fighter.span;
  const larger = grownUnder(fighter.ungrown ?? fighter.creature, battle.edition, fighter.effects);
  const span = CELLS_OF_SIZE[larger.size];
  const at = spotOfSize(battle, fighter, span);
  if (at === undefined) grows.boon = { ...grows.boon, grows: grows.boon.grows === 'larger' ? undefined : 'cramped' };
  sizeAgain(fighter, battle.edition);
  if (at === undefined && fighter.span > before) fighter.outgrew ??= before;
  if (fighter.creature.size === size) return [];
  const way = [fighter.at, at ?? fighter.at];
  fighter.at = way[1];
  return [
    ...(way[0] === way[1] ? [] : [{ is: 'walk' as const, who: fighter.id, way, feet: 0, how: 'step' as const }]),
    grown(fighter, before),
    ...bringRiders(battle, fighter),
  ];
}

/** What is told of somebody of another size than it was, that was so many cells across. */
function grown({ id: who, span, creature: { size } }: Fighter, before: number): Beat {
  return { is: 'grow', who, span, ...(span === before ? { size } : {}) };
}

/** Has a fighter be as large as all it is under has it be, as one kept so is read again. */
export function growInto(fighter: Fighter, edition: RulesEdition): void {
  if (!fighter.effects.some(({ boon }) => boon?.grows)) return;
  if (fighter.ungrown && fighter.unshaped) return;
  const own = fighter.ungrown ?? fighter.creature;
  fighter.ungrown = own;
  fighter.grownBy = edition;
  fighter.creature = grownUnder(own, edition, fighter.effects);
  fighter.span = CELLS_OF_SIZE[fighter.creature.size];
}

/**
 * Has a fighter be as large as it was before it grew, once nothing it is under has it grow any more, or as large as
 * what is left of all that did has it be.
 */
export function shrinkBack(fighter: Fighter, dropped: readonly EffectOn[]): Beat[] {
  const { ungrown, grownBy, span } = fighter;
  if (!ungrown || !grownBy || !dropped.some(({ boon }) => boon?.grows)) return [];
  const { size } = fighter.creature;
  sizeAgain(fighter, grownBy);
  if (fighter.span > span) fighter.outgrew ??= span;
  return fighter.creature.size === size ? [] : [grown(fighter, span)];
}

/** Has a fighter be as large as all it is under has it be, or as it is by itself where nothing has it be otherwise. */
function sizeAgain(fighter: Fighter, edition: RulesEdition): void {
  const own = fighter.ungrown;
  if (!own || fighter.effects.some(({ boon }) => boon?.grows)) return growInto(fighter, edition);
  fighter.ungrown = undefined;
  if (fighter.unshaped) {
    fighter.unshaped = own;
    return;
  }
  fighter.creature = own;
  fighter.span = CELLS_OF_SIZE[own.size];
}
