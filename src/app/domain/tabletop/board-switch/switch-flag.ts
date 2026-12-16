import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { ObjectNode } from '@axe/core/sync/object-node';
import { everySwitchAction, SwitchDefinition } from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchFlagMove } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { clampSwitchNumber, SWITCH_NUMBER_LIMIT } from '@axe/domain/tabletop/board-switch/switch-requirement';

/**
 * A number the room keeps under a name, which switches add to, take from and set, and ask about
 * before they let themselves be pressed or go one way or the other: three levers each adding one,
 * and a door that opens only once the count reaches three.
 *
 * Every seat holds every flag, since the seat that presses a switch is the one that reads what the
 * switch asks of the room; the master alone is shown them. A room saved with them brings them back,
 * and an older version, which does not know the name, passes over them.
 */
@SyncObject('switch-flag')
export class SwitchFlag extends ObjectNode {
  /** The name the switches know it by. */
  @SyncVar() name: string = '';

  /**
   * What it holds now, as a whole number within the limit either way, kept in the value of the node
   * so that a saved room writes it as the text of the flag. A flag handed over empty, or with
   * anything but a number, holds nought.
   */
  get amount(): number {
    return clampSwitchNumber(this.value);
  }
}

/** What a flag holds once a switch has added to it, taken from it, or set it, kept within the limit. */
export function flagValueAfter(held: number, move: SwitchFlagMove, by: number): number {
  const next = move === 'set' ? by : move === 'add' ? held + by : held - by;
  return Math.max(-SWITCH_NUMBER_LIMIT, Math.min(SWITCH_NUMBER_LIMIT, Math.round(next)));
}

/** The flag of the room going by a name, or null where none does. Names are matched as written, ends trimmed. */
export function flagNamed(flags: readonly SwitchFlag[], name: string): SwitchFlag | null {
  const called = name.trim();
  if (called.length < 1) return null;
  return flags.find((flag) => flag.name.trim() === called) ?? null;
}

/**
 * Whether a switch reads or changes the flag of a name: asks for it before it can be pressed, weighs
 * it in a branch, or changes it, in either of its lists and at any depth. Names are matched as
 * {@link flagNamed} matches them.
 */
export function switchUsesFlag(definition: SwitchDefinition, name: string): boolean {
  const called = name.trim();
  if (called.length < 1) return false;
  const named = (held: string): boolean => held.trim() === called;
  if (definition.requires.some((requirement) => requirement.kind === 'flag' && named(requirement.name))) return true;
  return everySwitchAction([...definition.actions, ...definition.offActions]).some(
    (action) =>
      (action.kind === 'flag' && named(action.name)) ||
      (action.kind === 'branch' && action.test.kind === 'flag' && named(action.test.name))
  );
}
