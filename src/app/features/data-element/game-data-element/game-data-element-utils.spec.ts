import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import {
  DataElement,
  DataElementAttribute,
  DataElementFieldType,
  DataElementRole,
  DataElementType,
  DataElementViewMode,
} from '@axe/domain/data/data-element';
import {
  fieldHasOptions,
  isTableCellField,
  isUrlText,
  tableCellTop,
} from '@axe/features/data-element/game-data-element/game-data-element-utils';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('isUrlText', () => {
  it('is true for a secure address', () => {
    expect(isUrlText('https://example.com')).toBe(true);
  });

  it('is true for a plain one', () => {
    expect(isUrlText('http://example.com')).toBe(true);
  });

  it('is false for ordinary text', () => {
    expect(isUrlText('こんにちは')).toBe(false);
  });

  it('is false for an empty string', () => {
    expect(isUrlText('')).toBe(false);
  });

  it('is false for a number', () => {
    expect(isUrlText(42)).toBe(false);
  });

  it('is false for zero', () => {
    expect(isUrlText(0)).toBe(false);
  });
});

describe('fieldHasOptions', () => {
  it('is true for the kinds that always had settings', () => {
    for (const fieldType of ['select', 'number', 'resource', 'calc', 'image']) {
      expect(fieldHasOptions(DataElement.create('項目', '', { fieldType })), fieldType).toBe(true);
    }
  });

  it('is true for a checkbox, which may keep a default', () => {
    const check = DataElement.create('転倒', 0, { type: DataElementType.CHECK, fieldType: DataElementFieldType.CHECK });

    expect(fieldHasOptions(check)).toBe(true);
  });

  it('is true for a line of text holding a number or keeping a default, and false for a line of prose', () => {
    expect(fieldHasOptions(DataElement.create('命中', '5'))).toBe(true);
    expect(fieldHasOptions(DataElement.create('命中', '封印中', { 'cs-default': '5' }))).toBe(true);
    expect(fieldHasOptions(DataElement.create('種族', '人間'))).toBe(false);
    expect(fieldHasOptions(DataElement.create('備考', ''))).toBe(false);
  });

  it('is false for a note and a rule of text that keeps nothing', () => {
    expect(fieldHasOptions(DataElement.create('メモ', '12', { type: DataElementType.NOTE }))).toBe(false);
  });
});

describe('tableCellTop', () => {
  interface Cell {
    readonly table: DataElement;
    readonly row: DataElement;
    readonly cell: DataElement;
  }

  const made: DataElement[] = [];
  const settle = () => new Promise<void>((resolve) => queueMicrotask(resolve));

  function element(name: string, attributes: Record<string, string>): DataElement {
    const one = DataElement.create(name, '', attributes);
    made.push(one);
    return one;
  }

  /** A check box in a row of a section shown as a table. */
  function cellOfTable(): Cell {
    const table = element('技能表', {
      [DataElementAttribute.ROLE]: DataElementRole.SECTION,
      [DataElementAttribute.VIEW_MODE]: DataElementViewMode.TABLE,
    });
    const row = element('ギャップ', { [DataElementAttribute.ROLE]: DataElementRole.GROUP });
    const cell = element('ギャップ1', { [DataElementAttribute.ROLE]: DataElementRole.FIELD });
    table.appendChild(row);
    row.appendChild(cell);
    return { table, row, cell };
  }

  afterEach(() => {
    for (const one of made.splice(0)) ObjectStore.instance.remove(one);
  });

  it('is the table above a cell, the row above a field with no table over it, and a field on its own', () => {
    const { table, row, cell } = cellOfTable();
    const group = element('基本', { [DataElementAttribute.ROLE]: DataElementRole.GROUP });
    const field = element('HP', { [DataElementAttribute.ROLE]: DataElementRole.FIELD });
    group.appendChild(field);
    const alone = element('メモ', { [DataElementAttribute.ROLE]: DataElementRole.FIELD });

    expect(tableCellTop(cell)).toBe(table);
    expect(tableCellTop(row)).toBe(table);
    expect(tableCellTop(field)).toBe(group);
    expect(tableCellTop(alone)).toBe(alone);
  });

  describe('followed by a computation asking whether a field is a cell', () => {
    beforeEach(() => TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] }));

    it.each<[string, (cell: Cell) => void]>([
      [
        'the table set to show as a list',
        ({ table }) => table.setAttribute(DataElementAttribute.VIEW_MODE, DataElementViewMode.NORMAL),
      ],
      ['the row made a section', ({ row }) => row.setAttribute(DataElementAttribute.ROLE, DataElementRole.SECTION)],
      ['the cell made a group', ({ cell }) => cell.setAttribute(DataElementAttribute.ROLE, DataElementRole.GROUP)],
      ['the cell taken out of its row', ({ row, cell }) => row.removeChild(cell)],
      ['the row taken out of its table', ({ table, row }) => table.removeChild(row)],
      ['the cell moved to a row outside any table', ({ cell }) => element('外', {}).appendChild(cell)],
    ])('answers again for %s', async (_, change) => {
      const objectChange = TestBed.inject(ObjectChangeService);
      const found = cellOfTable();
      await settle();
      const isCell = computed(() => {
        objectChange.versionOf(tableCellTop(found.cell).identifier)();
        return isTableCellField(found.cell);
      });
      expect(isCell()).toBe(true);

      change(found);
      await settle();

      expect(isCell()).toBe(false);
    });
  });
});
