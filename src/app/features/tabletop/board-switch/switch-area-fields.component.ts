import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  MAX_SWITCH_AREA_RADIUS,
  SWITCH_AREA_CENTRES,
  SWITCH_AREA_SIDES,
  SwitchArea,
} from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { readSwitchCount, readSwitchWord } from '@axe/domain/tabletop/board-switch/switch-read';
import { SwitchChoiceSelectComponent } from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * An area a switch reaches into and what every piece within it says: where it is measured from, how
 * far it goes, whose pieces it reaches, the line, and whether the dice are rolled once for them all.
 */
@Component({
  selector: 'switch-area-fields',
  templateUrl: './switch-area-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, TranslocoModule],
  host: { class: 'flex flex-col gap-1' },
})
export class SwitchAreaFieldsComponent {
  readonly action = input.required<SwitchArea>();
  readonly actionChange = output<SwitchArea>();

  protected readonly centres = SWITCH_AREA_CENTRES;
  protected readonly sides = SWITCH_AREA_SIDES;
  protected readonly maxRadius = MAX_SWITCH_AREA_RADIUS;

  protected setCentre(centre: string): void {
    this.actionChange.emit({ ...this.action(), centre: readSwitchWord(centre, SWITCH_AREA_CENTRES) });
  }

  protected setRadius(radius: string): void {
    this.actionChange.emit({ ...this.action(), radius: readSwitchCount(radius, 0, MAX_SWITCH_AREA_RADIUS, 0) });
  }

  protected setSide(side: string): void {
    this.actionChange.emit({ ...this.action(), side: readSwitchWord(side, SWITCH_AREA_SIDES) });
  }

  protected setLine(line: string): void {
    this.actionChange.emit({ ...this.action(), line });
  }

  protected setSharedRoll(sharedRoll: boolean): void {
    this.actionChange.emit({ ...this.action(), sharedRoll });
  }
}
