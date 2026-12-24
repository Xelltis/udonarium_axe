import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, reachOf, wayTo } from '@axe/domain/rules5e/battle-ground';
import { canSee, canSeeAt, dropEffects, speedOf } from '@axe/domain/rules5e/conditions';
import { bring } from '@axe/domain/rules5e/harm';
import { makeOut, seesThrough } from '@axe/domain/rules5e/mere-images';
import type { ConditionName, SmallAction, Spell, StaysMoved } from '@axe/domain/rules5e/rules-data';
import { sensesOf } from '@axe/domain/rules5e/sensing';

/** The name of turning to the senses of one's double, and of turning back to one's own. */
export const SEE_BY_DOUBLE = 'Use the Double’s Senses';
export const SEE_FOR_ONESELF = 'Use Its Own Senses';

const TURNS_TO_DOUBLE: SmallAction = {
  kind: 'companion',
  name: SEE_BY_DOUBLE,
  text: 'It sees through the eyes of its double and hears through its ears, blind and deaf to its own surroundings meanwhile.',
  bids: 'double',
};
const TURNS_BACK: SmallAction = {
  kind: 'companion',
  name: SEE_FOR_ONESELF,
  text: 'It sees and hears its own surroundings again, and no longer those of its double.',
  bids: 'double',
};

/** What somebody is in its own body while it perceives through its double in place of that. */
const SHUT_OFF: readonly ConditionName[] = ['blinded', 'deafened'];

const DOUBLE_ID = /^double:(.+)$/;

/** The name the double of somebody goes by as a target. */
export function doubleIdOf(caster: string): string {
  return `double:${caster}`;
}

/** Whose double a name is of; nothing for the name of anything else. */
export function doubledOf(id: string): string | undefined {
  return DOUBLE_ID.exec(id)?.[1];
}

/** What the spell somebody has a double by left on the board, while it has one (see `Spell.double`). */
export function doubleOf({ standing }: Battle, caster: string): StandingSpell | undefined {
  return standing.find((one) => one.double !== undefined && one.from === caster);
}

/** Has the double a spell makes appear in the space of its caster, who perceives by it as the spell has it. */
export function raiseDouble(battle: Battle, caster: Fighter, spell: Spell, left: StandingSpell): void {
  const { span } = caster;
  const at = spell.kind === 'zone' ? (left.centre ?? caster.at) : caster.at;
  left.centre = at;
  left.cells = footprintOf(battle.ground.grid, { at, span });
  left.double = { span, senses: false };
  if (spell.double === 'both') lookBy(caster, left);
}

/** Has somebody perceive by its double from now on, and its party see by the eyes of that. */
function lookBy(caster: Fighter, standing: StandingSpell): void {
  const { darkvision: dark } = sensesOf(caster);
  if (standing.double) standing.double.senses = true;
  standing.eye = dark ? { dark } : {};
}

/** What somebody may do about the senses of its double with a bonus action, where it has to turn to them. */
export function doubleDeeds(battle: Battle, caster: Fighter): SmallAction[] {
  const made = doubleOf(battle, caster.id);
  if (!made?.double || battle.spellOf(made.spell)?.double !== 'switched') return [];
  return [made.double.senses ? TURNS_BACK : TURNS_TO_DOUBLE];
}

/**
 * Has somebody turn from its own senses to those of its double, blind and deaf to what is about itself meanwhile, or
 * back again.
 */
export function switchSenses(battle: Battle, caster: Fighter): Beat[] {
  const made = doubleOf(battle, caster.id);
  if (!made?.double) return [];
  const { spell: name } = made;
  if (made.double.senses) {
    made.double.senses = false;
    made.eye = undefined;
    return dropEffects(
      caster,
      (one) => one.name === name && one.from === caster.id && SHUT_OFF.some((each) => each === one.condition)
    );
  }
  lookBy(caster, made);
  return SHUT_OFF.flatMap((is) => bring(battle, caster, { is, until: 'spell' }, { name, by: caster.id }));
}

/** How many feet what a spell left may be moved at once, by how far its caster goes where it goes by that. */
export function feetMoved(battle: Battle, caster: Fighter | undefined, { feet, strides }: StaysMoved): number {
  return strides === undefined ? feet : strides * (caster ? speedOf(battle, caster) : 0);
}

/** Every cell the double of somebody gets to within so many feet, round whatever is solid, and the way there. */
export function doubleReach(
  { ground }: Battle,
  centre: number,
  span: number,
  feet: number
): { cells: number[]; wayTo(cell: number): number[] } {
  const reach = reachOf(ground, { at: centre, span, flies: true }, feet);
  const isGotTo = (cell: number): boolean => cell !== centre && reach.feet[cell] <= feet;
  return {
    cells: [...ground.cells.keys()].filter(isGotTo),
    wayTo: (cell) => (isGotTo(cell) ? [centre, ...wayTo(reach, cell).filter((each) => each !== centre)] : []),
  };
}

/** Has the double of somebody go to a cell. */
export function sendDouble(battle: Battle, caster: Fighter, standing: StandingSpell, end: number): Beat[] {
  const { grid } = battle.ground;
  const { span = 1 } = standing.double ?? {};
  const feet = feetBetween(grid, { at: standing.centre ?? end, span }, { at: end, span });
  standing.centre = end;
  standing.cells = footprintOf(grid, { at: end, span });
  return [{ is: 'shift', who: caster.id, spell: standing.spell, feet }];
}

/**
 * The doubles of its foes a creature takes for those: each that it sees and has not made out, while it does not see
 * the one it is of anywhere.
 */
export function doublesBelieved(battle: Battle, fighter: Fighter): StandingSpell[] {
  return battle.standing.filter((one) => {
    if (!one.double || one.centre === undefined || seesThrough(one, fighter)) return false;
    const caster = fighterOf(battle, one.from);
    if (!caster || caster.side === fighter.side || canSee(battle, fighter, caster)) return false;
    return canSeeAt(battle, fighter, { at: one.centre, span: one.double.span });
  });
}

/** Whether a creature takes the double of somebody for that one, and so has no idea that it is anywhere else. */
export function isTakenIn(battle: Battle, fighter: Fighter, { id }: Fighter): boolean {
  const made = doubleOf(battle, id);
  return made !== undefined && doublesBelieved(battle, fighter).includes(made);
}

/** Has a blow go through the double of somebody, which nothing harms, and tell whoever struck it that it is one. */
export function goThroughDouble(battle: Battle, id: string, by: string | undefined): Beat[] {
  const made = doubleOf(battle, doubledOf(id) ?? '');
  const striker = by === undefined ? undefined : fighterOf(battle, by);
  return made && striker && !seesThrough(made, striker) ? [makeOut(made, striker)] : [];
}
