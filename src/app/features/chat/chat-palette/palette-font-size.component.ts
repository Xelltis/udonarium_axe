import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { PALETTE_FONT_SIZE_MAX, PALETTE_FONT_SIZE_MIN, PALETTE_FONT_SIZE_USUAL } from '@axe/domain/chat/palette-look';
import { SliderFillDirective } from '@axe/ui/directives/slider-fill.directive';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * How large the words of palettes are drawn: as those of the screen are, or at a size of their own. The same
 * wherever it is set, over a palette or among the settings of the chat.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'palette-font-size',
  templateUrl: './palette-font-size.component.html',
  host: { class: 'flex flex-col gap-1.5', 'data-testid': 'palette-font-size' },
  imports: [FormsModule, SliderFillDirective, TranslocoModule],
})
export class PaletteFontSizeComponent {
  protected readonly look = inject(PaletteLookService);
  protected readonly least = PALETTE_FONT_SIZE_MIN;
  protected readonly most = PALETTE_FONT_SIZE_MAX;

  /** The size the words are drawn at now, in px, whichever they go by. */
  protected now(): number {
    return Math.round(PALETTE_FONT_SIZE_USUAL * this.look.scale());
  }

  /** Has the words go by those of the screen, or stay at the size they are drawn at now, to be set from there. */
  protected follow(follows: boolean): void {
    this.look.setFontSize(follows ? null : this.now());
  }
}
