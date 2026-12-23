import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween, isEthereal } from '@axe/domain/rules5e/battle-ground';
import { isHeldBack } from '@axe/domain/rules5e/conditions';
import { isOrderDone, ORDER_NAMES, wayToCell } from '@axe/domain/rules5e/dominating';
import type { CreatureAction, Order, OrderSort, SmallAction, SummonCommands } from '@axe/domain/rules5e/rules-data';
import { reachFor } from '@axe/domain/rules5e/walking';
import { goesByOrders } from '@axe/domain/rules5e/whose-hand';

/** What those a caster has made may be commanded to do: fight, strike one, go or guard somewhere, defend itself, or its next turn. */
const COMMANDS = ['fight', 'strike', 'go', 'hold', 'guard', 'heed'] as const satisfies readonly OrderSort[];
type CommandSort = (typeof COMMANDS)[number];

/** How near the place it guards an enemy has to come for one that guards it to go at them, in feet. */
const GUARDED_FT = 30;
/** How near the place it was sent to one is there for all purposes, where it comes no nearer, others being there too, in feet. */
const NEAR_ENOUGH = 15;
/** How far one without a longer reach strikes from near, in feet. */
const REACH_FT = 5;

/** What has one do as it is commanded, where anything has (see `SummonAsked.commands`). */
function commandsOn({ effects }: Pick<Fighter, 'effects'>): (EffectOn & { heeds: SummonCommands }) | undefined {
  return effects.find((one): one is EffectOn & { heeds: SummonCommands } => one.heeds !== undefined);
}

/**
 * Those a fighter has made by a spell that it may command now: as near as that says, on the plane it is on, one that is
 * out cold being told nothing.
 */
export function heedersOf(battle: Battle, fighter: Fighter, spell?: string): Fighter[] {
  return battle.fighters.filter((one) => {
    const on = commandsOn(one);
    if (!on || on.from !== fighter.id || (spell !== undefined && on.name !== spell)) return false;
    if (!isUp(one) || one.gone || isEthereal(one) !== isEthereal(fighter)) return false;
    return feetBetween(battle.ground.grid, fighter, one) <= on.heeds.within;
  });
}

/** What one that does as it is commanded has been told and has not done yet; nothing for one that was told nothing. */
export function commandOn(battle: Battle, fighter: Fighter): Order | undefined {
  const on = commandsOn(fighter);
  const order = on?.order;
  if (!on || !order || !isDone(battle, fighter, order)) return order;
  on.order = undefined;
  if (order.does === 'go') fighter.spent.arrived = true;
  return undefined;
}

function isDone(battle: Battle, fighter: Fighter, order: Order): boolean {
  if (isOrderDone(battle, fighter, order)) return true;
  if (order.does !== 'go') return false;
  const off = feetBetween(battle.ground.grid, { at: order.to, span: 1 }, fighter);
  return off <= NEAR_ENOUGH && wayToCell(battle, fighter, order.to) === undefined;
}

/** Whether one does as it is commanded, and how it is while it is told nothing (see `SummonCommands.unbidden`). */
export function unbiddenOf(fighter: Fighter): SummonCommands['unbidden'] | undefined {
  return commandsOn(fighter)?.heeds.unbidden;
}

/**
 * Which of its enemies one that does as it is commanded goes at, and nothing for one that is under no command: any,
 * told to fight; whom it was told to strike; those that come near what it guards; and otherwise nobody, but for one
 * that defends itself while it is told nothing, those within its reach and those who have attacked it since its last
 * turn.
 */
export function goesAtOnCommand(battle: Battle, fighter: Fighter): ((foe: Fighter) => boolean) | undefined {
  const on = commandsOn(fighter);
  if (!on) return undefined;
  const { grid } = battle.ground;
  const isInReach = (foe: Fighter): boolean => feetBetween(grid, fighter, foe) <= reachOfBlows(fighter);
  const order = commandOn(battle, fighter);
  switch (order?.does) {
    case 'fight':
    case 'heed':
      return () => true;
    case 'strike':
      return ({ id }) => id === order.whom;
    case 'hold':
      return (foe) => isInReach(foe) || feetBetween(grid, { at: order.at, span: 1 }, foe) <= GUARDED_FT;
    case 'go':
      return () => false;
    default:
      return on.heeds.unbidden === 'dodges'
        ? () => false
        : (foe) => isInReach(foe) || fighter.assailed?.includes(foe.id) === true;
  }
}

function reachOfBlows({ creature: { actions = [] } }: Fighter): number {
  const reaches = actions.flatMap((one) => (one.kind === 'attack' && one.to !== 'ranged' ? [one.reach ?? 0] : []));
  return Math.max(REACH_FT, ...reaches);
}

/** Notes who attacked one that defends itself while it is told nothing, for it to strike back at. */
export function noteAssailed(target: Fighter, by: Fighter): void {
  if (unbiddenOf(target) !== 'defends' || by === target || target.assailed?.includes(by.id)) return;
  target.assailed = [...(target.assailed ?? []), by.id];
}

/** Has one whose turn ends be done with the turn it was told what to do in, and forget who attacked it before that. */
export function heedNoLonger(fighter: Fighter): void {
  const on = commandsOn(fighter);
  if (on?.order?.does === 'heed') on.order = undefined;
  fighter.assailed = undefined;
}

/**
 * The commands a fighter may give those it has made with its bonus action, for each spell it has made any by: the same
 * to all of them it commands at a time (see `commandBy`).
 */
export function commandsOf(battle: Battle, fighter: Fighter): CreatureAction[] {
  if (isHeldBack(fighter, 'bonus')) return [];
  const spells = [...new Set(heedersOf(battle, fighter).flatMap((one) => commandsOn(one)?.name ?? []))];
  return spells.flatMap((commands) =>
    COMMANDS.map((orders): CreatureAction => ({
      kind: 'orders',
      name: ORDER_NAMES[orders],
      text: battle.spellOf(commands)?.text ?? '',
      orders,
      commands,
    }))
  );
}

/** The cells those a fighter has made by a spell may be sent to, or told to guard: any that one of them comes to. */
export function placesToCommand(battle: Battle, fighter: Fighter, spell: string): (cell: number) => boolean {
  const reaches = heedersOf(battle, fighter, spell).map((one) => ({ one, reach: reachFor(battle, one, Infinity, 0) }));
  return (cell) =>
    reaches.some(({ one, reach }) => cell === one.at || (reach.feet[cell] < Infinity && reach.stops(cell)));
}

/** The order a command is, or nothing where it is told of nobody, or of no place, that it needs. */
function orderFor(sort: CommandSort, at: number | undefined, whom: string | undefined): Order | undefined {
  switch (sort) {
    case 'strike':
      return whom === undefined ? undefined : { does: 'strike', whom };
    case 'go':
      return at === undefined ? undefined : { does: 'go', to: at };
    case 'hold':
      return at === undefined ? undefined : { does: 'hold', at };
    default:
      return { does: sort };
  }
}

/**
 * Has a fighter give a command to those it has made by a spell: to all that are near enough, or to those of them it
 * picks, one after another.
 */
export function commandBy(
  battle: Battle,
  fighter: Fighter,
  { orders, commands }: Pick<SmallAction, 'orders' | 'commands'>,
  { at, targets: [whom] = [] }: { at?: number; targets?: readonly string[] }
): Beat[] {
  const sort = COMMANDS.find((one) => one === orders);
  const order = sort && orderFor(sort, at, whom);
  if (!order || commands === undefined) return [];
  return pickHeeders(battle, fighter, commands).flatMap((one) => command(one, order));
}

/** Tells one that does as it is commanded something, which it does from its next turn on. */
export function command(one: Fighter, order: Order): Beat[] {
  const on = commandsOn(one);
  if (!on) return [];
  on.order = order;
  const at = order.does === 'strike' ? { at: order.whom } : {};
  return [{ is: 'order', who: on.from, to: one.id, name: on.name, does: order.does, ...at }];
}

function pickHeeders(battle: Battle, fighter: Fighter, spell: string): Fighter[] {
  const all = heedersOf(battle, fighter, spell);
  const picked: Fighter[] = [];
  while (picked.length < all.length - 1) {
    const rest = all.filter((one) => !picked.includes(one));
    const options = rest.map((one): AskOption => ({ id: one.id, name: one.creature.name, who: one.id }));
    const pick = decide(battle, fighter, { is: 'bidden', who: fighter.id, name: spell }, options, () => PASS);
    const one = rest.find(({ id }) => id === pick);
    if (!one) break;
    picked.push(one);
  }
  return picked.length > 0 ? picked : all;
}

/**
 * The command one who acts by itself gives those it has made that were told nothing, or have done what they were told,
 * where it has anybody to fight: to fight for it.
 */
export function commandToFight(battle: Battle, fighter: Fighter): CreatureAction | undefined {
  if (fighter.spent.bonus || foesOf(battle, fighter).length < 1) return undefined;
  const isIdle = (one: Fighter): boolean => goesByOrders(one.effects) && commandOn(battle, one) === undefined;
  const spells = heedersOf(battle, fighter).flatMap((one) => (isIdle(one) ? [commandsOn(one)?.name] : []));
  return commandsOf(battle, fighter).find(
    (one) => one.kind === 'orders' && one.orders === 'fight' && spells.includes(one.commands)
  );
}
