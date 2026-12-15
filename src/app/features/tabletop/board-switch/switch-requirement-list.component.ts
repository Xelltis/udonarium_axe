import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  clampSwitchConsume,
  MAX_SWITCH_REQUIREMENTS,
  SwitchRequirement,
} from '@axe/domain/tabletop/board-switch/switch-requirement';
import {
  SwitchWeighedChange,
  SwitchWeighedFieldsComponent,
} from '@axe/features/tabletop/board-switch/switch-weighed-fields.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * What has to hold before a switch can be pressed: flags of the room, and values on the presser's
 * sheet, each weighed against a number, and how much of a value a press uses up, as a lock takes a
 * key. Something a newer version asks and this one cannot read is shown as such and kept.
 */
@Component({
  selector: 'switch-requirement-list',
  templateUrl: './switch-requirement-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchWeighedFieldsComponent, TranslocoModule],
})
export class SwitchRequirementListComponent {
  readonly requires = input.required<readonly SwitchRequirement[]>();
  readonly requiresChange = output<SwitchRequirement[]>();

  protected readonly full = computed(() => this.requires().length >= MAX_SWITCH_REQUIREMENTS);

  protected add(kind: 'flag' | 'sheet'): void {
    if (this.full()) return;
    const made: SwitchRequirement =
      kind === 'flag'
        ? { kind, name: '', compare: 'ge', value: 1, extra: {} }
        : { kind, name: '', compare: 'ge', value: 1, consume: 0, extra: {} };
    this.requiresChange.emit([...this.requires(), made]);
  }

  protected weigh(index: number, change: SwitchWeighedChange): void {
    const held = this.requires()[index];
    if (held && held.kind !== 'unknown') this.replace(index, { ...held, ...change });
  }

  protected setConsume(index: number, consume: string): void {
    const held = this.requires()[index];
    if (held?.kind === 'sheet') this.replace(index, { ...held, consume: clampSwitchConsume(consume) });
  }

  protected remove(index: number): void {
    this.requiresChange.emit(this.requires().filter((_, at) => at !== index));
  }

  private replace(index: number, requirement: SwitchRequirement): void {
    this.requiresChange.emit(this.requires().map((held, at) => (at === index ? requirement : held)));
  }
}
