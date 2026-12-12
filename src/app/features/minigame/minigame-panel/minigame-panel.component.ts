import { ChangeDetectionStrategy, Component, effect, inject, untracked } from '@angular/core';
import { MinigameViewService } from '@axe/application/minigame/minigame-view.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { MINIGAMES } from '@axe/domain/minigame/minigame';
import { ChohanPanelComponent } from '@axe/features/chohan/chohan-panel/chohan-panel.component';
import { SICBO_PANEL_WIDTH, SicboPanelComponent } from '@axe/features/sicbo/sicbo-panel/sicbo-panel.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The room's games of chance in one panel: the games to turn to along the top, each marked where a
 * round waits for this reader's bet, and below them the game turned to. The points, the dressing of the
 * table and what may be staked are the same at every game.
 *
 * Sic bo, whose board needs the room, has the panel stand at least {@link SICBO_PANEL_WIDTH} wide while
 * it is shown, as wide as the screen allows; turned back to another game, the panel gives the width
 * back, unless the reader has resized it in between.
 */
@Component({
  selector: 'minigame-panel',
  templateUrl: './minigame-panel.component.html',
  imports: [TranslocoModule, ChohanPanelComponent, SicboPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
})
export class MinigamePanelComponent {
  protected readonly view = inject(MinigameViewService);
  protected readonly games = MINIGAMES;

  constructor() {
    const panel = inject(PanelService, { optional: true });
    effect(() => {
      const width = this.view.game() === 'sicbo' ? SICBO_PANEL_WIDTH : null;
      untracked(() => panel?.widenRequest$.emit(width));
    });
  }
}
