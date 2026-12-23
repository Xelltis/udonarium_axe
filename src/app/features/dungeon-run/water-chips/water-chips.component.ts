import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { WaterChoices } from '@axe/domain/rules5e/water-choices';
import { TranslocoPipe } from '@jsverse/transloco';

/**
 * What there is to settle of a spell that rules water before it is cast, each to be chosen out of a list: how large its
 * area is, how high the water rises, and which way it runs.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'water-chips',
  imports: [FormsModule, TranslocoPipe],
  templateUrl: './water-chips.component.html',
  host: { class: 'inline-flex flex-wrap items-center justify-center gap-1.5 empty:hidden' },
})
export class WaterChipsComponent {
  readonly choices = input.required<WaterChoices>();

  /** The key of the same spell with another of them chosen. */
  readonly settle = output<string>();

  /** The lists there are something to choose from in, each with what it is of and the key of what is chosen now. */
  protected readonly lists = computed(() => {
    const { sizes, rises, ways } = this.choices();
    const feet = 'feature.dungeonRun.hand.water.feet';
    const all = [
      { of: 'size', options: sizes.map(({ is, isOn, key }) => ({ key, isOn, said: feet, feet: is })) },
      { of: 'rise', options: rises.map(({ is, isOn, key }) => ({ key, isOn, said: feet, feet: is })) },
      {
        of: 'toward',
        options: ways.map(({ is, isOn, key }) => ({ key, isOn, said: `feature.dungeonRun.compass.${is}`, feet: 0 })),
      },
    ];
    return all
      .filter(({ options }) => options.length > 1)
      .map((one) => ({ ...one, chosen: one.options.find(({ isOn }) => isOn)?.key ?? null }));
  });
}
