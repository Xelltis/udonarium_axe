import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  MAX_SWITCH_BGS,
  SwitchTableSetting,
  SwitchTargetRef,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import {
  SwitchChoice,
  SwitchChoiceSelectComponent,
} from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The ambient sounds a switch that changes the table puts on, up to as many as it may, and whether it
 * stops the others playing. A picker stands for each sound chosen, and one more, blank, while another
 * may be added; choosing the blank in one takes its sound away.
 */
@Component({
  selector: 'switch-bgs-fields',
  templateUrl: './switch-bgs-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, TranslocoModule],
  host: { class: 'flex flex-col gap-1' },
})
export class SwitchBgsFieldsComponent {
  readonly action = input.required<SwitchTableSetting>();
  /** The room's sounds, which those put on are chosen from. */
  readonly tracks = input.required<readonly SwitchChoice[]>();
  readonly actionChange = output<SwitchTableSetting>();

  /** The sounds chosen, and a blank one after them while another may be added. */
  protected readonly slots = computed<readonly SwitchTargetRef[]>(() => {
    const chosen = this.action().bgs;
    return chosen.length < MAX_SWITCH_BGS ? [...chosen, { identifier: '', name: '' }] : chosen;
  });

  /** Puts a sound in a slot, by what it is called too; the blank takes the slot's sound away. */
  protected setSound(slot: number, identifier: string): void {
    const name = this.tracks().find((choice) => choice.value === identifier)?.name ?? '';
    const bgs = [...this.action().bgs];
    if (identifier.length < 1) bgs.splice(slot, 1);
    else bgs[slot] = { identifier, name };
    this.actionChange.emit({ ...this.action(), bgs });
  }

  protected setStop(bgsStop: boolean): void {
    this.actionChange.emit({ ...this.action(), bgsStop });
  }
}
