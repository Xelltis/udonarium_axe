import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { CampSheet } from '@axe/application/adventure/adventure-camp.service';
import type { AfreshAsked } from '@axe/domain/rules5e/choosing-afresh';
import { CampRowsComponent } from '@axe/features/dungeon-run/camp-rows/camp-rows.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';

const PACE = {
  id: 'camp-pace',
  label: '進む速さ',
  value: 'plain',
  shelves: [{ name: '', options: ['slow', 'plain', 'fast'].map((id) => ({ id, name: `<${id}>` })) }],
};
const WORK = {
  id: 'camp-work',
  label: '日をかけてすること',
  value: 'none',
  shelves: [
    { name: '', options: [{ id: 'none', name: '休む' }] },
    { name: '作る', options: [{ id: 'make/rope', name: 'ロープ' }] },
  ],
};
const SHEET: CampSheet = {
  picks: [PACE],
  countries: [
    { id: 'grassland', name: '草原' },
    { id: 'forest', name: '森' },
  ],
  gallop: null,
  stays: [WORK],
  daysTillDone: 0,
  costOf: (days) => ({ cost: days * 2, coins: 20, isPaid: days <= 10 }),
  left: ['食料3日分', '水1ガロン'],
  bar: null,
};

describe('CampRowsComponent', () => {
  let fixture: ComponentFixture<CampRowsComponent>;
  let asked: AfreshAsked[];

  beforeEach(() => {
    asked = [];
    TestBed.configureTestingModule({
      imports: [CampRowsComponent],
      providers: [...TEST_PROVIDERS, ...provideTranslocoTesting()],
    });
  });

  async function show(sheet: Partial<CampSheet> = {}): Promise<void> {
    fixture = TestBed.createComponent(CampRowsComponent);
    fixture.componentRef.setInput('sheet', { ...SHEET, ...sheet });
    fixture.componentInstance.chosen.subscribe((one) => asked.push(one));
    await settled();
  }

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  const found = <T extends HTMLElement = HTMLElement>(id: string): T =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`)!;
  const namesIn = (id: string): string[] =>
    [...found(id).querySelectorAll('option')].map((one) => one.textContent?.trim() ?? '');
  const chosen = (id: string): string => found<HTMLSelectElement>(id).selectedOptions[0]?.textContent?.trim() ?? '';

  async function choose(id: string, name: string): Promise<void> {
    const box = found<HTMLSelectElement>(id);
    box.selectedIndex = [...box.options].findIndex((one) => one.textContent?.trim() === name);
    box.dispatchEvent(new Event('change'));
    await settled();
  }

  async function press(id: string): Promise<void> {
    found(id).click();
    await settled();
  }

  it('asks for a thing settled as soon as it is, those of a kind laid out under it', async () => {
    await show();
    expect(chosen('camp-pace')).toBe('<plain>');
    expect([...found('camp-work').querySelectorAll('optgroup')].map(({ label }) => label)).toEqual(['作る']);
    await choose('camp-pace', '<fast>');
    await choose('camp-work', 'ロープ');
    expect(asked).toEqual([
      { is: 'pick', id: 'camp-pace', option: 'fast' },
      { is: 'pick', id: 'camp-work', option: 'make/rope' },
    ]);
  });

  it('asks for a journey with where it goes, for how long, and on a good road or not', async () => {
    await show();
    await press('camp-go');
    await choose('camp-country', '森');
    await choose('camp-hours', '10時間');
    await press('camp-road');
    expect(found('camp-road').getAttribute('aria-pressed')).toBe('true');
    await press('camp-go');
    expect(asked).toEqual([
      { is: 'travel', country: 'grassland', hours: 8 },
      { is: 'travel', country: 'forest', hours: 10, road: true },
    ]);
  });

  it('has the mounts gallop at the start only of a party that rides, on rested ones', async () => {
    await show();
    expect(found('camp-gallop')).toBeNull();
    fixture.componentRef.setInput('sheet', { ...SHEET, gallop: 'may' });
    await settled();
    await press('camp-gallop');
    expect(found('camp-gallop').getAttribute('aria-pressed')).toBe('true');
    await press('camp-go');
    fixture.componentRef.setInput('sheet', { ...SHEET, gallop: 'tired' });
    await settled();
    expect(found<HTMLButtonElement>('camp-gallop').disabled).toBe(true);
    expect(found('camp-gallop').textContent?.trim()).toBe('駆けるには乗騎の休憩が要る');
    await press('camp-go');
    expect(asked).toEqual([
      { is: 'travel', country: 'grassland', hours: 8, gallop: true },
      { is: 'travel', country: 'grassland', hours: 8 },
    ]);
  });

  it('offers as many days as it takes till everything is done, and says what they cost', async () => {
    await show({ daysTillDone: 5 });
    expect(namesIn('camp-days')).toEqual(['1日', '3日', 'できるまで（5日）', '7日', '14日', '30日']);
    expect(chosen('camp-days')).toBe('できるまで（5日）');
    expect(found('camp-cost').textContent?.trim()).toBe('費用10gp');
    await press('camp-spend');
    expect(asked).toEqual([{ is: 'stay', days: 5 }]);
  });

  it('keeps the days somebody chose as the sheet changes, and goes by what is to be done where nobody has', async () => {
    await show();
    fixture.componentRef.setInput('sheet', { ...SHEET, daysTillDone: 4 });
    await settled();
    expect(chosen('camp-days')).toBe('できるまで（4日）');
    await choose('camp-days', '7日');
    fixture.componentRef.setInput('sheet', { ...SHEET, daysTillDone: 9 });
    await settled();
    expect(chosen('camp-days')).toBe('7日');
  });

  it('has nobody stay without the money for it, nor leave where the party may not', async () => {
    await show();
    await choose('camp-days', '14日');
    expect(found('camp-cost').textContent?.trim()).toBe('費用28gpに足りません（所持金20gp）');
    expect([found<HTMLButtonElement>('camp-spend').disabled, found<HTMLButtonElement>('camp-go').disabled]).toEqual([
      true,
      false,
    ]);
    await show({ bar: 'foesInSight' });
    expect([found<HTMLButtonElement>('camp-spend').disabled, found<HTMLButtonElement>('camp-go').disabled]).toEqual([
      true,
      true,
    ]);
    expect(found('camp-left').textContent).toContain('敵が見えている間は');
  });

  it('tells what there is left, and nothing where nobody counts it', async () => {
    await show();
    const told = [...found('camp-left').querySelectorAll('span span')].map((one) => one.textContent?.trim());
    expect(told).toEqual(['食料3日分', '水1ガロン']);
    await show({ left: [] });
    expect(found('camp-left')).toBeNull();
  });

  it('has the way to the shop for whoever trades, and why nobody can go there now', async () => {
    const gone = vi.fn();
    await show();
    expect(found('camp-shop')).toBeNull();
    fixture.componentInstance.shops.subscribe(gone);
    fixture.componentRef.setInput('shut', 'asked');
    await settled();
    expect(found<HTMLButtonElement>('camp-shops').disabled).toBe(true);
    expect(found('camp-shop-note').textContent).toContain('答えを待っているので、いまは買い物できません');
    fixture.componentRef.setInput('shut', '');
    await settled();
    expect(found('camp-shop-note').textContent).toContain('買い物に、物語の時間はかかりません');
    found<HTMLButtonElement>('camp-shops').click();
    expect(gone).toHaveBeenCalledTimes(1);
  });
});
