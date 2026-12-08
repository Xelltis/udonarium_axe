import { inject, Injectable } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { GameCharacter } from '@axe/domain/character/game-character';

/**
 * Aims at a whole set of pieces at once, as Alt+T aims at every piece on the table and Alt+Shift+T
 * at every piece on one side, on the table and in the first-person view alike, telling the reader
 * what it aimed at, or why it aimed at nothing new. While an effect is held ready, the set is what
 * it is cast at instead (see `PieceTargetService.setOnly`).
 */
@Injectable({ providedIn: 'root' })
export class TargetSetsService {
  private readonly targets = inject(PieceTargetService);
  private readonly names = inject(PieceNameService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /** Aims at every piece this seat may aim at (see `PieceTargetService.aimable`), and at nothing else. */
  aimAtAll(): void {
    const all = this.targets.aimable();
    if (all.length < 1) {
      this.tell('nothingOnTable');
      return;
    }
    this.targets.setOnly(all);
    this.tell('targetedAll', { count: all.length });
  }

  /**
   * Aims at every piece on the same side as a piece (see `PieceTargetService.sameSideAs`), and at
   * nothing else. With no piece to tell the side by, or one on no side, every aim stays as it is.
   */
  aimAtSideOf(piece: GameCharacter | null): void {
    if (!piece) {
      this.tell('noSideBase');
      return;
    }
    const name = this.names.shown(piece);
    const side = this.targets.sameSideAs(piece);
    if (side === null) this.tell('onNoSide', { name });
    else if (side.length < 1) this.tell('nothingOnSide', { name });
    else {
      this.targets.setOnly(side);
      this.tell('targetedSide', { name, count: side.length });
    }
  }

  private tell(key: string, params?: Record<string, unknown>): void {
    this.snackbar.show(this.t(`feature.keyboard.tabletop.${key}`, params));
  }
}
