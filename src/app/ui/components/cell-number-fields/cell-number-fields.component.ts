import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { cellIndexOfNumber, cellLabelOf, cellNumberOf } from '@axe/domain/tabletop/cell-number';
import { TranslocoModule } from '@jsverse/transloco';

/** A cell on the table, its column and its row counted from nought. */
export interface TableCell {
  col: number;
  row: number;
}

/** How a field for a cell is drawn where nothing else is asked: small, as the panels of a switch draw theirs. */
const FIELD_CLASS =
  'border-ui-border-panel bg-ui-elevated text-ui-text w-14 rounded-[3px] border border-solid px-1 py-0.5 text-[12px]';

/**
 * A column and a row typed as the numbers the table's grid writes on its cells, one at the top left,
 * with the cell written beside them as the grid writes it. What it is handed and what it hands back
 * count from nought, as what is kept does.
 */
@Component({
  selector: 'ui-cell-number-fields',
  templateUrl: './cell-number-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'flex flex-wrap items-center gap-2 text-[12px]' },
})
export class UiCellNumberFieldsComponent {
  /** The column, counted from nought. */
  readonly col = input.required<number>();
  /** The row, counted from nought. */
  readonly row = input.required<number>();
  /** The furthest column or row that may be chosen, counted from nought. */
  readonly most = input.required<number>();
  /** The `data-testid` the column's field carries. */
  readonly colTestId = input('cell-col');
  /** The `data-testid` the row's field carries. */
  readonly rowTestId = input('cell-row');
  /** The classes each field is drawn with, where a panel draws its fields its own way. */
  readonly fieldClass = input(FIELD_CLASS);

  /** The cell chosen, counted from nought, whenever either field is changed. */
  readonly cellChange = output<TableCell>();

  protected readonly colShown = computed(() => cellNumberOf(this.col()));
  protected readonly rowShown = computed(() => cellNumberOf(this.row()));
  protected readonly mostShown = computed(() => cellNumberOf(this.most()));
  protected readonly label = computed(() => cellLabelOf(this.col(), this.row()));

  /**
   * Reads what was typed into one field and hands the cell on, the field put back to the number it was
   * read as, so a number past the board or none at all does not stay written where the cell kept is
   * another.
   */
  protected set(key: keyof TableCell, field: HTMLInputElement): void {
    const read = cellIndexOfNumber(field.value, this.most());
    field.value = String(cellNumberOf(read));
    this.cellChange.emit({ col: this.col(), row: this.row(), [key]: read });
  }
}
