import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MinigameLookService } from '@axe/application/minigame/minigame-look.service';
import { ChohanSceneFeedService } from '@axe/features/chohan/chohan-scene-feed.service';
import { ChohanStageComponent } from '@axe/features/chohan/chohan-stage/chohan-stage.component';
import { MinigameTableFade } from '@axe/ui/minigame/minigame-table-fade';

/**
 * The chō-han table floated large over the middle of the play table as the cup is lifted off a throw:
 * the same scene as the panel's, with nothing about the cloth, playing the reveal and fading four
 * seconds after. It takes no pointer, so the play table is worked through it, and it stands under
 * every panel.
 */
@Component({
  selector: 'chohan-table-show',
  templateUrl: './chohan-table-show.component.html',
  imports: [ChohanStageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pointer-events-none absolute inset-0 z-10 flex items-center justify-center [container-type:size]' },
})
export class ChohanTableShowComponent {
  protected readonly feed = inject(ChohanSceneFeedService);
  protected readonly looks = inject(MinigameLookService);
  protected readonly fade = new MinigameTableFade('chohan');
}
