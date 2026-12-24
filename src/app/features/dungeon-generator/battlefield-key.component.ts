import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { BATTLEFIELD_SIDE_COLORS } from '@axe/domain/tabletop/battlefield/battlefield-blocks';
import { groundNameOf, groundRuleOf } from '@axe/domain/tabletop/battlefield/battlefield-climate';
import type { BattlefieldPlan } from '@axe/domain/tabletop/battlefield/battlefield-plan';
import { BATTLEFIELD_SIDES } from '@axe/domain/tabletop/battlefield/battlefield-sites';
import { battlefieldNumbers } from '@axe/domain/tabletop/battlefield/battlefield-summary';
import { battlefieldKeyColors } from '@axe/features/dungeon-generator/battlefield-preview';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The key to the plan of a battlefield: what is built on it and where the sides come up, in numbers, and
 * every kind of ground there is any of, the most of it first, by its colour, its share of the board and
 * what it is to cross.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'battlefield-key',
  templateUrl: './battlefield-key.component.html',
  imports: [TranslocoModule],
})
export class BattlefieldKeyComponent {
  readonly plan = input.required<BattlefieldPlan>();
  /** Whether where the two sides come up is shown on the ground. */
  readonly showsZones = input(true);
  /** Whether what is slow to cross costs a piece more. */
  readonly showsCosts = input(true);

  protected readonly numbers = computed(() => battlefieldNumbers(this.plan()));

  protected readonly zones = computed(() => {
    if (!this.showsZones()) return [];
    const { zoneCells } = this.numbers();
    return BATTLEFIELD_SIDES.map((side) => ({ side, cells: zoneCells[side], color: BATTLEFIELD_SIDE_COLORS[side] }));
  });

  protected readonly grounds = computed(() => {
    const { climate } = this.plan().request.makeup;
    return this.numbers().shares.map(({ ground, share }) => {
      const { extraCost, barred } = groundRuleOf(ground, climate);
      const percent = Math.round(share * 100);
      return {
        ground,
        name: groundNameOf(ground, climate),
        colors: battlefieldKeyColors(ground, this.plan()),
        percent: percent > 0 ? `${percent}%` : '<1%',
        barred,
        extraCost: this.showsCosts() ? extraCost : 0,
      };
    });
  });
}
