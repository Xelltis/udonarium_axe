import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { AfreshSheet, AfreshSpell } from '@axe/application/adventure/adventure-afresh.service';
import type { AfreshAsked } from '@axe/domain/rules5e/choosing-afresh';
import { AfreshBandComponent } from '@axe/features/dungeon-run/afresh-band/afresh-band.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';

const spell = (id: string, level: number): AfreshSpell => ({ id, name: `<${id}>`, level });
const NOTHING: AfreshSheet = { mark: 'me', picks: [], spells: [], copies: [], names: null, isGrown: false, camp: null };
const PREPARES: AfreshSheet['spells'][number] = {
  by: 'prepares',
  gone: [spell('bless', 1), spell('aid', 2)],
  comeFor: (gone) => (gone === 'bless' ? [spell('bane', 1), spell('command', 1)] : [spell('silence', 2)]),
  seconds: 5400,
};

describe('AfreshBandComponent', () => {
  let fixture: ComponentFixture<AfreshBandComponent>;
  const asked: AfreshAsked[] = [];
  const turned: string[] = [];
  let closed = 0;

  beforeEach(() => {
    asked.length = 0;
    turned.length = 0;
    closed = 0;
    TestBed.configureTestingModule({
      imports: [AfreshBandComponent],
      providers: [...TEST_PROVIDERS, ...provideTranslocoTesting()],
    });
  });

  async function show(sheet: Partial<AfreshSheet>, people = [{ id: 'me', name: 'ミラ' }]): Promise<void> {
    fixture = TestBed.createComponent(AfreshBandComponent);
    fixture.componentRef.setInput('sheet', { ...NOTHING, ...sheet });
    fixture.componentRef.setInput('people', people);
    fixture.componentInstance.chosen.subscribe((one) => asked.push(one));
    fixture.componentInstance.turned.subscribe((who) => turned.push(who));
    fixture.componentInstance.closed.subscribe(() => closed++);
    await settled();
  }

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  const found = <T extends HTMLElement = HTMLElement>(id: string): T =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`)!;
  const chosen = (id: string): string => found<HTMLSelectElement>(id).selectedOptions[0]?.textContent?.trim() ?? '';
  const namesIn = (id: string): string[] =>
    [...found(id).querySelectorAll('option')].map((one) => one.textContent?.trim() ?? '');

  async function choose(id: string, name: string): Promise<void> {
    const box = found<HTMLSelectElement>(id);
    box.selectedIndex = [...box.options].findIndex((one) => one.textContent?.trim() === name);
    box.dispatchEvent(new Event('change'));
    await settled();
  }

  it('asks for a feature chosen anew as soon as it is taken up', async () => {
    const options = [
      { id: 'fire', name: '火' },
      { id: 'cold', name: '冷気' },
    ];
    await show({ picks: [{ id: 'fiendish-resilience', label: '抵抗するダメージ', value: 'cold', options }] });
    expect(chosen('afresh-pick-fiendish-resilience')).toBe('冷気');
    expect(found('afresh-band').getAttribute('aria-label')).toBe('ミラの支度');
    await choose('afresh-pick-fiendish-resilience', '火');
    expect(asked).toEqual([{ is: 'pick', id: 'fiendish-resilience', option: 'fire' }]);
  });

  it('lays what came with a level first, till it is told that is settled on', async () => {
    const options = [
      { id: 'a', name: 'あ' },
      { id: 'b', name: 'い' },
    ];
    const pick = (id: string, isGrown?: true) => ({ id, label: id, value: 'a', options, ...(isGrown && { isGrown }) });
    await show({ picks: [pick('arms'), pick('grows@4', true)], isGrown: true });
    const labels = [...found('afresh-rows').querySelectorAll('label span')].map((one) => one.textContent?.trim());
    expect(labels).toEqual(['grows@4', 'arms']);
    expect(found('afresh-grown').textContent).toContain('成長で選ぶ');
    found('afresh-settle').click();
    expect(asked).toEqual([{ is: 'settle' }]);
    fixture.componentRef.setInput('sheet', { ...NOTHING, picks: [pick('arms')] });
    await settled();
    expect(found('afresh-grown')).toBeNull();
  });

  it('lays the spells there are for a choice out by their levels, below what is none', async () => {
    const options = [
      { id: 'keep', name: '変えない' },
      { id: 'light', name: '明かり', level: 0 },
      { id: 'sleep', name: '眠り', level: 1 },
    ];
    await show({ picks: [{ id: 'spell-out@3', label: '外す呪文', value: 'keep', options, isGrown: true }] });
    const box = found<HTMLSelectElement>('afresh-pick-spell-out@3');
    expect([...box.querySelectorAll('optgroup')].map(({ label }) => label)).toEqual(['初級', '1レベル']);
    expect(box.options[0].parentElement).toBe(box);
    expect(chosen('afresh-pick-spell-out@3')).toBe('変えない');
    await choose('afresh-pick-spell-out@3', '眠り');
    expect(asked).toEqual([{ is: 'pick', id: 'spell-out@3', option: 'sleep' }]);
  });

  it('changes a spell for another once both are chosen, those there are for the one given up alone, and tells how long it takes', async () => {
    await show({ spells: [PREPARES] });
    const button = found<HTMLButtonElement>('afresh-change-prepares');
    expect([button.disabled, found('afresh-takes-prepares').textContent!.trim()]).toEqual([true, '所要1時間30分']);
    expect(chosen('afresh-gone-prepares')).toBe('<bless>');
    expect([...found('afresh-gone-prepares').querySelectorAll('optgroup')].map(({ label }) => label)).toEqual([
      '1レベル',
      '2レベル',
    ]);
    await choose('afresh-come-prepares', '<command>');
    expect(button.disabled).toBe(false);
    await choose('afresh-gone-prepares', '<aid>');
    expect(namesIn('afresh-come-prepares')).toEqual(['入れる呪文を選ぶ', '<silence>']);
    expect(button.disabled).toBe(true);
    button.click();
    await choose('afresh-come-prepares', '<silence>');
    button.click();
    expect(asked).toEqual([{ is: 'spell', by: 'prepares', gone: 'aid', come: 'silence' }]);
  });

  it('begins anew with what is ready now once a change is made', async () => {
    await show({ spells: [{ ...PREPARES, seconds: 0 }] });
    expect(found('afresh-takes-prepares')).toBeNull();
    await choose('afresh-gone-prepares', '<aid>');
    await choose('afresh-come-prepares', '<silence>');
    const changed = { ...PREPARES, gone: [spell('bless', 1), spell('silence', 2)], comeFor: () => [spell('aid', 2)] };
    fixture.componentRef.setInput('sheet', { ...NOTHING, spells: [changed] });
    await settled();
    expect([chosen('afresh-gone-prepares'), chosen('afresh-come-prepares')]).toEqual(['<bless>', '入れる呪文を選ぶ']);
    await choose('afresh-come-prepares', '<aid>');
    found('afresh-change-prepares').click();
    expect(asked).toEqual([{ is: 'spell', by: 'prepares', gone: 'bless', come: 'aid' }]);
  });

  it('tells what copying a spell takes, and asks for it', async () => {
    await show({ copies: [{ id: 'fly', name: '飛行', seconds: 21_600, gold: 150, dc: 13 }] });
    expect(found('afresh-band').textContent).toContain('所要6時間・金貨150枚・難易度13');
    found('afresh-copy-fly').click();
    expect(asked).toEqual([{ is: 'copy', spell: 'fly' }]);
  });

  it('writes no more names than there is room for, and strikes any out', async () => {
    const all = ['a', 'b', 'c'].map((id, at) => ({ id, name: id, isIn: at < 2 }));
    await show({ names: { all, most: 2 } });
    expect(found('afresh-band').textContent).toContain('影の書に書く名前（2/2）');
    expect(['a', 'c'].map((id) => found<HTMLButtonElement>(`afresh-name-${id}`).disabled)).toEqual([false, true]);
    found('afresh-name-a').click();
    expect(asked).toEqual([{ is: 'name', who: 'a' }]);
  });

  it('turns to another who has something to choose, and is put away', async () => {
    await show({}, [
      { id: 'me', name: 'ミラ' },
      { id: 'you', name: 'ダン' },
    ]);
    expect(found('afresh-who-me').getAttribute('aria-pressed')).toBe('true');
    found('afresh-who-you').click();
    found('afresh-close').click();
    expect([turned, closed]).toEqual([['you'], 1]);
  });

  it('has nobody to turn to where there is but one', async () => {
    await show({});
    expect(found('afresh-who-me')).toBeNull();
  });

  describe('how the party goes about it', () => {
    const CAMP: NonNullable<AfreshSheet['camp']> = {
      picks: [{ id: 'camp-pace', label: '進む速さ', value: 'plain', shelves: [] }],
      countries: [{ id: 'grassland', name: '草原' }],
      gallop: null,
      stays: [],
      daysTillDone: 0,
      costOf: (days) => ({ cost: days, coins: 9, isPaid: true }),
      left: [],
      bar: null,
    };

    it('is laid out by itself for one that has nothing of its own to choose', async () => {
      await show({ camp: CAMP });
      expect(found('afresh-part-camp')).toBeNull();
      expect(found('camp-pace')).not.toBeNull();
      expect(found('camp-shops')).toBeNull();
      const gone = vi.fn();
      fixture.componentInstance.shops.subscribe(gone);
      fixture.componentRef.setInput('shut', '');
      await settled();
      found('camp-shops').click();
      expect(gone).toHaveBeenCalledTimes(1);
      found('camp-go').click();
      expect(asked).toEqual([{ is: 'travel', country: 'grassland', hours: 8 }]);
    });

    it('is a part of the band beside what is its own, which is laid out first', async () => {
      await show({ camp: CAMP, spells: [PREPARES] });
      expect([found('camp-pace'), found('afresh-part-own').getAttribute('aria-pressed')]).toEqual([null, 'true']);
      found('afresh-part-camp').click();
      await settled();
      expect(found('camp-pace')).not.toBeNull();
      expect(found('afresh-part-camp').getAttribute('aria-pressed')).toBe('true');
    });
  });
});
