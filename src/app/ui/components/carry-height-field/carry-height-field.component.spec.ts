import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CarryHeight } from '@axe/domain/tabletop/move/carry-height';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { UiCarryHeightFieldComponent } from '@axe/ui/components/carry-height-field/carry-height-field.component';

describe('UiCarryHeightFieldComponent', () => {
  let fixture: ComponentFixture<UiCarryHeightFieldComponent>;
  let seen: CarryHeight[];

  function render(height: CarryHeight, testId?: string): void {
    fixture = TestBed.createComponent(UiCarryHeightFieldComponent);
    fixture.componentRef.setInput('height', height);
    if (testId) fixture.componentRef.setInput('testId', testId);
    fixture.detectChanges();
    seen = [];
    fixture.componentInstance.heightChange.subscribe((value) => seen.push(value));
  }

  function find<T extends HTMLElement>(testId: string): T | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as T | null;
  }

  function change(element: HTMLInputElement | HTMLSelectElement, value: string): void {
    element.value = value;
    element.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [UiCarryHeightFieldComponent], providers: [...TEST_PROVIDERS] });
  });

  it('asks for no height while the piece is set on top of what stands there', () => {
    render(null);

    expect(find<HTMLSelectElement>('carry-height-mode')!.value).toBe('auto');
    expect(find('carry-height')).toBeNull();
  });

  it('starts a chosen height from the floor', () => {
    render(null);

    change(find<HTMLSelectElement>('carry-height-mode')!, 'fixed');

    expect(seen).toEqual([0]);
  });

  it('goes back from a chosen height to on top of what stands there', () => {
    render(2);

    change(find<HTMLSelectElement>('carry-height-mode')!, 'auto');

    expect(seen).toEqual([null]);
  });

  it('keeps the field for a height of the floor itself', () => {
    render(0);

    expect(find<HTMLSelectElement>('carry-height-mode')!.value).toBe('fixed');
    expect(find<HTMLInputElement>('carry-height')!.value).toBe('0');
  });

  it('puts a height past the most, or none at all, back as the height it was read as', () => {
    render(1);
    const field = find<HTMLInputElement>('carry-height')!;

    change(field, '500');
    expect(field.value).toBe('99');
    change(field, '');
    expect(field.value).toBe('0');

    expect(seen).toEqual([99, 0]);
  });

  it('carries the test id it is given, for the panel it stands in', () => {
    render(1.5, 'trigger-warp-height');

    expect(find<HTMLInputElement>('trigger-warp-height')!.value).toBe('1.5');
    expect(find('trigger-warp-height-mode')).not.toBeNull();
  });

  it('reads the choice and the height out under the label it is given', () => {
    render(2);
    fixture.componentRef.setInput('label', '着く高さ');
    fixture.detectChanges();

    expect(find('carry-height-mode')!.getAttribute('aria-label')).toBe('着く高さ');
    expect(find('carry-height')!.getAttribute('aria-label')).toBe('着く高さ');
  });
});
