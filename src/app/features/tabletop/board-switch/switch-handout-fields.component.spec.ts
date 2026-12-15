import { ComponentFixture, TestBed } from '@angular/core/testing';
import { newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import type { SwitchHandout } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { SwitchHandoutFieldsComponent } from '@axe/features/tabletop/board-switch/switch-handout-fields.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchHandoutFieldsComponent', () => {
  let fixture: ComponentFixture<SwitchHandoutFieldsComponent>;
  let seen: SwitchHandout[];
  const handout: SwitchHandout = newSwitchAction('handout');

  function field<T extends HTMLElement>(testId: string): T {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as T;
  }

  function write(testId: string, value: string, event: string): void {
    const input = field<HTMLInputElement>(testId);
    input.value = value;
    input.dispatchEvent(new Event(event));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchHandoutFieldsComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(SwitchHandoutFieldsComponent);
    fixture.componentRef.setInput('action', handout);
    fixture.componentRef.setInput('images', [{ value: 'map-1', name: '地図' }]);
    fixture.detectChanges();
    seen = [];
    fixture.componentInstance.actionChange.subscribe((changed) => seen.push(changed));
  });

  it('writes the title, the picture by what it is called too, and the words', () => {
    write('switch-action-handout-title', '古い地図', 'input');
    write('switch-action-image', 'map-1', 'change');
    write('switch-action-image', '', 'change');
    write('switch-action-text', '北の塔に宝がある', 'input');

    expect(seen).toEqual([
      { ...handout, title: '古い地図' },
      { ...handout, image: { identifier: 'map-1', name: '地図' } },
      { ...handout, image: { identifier: '', name: '' } },
      { ...handout, text: '北の塔に宝がある' },
    ]);
  });

  it('offers no picture as the first choice', () => {
    expect(field<HTMLSelectElement>('switch-action-image').options[0].text).toBe('画像なし');
  });
});
