import { TranslateFn } from '@axe/application/i18n/translate.token';
import {
  ContextMenuAction,
  type ContextMenuRadialGroup,
  ContextMenuSeparator,
} from '@axe/application/ui/context-menu.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { GameCharacterContextMenuModel } from '@axe/features/character/game-character/game-character-context-menu';

/** What the menu of a piece the reader may look at but not handle does, each left out where it is not offered. */
export interface ReadOnlyCharacterContextMenuCallbacks {
  /** Opens the piece's detail, its sheet as far as its disclosure lets the reader read it. */
  readonly onShowDetail: () => void;
  /** Opens the memo kept with the piece, to be read. Left out where it is not offered. */
  readonly onShowMemo?: () => void;
  /** Aims at the piece, or stops aiming at it. Left out where it takes no aim. */
  readonly onToggleTarget?: () => void;
  /** Stops aiming at everything. Left out where nothing is aimed at. */
  readonly onClearTargets?: () => void;
  /** Looks out of the piece in first person. Left out where it may not be looked out of. */
  readonly onViewFirstPerson?: () => void;
  /** Follows the piece from behind with the table's camera. Left out where it may not be, or is already. */
  readonly onFollowFromBehind?: () => void;
  /** Gives the table its own camera back, where the piece is followed from behind. */
  readonly onStopFollowing?: () => void;
  /** Starts measuring from the piece with the ruler. Left out for a seat that has no ruler. */
  readonly onMeasureFrom?: () => void;
}

/**
 * The menu of a piece the reader may look at but not handle, as another player's or the game master's
 * where the room keeps a player to their own pieces: only what reads it or aims from it, its detail and
 * its memo, which opens to be read, aiming at it, looking out of it or from behind it and measuring
 * from it, after what else lies under the pointer, and last the entries for its switches, which
 * anybody may press. Nothing that writes the piece is offered, nor the palette and remote controller
 * that say lines and change values as it.
 *
 * It offers what it knows to read and nothing else, so an entry added to the full menu of a piece is
 * not offered here until it is put here too.
 */
export function buildReadOnlyCharacterContextMenu(
  char: GameCharacter,
  callbacks: ReadOnlyCharacterContextMenuCallbacks,
  t: TranslateFn,
  overlapEntries: readonly ContextMenuAction[] = [],
  switchEntries: readonly ContextMenuAction[] = []
): ContextMenuAction[] {
  return buildReadOnlyCharacterContextMenuModel(char, callbacks, t, overlapEntries, switchEntries).actions;
}

/**
 * The menu of {@link buildReadOnlyCharacterContextMenu} with its entries in the groups of a radial
 * menu, each under the group the full menu of a piece puts it in: the detail and the memo as the
 * piece's basics, looking and measuring with how it is shown, and aiming with the piece itself.
 */
export function buildReadOnlyCharacterContextMenuModel(
  char: GameCharacter,
  callbacks: ReadOnlyCharacterContextMenuCallbacks,
  t: TranslateFn,
  overlapEntries: readonly ContextMenuAction[] = [],
  switchEntries: readonly ContextMenuAction[] = []
): GameCharacterContextMenuModel {
  const entry = (key: string, run: (() => void) | undefined): ContextMenuAction[] =>
    run ? [{ name: t(`feature.character.contextMenu.${key}`), action: () => run() }] : [];
  const basics = [...entry('showDetail', callbacks.onShowDetail), ...entry('memo', callbacks.onShowMemo)];
  const sight = [
    ...entry('viewFirstPerson', callbacks.onViewFirstPerson),
    ...entry('followFromBehind', callbacks.onFollowFromBehind),
    ...entry('stopFollowing', callbacks.onStopFollowing),
    ...entry('measureFrom', callbacks.onMeasureFrom),
  ];
  const aim = callbacks.onToggleTarget;
  const aiming: ContextMenuAction[] = [
    ...(aim
      ? [{ name: (char.targeted ? '✔ ' : '') + t('feature.character.contextMenu.target'), action: () => aim() }]
      : []),
    ...entry('clearTargets', callbacks.onClearTargets),
  ];
  const radialGroups: ContextMenuRadialGroup[] = [
    { name: t('feature.character.contextMenu.radialBasic'), icon: 'badge', actions: basics },
    { name: t('feature.character.contextMenu.radialDisplay'), icon: 'visibility', actions: sight },
    {
      name: t('feature.character.contextMenu.radialObject'),
      icon: 'settings',
      actions: [...overlapEntries, ...aiming, ...switchEntries],
    },
  ];
  return {
    actions: [
      ...(overlapEntries.length > 0 ? [...overlapEntries, ContextMenuSeparator] : []),
      ...basics,
      ...(sight.length > 0 ? [ContextMenuSeparator, ...sight] : []),
      ContextMenuSeparator,
      ...aiming,
      ...(switchEntries.length > 0 ? [ContextMenuSeparator, ...switchEntries] : []),
    ],
    radialGroups,
  };
}
