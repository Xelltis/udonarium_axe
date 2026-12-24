import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { WaterChoices } from '@axe/domain/rules5e/water-choices';
import { WaterChipsComponent } from '@axe/features/dungeon-run/water-chips/water-chips.component';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';

describe('WaterChipsComponent', () => {
  let fixture: ComponentFixture<WaterChipsComponent>;

  beforeEach(() => TestBed.configureTestingModule({ providers: provideTranslocoTesting() }));

  function show(over: Partial<WaterChoices>): void {
    fixture = TestBed.createComponent(WaterChipsComponent);
    fixture.componentRef.setInput('choices', { sizes: [], rises: [], ways: [], ...over });
    fixture.detectChanges();
  }

  const lists = (): HTMLSelectElement[] => [...fixture.nativeElement.querySelectorAll('select')];

  it('lays out a list for each thing there is to choose, with what is chosen now', async () => {
    show({
      sizes: [
        { is: 100, isOn: false, key: 'k~wide:100' },
        { is: 95, isOn: true, key: 'k~wide:95' },
      ],
      ways: [
        { is: 'east', isOn: true, key: 'k~runs:east' },
        { is: 'south', isOn: false, key: 'k~runs:south' },
      ],
    });
    await fixture.whenStable();
    expect(lists().map(({ dataset }) => dataset['testid'])).toEqual(['turn-hand-water-size', 'turn-hand-water-toward']);
    expect(lists().map(({ selectedIndex }) => selectedIndex)).toEqual([1, 0]);
    expect(lists().map((one) => one.options[one.selectedIndex].textContent)).toEqual(['95フィート', '東']);
  });

  it('tells the key of what is chosen instead, and lays out nothing where there is but one to choose', async () => {
    show({
      sizes: [{ is: 50, isOn: true, key: 'k' }],
      rises: [
        { is: 20, isOn: true, key: 'k~rise:20' },
        { is: 15, isOn: false, key: 'k~rise:15' },
      ],
    });
    await fixture.whenStable();
    const told: string[] = [];
    fixture.componentInstance.settle.subscribe((key) => told.push(key));
    const [rises, ...others] = lists();
    expect(others).toEqual([]);
    rises.selectedIndex = 1;
    rises.dispatchEvent(new Event('change'));
    expect(told).toEqual(['k~rise:15']);
  });
});
