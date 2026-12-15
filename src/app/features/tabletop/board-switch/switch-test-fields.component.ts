import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { SwitchTest } from '@axe/domain/tabletop/board-switch/switch-requirement';
import { SwitchChoiceSelectComponent } from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import {
  SwitchWeighedChange,
  SwitchWeighedFieldsComponent,
} from '@axe/features/tabletop/board-switch/switch-weighed-fields.component';
import { TranslocoModule } from '@jsverse/transloco';

/** The kinds of test a branch can be set to ask. */
export const SWITCH_TEST_KINDS = ['roll', 'flag', 'sheet'] as const;

/**
 * What a branch asks before it goes one way or the other: a roll made as the presser's piece, a
 * flag of the room, or a value on the presser's sheet. A test of a kind this version cannot read is
 * shown as such and kept, until the master chooses another.
 */
@Component({
  selector: 'switch-test-fields',
  templateUrl: './switch-test-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, SwitchWeighedFieldsComponent, TranslocoModule],
})
export class SwitchTestFieldsComponent {
  readonly test = input.required<SwitchTest>();
  readonly testChange = output<SwitchTest>();

  protected readonly kinds = SWITCH_TEST_KINDS;

  /** Turns the test into one of another kind, asking nothing yet. */
  protected setKind(kind: string): void {
    const held = this.test();
    if (kind === held.kind) return;
    if (kind === 'roll') this.testChange.emit({ kind, formula: '', secret: false, extra: {} });
    if (kind === 'flag' || kind === 'sheet') {
      this.testChange.emit({ kind, name: '', compare: 'ge', value: 1, extra: {} });
    }
  }

  protected setFormula(formula: string): void {
    const held = this.test();
    if (held.kind === 'roll') this.testChange.emit({ ...held, formula });
  }

  protected setSecret(secret: boolean): void {
    const held = this.test();
    if (held.kind === 'roll') this.testChange.emit({ ...held, secret });
  }

  protected weigh(change: SwitchWeighedChange): void {
    const held = this.test();
    if (held.kind === 'flag' || held.kind === 'sheet') this.testChange.emit({ ...held, ...change });
  }
}
