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
