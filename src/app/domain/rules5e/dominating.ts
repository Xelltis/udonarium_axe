import { decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, isUnbeaten, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween, isEthereal, wayTo } from '@axe/domain/rules5e/battle-ground';
import { canSee, hasCondition } from '@axe/domain/rules5e/conditions';
import type { CreatureAction, Order, OrderSort } from '@axe/domain/rules5e/rules-data';
import { reachFor } from '@axe/domain/rules5e/walking';

/** The names the orders one in somebody's power is given are told by. */
export const ORDER_NAMES: Record<OrderSort, string> = {
  strike: 'Order to Attack',
  go: 'Order to Move',
  guard: 'Order to Defend Itself',
  control: 'Take Total Control',
  fight: 'Order to Fight',
  hold: 'Order to Guard a Place',
  heed: 'Order Its Next Turn',
};

/** Somebody in the power of another: who, by what, and of whom. */
export interface Dominated {
  readonly who: Fighter;
  readonly on: EffectOn;
  readonly master: Fighter;
}

/**
 * In whose power somebody is that has it do as it is told (see `ConditionGiven.commanded`): nobody's while that one is
 * out cold, or on another plane than it is, for it to be told anything.
 */
export function dominatedOn(battle: Battle, who: Fighter): Dominated | undefined {
  const on = who.effects.find(({ sways, commanded }) => sways && commanded);
  const master = on && fighterOf(battle, on.from);
  if (!on || !master || !isUp(master) || who.gone) return undefined;
  if (hasCondition(master, 'unconscious') || isEthereal(master) !== isEthereal(who)) return undefined;
  return { who, on, master };
}

/** Whoever is in the power of somebody that may tell them what to do now. */
export function dominatedBy(battle: Battle, master: Fighter): Dominated | undefined {
  return battle.fighters.flatMap((one) => dominatedOn(battle, one) ?? []).find((one) => one.master === master);
}

/** Whether somebody does nothing but what the one whose power it is in has it do (see `BoonGiven.gripped`). */
export function isGripped({ effects }: Pick<Fighter, 'effects'>): boolean {
  return effects.some(({ boon }) => boon?.gripped);
}

/** Whether what one was ordered to do is done: whom it was to strike is beaten, or it is where it was to go. */
export function isOrderDone(battle: Battle, who: Fighter, order: Order): boolean {
  if (order.does === 'go') return feetBetween(battle.ground.grid, { at: order.to, span: 1 }, who) === 0;
  if (order.does !== 'strike') return false;
  const at = fighterOf(battle, order.whom);
  return !at || !isUnbeaten(at) || at.side === who.side;
}

/** What one in the power of another has been ordered to do and has not done yet. */
export function orderOn(battle: Battle, one: Dominated): Order | undefined {
  const { order } = one.on;
  if (!order || !isOrderDone(battle, one.who, order)) return order;
  one.on.order = undefined;
  if (order.does === 'go') one.who.spent.arrived = true;
  return undefined;
}

/** Whom one in the power of another is to strike and nobody besides, by its mark (see `Order`). */
export function quarryOf(battle: Battle, fighter: Fighter): string | undefined {
  const one = isGripped(fighter) ? undefined : dominatedOn(battle, fighter);
  const order = one && orderOn(battle, one);
  return order?.does === 'strike' ? order.whom : undefined;
}

/** Orders one in the power of another to do something. */
function give({ who, on, master }: Dominated, order: Order): Beat[] {
  on.order = order;
  const at = order.does === 'strike' ? { at: order.whom } : {};
  return [{ is: 'order', who: master.id, to: who.id, name: on.name, does: order.does, ...at }];
}

/**
 * Has whoever has another in its power tell it what to do where it has nothing left to do that it was told: to strike
 * one of their enemies that it sees, or to look after itself, as it does where it is told nothing. One left to itself
 * has it strike the nearest of those, and of those as near the one with the fewest hit points.
 */
export function tell(battle: Battle, one: Dominated): Beat[] {
  if (isGripped(one.who) || orderOn(battle, one)) return [];
  const { who, on, master } = one;
  const far = (foe: Fighter): number => feetBetween(battle.ground.grid, who, foe);
  const foes = battle.fighters
    .filter((foe) => foe.side !== master.side && isUp(foe) && foe !== who && canSee(battle, who, foe))
    .sort((a, b) => far(a) - far(b) || a.hp - b.hp);
  if (foes.length < 1) return [];
  const options = [
    ...foes.map(({ id }) => ({ id: `strike/${id}`, name: ORDER_NAMES.strike, who: id })),
    { id: 'guard', name: ORDER_NAMES.guard },
  ];
  const pick = decide(battle, master, { is: 'orders', who: who.id, name: on.name }, options, () => options[0].id);
  if (pick === PASS) return [];
  return give(one, pick === 'guard' ? { does: 'guard' } : { does: 'strike', whom: pick.slice('strike/'.length) });
}

/**
 * Has one in the power of another be told what to do in the middle of its own turn, where it has nothing left to do
 * that it was told, as it may be at any time by the older rules alone; once in a turn, where it is told nothing.
 */
export function tellAtOnce(battle: Battle, one: Dominated): Beat[] {
  if (one.on.commanded !== 'anyTime' || one.who.spent.untold) return [];
  const beats = tell(battle, one);
  if (beats.length < 1) one.who.spent.untold = true;
  return beats;
}

/** Has a fighter tell whoever is in its power what to do as its own turn ends, where it is told so on that alone. */
export function tellAtEnd(battle: Battle, fighter: Fighter): Beat[] {
  const one = dominatedBy(battle, fighter);
  return one?.on.commanded === 'inTurn' ? tell(battle, one) : [];
}

/**
 * What a fighter may have whoever is in its power do, on its own turn: any order takes nothing of it, and total control
 * takes its action, which the older rules alone give (see `ConditionGiven.commanded`).
 */
export function ordersOf(battle: Battle, fighter: Fighter, as: 'action' | 'bonus'): CreatureAction[] {
  const one = dominatedBy(battle, fighter);
  if (!one) return [];
  const { on } = one;
  const text = battle.spellOf(on.name)?.text ?? '';
  const deed = (orders: OrderSort): CreatureAction => ({
    kind: 'orders',
    name: ORDER_NAMES[orders],
    text,
    orders,
    ...(orders === 'control' ? {} : { free: true }),
  });
  if (as === 'action') return on.commanded === 'anyTime' ? [deed('control')] : [];
  return isGripped(one.who) ? [] : (['strike', 'go', 'guard'] as const).map(deed);
}

/** The cells a fighter may order whoever is in its power to go to: any of those that one comes to on its own feet. */
export function placesToSend(battle: Battle, fighter: Fighter): (cell: number) => boolean {
  const one = dominatedBy(battle, fighter);
  if (!one) return () => false;
  const reach = reachFor(battle, one.who, Infinity, 0);
  return (cell) => cell !== one.who.at && reach.feet[cell] < Infinity && reach.stops(cell);
}

/** Gives the order a fighter gives by one of its own deeds (see `ordersOf`) to whoever is in its power. */
export function orderBy(
  battle: Battle,
  fighter: Fighter,
  sort: OrderSort,
  { at, targets: [whom] = [] }: { at?: number; targets?: readonly string[] }
): Beat[] {
  const one = dominatedBy(battle, fighter);
  if (!one) return [];
  switch (sort) {
    case 'strike':
      return whom === undefined ? [] : give(one, { does: 'strike', whom });
    case 'go':
      return at === undefined ? [] : give(one, { does: 'go', to: at });
    case 'guard':
      return give(one, { does: 'guard' });
    case 'control':
      return takeControl(battle, one);
    default:
      return [];
  }
}

/** Has a fighter take total control of whoever is in its power until the end of its next turn. */
function takeControl(battle: Battle, { who, on, master }: Dominated): Beat[] {
  const isOfIt = (one: EffectOn): boolean => one.boon?.gripped === true && one.from === master.id;
  who.effects = who.effects.filter((one) => !isOfIt(one));
  who.effects.push({
    name: on.name,
    from: master.id,
    boon: { gripped: true },
    until: 'sourceEnd',
    fresh: battle.turn === master.id,
    ...(on.condition ? { while: on.condition } : {}),
  });
  return [{ is: 'order', who: master.id, to: who.id, name: on.name, does: 'control' }];
}

/** The shortest way for a fighter to as near a cell as it comes on its own feet; nothing where it comes no nearer. */
export function wayToCell(battle: Battle, fighter: Fighter, to: number): number[] | undefined {
  const { grid } = battle.ground;
  const reach = reachFor(battle, fighter, Infinity, 0);
  const off = (cell: number): number => feetBetween(grid, { at: cell, span: fighter.span }, { at: to, span: 1 });
  let best = fighter.at;
  for (let cell = 0; cell < reach.feet.length; cell++) {
    if (reach.feet[cell] === Infinity || !reach.stops(cell)) continue;
    if ((off(cell) - off(best) || reach.feet[cell] - reach.feet[best]) < 0) best = cell;
  }
  return best === fighter.at ? undefined : wayTo(reach, best);
}
