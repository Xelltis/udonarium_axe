import { isHtmlTag } from '@axe/core/util/dom-node';
import { DataElement, DataElementAttribute, DataElementRole, DataElementViewMode } from '@axe/domain/data/data-element';
import { parseSelectChoices } from '@axe/domain/data/select-choices';

export interface TableColumn {
  name: string;
  label: string;
  group: string;
  kind: string;
}

export interface TableColumnHeaderGroup {
  key: string;
  label: string;
  span: number;
}

/** The table's rows, meaning the children that have cells of their own, control rows included. */
export function getRawTableRows(element: DataElement): DataElement[] {
  return element.children.filter((child) => child.children.length > 0);
}

/** Whether an element has the shape a table view needs: at least one row, and every row a group of fields. */
export function canRenderAsTable(element: DataElement): boolean {
  if (element.children.length < 1) return false;
  for (const row of element.children) {
    if (row.fieldRole === DataElementRole.FIELD || row.children.length < 1) return false;
    for (const child of row.children) {
      if (child.fieldRole !== DataElementRole.FIELD) return false;
    }
  }
  return true;
}

/**
 * Whether a row exists only to carry gap cells, with every other cell blank.
 *
 * Such a row holds column settings rather than data, so it is left out of the rows a table shows.
 */
export function isTableControlRow(row: DataElement): boolean {
  const hasGapCell = row.children.some((child) => child.getAttribute(DataElementAttribute.CELL_KIND).trim() === 'gap');
  if (!hasGapCell) return false;
  return row.children.every((child) => {
    if (child.getAttribute(DataElementAttribute.CELL_KIND).trim() === 'gap') return true;
    return String(child.value ?? '').trim() === '' && child.getAttribute(DataElementAttribute.CELL_TEXT).trim() === '';
  });
}

/** The rows a table shows as data, leaving out control rows. */
export function getTableBodyRows(element: DataElement): DataElement[] {
  return getRawTableRows(element).filter((row) => !isTableControlRow(row));
}

/**
 * Whether a group or section is drawn as a table: set to show as one, laid out as one, and with a row
 * and a column to show. One set to show as a table that is not drawn as one shows as its rows.
 */
export function drawsAsTable(element: DataElement): boolean {
  return (
    element.viewMode === DataElementViewMode.TABLE &&
    canRenderAsTable(element) &&
    getTableBodyRows(element).length > 0 &&
    getTableColumns(element).length > 0
  );
}

function createTableColumn(cell: DataElement): TableColumn {
  return {
    name: cell.name,
    label: cell.getAttribute(DataElementAttribute.COLUMN_LABEL).trim() || cell.name,
    group: cell.getAttribute(DataElementAttribute.COLUMN_GROUP).trim(),
    kind: cell.getAttribute(DataElementAttribute.CELL_KIND).trim(),
  };
}

/**
 * The table's columns, one per distinct field name across all rows, in the order names first appear.
 *
 * A column takes its label, group and kind from the first cell seen with that name.
 */
export function getTableColumns(element: DataElement): TableColumn[] {
  return tableColumnsOf(getRawTableRows(element));
}

/** The columns the rows given make, as {@link getTableColumns} reads them from all of a table's rows. */
export function tableColumnsOf(rows: readonly DataElement[]): TableColumn[] {
  const columns: TableColumn[] = [];
  for (const row of rows) {
    for (const child of row.children) {
      if (child.fieldRole !== DataElementRole.FIELD || columns.some((column) => column.name === child.name)) continue;
      columns.push(createTableColumn(child));
    }
  }
  return columns;
}

/** The top header row: neighbouring columns with the same group, or the same label when ungrouped, share one cell. */
export function buildTableColumnHeaderGroups(columns: readonly TableColumn[]): TableColumnHeaderGroup[] {
  const groups: TableColumnHeaderGroup[] = [];
  for (const [index, column] of columns.entries()) {
    const label = column.group || column.label;
    const lastGroup = groups[groups.length - 1];
    if (lastGroup && lastGroup.label === label) {
      lastGroup.span += 1;
    } else {
      groups.push({ key: `${index}:${label}`, label, span: 1 });
    }
  }
  return groups;
}

/** The row's cell in the named column, or null when the row has none. */
export function getTableCell(row: DataElement, columnName: string): DataElement | null {
  return row.children.find((child) => child.fieldRole === DataElementRole.FIELD && child.name === columnName) ?? null;
}

/** Whether a column is a gap between columns rather than a column of data. */
export function isGapColumn(column: TableColumn): boolean {
  return column.kind === 'gap';
}

/** Whether a table's check cell is ticked: `1`, `true`, `x` or `checked`, in any case. */
export function isCheckCellChecked(cell: DataElement): boolean {
  const value = String(cell.value).trim().toLowerCase();
  return value === '1' || value === 'true' || value === 'x' || value === 'checked';
}

/**
 * The value to store in a check cell after a click.
 *
 * Follows the checkbox's own state when the event came from one, and otherwise flips the stored value.
 */
export function nextCheckCellValue(cell: DataElement, event?: Event): 0 | 1 {
  if (isHtmlTag(event?.target, 'input')) return event.target.checked ? 1 : 0;
  return isCheckCellChecked(cell) ? 0 : 1;
}

/** The text shown beside a cell's value, such as a check cell's label; empty when it has none. */
export function getCellLabel(cell: DataElement): string {
  return cell.getAttribute(DataElementAttribute.CELL_TEXT).trim();
}

/** The cell's unit with a leading space, ready to follow the value; empty when it has no unit. */
export function getCellUnit(cell: DataElement): string {
  const unit = cell.getAttribute(DataElementAttribute.UNIT).trim();
  return unit ? ` ${unit}` : '';
}

/** The choices a select cell offers. */
export function getSelectOptions(cell: DataElement): string[] {
  return parseSelectChoices(cell.getAttribute(DataElementAttribute.CHOICES));
}

/** Whether a select cell's stored value is still one of its choices, which it may not be after they change. */
export function isSelectValueListed(cell: DataElement): boolean {
  return getSelectOptions(cell).includes(String(cell.value ?? ''));
}

/**
 * Whether a choice is the one a select cell holds, for each option to mark itself chosen: a value
 * bound on the select itself is set before options drawn in a loop exist, and finds none to choose.
 */
export function isSelectValueChosen(cell: DataElement, option: string): boolean {
  return String(cell.value ?? '') === option;
}

/** The first gap cell in a gap column, which holds that gap's settings; null for any other column. */
export function findGapCellInColumn(element: DataElement, column: TableColumn): DataElement | null {
  if (!isGapColumn(column)) return null;
  for (const row of getRawTableRows(element)) {
    const cell = getTableCell(row, column.name);
    if (cell?.getAttribute(DataElementAttribute.CELL_KIND).trim() === 'gap') return cell;
  }
  return null;
}
