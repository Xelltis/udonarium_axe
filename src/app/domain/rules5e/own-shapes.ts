import type { Fighter } from '@axe/domain/rules5e/battle';
import type { Creature, CreatureAction, CreatureSize, OwnShape } from '@axe/domain/rules5e/rules-data';
import { TRUE_SHAPE } from '@axe/domain/rules5e/rules-data';

/** The name of what being in a shape of its own gives a creature, among its traits. */
const SHAPE_TRAIT = 'Shapechanger';

/** The shape of its own a creature is in, by the id of that; nothing in its true one. */
export function shapeNamed({ shifts }: Pick<Creature, 'shifts'>, shift: string | undefined): OwnShape | undefined {
  return shifts?.into.find(({ id }) => id === shift);
}

/** Whether something a creature does, or a trait of it, is there in the shape of its own it is in. */
export function isOfShape({ forms }: Pick<CreatureAction, 'forms'>, shift: string | undefined): boolean {
  return !forms || forms.includes(shift ?? TRUE_SHAPE);
}

/**
 * A creature in a shape of its own, by the id of that: what it truly is, but for what is otherwise in that shape, and
 * for the traits it has in others alone.
 */
export function inOwnShape(own: Creature, shift?: string): Creature {
  if (!own.shifts) return own;
  const { size, ac = 0, speed, senses, boon } = shapeNamed(own, shift) ?? {};
  const traits = (own.traits ?? []).filter((trait) => isOfShape(trait, shift));
  return {
    ...own,
    ...(size ? { size } : {}),
    ac: own.ac + ac,
    ...(speed ? { speed } : {}),
    ...(senses ? { senses: { ...own.senses, ...senses } } : {}),
    traits: boon ? [...traits, { name: SHAPE_TRAIT, text: '', boon }] : traits,
  };
}

/** The shape of its own a creature is met in, by its id; nothing for one met as it truly is. */
export function shapeMetIn({ shifts }: Pick<Creature, 'shifts'>): string | undefined {
  return shifts?.starts;
}

/** How large a creature is as it is met: as large as the shape of its own that is. */
export function sizeMet(creature: Pick<Creature, 'shifts' | 'size'>): CreatureSize {
  return shapeNamed(creature, shapeMetIn(creature))?.size ?? creature.size;
}

/** What a creature is in its true shape, whichever of its own it is in. */
export function trulyOf({ creature, unshifted }: Pick<Fighter, 'creature' | 'unshifted'>): Creature {
  return unshifted ?? creature;
}

/**
 * The shape of its own a fighter is in as things stand, by its id; nothing in its true one, as one is that takes others
 * by magic where all magic is stilled (see `OwnShapes.magic`).
 */
export function shiftOf(fighter: Fighter): string | undefined {
  return fighter.stilled && trulyOf(fighter).shifts?.magic ? undefined : fighter.shift;
}

/** The shape of its own a fighter is in; nothing in its true one. */
export function ownShapeOf(fighter: Fighter): OwnShape | undefined {
  return shapeNamed(trulyOf(fighter), shiftOf(fighter));
}

/** Whether a fighter is in a shape it takes no actions in but to change again, as a vampire is as mist. */
export function isIdleShape(fighter: Fighter): boolean {
  return ownShapeOf(fighter)?.idle === true;
}
