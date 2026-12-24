import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { flies } from '@axe/domain/rules5e/battle';
import { type Footing, footprintOf, GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { inShapeOf } from '@axe/domain/rules5e/changing';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { isIdleShape, isOfShape, shapeNamed, shiftOf, trulyOf } from '@axe/domain/rules5e/own-shapes';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { TRUE_SHAPE } from '@axe/domain/rules5e/rules-data';

/** What is kept of the round in which one that plays itself got away as mist by its action, which it does but once. */
const AWAY = 'away-as-mist';
/** How much of its hit points one has left as it gets away as mist, and how much of them it comes back with. */
const GOES_AT = 1 / 3;
const COMES_AT = 2 / 3;
/** How many rounds it stays away at the most. */
const LONGEST_AWAY = 3;

/** What there is to know of a fighter to have it change its shape well, besides what it is itself. */
export interface ShiftingAbout {
  /** The changes of its own shape it may make now (see `changesOf`), but for those it would fall by (see `fallsAs`). */
  readonly uses: readonly Use[];
  /** Whether there is any way for it to come to an enemy as it is as this is asked. */
  readonly hasWay: () => boolean;
  /** Whether an enemy is close to it. */
  readonly isBeset: boolean;
}

/** Whether a space is over a drop or a fire, where nothing bears one that does not fly. */
export function isOverGap({ ground }: Pick<Battle, 'ground'>, spot: Footing): boolean {
  return footprintOf(ground.grid, spot).some((cell) => groundIs(ground, cell, GROUND.gap));
}

/** Whether a fighter on the wing would fall where it is as it changed into another shape of its own, by its id. */
export function fallsAs(battle: Battle, fighter: Fighter, id: string): boolean {
  if (!flies(fighter) || !isOverGap(battle, fighter)) return false;
  return !inShapeOf(battle, fighter, id, () => flies(fighter));
}

/** The shape of its own a creature fights in. */
function fightsIn({ shifts }: Creature): string {
  return shifts?.fights ?? TRUE_SHAPE;
}

/** Whether the shape a fighter is in keeps it from something it does in the one it fights in. */
function isKeptFromBlows(fighter: Fighter): boolean {
  const own = trulyOf(fighter);
  const shift = shiftOf(fighter);
  return [...(own.actions ?? []), ...(own.bonus ?? [])].some(
    (action) => !isOfShape(action, shift) && isOfShape(action, fightsIn(own))
  );
}

function into({ uses }: ShiftingAbout, id: string): Use | undefined {
  return uses.find((use) => use.into === id);
}

/** The change back into the shape a fighter fights in, where the one it is in keeps it from its blows and it may. */
export function changeToFight(battle: Battle, fighter: Fighter, about: ShiftingAbout): Use | undefined {
  if (!isKeptFromBlows(fighter)) return undefined;
  const shape = fightsIn(trulyOf(fighter));
  const use = into(about, shape);
  return use && inShapeOf(battle, fighter, shape, about.hasWay) ? use : undefined;
}

/** Whether one away as mist by its action comes back: healed enough, or away long enough for that to do no more. */
function comesBack({ round }: Battle, { hp, maxHp, used }: Fighter): boolean {
  const since = used[AWAY] ?? 0;
  return hp >= maxHp * COMES_AT || round < since || round - since >= LONGEST_AWAY;
}

/**
 * The change of its own shape one that plays itself makes before anything else in its turn: out of mist once it has got
 * away and may act again; into that once badly hurt, where it takes its action to do and it closes its wounds
 * meanwhile, but once in a fight; and back into the shape it fights in, where that takes no more than a bonus action.
 */
export function changeFirst(battle: Battle, fighter: Fighter, about: ShiftingAbout): Use | undefined {
  const own = trulyOf(fighter);
  if (!own.shifts || about.uses.length === 0) return undefined;
  if (isIdleShape(fighter)) {
    const use = into(about, fightsIn(own));
    return use && (use.as === 'bonus' ? !fighter.spent.action : comesBack(battle, fighter)) ? use : undefined;
  }
  const away = toMist(fighter, about);
  if (away?.as === 'action' && !(AWAY in fighter.used) && traitOf(fighter, 'regeneration')?.heals) {
    fighter.used[AWAY] = battle.round;
    return away;
  }
  const back = changeToFight(battle, fighter, about);
  return back?.as === 'bonus' ? back : undefined;
}

function toMist(fighter: Fighter, about: ShiftingAbout): Use | undefined {
  if (!about.isBeset || fighter.hp > fighter.maxHp * GOES_AT) return undefined;
  const own = trulyOf(fighter);
  return about.uses.find((use) => use.into !== undefined && shapeNamed(own, use.into)?.idle);
}

/**
 * The change of its own shape one that plays itself makes with nothing it could strike: back into the shape it fights
 * in, or where it has no way to any enemy, into the first of those of its own it has one in.
 */
export function changeToReach(battle: Battle, fighter: Fighter, about: ShiftingAbout): Use | undefined {
  if (about.uses.length === 0) return undefined;
  const back = changeToFight(battle, fighter, about);
  if (back) return back;
  if (about.hasWay()) return undefined;
  const own = trulyOf(fighter);
  return about.uses.find(
    (use) =>
      use.into !== undefined && !shapeNamed(own, use.into)?.idle && inShapeOf(battle, fighter, use.into, about.hasWay)
  );
}

/**
 * The change into mist one that plays itself ends its turn by, once it has struck, where it is badly hurt with enemies
 * close to it and that takes no more than a bonus action: it takes less harm till it is back out of it.
 */
export function changeToEnd(fighter: Fighter, about: ShiftingAbout): Use | undefined {
  const away = isIdleShape(fighter) || !fighter.spent.action ? undefined : toMist(fighter, about);
  return away?.as === 'bonus' ? away : undefined;
}
