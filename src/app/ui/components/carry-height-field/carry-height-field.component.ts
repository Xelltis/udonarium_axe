import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CarryHeight, MAX_CARRY_HEIGHT, readCarryHeight } from '@axe/domain/tabletop/move/carry-height';
import { TranslocoModule } from '@jsverse/transloco';

/** How a field is drawn where nothing else is asked: small, as the panels of a switch draw theirs. */
const FIELD_CLASS =
  'border-ui-border-panel bg-ui-elevated text-ui-text rounded-[3px] border border-solid px-1 py-0.5 text-[12px]';

/**
 * How high a piece carried off by force is set down: on top of whatever stands where it lands, or at a
 * height chosen in cells.
 */
@Component({
  selector: 'ui-carry-height-field',
  templateUrl: './carry-height-field.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'flex flex-wrap items-center gap-1 text-[12px]' },
})
export class UiCarryHeightFieldComponent {
  /** The height chosen, in cells, or null for on top of whatever stands there. */
  readonly height = input.required<CarryHeight>();
  /** The `data-testid` the fields carry: this on the height, with `-mode` on the choice. */
  readonly testId = input('carry-height');
  /** What the height is of, for a reader to whom the fields are read out; null where the group about them says so. */
  readonly label = input<string | null>(null);
  /** The classes each field is drawn with, where a panel draws its fields its own way. */
  readonly fieldClass = input(FIELD_CLASS);

  /** The height chosen whenever either field is changed. */
  readonly heightChange = output<CarryHeight>();

  protected readonly most = MAX_CARRY_HEIGHT;

  /** Sets the piece down on top of whatever is there, or at a height, starting from the floor. */
  protected setMode(mode: string): void {
    this.heightChange.emit(mode === 'fixed' ? (this.height() ?? 0) : null);
  }

  /** Reads the height typed, the field put back to the height it was read as; nothing typed is the floor. */
  protected setHeight(field: HTMLInputElement): void {
    const read = readCarryHeight(field.value) ?? 0;
    field.value = String(read);
    this.heightChange.emit(read);
  }
}
