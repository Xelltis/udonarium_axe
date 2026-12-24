import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import { renewUses } from '@axe/domain/rules5e/after-test';
import type { Battle, Beat, Fighter, RolledAgain } from '@axe/domain/rules5e/battle';
import { canAct, homeOf } from '@axe/domain/rules5e/battle';
import { boonsAbout, hasCondition, LOSES_TURN, scoreShiftOf, traitOf } from '@axe/domain/rules5e/conditions';
import { HIDES_AT } from '@axe/domain/rules5e/hiding';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { renewAtInitiative } from '@axe/domain/rules5e/initiative-renewal';
import { leaderOf } from '@axe/domain/rules5e/mounted';
import type { Draw, RollMode } from '@axe/domain/rules5e/rules-dice';
import { rightAfter } from '@axe/domain/rules5e/summons';

/** What a roll for who acts first goes by as somebody is asked about it: a check no number is set for. */
export const ACTS_FIRST: HouseName = 'acts-first';

/** What somebody rolled for who acts first. */
export interface InitiativeRoll {
  readonly who: string;
  /** The others of its kind it rolled for, who act on the same roll, where foes of one kind rolled together. */
  readonly with?: readonly string[];
  readonly faces: readonly number[];
  readonly mode: RollMode;
  readonly bonus: number;
  readonly total: number;
  readonly again?: RolledAgain;
  /** What those who rolled it had back by rolling (see `CreatureTrait.onInitiative`). */
  readonly came?: readonly Beat[];
}

/**
 * Rolls for who acts first and writes it on those it is given. Each of the party rolls for itself;
 * the foes roll as the GM rolls for monsters by both books, once for each kind of them, and every
 * one of a kind has what that came to.
 *
 * One called up to act right after whoever called it does so again, and rolls for nothing (see `Fighter.follows`).
 *
 * It is a check of dexterity, which everything that bears on one's checks bears on. Those `caught` off their guard roll
 * the worse of two by the later rules, as one who cannot act does, and one who is unseen the better; by the earlier
 * ones whoever is caught so goes without its first turn, and without reactions until that turn is over, as others roll
 * already.
 */
export function rollInitiative(
  battle: Battle,
  fighters: readonly Fighter[],
  caught: readonly Fighter[],
  draw: Draw
): InitiativeRoll[] {
  const newer = battle.edition === '5.2.1';
  for (const one of newer ? [] : caught) {
    one.effects.push({ name: LOSES_TURN, from: one.id, until: 'targetEnd' });
    one.reacted = true;
  }
  const rolled = rollingTogether(fighters.filter((one) => !callerOf(fighters, one))).map(([first, ...rest]) => {
    const isCaught = caught.includes(first);
    const isUnseen = hasCondition(first, 'invisible') || (first.hidden ?? 0) >= HIDES_AT;
    const isReady = traitOf(first, 'quickToAct') !== undefined || boonsAbout(battle, first).some((one) => one.readier);
    const better = (isReady ? 1 : 0) + (newer && isUnseen ? 1 : 0);
    const worse = newer ? (isCaught ? 1 : 0) + (canAct(first) ? 0 : 1) : 0;
    const asked = { ability: 'dex', name: ACTS_FIRST, plus: initiativeBonusOf(first), better, worse } as const;
    const roll = rollCheck(battle, first, asked, draw);
    const came: Beat[] = [];
    for (const fighter of [first, ...rest]) {
      fighter.initiative = roll.total;
      fighter.afresh = undefined;
      renewUses(fighter, 'initiative');
      came.push(...renewAtInitiative(battle, fighter, draw));
    }
    return {
      who: first.id,
      ...(rest.length > 0 ? { with: rest.map(({ id }) => id) } : {}),
      ...roll,
      ...(came.length > 0 ? { came } : {}),
    };
  });
  trailCallers(fighters);
  return rolled;
}

/** Whoever one acts right after: whoever leads it, as it is ridden, or called it up to do so, where they are there. */
function callerOf(fighters: readonly Fighter[], fighter: Fighter): Fighter | undefined {
  const { follows, calledBy } = fighter;
  return leaderOf({ fighters }, fighter) ?? (follows ? fighters.find((one) => one.id === calledBy) : undefined);
}

/** Has each that acts right after another do so by the number that one goes by now. */
export function trailCallers(fighters: readonly Fighter[]): void {
  for (const fighter of fighters) {
    const caller = callerOf(fighters, fighter);
    if (caller) fighter.initiative = rightAfter(caller);
  }
}

/** What a fighter adds as it rolls for who acts first, with what is on its dexterity. */
function initiativeBonusOf(fighter: Fighter): number {
  return fighter.creature.initiative + scoreShiftOf(fighter, 'dex');
}

/**
 * Those given, in the lots that roll for who acts first together: each of the party alone, and the
 * foes by the creature they are, as many of a kind as come in at once, each lot where its first comes.
 */
function rollingTogether(fighters: readonly Fighter[]): Fighter[][] {
  const lots: Fighter[][] = [];
  const ofKind = new Map<string, Fighter[]>();
  for (const fighter of fighters) {
    const kind = homeOf(fighter) === 'foes' ? ofKind.get(fighter.creature.id) : undefined;
    if (kind) {
      kind.push(fighter);
      continue;
    }
    const lot = [fighter];
    if (homeOf(fighter) === 'foes') ofKind.set(fighter.creature.id, lot);
    lots.push(lot);
  }
  return lots;
}

/**
 * Those of a fight in the order they act in: the highest roll first, of equal ones the quicker, and
 * those of one kind on the same roll one after another.
 */
export function orderOf(battle: Pick<Battle, 'fighters'>): Fighter[] {
  return [...battle.fighters].sort(
    (a, b) =>
      b.initiative - a.initiative ||
      b.creature.initiative - a.creature.initiative ||
      a.creature.id.localeCompare(b.creature.id) ||
      a.id.localeCompare(b.id)
  );
}
