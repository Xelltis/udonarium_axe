import { inject } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TRANSLATE_FN, TranslateFn } from '@axe/application/i18n/translate.token';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ART_STAMP_FAMILIES, stampsOfFamily } from '@axe/domain/chat/stamp-catalog';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { StampPickerComponent } from '@axe/ui/components/stamp-picker/stamp-picker.component';
import { TranslocoService } from '@jsverse/transloco';

describe('StampPickerComponent', () => {
  let fixture: ComponentFixture<StampPickerComponent>;

  function open(): HTMLElement {
    TestBed.configureTestingModule({ imports: [StampPickerComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(StampPickerComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function choices(root: HTMLElement): string[] {
    return [...root.querySelectorAll<HTMLElement>('[role="option"]')].map((option) =>
      option.dataset['testid']!.replace('stamp-picker-choice-', '')
    );
  }

  beforeEach(() => localStorage.removeItem(STORAGE_KEYS.recentStamps));
  afterEach(() => localStorage.removeItem(STORAGE_KEYS.recentStamps));

  it('opens on the sound effects for somebody who has picked nothing yet, with a tab for each family', () => {
    const root = open();

    expect(root.querySelector('[data-testid="stamp-picker-tab-recent"]')).toBeNull();
    expect(choices(root)).toEqual(stampsOfFamily('sfx').map((each) => each.id));

    (root.querySelector('[data-testid="stamp-picker-tab-seal"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(choices(root)).toEqual(stampsOfFamily('seal').map((each) => each.id));
  });

  it('puts the families it draws on the first row and the character\u2019s on a second, by name, offering theirs larger', () => {
    const root = open();
    const rows = [...root.querySelectorAll<HTMLElement>('[data-testid^="stamp-picker-tab-row-"]')];
    const tabsIn = (row: HTMLElement) =>
      [...row.querySelectorAll<HTMLElement>('[role="tab"]')].map((tab) =>
        tab.dataset['testid']!.replace('stamp-picker-tab-', '')
      );

    expect(rows.map(tabsIn)).toEqual([['sfx', 'seal'], [...ART_STAMP_FAMILIES]]);
    const tab = root.querySelector('[data-testid="stamp-picker-tab-roll"]') as HTMLElement;
    expect(tab.textContent!.trim()).toBe(TestBed.inject(TRANSLATE_FN)('ui.stamp.families.roll'));

    tab.click();
    fixture.detectChanges();
    const first = stampsOfFamily('roll')[0].id;
    expect(choices(root)).toEqual(stampsOfFamily('roll').map((each) => each.id));
    const drawn = root.querySelector(`[data-testid="stamp-picker-choice-${first}"] [data-stamp]`) as HTMLElement;
    expect(drawn.style.height).toBe('68px');
  });

  it('lays the round seals out in narrow cells and gives the words of a sound effect room to keep clear', () => {
    const root = open();
    const list = root.querySelector('[data-testid="stamp-picker-list"]') as HTMLElement;
    expect(list.className).toContain('minmax(76px,1fr)');

    (root.querySelector('[data-testid="stamp-picker-tab-seal"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(list.className).toContain('minmax(52px,1fr)');
  });

  it('opens a tab at the top of its stamps', () => {
    const root = open();
    const list = root.querySelector('[data-testid="stamp-picker-list"]') as HTMLElement;
    list.scrollTop = 120;

    (root.querySelector('[data-testid="stamp-picker-tab-seal"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(list.scrollTop).toBe(0);
  });

  it('leaves out the stamps it may not offer, and a tab with none left, opening on the first offered', () => {
    localStorage.setItem(STORAGE_KEYS.recentStamps, JSON.stringify(['sfx:laugh']));
    TestBed.configureTestingModule({ imports: [StampPickerComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(StampPickerComponent);
    fixture.componentRef.setInput('allows', (id: string) => id.startsWith('seal:') && id !== 'seal:ok');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('[data-testid="stamp-picker-tab-recent"]')).toBeNull();
    expect(root.querySelector('[data-testid="stamp-picker-tab-sfx"]')).toBeNull();
    expect(root.querySelector('[data-testid="stamp-picker-tab-seal"]')!.getAttribute('aria-selected')).toBe('true');
    expect(choices(root)).toEqual(
      stampsOfFamily('seal')
        .map((each) => each.id)
        .filter((id) => id !== 'seal:ok')
    );
  });

  it('says which was picked, and opens on it among the recent ones the next time', () => {
    const root = open();
    const picked: string[] = [];
    fixture.componentInstance.picked.subscribe((id) => picked.push(id));

    (root.querySelector('[data-testid="stamp-picker-choice-sfx:gulp"]') as HTMLElement).click();
    expect(picked).toEqual(['sfx:gulp']);

    fixture.destroy();
    TestBed.resetTestingModule();
    const again = open();
    expect(again.querySelector('[data-testid="stamp-picker-tab-recent"]')).not.toBeNull();
    expect(choices(again)).toEqual(['sfx:gulp']);
  });

  it('leaves out of the recent ones a picture from a set this room does not have', () => {
    localStorage.setItem(STORAGE_KEYS.recentStamps, JSON.stringify(['image:elsewhere', 'seal:ok', 'image:here']));
    const root = open();
    fixture.componentRef.setInput('packs', [
      { identifier: 'pack-1', name: 'ここ', stamps: [{ stampId: 'image:here' }] },
    ]);
    fixture.detectChanges();

    expect(choices(root)).toEqual(['seal:ok', 'image:here']);
  });

  it('leaves out of the recent ones a stamp this version does not know', () => {
    localStorage.setItem(STORAGE_KEYS.recentStamps, JSON.stringify(['sfx:from-a-newer-version', 'seal:ok', 3]));

    expect(choices(open())).toEqual(['seal:ok']);
  });

  it('offers a tab for each of the room\u2019s own sets, among the pictures after the character\u2019s families', () => {
    const root = open();
    fixture.componentRef.setInput('packs', [
      { identifier: 'pack-1', name: 'ねこ', stamps: [{ stampId: 'image:cat-a' }, { stampId: 'image:cat-b' }] },
    ]);
    fixture.detectChanges();

    const tab = root.querySelector('[data-testid="stamp-picker-tab-pack:pack-1"]') as HTMLElement;
    expect(tab.textContent!.trim()).toBe('ねこ');
    expect(tab.closest('[data-testid="stamp-picker-tab-row-1"]')).not.toBeNull();
    tab.click();
    fixture.detectChanges();
    expect(choices(root)).toEqual(['image:cat-a', 'image:cat-b']);
    expect(root.querySelector('[data-testid="stamp-picker-choice-image:cat-a"]')!.className).toContain('h-19');
  });

  describe('searching by name', () => {
    function search(root: HTMLElement, words: string): void {
      const box = root.querySelector<HTMLInputElement>('[data-testid="stamp-picker-search"]')!;
      box.value = words;
      box.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    function openTabOf(root: HTMLElement): string[] {
      return [...root.querySelectorAll<HTMLElement>('[role="tab"][aria-selected="true"]')].map((tab) =>
        tab.dataset['testid']!.replace('stamp-picker-tab-', '')
      );
    }

    it('shows in one list the stamps named with the words from every tab and the room’s sets', () => {
      const root = open();
      fixture.componentRef.setInput('packs', [
        {
          identifier: 'pack-1',
          name: 'ねこ',
          stamps: [
            { stampId: 'image:cat-a', name: 'こわいネコ' },
            { stampId: 'image:cat-b', name: '眠いネコ' },
          ],
        },
      ]);
      fixture.detectChanges();

      search(root, 'コワイ');

      expect(choices(root)).toEqual(['sfx:creepy', 'seal:fear', 'feel:scared', 'image:cat-a']);
      expect(openTabOf(root)).toEqual([]);
      expect(root.querySelector('[data-testid="stamp-picker-choice-feel:scared"]')!.className).toContain('h-13');
    });

    it('finds a stamp by the words written on it as well as by its name', () => {
      const root = open();

      search(root, 'きゅん');

      expect(choices(root)).toEqual(['sfx:heart']);
    });

    it('finds a stamp by how its name reads and by other words for it, in the reader’s language', () => {
      const root = open();

      search(root, 'アイデア');
      expect(choices(root)).toEqual(['sfx:idea', 'explore:idea']);
      search(root, '感謝');
      expect(choices(root)).toEqual(['seal:thanks', 'talk:thanks']);

      const pageLanguage = document.documentElement.lang;
      try {
        TestBed.inject(TranslocoService).setActiveLang('en');
        search(root, 'eureka');
        expect(choices(root)).toEqual(['sfx:idea', 'explore:idea']);
        search(root, 'thank you');
        expect(choices(root)).toEqual(['seal:thanks', 'talk:thanks']);

        TestBed.inject(TranslocoService).setActiveLang('ko');
        search(root, '아이디어');
        expect(choices(root)).toEqual(['sfx:idea', 'explore:idea']);
      } finally {
        document.documentElement.lang = pageLanguage;
      }
    });

    it('finds a stamp with no other words only by its name and what is written on it, never by the key asked for them', () => {
      TestBed.configureTestingModule({
        imports: [StampPickerComponent],
        providers: [
          ...TEST_PROVIDERS,
          {
            provide: TRANSLATE_FN,
            useFactory: (): TranslateFn => {
              const transloco = inject(TranslocoService);
              return (key, params) => (key.endsWith('.keywords') ? key : transloco.translate(key, params));
            },
          },
        ],
      });
      fixture = TestBed.createComponent(StampPickerComponent);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;

      search(root, 'アイデア');
      expect(choices(root)).toEqual([]);
      search(root, 'ひらめ');
      expect(choices(root)).toEqual(['sfx:idea', 'explore:idea']);
      search(root, 'きゅん');
      expect(choices(root)).toEqual(['sfx:heart']);
      for (const words of ['keywords', 'ui.stamp.items', 'items sfx']) {
        search(root, words);
        expect(choices(root), words).toEqual([]);
      }
    });

    it('shows the tab that was open again once the words are cleared', () => {
      const root = open();
      (root.querySelector('[data-testid="stamp-picker-tab-seal"]') as HTMLElement).click();
      fixture.detectChanges();

      search(root, 'ひらめ');
      expect(choices(root)).toEqual(['sfx:idea', 'explore:idea']);

      search(root, '');
      expect(openTabOf(root)).toEqual(['seal']);
      expect(choices(root)).toEqual(stampsOfFamily('seal').map((each) => each.id));
    });

    it('ends the search when a tab is pressed, and opens that tab', async () => {
      const root = open();
      search(root, 'ひらめ');

      (root.querySelector('[data-testid="stamp-picker-tab-feel"]') as HTMLElement).click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(openTabOf(root)).toEqual(['feel']);
      expect(choices(root)).toEqual(stampsOfFamily('feel').map((each) => each.id));
      expect(root.querySelector<HTMLInputElement>('[data-testid="stamp-picker-search"]')!.value).toBe('');
    });

    it('says which was picked from what the search finds, as a pick from its tab does', () => {
      const root = open();
      const picked: string[] = [];
      fixture.componentInstance.picked.subscribe((id) => picked.push(id));
      search(root, 'ひらめ');

      (root.querySelector('[data-testid="stamp-picker-choice-explore:idea"]') as HTMLElement).click();

      expect(picked).toEqual(['explore:idea']);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.recentStamps)!)).toEqual(['explore:idea']);
    });

    it('says that no stamp matches where none is named with the words', () => {
      const root = open();

      search(root, 'どらごん');

      expect(choices(root)).toEqual([]);
      expect(root.querySelector('[data-testid="stamp-picker-no-match"]')!.textContent!.trim()).toBe(
        TestBed.inject(TRANSLATE_FN)('ui.stamp.noMatch')
      );
    });

    it('leaves out of what the search finds a stamp it may not offer', () => {
      TestBed.configureTestingModule({ imports: [StampPickerComponent], providers: [...TEST_PROVIDERS] });
      fixture = TestBed.createComponent(StampPickerComponent);
      fixture.componentRef.setInput('allows', (id: string) => id !== 'seal:fear');
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;

      search(root, 'こわい');

      expect(choices(root)).toEqual(['sfx:creepy', 'feel:scared']);
    });

    it('names the box for a reader who cannot see its hint', () => {
      const box = open().querySelector<HTMLInputElement>('[data-testid="stamp-picker-search"]')!;

      expect(box.getAttribute('aria-label')).toBe(TestBed.inject(TRANSLATE_FN)('ui.stamp.searchPlaceholder'));
    });
  });

  it('offers to manage the sets only to whoever may', () => {
    const root = open();
    expect(root.querySelector('[data-testid="stamp-picker-manage"]')).toBeNull();

    fixture.componentRef.setInput('canManage', true);
    fixture.detectChanges();
    const asked = vi.fn();
    fixture.componentInstance.manage.subscribe(asked);
    (root.querySelector('[data-testid="stamp-picker-manage"]') as HTMLElement).click();
    expect(asked).toHaveBeenCalled();
  });
});
