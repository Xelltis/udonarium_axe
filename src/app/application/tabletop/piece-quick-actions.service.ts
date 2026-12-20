import { Injectable } from '@angular/core';
import { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { GameCharacter } from '@axe/domain/character/game-character';

/**
 * What a piece's detail offers to do without opening its menu, in the order it is offered: the
 * first things its right-click menu lists, and the menu itself for the rest.
 */
export const PIECE_QUICK_ACTIONS = ['detail', 'palette', 'remote', 'buff', 'target', 'menu'] as const;

export type PieceQuickAction = (typeof PIECE_QUICK_ACTIONS)[number];

/** Whoever owns the menu of a piece, answering for what its detail may offer of it. */
export interface PieceQuickActionsPort {
  /** Which of them this seat is offered for a piece, in order: what its menu would offer it, and no more. */
  offered(piece: GameCharacter): readonly PieceQuickAction[];
  /** Does one of them, as picking it from the piece's menu would. */
  run(piece: GameCharacter, action: PieceQuickAction, at: PointerCoordinate): void;
  /**
   * Hands `take` what the piece's face off the table offers of its menu for this seat, once the menu
   * has come: what the piece is in a fight, and what opens its sheet and its palettes.
   */
  withFaceEntries(piece: GameCharacter, take: (entries: readonly ContextMenuAction[]) => void): void;
}

/**
 * The way from a piece shown off the table, in its detail or as its face on the turn order bar, to
 * what its right-click menu does.
 *
 * Those are drawn by parts of the app that know nothing of the menu, and the menu belongs to the part
 * that draws the piece; the owner of the menu hands itself in here, and they ask here. Where nobody
 * has, nothing is offered.
 */
@Injectable({ providedIn: 'root' })
export class PieceQuickActionsService {
  private port: PieceQuickActionsPort | null = null;

  /** Hands in the owner of the pieces' menu; the function returned takes it back, if it is still the one. */
  provide(port: PieceQuickActionsPort): () => void {
    this.port = port;
    return () => {
      if (this.port === port) this.port = null;
    };
  }

  offered(piece: GameCharacter): readonly PieceQuickAction[] {
    return this.port?.offered(piece) ?? [];
  }

  run(piece: GameCharacter, action: PieceQuickAction, at: PointerCoordinate): void {
    this.port?.run(piece, action, at);
  }

  /** Hands `take` what the piece's face offers of its menu, as {@link PieceQuickActionsPort.withFaceEntries} does; none where nobody owns it. */
  withFaceEntries(piece: GameCharacter, take: (entries: readonly ContextMenuAction[]) => void): void {
    if (this.port) this.port.withFaceEntries(piece, take);
    else take([]);
  }
}
