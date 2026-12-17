import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readOwnSheet } from '@axe/domain/adventure/own-hero';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { OwnHeroFormComponent } from '@axe/features/dungeon-run/own-hero-form/own-hero-form.component';
import { ADVENTURE_PROVIDERS, guestOf } from '@axe/testing/adventure-room';

describe('OwnHeroFormComponent', () => {
  let fixture: ComponentFixture<OwnHeroFormComponent>;
  let store: ObjectStore;
  let hero: GameCharacter;

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [OwnHeroFormComponent], providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    store = TestBed.inject(ObjectStore);
    hero = guestOf('勇者');
    fixture = TestBed.createComponent(OwnHeroFormComponent);
    fixture.componentRef.setInput('piece', hero);
    await settled();
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const all = <T extends HTMLElement = HTMLInputElement>(testId: string) => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<T>(`[data-testid="${testId}"]`),
  ];
  const textOf = (element: HTMLElement) => element.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  /** The row of a number: its name, what it is read off, what it might be read off, and what it comes to. */
  function row(field: string) {
    const [line] = all<HTMLElement>(`own-number-${field}`);
    const select = line.querySelector('select')!;
    const typed = line.querySelector('input');
    const value = line.querySelector<HTMLElement>('[data-testid="own-number-value"]');
    const offered = [...select.options].map(textOf);
    return { select, typed, offered, from: offered[select.selectedIndex], value: value && textOf(value) };
  }

  async function choose(select: HTMLSelectElement, name: string): Promise<void> {
    select.selectedIndex = [...select.options].findIndex((option) => textOf(option) === name);
    select.dispatchEvent(new Event('change'));
    await settled();
  }

  async function write(box: HTMLInputElement, text: string): Promise<void> {
    box.value = text;
    box.dispatchEvent(new Event('change'));
    await settled();
  }

  const press = async (testId: string, at = 0) => {
    all(testId)[at].click();
    await settled();
  };
  const arms = () => readOwnSheet(hero, true).arms.map((arm) => Object.values(arm));

  it('tells what each number is read off and what it comes to', () => {
    expect(row('hp')).toMatchObject({ from: 'HP (17/20)', offered: ['HP (17/20)'], value: '20' });
    expect(row('ac')).toMatchObject({ from: 'AC (16)', value: '16' });
    expect(row('initiative')).toMatchObject({ from: 'イニシアチブ (+4)', value: '+4' });
    expect(row('speed')).toMatchObject({ from: 'ルールどおりに計算', value: '6マス' });
    expect(row('ac').offered).toEqual(['HP (17/20)', 'AC (16)', 'イニシアチブ (+4)', '数値を書く…']);
    expect(row('ac').select.querySelector('optgroup')!.label).toBe('能力');
  });

  it('has a number read off another item, or written in its stead, within what makes sense', async () => {
    await choose(row('stealth').select, 'イニシアチブ (+4)');
    expect(row('stealth')).toMatchObject({ from: 'イニシアチブ (+4)', value: '+4' });

    await choose(row('ac').select, '数値を書く…');
    expect([row('ac').typed!.value, row('ac').value]).toEqual(['16', null]);
    await write(row('ac').typed!, '19');
    expect(readOwnSheet(hero).numbers.ac).toBe(19);
    await write(row('ac').typed!, '99');
    await write(row('ac').typed!, '99');
    expect(row('ac').typed!.value).toBe('40');
    await write(row('ac').typed!, '');
    expect(row('ac').typed!.value).toBe('40');

    await choose(row('ac').select, 'AC (16)');
    expect(row('ac')).toMatchObject({ from: 'AC (16)', typed: null, value: '16' });
  });

  it('keeps the abilities and the saves folded away until they are asked for', async () => {
    expect(all('own-number-score:dex')).toHaveLength(0);
    await press('own-more');
    await choose(row('score:dex').select, '数値を書く…');
    await write(row('score:dex').typed!, '16');
    expect(row('save:dex')).toMatchObject({ from: 'ルールどおりに計算', value: '+3' });
    expect(row('score:str').value).toBe('10 (+0)');
    await press('own-more');
    expect(all('own-number-score:dex')).toHaveLength(0);
  });

  it('writes over an attack of the palette, and leaves the palette as it is', async () => {
    expect(arms()).toEqual([['長剣', 5, '1d8+3', 'slashing', 1]]);
    await write(all('own-arm-name')[0], '炎の剣');
    await write(all('own-arm-bonus')[0], '7');
    await write(all('own-arm-damage')[0], '１ｄ８＋４');
    await write(all('own-arm-cells')[0], '0');
    await choose(all<HTMLSelectElement>('own-arm-kind')[0], '火');
    expect(arms()).toEqual([['炎の剣', 7, '1d8+4', 'fire', 1]]);
    expect([all('own-arm-damage')[0].value, all('own-arm-cells')[0].value]).toEqual(['1d8+4', '1']);
    expect(hero.chatPalette!.getPalette().join('\n')).toBe('1d20+5 長剣\n1d8+3 長剣');

    await write(all('own-arm-name')[0], '  ');
    expect(all('own-arm-name')[0].value).toBe('炎の剣');
  });

  it('says so of damage that cannot be rolled, and leaves it to be put right', async () => {
    await write(all('own-arm-damage')[0], 'たくさん');
    expect(all('own-arm-wrong')).toHaveLength(1);
    expect([all('own-arm-damage')[0].value, arms()[0][2]]).toEqual(['たくさん', '1d8+3']);
    await write(all('own-arm-damage')[0], '2d6');
    expect([all('own-arm-wrong').length, arms()[0][2]]).toEqual([0, '2d6']);
  });

  it('adds an attack of the palette or one to be written, three at the most, and drops one again', async () => {
    hero.chatPalette!.setPalette('1d20+5 長剣\n1d8+3 長剣\n1d20+4 弓\n1d6+2 弓 刺突');
    await settled();
    await press('own-arm-drop', 1);
    expect(arms().map(([name]) => name)).toEqual(['長剣']);
    const [take] = all<HTMLSelectElement>('own-arm-take');
    expect([...take.options].map(textOf)).toEqual(['チャットパレットから足す', '弓 (1d6+2)']);
    await choose(take, '弓 (1d6+2)');
    await press('own-arm-add');
    expect(arms()).toEqual([
      ['長剣', 5, '1d8+3', 'slashing', 1],
      ['弓', 4, '1d6+2', 'piercing', 16],
      ['攻撃', 2, '1d8', 'slashing', 1],
    ]);
    expect([all('own-arm-add').length, all('own-arm-take').length]).toEqual([0, 0]);

    for (let left = 3; left > 0; left--) await press('own-arm-drop');
    expect(arms()).toEqual([]);
    expect(all('own-bare-hands')).toHaveLength(1);
  });

  it('has them strike more than once with one action', async () => {
    await press('own-blows-3');
    expect(readOwnSheet(hero).blows).toBe(3);
    expect(all('own-blows-3')[0].getAttribute('aria-pressed')).toBe('true');
  });

  it('asks for the hit points of a sheet it cannot tell them on', async () => {
    const hp = hero.detailDataElement!.getFirstElementByName('HP')!;
    hp.name = '生命';
    await settled();
    expect(row('hp')).toMatchObject({ from: '選んでください', offered: ['選んでください', '生命 (17/20)'] });
    await choose(row('hp').select, '生命 (17/20)');
    expect(row('hp')).toMatchObject({ from: '生命 (17/20)', offered: ['生命 (17/20)'], value: '20' });
  });
});
