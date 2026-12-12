import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MinigameLookService } from '@axe/application/minigame/minigame-look.service';
import { SicboStageComponent } from '@axe/features/sicbo/sicbo-stage/sicbo-stage.component';
import { MinigameTableFade } from '@axe/ui/minigame/minigame-table-fade';

/**
 * The sic bo table floated large over the middle of the play table as the cover is lifted off a throw:
 * the same scene as the panel's, with nothing about the cloth, playing the reveal and fading four
 * seconds after. It takes no pointer, so the play table is worked through it, and it stands under
 * every panel.
 */
@Component({
  selector: 'sicbo-table-show',
  templateUrl: './sicbo-table-show.component.html',
  imports: [SicboStageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pointer-events-none absolute inset-0 z-10 flex items-center justify-center [container-type:size]' },
})
export class SicboTableShowComponent {
  protected readonly looks = inject(MinigameLookService);
  protected readonly fade = new MinigameTableFade('sicbo');
}
