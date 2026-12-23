import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { Use } from '@axe/domain/rules5e/blows';
import { dropEffects, letGo } from '@axe/domain/rules5e/conditions';
import { growInto, spotOfSize } from '@axe/domain/rules5e/growing';
import { isInRunningWater } from '@axe/domain/rules5e/immersion';
import { sunOn } from '@axe/domain/rules5e/light-sources';
import { inOwnShape, shapeNamed, shiftOf, trulyOf } from '@axe/domain/rules5e/own-shapes';
import type { RulesEdition, SmallAction } from '@axe/domain/rules5e/rules-data';
import { CELLS_OF_SIZE, TRUE_SHAPE } from '@axe/domain/rules5e/rules-data';
import { formsFor, shapeInto } from '@axe/domain/rules5e/shapes';

/**
 * Has a fighter be in one of the shapes of its own, by the id of that, or in its true one, and as large as it is there;
 * not one that has no others. Where all magic is stilled, one that takes them by magic is in its true shape for as long
 * as it is (see `OwnShapes.magic`).
 */
export function beInShape(fighter: Fighter, shift: string | undefined, edition: RulesEdition): void {
  const own = fighter.unshifted ?? fighter.ungrown ?? fighter.creature;
  if (!own.shifts) return;
  fighter.unshifted = own;
  fighter.shift = shift === TRUE_SHAPE ? undefined : shift;
  fighter.ungrown = undefined;
  fighter.creature = inOwnShape(own, shiftOf(fighter));
  fighter.span = CELLS_OF_SIZE[fighter.creature.size];
  growInto(fighter, edition);
}

/** The cell a fighter would stand on in another shape of its own, or nothing where there is no room for that. */
function spotFor(battle: Battle, fighter: Fighter, id: string): number | undefined {
  const own = trulyOf(fighter);
  const span = CELLS_OF_SIZE[shapeNamed(own, id)?.size ?? own.size];
  return spotOfSize(battle, fighter, span);
}

/**
 * Whether a fighter may change into a shape of its own: into no other than its true one where it has no other of that
 * id, nor into the one it is in, nor where it cannot change at all, nor where there is no room for it, nor into another
 * one while something keeps it in its true one, as a moonbeam does. One with no hit points left that has escaped as
 * mist stays that (see `escapeAsMist`).
 */
export function mayChange(battle: Battle, fighter: Fighter, id: string): boolean {
  const { shifts } = trulyOf(fighter);
  if (!shifts || fighter.dead || (fighter.shift ?? TRUE_SHAPE) === id) return false;
  if (id !== TRUE_SHAPE && (!shapeNamed({ shifts }, id) || fighter.effects.some((one) => one.keepsShape))) return false;
  if (fighter.hp <= 0 && fighter.shift !== undefined) return false;
  return !cannotChangeAt(battle, fighter) && spotFor(battle, fighter, id) !== undefined;
}

/** Whether a fighter is where it cannot change its shape, as a vampire is in sunlight or in water that runs. */
export function cannotChangeAt(battle: Battle, fighter: Fighter): boolean {
  const { stoppedIn = [] } = trulyOf(fighter).shifts ?? {};
  if (stoppedIn.includes('sunlight') && sunOn(battle, fighter) !== undefined) return true;
  return stoppedIn.includes('runningWater') && isInRunningWater(battle, fighter);
}

/** Looks at a fight as though a fighter were in another shape of its own already, by the id of that. */
export function inShapeOf<T>(battle: Battle, fighter: Fighter, id: string, look: () => T): T {
  const { creature, unshifted, shift, ungrown, span, at } = fighter;
  fighter.at = spotFor(battle, fighter, id) ?? at;
  beInShape(fighter, id, battle.edition);
  try {
    return look();
  } finally {
    Object.assign(fighter, { creature, unshifted, shift, ungrown, span, at });
  }
}

/**
 * Has a fighter change into another shape of its own, by the id of that, take up as much room as it does, and let go of
 * whom it cannot hold in that.
 */
export function changeInto(battle: Battle, fighter: Fighter, id: string): Beat[] {
  const at = spotFor(battle, fighter, id) ?? fighter.at;
  const way = [fighter.at, at];
  beInShape(fighter, id, battle.edition);
  fighter.at = at;
  return [
    { is: 'changes', who: fighter.id, into: shiftOf(fighter) ?? TRUE_SHAPE, span: fighter.span },
    ...(way[0] === at ? [] : [{ is: 'walk' as const, who: fighter.id, way, feet: 0, how: 'step' as const }]),
    ...letGo(battle, fighter),
  ];
}

/**
 * Has a fighter back in its true shape, as it dies or as something forces it out of the one it is in: one of its own,
 * or one of a creature of the books it took or was turned into, but for what a curse made of it (see `turnByCurse`).
 */
export function revert(battle: Battle, fighter: Fighter): Beat[] {
  const beats = dropEffects(fighter, ({ shapes, boon }) => shapes === true && boon?.turnsInto === undefined);
  return fighter.shift === undefined ? beats : [...beats, ...changeInto(battle, fighter, TRUE_SHAPE)];
}

/**
 * Has one that takes other shapes by magic look as it truly is where all magic is stilled, or be back in the one it
 * took once nothing stills it there any more (see `OwnShapes.magic`).
 */
export function unveil(battle: Battle, fighter: Fighter): Beat[] {
  if (fighter.shift === undefined || !trulyOf(fighter).shifts?.magic) return [];
  return changeInto(battle, fighter, fighter.shift);
}

/** The shapes an action turns a fighter into, each as a use of its own: those of its own, or creatures of the books. */
export function changesOf(battle: Battle, fighter: Fighter, action: SmallAction, as: Use['as']): Use[] {
  return changesInto(battle, fighter, action).map((into) => ({ as, action, into }));
}

function changesInto(battle: Battle, fighter: Fighter, action: SmallAction): string[] {
  if (!action.becomes) {
    const { into = [] } = trulyOf(fighter).shifts ?? {};
    return [TRUE_SHAPE, ...into.map(({ id }) => id)].filter((id) => mayChange(battle, fighter, id));
  }
  const now = fighter.effects.find(({ name, shapes }) => shapes && name === action.name) && fighter.form?.id;
  const forms = formsFor(battle, fighter, action.becomes, fighter).filter(({ id }) => id !== now);
  forms.sort((a, b) => b.cr - a.cr || a.id.localeCompare(b.id));
  return [...(now ? [TRUE_SHAPE] : []), ...forms.map(({ id }) => id)];
}

/**
 * Has a fighter change into the shape a use of its picked, of its own or of the creature of an id (see `changesOf`).
 */
export function change(battle: Battle, fighter: Fighter, action: SmallAction, into: string): Beat[] {
  const { becomes, name } = action;
  if (!becomes) return mayChange(battle, fighter, into) ? changeInto(battle, fighter, into) : [];
  if (into === TRUE_SHAPE) return dropEffects(fighter, ({ shapes }) => shapes === true);
  const form = formsFor(battle, fighter, becomes, fighter).find(({ id }) => id === into);
  if (!form) return [];
  const from = { name, by: fighter.id, mind: becomes.mind, keeps: becomes.keeps, hp: 'own' } as const;
  return shapeInto(fighter, form, from, battle.edition);
}
