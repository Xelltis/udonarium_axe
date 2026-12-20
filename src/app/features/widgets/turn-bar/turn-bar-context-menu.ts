import type { TranslateFn } from '@axe/application/i18n/translate.token';
import { type ContextMenuAction, ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import {
  FACTION_PHASE_MODES,
  type FactionPhaseMode,
  TURN_ORDER_MODES,
  type TurnOrderMode,
} from '@axe/domain/tabletop/turn-order-mode';
import type { SideMove, SideMoves } from '@axe/domain/tabletop/turn-side';

/** The ways a side is moved, in the order its menu offers them. */
const SIDE_MOVES: readonly SideMove[] = ['first', 'earlier', 'later'];

/**
 * The menu of a side's heading on the turn order bar: putting the side first, one place earlier or
 * one place later, and opening the round's part of the room settings. A way the side cannot go, as
 * first for the side that is, is shown but cannot be pressed.
 */
export function buildTurnBarSideMenu(
  moves: SideMoves,
  move: (way: SideMove) => void,
  openRoundSettings: () => void,
  t: TranslateFn
): ContextMenuAction[] {
  return [
    ...SIDE_MOVES.map((way) => ({
      name: t(`feature.turnBar.sideMove.${way}`),
      enabled: moves[way],
      action: () => move(way),
    })),
    ContextMenuSeparator,
    { name: t('feature.turnBar.openRoundSettings'), action: openRoundSettings },
  ];
}

/** How a piece stands in the round, as the menu of its face offers what may be done with its turn. */
export interface FaceTurn {
  /** Whether a round is under way, outside which a piece neither acts out nor is marked, waits nor steps in. */
  readonly inRound: boolean;
  /** Whether its turn is the one being taken. */
  readonly isNow: boolean;
  /** Whether it has had its turn this round. */
  readonly isActed: boolean;
  /** Whether it waits to step in. */
  readonly isHeld: boolean;
  readonly mayActOut: boolean;
  readonly mayUnact: boolean;
  readonly mayHold: boolean;
  readonly mayInterrupt: boolean;
}

/** What the menu of a face on the turn order bar does. */
export interface FaceMenuDoes {
  setCurrent(): void;
  actOut(): void;
  unact(): void;
  hold(): void;
  interrupt(): void;
  /** Opens the round's part of the room settings; left out for a reader who may not change them. */
  readonly openRoundSettings?: () => void;
}

/**
 * The menu of a face on the turn order bar.
 *
 * First what goes with the round: for a reader who may take the turn for the piece (`turn`), giving the
 * piece the turn and, while a round is under way, having it take its turn and end it at once or, once
 * it has, marking it as not having had it, and having it wait or, while it waits, step in, each shown
 * but not to be pressed where it cannot be done, as giving the turn to the piece up; and opening the
 * round's part of the room settings for a reader who may change them. Then what the piece's own menu
 * offers of it off the table (`piece`).
 */
export function buildTurnBarFaceMenu(
  turn: FaceTurn | null,
  does: FaceMenuDoes,
  t: TranslateFn,
  piece: readonly ContextMenuAction[] = []
): ContextMenuAction[] {
  const openRoundSettings = does.openRoundSettings;
  const round: ContextMenuAction[] = [
    ...(turn
      ? [{ name: t('feature.turnOrder.setCurrent'), enabled: !turn.isNow, action: () => does.setCurrent() }]
      : []),
    ...(turn?.inRound
      ? [
          turn.isActed && !turn.isNow
            ? { name: t('feature.turnBar.face.unact'), enabled: turn.mayUnact, action: () => does.unact() }
            : { name: t('feature.turnBar.face.actOut'), enabled: turn.mayActOut, action: () => does.actOut() },
          turn.isHeld
            ? { name: t('feature.turnOrder.interrupt'), enabled: turn.mayInterrupt, action: () => does.interrupt() }
            : { name: t('feature.turnOrder.hold'), enabled: turn.mayHold, action: () => does.hold() },
        ]
      : []),
    ...(openRoundSettings ? [{ name: t('feature.turnBar.openRoundSettings'), action: () => openRoundSettings() }] : []),
  ];
  return round.length > 0 && piece.length > 0 ? [...round, ContextMenuSeparator, ...piece] : [...round, ...piece];
}

/** How the round stands in the room's settings, as the menu of the turn order bar's round offers it. */
export interface RoundSettings {
  readonly mode: TurnOrderMode;
  readonly phaseMode: FactionPhaseMode;
  readonly skipsUnassigned: boolean;
}

/** What the menu of the turn order bar's round changes of the room's settings. */
export interface RoundSettingWrites {
  mode(mode: TurnOrderMode): void;
  phaseMode(mode: FactionPhaseMode): void;
  skipsUnassigned(skips: boolean): void;
  openRoundSettings(): void;
}

/**
 * The menu of the round on the turn order bar: how the round is taken and, taken side by side, how a
 * side moves through its phase and whether the pieces on no party sit it out, named as the room
 * settings name them, and opening the round's part of the room settings.
 */
export function buildTurnBarRoundMenu(
  settings: RoundSettings,
  writes: RoundSettingWrites,
  t: TranslateFn
): ContextMenuAction[] {
  const mark = (chosen: boolean) => (chosen ? '◉' : '○');
  const bySides = settings.mode === 'faction';
  return [
    {
      name: t('feature.roomSettings.turnOrderMode'),
      subActions: TURN_ORDER_MODES.map((mode) => ({
        name: `${mark(settings.mode === mode)} ${t(`feature.roomSettings.turnOrderMode_${mode}`)}`,
        action: () => writes.mode(mode),
      })),
    },
    ...(bySides
      ? [
          {
            name: t('feature.roomSettings.factionPhaseMode'),
            subActions: FACTION_PHASE_MODES.map((mode) => ({
              name: `${mark(settings.phaseMode === mode)} ${t(`feature.roomSettings.factionPhaseMode_${mode}`)}`,
              action: () => writes.phaseMode(mode),
            })),
          },
          {
            name: `${settings.skipsUnassigned ? '☑' : '☐'} ${t('feature.roomSettings.factionSkipUnassigned')}`,
            action: () => writes.skipsUnassigned(!settings.skipsUnassigned),
          },
        ]
      : []),
    ContextMenuSeparator,
    { name: t('feature.turnBar.openRoundSettings'), action: () => writes.openRoundSettings() },
  ];
}
