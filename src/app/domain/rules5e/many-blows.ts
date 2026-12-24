import type { Fighter, TurnSpent } from '@axe/domain/rules5e/battle';
import { flies } from '@axe/domain/rules5e/battle';
import type { ActionStep, AttackAction, CreatureAction, MultiAction, StepSwap } from '@axe/domain/rules5e/rules-data';
import { averageOf, type Draw, rollDice } from '@axe/domain/rules5e/rules-dice';

/** Every set of steps something made of several may ever be taken by, whichever of them it is as a turn goes. */
export function waysThrough({ steps, or = [], once }: MultiAction): ActionStep[][] {
  return [steps, ...or, ...(once ? [once.steps] : [])];
}

/** The sets of steps something made of several may be taken by, as the turn of a fighter has gone so far. */
export function waysNow({ spent }: Fighter, { steps, or = [], once }: MultiAction): ActionStep[][] {
  return once && spent.did?.includes(once.did) ? [once.steps] : [steps, ...or];
}

/** How many times over a step is taken, on the average where dice are thrown for that. */
export function likelyTimes({ times, dice }: ActionStep): number {
  return dice ? averageOf(dice) : times;
}

/** How many uses of something of a name so many steps come to, at the most. */
export function timesThrough(steps: readonly ActionStep[], name: string): number {
  return steps.reduce((sum, step) => sum + (step.of.includes(name) ? likelyTimes(step) : 0), 0);
}

/** Something as it is done as a step of something else: only from near or only from afar, or only to somebody. */
export function asStep<T extends CreatureAction>(action: T, { to, onlyAt }: Partial<ActionStep> = {}): T {
  const narrowed = action.kind === 'attack' && to && action.to === 'either' ? struckOnly(action, to) : action;
  return onlyAt === undefined ? (narrowed as T) : ({ ...narrowed, onlyAt } as T);
}

/** A blow that may be struck from near and from afar, as it is struck the one way alone. */
function struckOnly(action: AttackAction, to: 'melee' | 'ranged'): AttackAction {
  return to === 'melee' ? { ...action, to, range: undefined } : { ...action, to, reach: undefined };
}

/**
 * Begins something made of several: the steps of it are what is left of the turn, those whose number is thrown for with
 * as many as come up, after those left already where it takes a bonus action.
 */
export function begin(
  fighter: Fighter,
  action: MultiAction,
  { steps, as }: { steps?: readonly ActionStep[]; as: string },
  draw: Draw
): void {
  const { spent } = fighter;
  const begun = (steps ?? action.steps).map(({ dice, ...one }) => ({
    ...one,
    times: dice ? rollDice(dice, draw).total : one.times,
    of: [...one.of],
  }));
  spent.pending = [...(as === 'bonus' ? (spent.pending ?? []) : []), ...begun];
  fighter.bothHands = begun.some(({ twoHanded }) => twoHanded) ? true : undefined;
  spent.apart = action.apart ? [] : undefined;
  spent.swap = action.swap;
  spent.follows = action.follows && { ...action.follows, landed: [] };
}

/** Something that may be done next of an attack of several under way, by its name and the step it would be of. */
export interface OpenStep {
  readonly name: string;
  /** The step it would be of; none for what one of the steps is given up for. */
  readonly step?: ActionStep;
  /** The spells alone it may be to cast, where it casts any. */
  readonly spells?: readonly string[];
}

/** Everything that may be done next of an attack of several under way, none of it twice. */
export function openSteps(fighter: Fighter): OpenStep[] {
  const { pending = [] } = fighter.spent;
  const open = pending.flatMap((step) => step.of.map((name): OpenStep => ({ name, step, spells: step.spells })));
  const swap = swapLeft(fighter);
  const swaps = (swap?.of ?? [])
    .filter((name) => !open.some((one) => one.name === name))
    .map((name): OpenStep => ({ name, spells: swap?.spells }));
  const seen = new Set<string>();
  return [...open, ...swaps].filter(({ name, step }) => {
    const key = `${name}/${step?.to}/${step?.onlyAt}/${step?.first}`;
    return !seen.has(key) && seen.add(key);
  });
}

/** What steps left of an attack of several may be given up for, where there are enough of those it is given up for. */
function swapLeft(fighter: Fighter): StepSwap | undefined {
  const { swap } = fighter.spent;
  if (!swap || (swap.aloft && !flies(fighter))) return undefined;
  const left = givenUpFor(fighter, swap).reduce((sum, { times }) => sum + times, 0);
  return left >= (swap.takes ?? 1) ? swap : undefined;
}

/** The steps left one of which is given up for something, the one that harms the least first. */
function givenUpFor(fighter: Fighter, { from }: StepSwap): ActionStep[] {
  const harm = harmsOf(fighter);
  const isGiven = ({ times, of, first, onlyAt }: ActionStep): boolean =>
    times > 0 && !first && onlyAt === undefined && of.some((name) => from?.includes(name) ?? harm(name) >= 0);
  return (fighter.spent.pending ?? []).filter(isGiven).sort((a, b) => most(a, harm) - most(b, harm));
}

/** Whether a fighter has a blow left of an attack of several to forgo for something that is none of its own. */
export function mayForgoBlow(fighter: Fighter): boolean {
  return givenUpFor(fighter, { of: [] }).length > 0;
}

/** Has a fighter forgo a blow left of an attack of several, the one that harms the least. */
export function forgoBlow(fighter: Fighter): void {
  const { spent } = fighter;
  const [least] = givenUpFor(fighter, { of: [] });
  if (least) least.times--;
  spent.pending = spent.pending?.filter(({ times }) => times > 0);
  if (!spent.pending?.length) spent.pending = undefined;
}

function most({ of }: ActionStep, harm: (name: string) => number): number {
  return Math.max(...of.map(harm));
}

/** What a blow of a fighter's deals on the average, by its name; less than nothing for what is no blow. */
function harmsOf({ creature: { actions = [] } }: Fighter): (name: string) => number {
  return (name) => {
    const blow = actions.find((one) => one.name === name);
    if (blow?.kind !== 'attack') return -1;
    return (blow.hit?.damage ?? []).reduce((sum, { dice, instead }) => sum + (instead ? 0 : averageOf(dice)), 0);
  };
}

/** Takes something done off what is left of an attack of several, and what may be done only before it with it. */
export function takeOff(fighter: Fighter, action: CreatureAction): void {
  const { spent } = fighter;
  const pending = spent.pending ?? [];
  const found = pending.filter((step) => isOf(step, action)).sort((a, b) => a.of.length - b.of.length)[0];
  if (found) take(found, action.name);
  else giveUp(fighter, action.name);
  spent.pending = pending.filter(({ times, of, first }) => times > 0 && of.length > 0 && (!first || found?.first));
  if (spent.pending.length === 0) spent.pending = undefined;
}

/** Whether something done is one of the uses a step is made of. */
function isOf({ of, to, onlyAt }: ActionStep, action: CreatureAction): boolean {
  if (!of.includes(action.name)) return false;
  if (to && action.kind === 'attack' && action.to !== to) return false;
  return onlyAt === undefined || (action.kind !== 'multi' && 'onlyAt' in action && action.onlyAt === onlyAt);
}

function take(step: ActionStep, name: string): void {
  step.times--;
  if (step.differs) step.of = step.of.filter((one) => one !== name);
}

/**
 * Gives up as many steps as what was done takes the place of, and the leave to do that, where it was for one use alone,
 * or for one of each.
 */
function giveUp(fighter: Fighter, name: string): void {
  const { spent } = fighter;
  const { swap } = spent;
  if (!swap) {
    if (spent.pending?.[0]) spent.pending[0].times--;
    return;
  }
  for (let left = swap.takes ?? 1; left > 0; left--) {
    const [least] = givenUpFor(fighter, swap);
    if (least) least.times--;
  }
  if (swap.often) return;
  const own = storeBehind(fighter, name);
  const of = swap.each ? swap.of.filter((one) => storeBehind(fighter, one) !== own) : [];
  spent.swap = of.length > 0 ? { ...swap, of } : undefined;
}

/** What an action of a fighter's of a name draws on, by the name of that, or the name itself. */
function storeBehind({ creature: { actions = [] } }: Fighter, name: string): string {
  return actions.find((one) => one.name === name)?.pool ?? name;
}

/** Lays by one thing more to be done of the turn, to the one alone it may be done to. */
export function addStep(spent: TurnSpent, step: ActionStep, onlyAt: string): void {
  spent.pending = [...(spent.pending ?? []), { ...step, of: [...step.of], onlyAt }];
}

/**
 * Whether something made of several may be begun by something one of so many steps of it is given up for, for whoever
 * would otherwise do that and nothing else: by an action of a name, and by a spell where it casts one.
 */
export function mayBeginBy(
  fighter: Fighter,
  { swap }: MultiAction,
  steps: readonly ActionStep[] = [],
  { name }: CreatureAction,
  spell?: string
): boolean {
  if (!swap?.of.includes(name) || (spell !== undefined && swap.spells && !swap.spells.includes(spell))) return false;
  return swapLeft({ ...fighter, spent: { ...fighter.spent, pending: [...steps], swap } }) !== undefined;
}
