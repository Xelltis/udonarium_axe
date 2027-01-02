import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { SafetyLook } from '@axe/features/safety/safety-looks';

export type SafetyMarkSize = 'small' | 'middle' | 'large' | 'card';

const SHAPES: Readonly<Record<SafetyMarkSize, string>> = {
  small: 'size-7 rounded-[8px] text-[17px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--sign)_38%,transparent)]',
  middle: 'size-8.5 rounded-[9px] text-[20px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--sign)_38%,transparent)]',
  large: 'size-10.5 rounded-[12px] text-[23px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--sign)_38%,transparent)]',
  card: 'size-21 rounded-full text-[42px] shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--sign)_55%,transparent),0_0_0_9px_color-mix(in_srgb,var(--sign)_7%,transparent)]',
};

/** The mark of something of the safety signal on a tile of its colour, the same wherever it is met. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'safety-mark',
  templateUrl: './safety-mark.component.html',
  host: { '[class]': 'shape()', '[style.--sign]': 'look().colour' },
})
export class SafetyMarkComponent {
  readonly look = input.required<SafetyLook>();
  readonly size = input<SafetyMarkSize>('large');

  protected readonly shape = computed(
    () =>
      `inline-grid shrink-0 place-items-center overflow-clip bg-[color-mix(in_srgb,var(--sign)_18%,transparent)] ${SHAPES[this.size()]}`
  );
}
