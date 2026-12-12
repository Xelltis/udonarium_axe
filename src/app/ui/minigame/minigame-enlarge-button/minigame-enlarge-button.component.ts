import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The round button beside the dressing's in the top right of a game's scene that spreads the scene
 * over the panel, and puts it back. Put it inside the dressing's picker, which sets it beside its own.
 */
@Component({
  selector: 'minigame-enlarge-button',
  templateUrl: './minigame-enlarge-button.component.html',
  imports: [TranslocoModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class MinigameEnlargeButtonComponent {
  /** Whether the scene is spread over the panel. */
  readonly enlarged = input.required<boolean>();
  /** What the test ids of its parts start with, the game's own name. */
  readonly testIdPrefix = input.required<string>();
  /** Asked for with whether the scene should be spread over the panel. */
  readonly enlargedChange = output<boolean>();
}
