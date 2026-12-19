import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import {
  TableCell,
  UiCellNumberFieldsComponent,
} from '@axe/ui/components/cell-number-fields/cell-number-fields.component';

describe('UiCellNumberFieldsComponent', () => {
  let fixture: ComponentFixture<UiCellNumberFieldsComponent>;
  let seen: TableCell[];

  function render(col: number, row: number, most = 999): void {
    fixture = TestBed.createComponent(UiCellNumberFieldsComponent);
    fixture.componentRef.setInput('col', col);
    fixture.componentRef.setInput('row', row);
    fixture.componentRef.setInput('most', most);
    fixture.detectChanges();
    seen = [];
    fixture.componentInstance.cellChange.subscribe((cell) => seen.push(cell));
  }

  function field(testId: string): HTMLInputElement {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLInputElement;
  }

  function write(testId: string, value: string): void {
    const input = field(testId);
    input.value = value;
    input.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [UiCellNumberFieldsComponent], providers: [...TEST_PROVIDERS] });
  });

  it('shows a cell kept from nought as the numbers the grid writes on it', () => {
    render(4, 1);

    expect(field('cell-col').value).toBe('5');
    expect(field('cell-row').value).toBe('2');
    expect(fixture.nativeElement.querySelector('[data-testid="cell-label"]').textContent).toContain('5-2');
  });

  it('hands back the cell counted from nought, the other of the two kept', () => {
    render(4, 1);

    write('cell-col', '7');
    write('cell-row', '3');

    expect(seen).toEqual([
      { col: 6, row: 1 },
      { col: 4, row: 2 },
    ]);
  });

  it('puts a number past the board, or none at all, back as the cell it was read as', () => {
    render(4, 1, 9);

    write('cell-col', '50');
    write('cell-row', '');

    expect(seen).toEqual([
      { col: 9, row: 1 },
      { col: 4, row: 0 },
    ]);
    expect(field('cell-col').value).toBe('10');
    expect(field('cell-row').value).toBe('1');
  });

  it('carries the test ids it is given, for the panel it stands in', () => {
    fixture = TestBed.createComponent(UiCellNumberFieldsComponent);
    fixture.componentRef.setInput('col', 0);
    fixture.componentRef.setInput('row', 0);
    fixture.componentRef.setInput('most', 999);
    fixture.componentRef.setInput('colTestId', 'trigger-warp-col');
    fixture.componentRef.setInput('rowTestId', 'trigger-warp-row');
    fixture.detectChanges();

    expect(field('trigger-warp-col').value).toBe('1');
    expect(field('trigger-warp-row').value).toBe('1');
  });
});
