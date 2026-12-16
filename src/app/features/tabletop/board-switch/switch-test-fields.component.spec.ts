import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { SwitchTest } from '@axe/domain/tabletop/board-switch/switch-requirement';
import { SwitchTestFieldsComponent } from '@axe/features/tabletop/board-switch/switch-test-fields.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchTestFieldsComponent', () => {
  let fixture: ComponentFixture<SwitchTestFieldsComponent>;
  let seen: SwitchTest[];

  function render(test: SwitchTest): void {
    fixture = TestBed.createComponent(SwitchTestFieldsComponent);
    fixture.componentRef.setInput('test', test);
    fixture.detectChanges();
    seen = [];
    fixture.componentInstance.testChange.subscribe((changed) => seen.push(changed));
  }

  function field<T extends HTMLElement>(testId: string): T {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as T;
  }

  function pick(testId: string, value: string): void {
    const select = field<HTMLSelectElement>(testId);
    select.value = value;
    select.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchTestFieldsComponent], providers: [...TEST_PROVIDERS] });
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('writes the roll, and whether it is kept from the room', () => {
    render({ kind: 'roll', formula: '', secret: false, extra: { later: 1 } });

    const formula = field<HTMLInputElement>('switch-test-formula');
    formula.value = 'CC<=50';
    formula.dispatchEvent(new Event('input'));
    const secret = field<HTMLInputElement>('switch-test-secret');
    secret.checked = true;
    secret.dispatchEvent(new Event('change'));

    expect(seen).toEqual([
      { kind: 'roll', formula: 'CC<=50', secret: false, extra: { later: 1 } },
      { kind: 'roll', formula: '', secret: true, extra: { later: 1 } },
    ]);
  });

  it("turns into a flag asked to be at least one, offering the room's flags by name", () => {
    TestBed.inject(SwitchFlagService).create('レバー');
    render({ kind: 'roll', formula: '2d6', secret: false, extra: {} });

    pick('switch-test-kind', 'flag');
    fixture.componentRef.setInput('test', seen[0]);
    fixture.detectChanges();
    pick('switch-weighed-compare', 'lt');
    const value = field<HTMLInputElement>('switch-weighed-value');
    value.value = '3';
    value.dispatchEvent(new Event('change'));

    expect(seen[0]).toEqual({ kind: 'flag', name: '', compare: 'ge', value: 1, extra: {} });
    expect(seen.slice(1)).toEqual([
      { kind: 'flag', name: '', compare: 'lt', value: 1, extra: {} },
      { kind: 'flag', name: '', compare: 'ge', value: 3, extra: {} },
    ]);
    const options = fixture.nativeElement.querySelectorAll('datalist option') as NodeListOf<HTMLOptionElement>;
    expect(Array.from(options).map((option) => option.value)).toEqual(['レバー']);
  });

  it('asks the sheet by an item written freely, offering no flags', () => {
    TestBed.inject(SwitchFlagService).create('レバー');
    render({ kind: 'sheet', name: '', compare: 'ge', value: 1, extra: {} });

    const name = field<HTMLInputElement>('switch-weighed-name');
    name.value = '鍵';
    name.dispatchEvent(new Event('input'));

    expect(seen).toEqual([{ kind: 'sheet', name: '鍵', compare: 'ge', value: 1, extra: {} }]);
    expect(name.getAttribute('list')).toBeNull();
    expect(fixture.nativeElement.querySelector('datalist')).toBeNull();
  });

  it('keeps a test this version cannot read until another kind is chosen', () => {
    render({ kind: 'unknown', raw: { kind: 'weather', sky: 'rain' } });

    const kind = field<HTMLSelectElement>('switch-test-kind');
    expect(kind.value).toBe('');
    expect(kind.options[0].textContent).toContain('この版では読めない条件');
    pick('switch-test-kind', 'sheet');

    expect(seen).toEqual([{ kind: 'sheet', name: '', compare: 'ge', value: 1, extra: {} }]);
  });
});
