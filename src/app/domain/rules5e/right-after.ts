import { isMagicAction } from '@axe/domain/rules5e/barred-uses';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { Use } from '@axe/domain/rules5e/blows';
import { grant } from '@axe/domain/rules5e/harm';
import { isAttackAction } from '@axe/domain/rules5e/imbued';
import type { CreatureAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * Whether something may be done as things stand now, as far as that goes by what was done before it: always, but for
 * what is `opened` by something, which may be done once and before anything else (see `TurnSpent.opened`), and for what
 * is `granted` by something, which may be done once in the same turn.
 */
export function isOpen({ spent }: Fighter, { name, opened, granted }: CreatureAction): boolean {
  if (granted && !spent.granted?.includes(name)) return false;
  return !opened || spent.opened?.some((one) => one.name === name) === true;
}

/**
 * Closes what was open to a fighter as it sets about something else, and opens what that opens (see
 * `ActionBase.opens`), or what any bonus action does (see `CreatureTrait.afterBonus`). What a bonus action of several
 * blows opened stays open as those are struck, and doing it gives up what is left of them.
 */
export function turnTo(fighter: Fighter, action: CreatureAction, isBonus = false): void {
  const { spent } = fighter;
  if (action.opened) {
    const after = spent.opened?.find(({ name }) => name === action.name)?.after;
    if (after !== undefined) spent.pending = spent.pending?.filter((step) => !isStepOf(fighter, step.of, after));
    if (action.kind !== 'goes') spent.opened = undefined;
    return;
  }
  const isUnderWay = spent.opened?.some(({ after }) => after !== undefined && isStepOf(fighter, [action.name], after));
  if (isUnderWay && !isBonus) return;
  const next = action.opens === undefined ? [] : [{ name: action.opens }];
  const opened = [...next, ...(isBonus ? openedByBonus(fighter, action.name) : [])];
  spent.opened = opened.length > 0 ? opened : undefined;
}

/** Whether any of what goes by some names is one of the blows of an action of several of a fighter's. */
function isStepOf({ creature }: Fighter, names: readonly string[], whole: string): boolean {
  const found = [...(creature.bonus ?? []), ...(creature.actions ?? [])].find(({ name }) => name === whole);
  return found?.kind === 'multi' && found.steps.some(({ of }) => of.some((name) => names.includes(name)));
}

/** What a fighter may do right after a bonus action of a name, by the names of it. */
export function openedByBonus({ creature }: Fighter, after: string): NonNullable<Fighter['spent']['opened']> {
  return (creature.traits ?? []).flatMap(({ afterBonus }) =>
    afterBonus && !afterBonus.but.includes(after) ? afterBonus.opens.map((name) => ({ name, after })) : []
  );
}

/** The attack of several a fighter began last this turn, whose blows those left to it are. */
function begunLast({ creature, spent }: Fighter): CreatureAction | undefined {
  const all = [...(creature.actions ?? []), ...(creature.bonus ?? [])].filter(({ kind }) => kind === 'multi');
  return [...(spent.did ?? [])].reverse().flatMap((name) => all.find((one) => one.name === name) ?? [])[0];
}

/**
 * Opens to a fighter what its features let it do right after the Attack action or the Magic action (see
 * `CreatureTrait.onAction`). After a blow of an Attack action of several it is open as well, and doing it gives up what
 * is left of them.
 */
export function openByAction(fighter: Fighter, use: Use): void {
  const { creature, spent } = fighter;
  const names = (creature.traits ?? []).flatMap(({ onAction }) => (onAction === undefined ? [] : [onAction]));
  if (names.length < 1 || use.as !== 'action') return;
  const whole = use.pending ? begunLast(fighter) : use.action;
  const isLeft = (spent.pending?.length ?? 0) > 0;
  if (!whole || (isLeft && !use.pending) || !(isAttackAction(whole) || isMagicAction(use))) return;
  const others = (spent.opened ?? []).filter(({ name }) => !names.includes(name));
  spent.opened = [...others, ...names.map((name) => ({ name, ...(isLeft ? { after: whole.name } : {}) }))];
}

/** Opens to a fighter what a critical hit of its on somebody lets it do right after it (see `CreatureTrait.onCrit`). */
export function openByCrit({ creature, spent }: Fighter, struck: string): void {
  const opens = (creature.traits ?? []).flatMap(({ onCrit }) => (onCrit === undefined ? [] : [onCrit]));
  if (opens.length > 0) spent.opened = opens.map((name) => ({ name, toward: struck }));
}

/** What an attack roll of a fighter's that missed somebody lays on them for it (see `CreatureTrait.onMiss`). */
export function learnFromMiss(battle: Battle, fighter: Fighter, missed: Fighter, draw: Draw): Beat[] {
  return (fighter.creature.traits ?? []).flatMap(({ name, onMiss }) =>
    onMiss ? grant(battle, missed, onMiss, { name, by: fighter.id }, draw) : []
  );
}
