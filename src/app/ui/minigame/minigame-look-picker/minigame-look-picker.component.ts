import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { MinigameLookService } from '@axe/application/minigame/minigame-look.service';
import { MINIGAME_LOOKS, type MinigameLook } from '@axe/domain/minigame/minigame-look';
import { StaysInViewDirective } from '@axe/ui/directives/stays-in-view.directive';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The button in the top right of a game's table that names the dressing it is drawn in, and the list
 * it opens: follow the room's dressing, or pick one of this reader's own, and for whoever may, make
 * the one shown the room's. Put it inside the box it sits in the corner of.
 */
@Component({
  selector: 'minigame-look-picker',
  templateUrl: './minigame-look-picker.component.html',
  imports: [StaysInViewDirective, TranslocoModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class MinigameLookPickerComponent {
  private readonly t = inject(TRANSLATE_FN);
  protected readonly looks = inject(MinigameLookService);
  protected readonly allLooks = MINIGAME_LOOKS;

  /** What the test ids of its parts start with, the game's own name. */
  readonly testIdPrefix = input.required<string>();

  protected readonly picking = signal(false);

  protected lookName(look: MinigameLook): string {
    return this.t(`feature.minigame.looks.${look}`);
  }

  protected choose(look: MinigameLook | null): void {
    this.looks.choose(look);
    this.picking.set(false);
  }

  protected setRoomLook(): void {
    this.looks.chooseForRoom(this.looks.look());
    this.picking.set(false);
  }
}
