import { Alarm, clampAlarmSeconds } from '@axe/domain/alarm/alarm';
import type { SwitchAction, SwitchDefinition } from '@axe/domain/tabletop/board-switch/switch-definition';
import {
  isSwitchNestedKind,
  listsInside,
  SwitchNestedAction,
} from '@axe/domain/tabletop/board-switch/switch-nested-action';

/** As many countdowns of switches as a room runs at once. */
export const MAX_SWITCH_TIMERS = 10;

/** How long a countdown that ran out is left standing before a switch starting another clears it away. */
export const SWITCH_TIMER_LINGER_MS = 30_000;

/** The lists a switch holds under the names a path writes them by: its two, then each word's own, `word0` on. */
function namedLists(definition: SwitchDefinition): [name: string, actions: readonly SwitchAction[]][] {
  return [
    ['actions', definition.actions],
    ['offActions', definition.offActions],
    ...definition.heard.words.map((word, at): [string, readonly SwitchAction[]] => [`word${at}`, word.actions]),
  ];
}

/**
 * Where an action stands in a switch, found as the very action the switch holds: the list it is
 * written in, then each place in a list and, going down, which list of the action at that place it
 * is held in, in the order `listsInside` gives them, written as `actions:2.0.1`. Null where the
 * switch does not hold it.
 */
export function switchActionPath(definition: SwitchDefinition, action: SwitchAction): string | null {
  for (const [name, list] of namedLists(definition)) {
    const steps = stepsTo(list, action);
    if (steps) return `${name}:${steps.join('.')}`;
  }
  return null;
}

function stepsTo(actions: readonly SwitchAction[], wanted: SwitchAction): number[] | null {
  for (const [at, action] of actions.entries()) {
    if (action === wanted) return [at];
    if (!isSwitchNestedKind(action.kind)) continue;
    for (const [inside, list] of listsInside(action as SwitchNestedAction).entries()) {
      const below = stepsTo(list, wanted);
      if (below) return [at, inside, ...below];
    }
  }
  return null;
}

/** The action a path written by {@link switchActionPath} leads to in a switch as it stands, or null. */
export function switchActionAt(definition: SwitchDefinition, path: string): SwitchAction | null {
  const [name, written, ...rest] = typeof path === 'string' ? path.split(':') : [];
  const list = namedLists(definition).find((held) => held[0] === name);
  if (rest.length > 0 || !list || !written) return null;
  const steps = written.split('.');
  if (steps.length % 2 === 0 || steps.some((step) => !/^\d+$/.test(step))) return null;
  let actions = list[1];
  let found: SwitchAction | null = null;
  for (const [order, step] of steps.map(Number).entries()) {
    if (order % 2 === 0) {
      found = actions[step] ?? null;
      if (!found) return null;
      continue;
    }
    if (!found || !isSwitchNestedKind(found.kind)) return null;
    const inside: readonly SwitchAction[] | undefined = listsInside(found as SwitchNestedAction)[step];
    if (!inside) return null;
    actions = inside;
  }
  return found;
}

/** A seat in the room, as far as choosing who does what a countdown holds needs to know. */
export interface SwitchTimerSeat {
  readonly peerId: string;
  readonly gameMaster: boolean;
}

/**
 * The seat that does what a switch's countdown holds when it runs out: the one that started it while
 * it is still in the room, and otherwise a master, the same one on every seat, the first by its peer
 * id. Null where neither is in the room, and then nobody does it.
 */
export function switchTimerRunner(starter: string, seats: readonly SwitchTimerSeat[]): string | null {
  if (starter.length > 0 && seats.some((seat) => seat.peerId === starter)) return starter;
  const masters = seats.filter((seat) => seat.gameMaster).map((seat) => seat.peerId);
  return masters.sort()[0] ?? null;
}

/**
 * When a switch's countdown runs out, by the clock of the seat that started it; long ago for one
 * whose start is not a time.
 */
export function switchTimerEndsAt(alarm: Alarm): number {
  const started = Number(alarm.initTimeStamp);
  return (Number.isFinite(started) ? started : 0) + clampAlarmSeconds(alarm.alarmTime) * 1000;
}

/**
 * How many milliseconds a switch's countdown has left at a time, never more than it runs for, as a
 * seat whose clock runs behind the starter's would count, nor below none.
 */
export function switchTimerLeft(alarm: Alarm, now: number): number {
  const total = clampAlarmSeconds(alarm.alarmTime) * 1000;
  return Math.max(0, Math.min(total, switchTimerEndsAt(alarm) - now));
}
