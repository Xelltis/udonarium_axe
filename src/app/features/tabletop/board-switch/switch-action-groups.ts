import {
  MAX_SWITCH_DEPTH,
  SWITCH_ACTION_KINDS,
  SwitchActionKind,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { isSwitchNestedKind } from '@axe/domain/tabletop/board-switch/switch-nested-action';

/** A heading of the menu a master adds an action from, and the kinds of action under it. */
export interface SwitchActionGroup {
  readonly key: string;
  readonly kinds: readonly SwitchActionKind[];
}

/**
 * Every kind of action a switch may do, sorted under the headings the master looks for it by:
 * talking, showing and hiding, moving things, working on pieces, going one of several ways, linking
 * switches together, staging, and the table and its time.
 */
export const SWITCH_ACTION_GROUPS: readonly SwitchActionGroup[] = [
  { key: 'talk', kinds: ['say', 'secret', 'handout'] },
  { key: 'showHide', kinds: ['reveal', 'conceal', 'removeSelf'] },
  { key: 'move', kinds: ['door', 'move', 'carry', 'spawn', 'deal'] },
  { key: 'pieces', kinds: ['area', 'turn'] },
  { key: 'fork', kinds: ['branch', 'choice', 'random'] },
  { key: 'link', kinds: ['switch', 'flag'] },
  { key: 'staging', kinds: ['sound', 'effect', 'cutIn', 'battle', 'focus'] },
  { key: 'tableTime', kinds: ['showTable', 'tableSetting', 'scene', 'clock', 'timer', 'timerStop'] },
];

/** The kinds of action the master's panel can write so far, which are those a press does. */
export const EDITABLE_SWITCH_KINDS: ReadonlySet<SwitchActionKind> = new Set<SwitchActionKind>([
  ...SWITCH_ACTION_KINDS,
  'switch',
  'flag',
  'branch',
  'choice',
  'random',
]);

/**
 * The headings of the menu for a list at a depth, holding only the kinds the panel can write: the
 * kinds that hold lists of their own only where a list put inside them is still read back, and a
 * heading with nothing left under it left out.
 */
export function switchActionGroupsAt(depth: number): SwitchActionGroup[] {
  return SWITCH_ACTION_GROUPS.map((group) => ({
    key: group.key,
    kinds: group.kinds.filter(
      (kind) => EDITABLE_SWITCH_KINDS.has(kind) && (!isSwitchNestedKind(kind) || depth < MAX_SWITCH_DEPTH)
    ),
  })).filter((group) => group.kinds.length > 0);
}

/**
 * The kinds an action already written may be turned into, in the order of the menu: those that hold
 * no list of their own, as turning an action that holds a list into another would throw its list away.
 */
export const SWITCH_LEAF_KINDS: readonly SwitchActionKind[] = SWITCH_ACTION_GROUPS.flatMap((group) =>
  group.kinds.filter((kind) => EDITABLE_SWITCH_KINDS.has(kind) && !isSwitchNestedKind(kind))
);

/** Whether the master's panel can write an action of a kind, rather than only keeping it as it came. */
export function isEditableSwitchKind(kind: string): kind is SwitchActionKind {
  return (EDITABLE_SWITCH_KINDS as ReadonlySet<string>).has(kind);
}
