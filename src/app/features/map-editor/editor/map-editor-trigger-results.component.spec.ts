import { ComponentFixture, TestBed } from '@angular/core/testing';
import { parseTriggerRules } from '@axe/domain/tabletop/trigger-rules';
import { MapEditorTriggerResultsComponent } from '@axe/features/map-editor/editor/map-editor-trigger-results.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MapEditorTriggerResultsComponent', () => {
  let fixture: ComponentFixture<MapEditorTriggerResultsComponent>;
  let written: string[];

  function render(rules: string): void {
    fixture = TestBed.createComponent(MapEditorTriggerResultsComponent);
    fixture.componentRef.setInput('rules', rules);
    fixture.componentRef.setInput('cutInNames', ['戦闘不能']);
    fixture.componentRef.setInput('soundNames', ['悲鳴']);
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

  const oneResult = JSON.stringify({ results: [{ subject: 'left', compare: 'le', value: 0 }] });

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [MapEditorTriggerResultsComponent], providers: [...TEST_PROVIDERS] });
  });

  it('adds a result weighing whether what is left is at nought or below', () => {
    render('');

    one('trigger-result-add').click();

    expect(lastWritten().results).toEqual([expect.objectContaining({ subject: 'left', compare: 'le', value: 0 })]);
  });

  it('offers no more results to add past the most', () => {
    render(JSON.stringify({ results: [{}, {}, {}] }));

    expect(all('trigger-result')).toHaveLength(3);
    expect(all('trigger-result-add')).toHaveLength(0);
  });

  it('asks for the name of the value only where a value on the sheet is weighed', () => {
    render(oneResult);
    expect(all('trigger-result-name')).toHaveLength(0);

    render(JSON.stringify({ results: [{ subject: 'sheet', name: 'MP' }] }));
    expect(one<HTMLInputElement>('trigger-result-name').value).toBe('MP');
  });

  it('writes back each field of a result as it is changed', () => {
    render(oneResult);

    change(one<HTMLSelectElement>('trigger-result-subject'), 'percent');
    expect(lastWritten().results[0].subject).toBe('percent');
    change(one<HTMLSelectElement>('trigger-result-compare'), 'lt');
    expect(lastWritten().results[0].compare).toBe('lt');
    change(one<HTMLInputElement>('trigger-result-say'), '{コマ}は倒れた');
    expect(lastWritten().results[0].say).toBe('{コマ}は倒れた');
    change(one<HTMLSelectElement>('trigger-result-cut-in'), '戦闘不能');
    expect(lastWritten().results[0].cutIn).toBe('戦闘不能');
    change(one<HTMLSelectElement>('trigger-result-sound'), '悲鳴');
    expect(lastWritten().results[0].sound).toBe('悲鳴');
  });

  it('puts a number it cannot read back as nought', () => {
    render(oneResult);
    const field = one<HTMLInputElement>('trigger-result-value');

    change(field, '');

    expect(field.value).toBe('0');
    expect(lastWritten().results[0].value).toBe(0);
  });

  it('removes a result, writing nothing at all once none is left', () => {
    render(oneResult);

    one('trigger-result-remove').click();

    expect(written).toEqual(['']);
  });

  it('keeps what a newer version wrote as a result changes', () => {
    render(JSON.stringify({ results: [{ subject: 'left', glow: 'red' }], later: true }));

    change(one<HTMLInputElement>('trigger-result-say'), '倒れた');

    expect(JSON.parse(written[0])).toMatchObject({ later: true, results: [{ glow: 'red', say: '倒れた' }] });
  });
});
