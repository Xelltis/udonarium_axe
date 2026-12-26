import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalService } from '@axe/application/ui/modal.service';
import type { UvttLine, UvttMap } from '@axe/domain/map-import/uvtt';
import type { MapImportQuestion } from '@axe/features/map-import/map-import.service';
import { MapImportDialogComponent } from '@axe/features/map-import/map-import-dialog.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const wall = (row: number): UvttLine => ({ from: { x: 0, y: row }, to: { x: 2, y: row } });
const MAP: UvttMap = {
  cols: 10,
  rows: 8,
  pixelsPerSquare: 70,
  picture: '',
  walls: [wall(1), { from: { x: 2, y: 1 }, to: { x: 4, y: 1 } }, wall(3)],
  things: [],
  doors: [{ ...wall(5), isOpen: false }],
  lights: [],
  skipped: 2,
};

describe('MapImportDialogComponent', () => {
  let fixture: ComponentFixture<MapImportDialogComponent>;
  const resolve = vi.fn();

  function open(map: UvttMap = MAP, picture: File | null = new File([], 'p.png')): void {
    const question: MapImportQuestion = { title: '地図', map, name: '洞窟', picture };
    TestBed.configureTestingModule({
      imports: [MapImportDialogComponent],
      providers: [...TEST_PROVIDERS, { provide: ModalService, useValue: { option: question, resolve } }],
    });
    fixture = TestBed.createComponent(MapImportDialogComponent);
    fixture.detectChanges();
  }

  const by = <T extends HTMLElement>(testId: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${testId}"]`);

  function tick(testId: string): void {
    by<HTMLInputElement>(testId)!.click();
    fixture.detectChanges();
  }

  beforeEach(() => resolve.mockReset());

  it('tells how many blocks the walls come to and what could not be read, and offers nothing the map has none of', () => {
    open();

    expect(by('map-import-wall-count')!.textContent).toContain('2枚');
    expect(by('map-import-skipped')!.textContent).toContain('2個');
    expect(
      ['walls', 'things', 'doors', 'lights'].map((key) => by<HTMLInputElement>(`map-import-${key}`)!.disabled)
    ).toEqual([false, true, false, true]);
    expect(by('map-import-many')).toBeNull();
    tick('map-import-walls');
    expect(by('map-import-wall-count')!.textContent).toContain('0枚');
  });

  it('answers what was chosen, the walls left to the picture unless they are to stand', () => {
    open();

    by('map-import-make')!.click();
    expect(resolve).toHaveBeenLastCalledWith(expect.objectContaining({ name: '洞窟', walls: true, standing: false }));

    const name = by<HTMLInputElement>('map-import-name')!;
    name.value = ' 地下二階 ';
    name.dispatchEvent(new Event('input'));
    tick('map-import-standing');
    tick('map-import-doors');
    tick('map-import-dark');
    by('map-import-make')!.click();
    expect(resolve).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: '地下二階', doors: false, standing: true, dark: true })
    );
  });

  it('has the walls of a map without a picture stand, and says there is none', () => {
    open(MAP, null);

    expect(by('map-import-no-picture')).not.toBeNull();
    by('map-import-make')!.click();
    expect(resolve).toHaveBeenLastCalledWith(expect.objectContaining({ standing: true }));
  });

  it('answers nothing once it is left, by its button or by Escape', () => {
    open();

    by('map-import-leave')!.click();
    by('map-import-dialog')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(resolve.mock.calls).toEqual([[null], [null]]);
  });

  it('warns of a map that comes to more blocks than a table takes lightly', () => {
    open({ ...MAP, walls: Array.from({ length: 1001 }, (_, row) => wall(row)) });

    expect(by('map-import-many')).not.toBeNull();
  });
});
