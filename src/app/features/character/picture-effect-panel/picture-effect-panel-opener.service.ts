import { inject, Injectable } from '@angular/core';
import { PictureEffectService } from '@axe/application/character/picture-effect.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { sheetPanelBox, sheetPanelTitle } from '@axe/application/ui/sheet-panel';
import { GameCharacter } from '@axe/domain/character/game-character';

/** How large the panel opens, in pixels. */
const PANEL_WIDTH = 360;
const PANEL_HEIGHT = 600;

/**
 * Opens the panel the effects on a piece's picture are chosen in one by one, fetched the first time
 * it is asked for, so that it stays out of what every screen downloads to open the room. A piece has
 * one such panel at a time, which opening it again brings up anew.
 */
@Injectable({ providedIn: 'root' })
export class PictureEffectPanelOpenerService {
  private readonly panels = inject(PanelService);
  private readonly pointer = inject(PointerDeviceService);
  private readonly pictureEffects = inject(PictureEffectService);
  private readonly names = inject(PieceNameService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * Opens the panel for a piece where the pointer is, for a seat that may change the effects on its
   * picture; nothing for one that may not. `from` is the panel it is opened from, which it then opens
   * beside, in a window of its own where that one stands in one. The title names the piece as the
   * reader may be told it.
   */
  open(piece: GameCharacter, from: PanelService = this.panels): void {
    if (!this.pictureEffects.mayChange(piece)) return;
    from.openLazy(
      () =>
        import('@axe/features/character/picture-effect-panel/picture-effect-panel.component').then(
          (loaded) => loaded.PictureEffectPanelComponent
        ),
      {
        title: sheetPanelTitle(this.t('feature.character.pictureEffect.menu'), this.names.shown(piece)),
        ...sheetPanelBox(this.pointer.pointers[0], PANEL_WIDTH, PANEL_HEIGHT),
        single: `picture-effects:${piece.identifier}`,
        about: piece,
      },
      (panel) => panel.pieceIdentifier.set(piece.identifier)
    );
  }
}
