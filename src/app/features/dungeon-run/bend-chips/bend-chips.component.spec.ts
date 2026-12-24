import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { RulesLibraryService } from '@axe/application/adventure/rules-library.service';
import type { HandBend } from '@axe/domain/rules5e/bent-keys';
import { BendChipsComponent } from '@axe/features/dungeon-run/bend-chips/bend-chips.component';
import { ADVENTURE_PROVIDERS } from '@axe/testing/adventure-room';

const PLAIN = 'action/spell/burning-hands/1';
const DISTANT: HandBend = { way: 'distant', uses: 1, isOn: false, key: `${PLAIN}~distant` };
const COLD: HandBend = {
  way: 'transmuted',
  turned: { from: 'fire', to: 'cold' },
  uses: 1,
  isOn: false,
  key: `${PLAIN}~transmuted:fire:cold`,
};

describe('BendChipsComponent', () => {
  let fixture: ComponentFixture<BendChipsComponent>;
  let picked: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [BendChipsComponent], providers: ADVENTURE_PROVIDERS });
    picked = [];
  });

  async function shown(bends: HandBend[], armedKey = PLAIN): Promise<void> {
    fixture = TestBed.createComponent(BendChipsComponent);
    fixture.componentRef.setInput('words', await TestBed.inject(RulesLibraryService).words('5.2.1'));
    fixture.componentRef.setInput('bends', bends);
    fixture.componentRef.setInput('armedKey', armedKey);
    fixture.componentInstance.bend.subscribe((key) => picked.push(key));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const found = <T extends HTMLElement>(id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="turn-hand-bend-${id}"]`);

  it('has a way pressed on and off, and says what each takes', async () => {
    await shown([DISTANT]);
    expect(found('distant')!.getAttribute('aria-pressed')).toBe('false');
    expect(found('distant')!.textContent).toContain('1');
    found('distant')!.click();
    expect(picked).toEqual([DISTANT.key]);
    await shown([{ ...DISTANT, isOn: true, uses: 0, key: PLAIN }], DISTANT.key);
    expect(found('distant')!.getAttribute('aria-pressed')).toBe('true');
    found('distant')!.click();
    expect(picked).toEqual([DISTANT.key, PLAIN]);
  });

  it('has the kinds of damage to choose from, and what is chosen stands', async () => {
    await shown([COLD]);
    const list = found<HTMLSelectElement>('transmuted')!;
    expect([list.selectedIndex, list.options.length]).toEqual([0, 2]);
    list.selectedIndex = 1;
    list.dispatchEvent(new Event('change'));
    expect(picked).toEqual([COLD.key]);
    await shown([{ ...COLD, isOn: true, key: PLAIN }], COLD.key);
    expect(found<HTMLSelectElement>('transmuted')!.selectedIndex).toBe(1);
  });

  it('shows nothing where a spell cannot be bent', async () => {
    await shown([]);
    expect((fixture.nativeElement as HTMLElement).textContent!.trim()).toBe('');
  });
});
