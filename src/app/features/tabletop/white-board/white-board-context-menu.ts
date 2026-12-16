import { TranslateFn } from '@axe/application/i18n/translate.token';
import { isTutorialPart } from '@axe/application/tabletop/tutorial-board';
import { ContextMenuAction, ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import { buildLockToggleAction } from '@axe/application/ui/tabletop-context-menu-actions';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { castPlaceOf } from '@axe/domain/tabletop/cast-place/cast-place';
import { clampBoardPitch, MAX_BOARD_PITCH, WhiteBoard } from '@axe/domain/tabletop/white-board';

/** The angles worth a click of their own; the panel covers everything between. */
export const BOARD_PITCH_STEPS: readonly number[] = [0, 45, MAX_BOARD_PITCH];

export interface WhiteBoardMenuHandlers {
  onDraw(board: WhiteBoard): void;
  /** Opens the settings of a place for characters, offered on such a place alone. */
  onCastPlace(board: WhiteBoard): void;
  onDetachAll(board: WhiteBoard): void;
  onCopy(board: WhiteBoard): void;
  onSave(board: WhiteBoard): void;
  onDelete(board: WhiteBoard): void;
  /** Takes the tutorial off the table and leaves the sample pieces, offered on the first table's tutorial boards. */
  onPutAwayTutorial(): void;
  /** Clears the first table down to a blank one, offered on the first table's tutorial boards. */
  onClearToBlankTable(): void;
}

/** What this seat may do with what is set on a board, as the boards' service answers it (`WhiteBoardService`). */
export interface WhiteBoardMenuReach {
  /** Whether something set on the board is this seat's to take off. */
  readonly takesOff: boolean;
  /** Whether this seat may take the board away, which takes off everything set on it first. */
  readonly takesDown: boolean;
  /** Whether this seat may put the tutorial away, which takes each of its boards away. */
  readonly putsAwayTutorial: boolean;
  /** The entries for the switches on the board. Left out for none. */
  readonly switchEntries?: readonly ContextMenuAction[];
}

/**
 * A white board's right-click menu: draw, tilt, lock, then its switches, then save, copy and delete. A
 * place for characters has its settings first, and lies flat, so it is not offered a tilt.
 *
 * Tilting and locking act on the board directly; everything else is left to the handlers. The entry
 * that takes everything off the board is offered only while something set on it is this seat's to take
 * off, and the one that deletes it only where this seat may take off everything set on it. The two that
 * put the tutorial away, leaving the sample pieces or leaving a blank table, are offered only on the
 * first table's tutorial boards, to a seat that may take each of them away.
 */
export function buildWhiteBoardContextMenu(
  board: WhiteBoard,
  reach: WhiteBoardMenuReach,
  t: TranslateFn,
  handlers: WhiteBoardMenuHandlers
): ContextMenuAction[] {
  const draw = { name: t('feature.whiteBoard.contextMenu.draw'), action: () => handlers.onDraw(board) };
  const tilt = {
    name: t('feature.whiteBoard.contextMenu.pitch'),
    action: undefined,
    subActions: BOARD_PITCH_STEPS.map((pitch) => ({
      name: (board.pitch === pitch ? '✔ ' : '') + t(`feature.whiteBoard.pitch.${pitch}`),
      action: () => {
        board.pitch = clampBoardPitch(pitch);
        SoundEffect.play(PresetSound.cardPut);
      },
    })),
  };
  const settings = { name: t('feature.castPlace.menu.settings'), action: () => handlers.onCastPlace(board) };
  const menu: ContextMenuAction[] = [
    ...(castPlaceOf(board) ? [settings, draw] : [draw, tilt]),
    buildLockToggleAction(
      board.isLock,
      (next) => {
        board.isLock = next;
      },
      t
    ),
    ContextMenuSeparator,
  ];

  if (reach.takesOff) {
    menu.push({ name: t('feature.whiteBoard.contextMenu.detachAll'), action: () => handlers.onDetachAll(board) });
  }

  menu.push(ContextMenuSeparator);
  const switchEntries = reach.switchEntries ?? [];
  if (switchEntries.length > 0) menu.push(...switchEntries, ContextMenuSeparator);
  menu.push({ name: t('feature.whiteBoard.contextMenu.save'), action: () => handlers.onSave(board) });
  menu.push({ name: t('feature.whiteBoard.contextMenu.copy'), makes: 'thing', action: () => handlers.onCopy(board) });
  if (reach.takesDown) {
    menu.push({ name: t('feature.whiteBoard.contextMenu.delete'), action: () => handlers.onDelete(board) });
  }
  if (reach.putsAwayTutorial && isTutorialPart(board.identifier)) {
    menu.push(ContextMenuSeparator);
    menu.push({ name: t('feature.tabletop.tutorial.putAway'), action: () => handlers.onPutAwayTutorial() });
    menu.push({ name: t('feature.tabletop.tutorial.clearToBlank'), action: () => handlers.onClearToBlankTable() });
  }

  return menu;
}
