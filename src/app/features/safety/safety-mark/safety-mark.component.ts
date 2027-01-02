import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { SafetyLook } from '@axe/features/safety/safety-looks';

/** The mark of something of the safety signal on a tile of its colour, the same wherever it is met. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'safety-mark',
  templateUrl: './safety-mark.component.html',
  host: {
    class:
      'box-border grid shrink-0 place-items-center overflow-hidden border border-solid border-(--sign-line) bg-(--sign-soft)',
    '[style]': 'look().style',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    '[style.font-size.px]': 'size() * 0.56',
    '[style.border-radius]': "isRound() ? '50%' : '28%'",
  },
})
export class SafetyMarkComponent {
  readonly look = input.required<SafetyLook>();
  /** How wide and high the tile is, in pixels. */
  readonly size = input(42);
  readonly isRound = input(false);
}
