import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { MinigameStakeChoice } from '@axe/ui/minigame/minigame-stake-choice';

/**
 * The list of what may be staked at a game: the points first, then each character's numbers under its
 * name, as wide as the box it is put in. Put it inside the label that names it.
 */
@Component({
  selector: 'minigame-stake-select',
  templateUrl: './minigame-stake-select.component.html',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
})
export class MinigameStakeSelectComponent {
  readonly choice = input.required<MinigameStakeChoice>();
  readonly testId = input.required<string>();
}
