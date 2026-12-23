import { TranslateFn } from '@axe/application/i18n/translate.token';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';

/** One switch a thing carries, as its menu offers it. */
export interface SwitchMenuEntry {
  /** What it is listed as where a thing carries several, or a menu offers more than its own entries. */
  label: string;
  /** Whether there is anything to press of it: none of one put away for good, or that only listens. */
  pressable: boolean;
  /** Whether it has been pressed in a way it counts. */
  pressed: boolean;
  press: () => void;
  edit: () => void;
  tryOut: () => void;
  reset: () => void;
  remove: () => void;
}

/** Somewhere on a thing the master may make a switch it does not have yet. */
export interface SwitchMenuPlace {
  /** The entry that makes it, which says where. */
  label: string;
  add: () => void;
}

export interface BoardSwitchMenuState {
  /** Whether this seat writes switches, which only the master does. */
  canEdit: boolean;
  /** The switches the thing carries, the one on the whole of it first. */
  switches: readonly SwitchMenuEntry[];
  /**
   * Where the master may make a switch the thing does not have yet. A door has none on the whole of
   * it, since clicking it already opens it; one it somehow has can still be written or taken off.
   */
  places: readonly SwitchMenuPlace[];
}

/**
 * The entries a thing on the table offers for its switches.
 *
 * Anybody may press a switch from the menu of what it hangs under; one that cannot be pressed just
 * now still offers to be, and says why when pressed. What a switch does is the master's to read, so
 * writing, trying, setting it again and taking it off are offered to the master alone. A thing with
 * one switch and nowhere to make another has the master's entries for it laid out flat; any other
 * has them under each switch's name.
 */
export function buildBoardSwitchMenu(state: BoardSwitchMenuState, t: TranslateFn): ContextMenuAction[] {
  const pressable = state.switches.filter((entry) => entry.pressable);
  const press: ContextMenuAction[] =
    pressable.length < 1
      ? []
      : pressable.length === 1
        ? [{ name: t('feature.boardSwitch.menu.press'), action: pressable[0].press }]
        : [
            {
              name: t('feature.boardSwitch.menu.press'),
              action: undefined,
              subActions: pressable.map((entry) => ({ name: entry.label, action: entry.press })),
            },
          ];
  if (!state.canEdit) return press;
  const places = state.places.map((place) => ({ name: place.label, action: place.add }));
  const flat = state.switches.length === 1 && places.length < 1;
  const master = flat
    ? masterEntries(state.switches[0], t)
    : state.switches.map((entry) => ({ name: entry.label, action: undefined, subActions: masterEntries(entry, t) }));
  return [...press, ...places, ...master];
}

function masterEntries(entry: SwitchMenuEntry, t: TranslateFn): ContextMenuAction[] {
  return [
    { name: t('feature.boardSwitch.menu.edit'), action: entry.edit },
    { name: t('feature.boardSwitch.menu.try'), action: entry.tryOut },
    ...(entry.pressed ? [{ name: t('feature.boardSwitch.menu.reset'), action: entry.reset }] : []),
    { name: t('feature.boardSwitch.menu.remove'), action: entry.remove },
  ];
}

export interface PressedGroundEntry {
  /** What the ground is listed as. */
  label: string;
  reset: () => void;
}

/**
 * The master's list of painted ground that has been pressed, each set back as it was painted by
 * choosing it. Ground has no menu of its own, so the table's carries it. Left out for anybody else,
 * and while nothing has been pressed.
 */
export function buildPressedGroundMenu(
  canEdit: boolean,
  pressed: readonly PressedGroundEntry[],
  t: TranslateFn
): ContextMenuAction[] {
  if (!canEdit || pressed.length < 1) return [];
  return [
    {
      name: t('feature.boardSwitch.menu.reset'),
      action: undefined,
      subActions: pressed.map((entry) => ({ name: entry.label, action: entry.reset })),
    },
  ];
}
