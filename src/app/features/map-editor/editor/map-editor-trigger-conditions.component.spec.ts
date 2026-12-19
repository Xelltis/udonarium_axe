import { ComponentFixture, TestBed } from '@angular/core/testing';
import { parseTriggerRules } from '@axe/domain/tabletop/trigger-rules';
import { MapEditorTriggerConditionsComponent } from '@axe/features/map-editor/editor/map-editor-trigger-conditions.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MapEditorTriggerConditionsComponent', () => {
  let fixture: ComponentFixture<MapEditorTriggerConditionsComponent>;
  let written: string[];

  function render(rules: string): void {
    fixture = TestBed.createComponent(MapEditorTriggerConditionsComponent);
    fixture.componentRef.setInput('rules', rules);
    fixture.componentRef.setInput('ailmentNames', ['飛行']);
    fixture.detectChanges();
    written = [];
    fixture.componentInstance.rulesChange.subscribe((text) => written.push(text));
  }

  const all = (testId: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll(`[data-testid="${testId}"]`)] as HTMLElement[];
  const one = <T extends HTMLElement>(testId: string) => all(testId)[0] as T;
  const lastWritten = () => parseTriggerRules(written[written.length - 1]);

  function change(element: HTMLInputElement | HTMLSelectElement, value: string): void {
    element.value = value;
    element.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MapEditorTriggerConditionsComponent],
      providers: [...TEST_PROVIDERS],
    });
  });

  it('adds a condition that the piece is not flying', () => {
    render('');

    one('trigger-condition-add').click();

    expect(lastWritten().conditions).toEqual([expect.objectContaining({ kind: 'moveMode', mode: 'fly', not: true })]);
  });

  it('offers no more conditions to add past the most', () => {
    render(JSON.stringify({ conditions: [{}, {}, {}, {}] }));

    expect(all('trigger-condition')).toHaveLength(4);
    expect(all('trigger-condition-add')).toHaveLength(0);
  });

  it('asks for the way of moving, a name, or a name weighed against a number, as the kind asks', () => {
    render(JSON.stringify({ conditions: [{ kind: 'moveMode', mode: 'fly' }] }));
    expect(one<HTMLSelectElement>('trigger-condition-mode').value).toBe('fly');
    expect(all('trigger-condition-name')).toHaveLength(0);

    render(JSON.stringify({ conditions: [{ kind: 'buff', name: '飛行' }] }));
    expect(one<HTMLInputElement>('trigger-condition-name').value).toBe('飛行');
    expect(all('trigger-condition-compare')).toHaveLength(0);

    render(JSON.stringify({ conditions: [{ kind: 'sheet', name: 'MP', value: 10 }] }));
    expect(one<HTMLInputElement>('trigger-condition-value').value).toBe('10');
  });

  it('writes back each field of a condition as it is changed', () => {
    render(JSON.stringify({ conditions: [{ kind: 'sheet', name: '' }] }));

    change(one<HTMLInputElement>('trigger-condition-name'), 'MP');
    expect(lastWritten().conditions[0].name).toBe('MP');
    change(one<HTMLSelectElement>('trigger-condition-compare'), 'ge');
    expect(lastWritten().conditions[0].compare).toBe('ge');
    change(one<HTMLInputElement>('trigger-condition-value'), '10');
    expect(lastWritten().conditions[0].value).toBe(10);
    change(one<HTMLSelectElement>('trigger-condition-not'), 'not');
    expect(lastWritten().conditions[0].not).toBe(true);
    change(one<HTMLSelectElement>('trigger-condition-kind'), 'flag');
    expect(lastWritten().conditions[0].kind).toBe('flag');
  });

  it('asks for the line said where the ground does not go off only once it has a condition', () => {
    render('');
    expect(all('trigger-unmet-say')).toHaveLength(0);

    render(JSON.stringify({ conditions: [{ kind: 'moveMode', mode: 'fly', not: true }] }));
    change(one<HTMLInputElement>('trigger-unmet-say'), '{コマ}は罠を越えた');

    expect(lastWritten().unmetSay).toBe('{コマ}は罠を越えた');
  });

  it('removes a condition, keeping the results the ground weighs', () => {
    render(JSON.stringify({ conditions: [{ kind: 'moveMode' }], results: [{ subject: 'left', say: '倒れた' }] }));

    one('trigger-condition-remove').click();

    expect(lastWritten().conditions).toEqual([]);
    expect(lastWritten().results[0].say).toBe('倒れた');
  });
});
