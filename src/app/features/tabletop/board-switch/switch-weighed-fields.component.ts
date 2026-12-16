import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import {
  clampSwitchNumber,
  readSwitchCompare,
  SWITCH_COMPARES,
  SwitchCompare,
} from '@axe/domain/tabletop/board-switch/switch-requirement';
import { SwitchChoiceSelectComponent } from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/** A change to a flag or a value on a sheet weighed against a number, as the part that changed. */
export type SwitchWeighedChange = Partial<{ name: string; compare: SwitchCompare; value: number }>;

let lists = 0;

/**
 * A flag of the room or a value on the presser's sheet, weighed against a number: its name, how it
 * is weighed, and the number. A flag's name is offered from the flags the room has, though a name it
 * has not got yet may be written as well, as a switch makes the flag the first time it changes it.
 */
@Component({
  selector: 'switch-weighed-fields',
  templateUrl: './switch-weighed-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, TranslocoModule],
})
export class SwitchWeighedFieldsComponent {
  private readonly flagService = inject(SwitchFlagService);

  readonly kind = input.required<'flag' | 'sheet'>();
  readonly name = input.required<string>();
  readonly compare = input.required<SwitchCompare>();
  readonly value = input.required<number>();
  readonly changed = output<SwitchWeighedChange>();

  protected readonly compares = SWITCH_COMPARES;
  protected readonly listId = `switch-flag-names-${++lists}`;

  /** The names of the room's flags, which a flag's name is offered from. */
  protected readonly flagNames = computed(() => this.flagService.flags().map((flag) => flag.name));

  protected setName(name: string): void {
    this.changed.emit({ name });
  }

  protected setCompare(compare: string): void {
    this.changed.emit({ compare: readSwitchCompare(compare) });
  }

  protected setValue(value: string): void {
    this.changed.emit({ value: clampSwitchNumber(value) });
  }
}
