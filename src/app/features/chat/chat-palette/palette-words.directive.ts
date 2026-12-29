import { Directive, inject } from '@angular/core';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';

/**
 * Draws the words of what it is put on at the size this reader has those of palettes, in place of the size of
 * the screen's, and its rows closer together for smaller ones (see `PaletteLookService`). Put on everything a
 * palette is read by: its lines, its tabs and headings, and the names of the pieces.
 */
@Directive({
  selector: '[paletteWords]',
  host: {
    '[style.--axe-words]': 'look.ownWords()',
    '[style.--palette-row]': 'look.rowShare()',
  },
})
export class PaletteWordsDirective {
  protected readonly look = inject(PaletteLookService);
}
