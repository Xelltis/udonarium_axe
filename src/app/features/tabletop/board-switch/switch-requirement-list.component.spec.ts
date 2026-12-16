import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import { MAX_SWITCH_REQUIREMENTS, SwitchRequirement } from '@axe/domain/tabletop/board-switch/switch-requirement';
import { SwitchRequirementListComponent } from '@axe/features/tabletop/board-switch/switch-requirement-list.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchRequirementListComponent', () => {
  let fixture: ComponentFixture<SwitchRequirementListComponent>;
  let seen: SwitchRequirement[][];

  const flag: SwitchRequirement = { kind: 'flag', name: 'レバー', compare: 'ge', value: 3, extra: {} };
  const keys: SwitchRequirement = { kind: 'sheet', name: '鍵', compare: 'ge', value: 1, consume: 1, extra: {} };

  function render(requires: SwitchRequirement[]): void {
    fixture = TestBed.createComponent(SwitchRequirementListComponent);
    fixture.componentRef.setInput('requires', requires);
    fixture.detectChanges();
    seen = [];
    fixture.componentInstance.requiresChange.subscribe((changed) => seen.push(changed));
  }

  function all<T extends HTMLElement>(testId: string): T[] {
    return Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchRequirementListComponent], providers: [...TEST_PROVIDERS] });
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('adds a flag and a value on the sheet, each asked to be at least one, the sheet using none up', () => {
    render([]);

    all<HTMLButtonElement>('switch-requirement-add-flag')[0].click();
    all<HTMLButtonElement>('switch-requirement-add-sheet')[0].click();

    expect(seen).toEqual([
      [{ kind: 'flag', name: '', compare: 'ge', value: 1, extra: {} }],
      [{ kind: 'sheet', name: '', compare: 'ge', value: 1, consume: 0, extra: {} }],
    ]);
  });

  it('adds no more than a switch may ask for', () => {
    render(Array.from({ length: MAX_SWITCH_REQUIREMENTS }, () => flag));

    expect(all<HTMLButtonElement>('switch-requirement-add-flag')[0].disabled).toBe(true);
    expect(all<HTMLButtonElement>('switch-requirement-add-sheet')[0].disabled).toBe(true);
  });

  it('writes how much of a value a press uses up, from none to the most, on the sheet alone', () => {
    render([flag, keys]);

    expect(all('switch-requirement-consume')).toHaveLength(1);
    const consume = all<HTMLInputElement>('switch-requirement-consume')[0];
    consume.value = '-2';
    consume.dispatchEvent(new Event('change'));
    const name = all<HTMLInputElement>('switch-weighed-name')[1];
    name.value = '銀の鍵';
    name.dispatchEvent(new Event('input'));

    expect(seen).toEqual([
      [flag, { ...keys, consume: 0 }],
      [flag, { ...keys, name: '銀の鍵' }],
    ]);
  });

  it('keeps what a newer version asks as it came, and takes any one out', () => {
    const later: SwitchRequirement = { kind: 'unknown', raw: { kind: 'weather', sky: 'rain' } };
    render([later, flag]);

    expect(fixture.nativeElement.textContent).toContain('この版では読めない条件');
    all<HTMLButtonElement>('switch-requirement-remove')[1].click();

    expect(seen).toEqual([[later]]);
  });
});
