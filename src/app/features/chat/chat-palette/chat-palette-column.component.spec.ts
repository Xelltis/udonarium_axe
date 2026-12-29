import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChatPaletteWriteService } from '@axe/application/chat/chat-palette-write.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PaletteRow } from '@axe/domain/chat/palette-rows';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CHAT_EDITOR_LOADER, type ChatEditorModule } from '@axe/features/chat/chat-editor/chat-editor-loader';
import { ChatPaletteColumnComponent } from '@axe/features/chat/chat-palette/chat-palette-column.component';
import { measureScrolled } from '@axe/testing/list-room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

describe('ChatPaletteColumnComponent', () => {
  let component: ChatPaletteColumnComponent;
  let fixture: ComponentFixture<ChatPaletteColumnComponent>;
  let picked: PaletteRow[];
  let taken: PaletteRow[];
  const createdChars: GameCharacter[] = [];

  beforeEach(() => {
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({ imports: [ChatPaletteColumnComponent], providers: [...TEST_PROVIDERS] });
  });

  afterEach(() => {
    for (const char of createdChars.splice(0)) ObjectStore.instance.remove(char);
  });

  function createChar(name: string): GameCharacter {
    const char = GameCharacter.create(name, 1, '');
    createdChars.push(char);
    return char;
  }

  /** Shows the palette of a piece, in place of the one shown before: a column stands for one piece. */
  function show(piece: GameCharacter): void {
    fixture?.destroy();
    fixture = TestBed.createComponent(ChatPaletteColumnComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('piece', piece);
    picked = [];
    taken = [];
    component.picked.subscribe(({ row }) => picked.push(row));
    component.pickedByKey.subscribe((row) => taken.push(row));
    fixture.detectChanges();
  }

  describe('how the palette is drawn', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const at = <T extends HTMLElement>(id: string) => root().querySelector<T>(`[data-testid="${id}"]`);

    beforeEach(() => {
      const char = createChar('術者');
      char.chatPalette!.setPalette('2d6+7 斬る\n「行くぞ」');
      show(char);
      const panel = at('palette-look-panel')!;
      panel.showPopover = () => undefined;
      panel.hidePopover = () => undefined;
    });

    it('is set from the button in its head, in a box that shows how it is set now, and holds for what a search finds', async () => {
      expect(at('palette-wraps')).toBeNull();
      at('palette-look')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(at('palette-look')!.getAttribute('aria-expanded')).toBe('true');
      expect(at('palette-layout-named')!.getAttribute('aria-pressed')).toBe('true');

      at('palette-layout-dense')!.click();
      at<HTMLInputElement>('palette-send-mark')!.click();
      fixture.detectChanges();
      expect(at('palette-layout-dense')!.getAttribute('aria-pressed')).toBe('true');
      expect(at('palette-line-name')!.textContent).toBe('2d6+7 斬る');
      expect(at('palette-line-send')).toBeNull();

      component.searchQuery.set('斬る');
      fixture.detectChanges();
      expect(at('palette-search-results')!.textContent).toContain('2d6+7 斬る');
      expect(at('palette-line-send')).toBeNull();
    });

    it('takes the keys as it opens, and gives them back to its button as Escape closes it', async () => {
      document.body.appendChild(root());
      at('palette-look')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement).toBe(at('palette-layout-named'));

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(at('palette-look')!.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(at('palette-look'));
    });

    it('sets the size of its words apart from those of the screen, starting from the one they are drawn at', async () => {
      at('palette-look')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      const list = () => root().querySelector<HTMLElement>('chat-palette-list')!.style.getPropertyValue('--axe-words');
      expect([at('palette-font-size-slider'), list()]).toEqual([null, '']);

      at<HTMLInputElement>('palette-follows-screen')!.click();
      fixture.detectChanges();
      expect([at('palette-font-size-now')!.textContent, list()]).toEqual(['13px', '1']);
      TestBed.inject(PaletteLookService).setFontSize(26);
      fixture.detectChanges();
      expect(at('palette-font-size-now')!.textContent).toBe('24px');
      expect(Number(list())).toBeCloseTo(24 / 13);

      at<HTMLInputElement>('palette-follows-screen')!.click();
      fixture.detectChanges();
      expect([at('palette-font-size-slider'), list()]).toEqual([null, '']);
    });

    it('sets how wide the names and the tabs are drawn, each apart', async () => {
      at('palette-look')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      const held = (key: string) =>
        ['auto', 'small', 'medium', 'large'].filter(
          (width) => at(`palette-${key}-${width}`)!.getAttribute('aria-pressed') === 'true'
        );
      expect([held('pieceWidth'), held('tabWidth')]).toEqual([['auto'], ['auto']]);

      at('palette-tabWidth-medium')!.click();
      fixture.detectChanges();
      expect([held('pieceWidth'), held('tabWidth')]).toEqual([['auto'], ['medium']]);
    });

    it('is not offered while the palette is written', () => {
      component.toggleEditMode();
      fixture.detectChanges();

      expect(at('palette-look')).toBeNull();
    });
  });

  describe('the rows its tabs stand in', () => {
    let char: GameCharacter;
    let open: ReturnType<typeof vi.spyOn>;
    const tab = (at: number) =>
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-testid="palette-tab"]')[at];

    /** Right-clicks a tab, and presses the one entry of its menu where it has one. */
    function press(at: number): boolean {
      open.mockClear();
      tab(at).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      const entries = open.mock.calls.at(0)?.[1] as { action: () => void }[] | undefined;
      entries?.[0].action();
      TestBed.inject(ObjectChangeService).notifyChanged(char.chatPalette!.identifier);
      fixture.detectChanges();
      return entries !== undefined;
    }

    beforeEach(() => {
      open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      char = createChar('術者');
      char.chatPalette!.setPalette('◆◆基本\n1d100\n◆◆戦闘\n2d6');
      show(char);
    });

    it('are parted and joined again from the menu of a tab, which is written in the palette', () => {
      expect(press(1)).toBe(true);
      expect(`${char.chatPalette!.value}`).toBe('◆◆基本\n1d100\n◆◆↓\n◆◆戦闘\n2d6');
      press(1);
      expect(`${char.chatPalette!.value}`).toBe('◆◆基本\n1d100\n◆◆戦闘\n2d6');
    });

    it('are written in the palettes of the whole crowd that read the same', () => {
      const other = createChar('術者B');
      other.chatPalette!.setPalette(`${char.chatPalette!.value}`);
      fixture.componentRef.setInput('crowd', {
        name: '術者',
        members: [char, other].map((piece) => ({ piece, mark: '' })),
      });
      press(1);

      expect(`${other.chatPalette!.value}`).toBe(`${char.chatPalette!.value}`);
      expect(`${other.chatPalette!.value}`).toContain('◆◆↓');
    });

    it('are offered nothing for the first tab, nor to a seat that may not rewrite the palette', () => {
      expect(press(0)).toBe(false);
      vi.spyOn(TestBed.inject(ChatPaletteWriteService), 'mayWrite').mockReturnValue(false);
      show(char);
      expect(press(1)).toBe(false);
    });

    it('are left alone where the palette was rewritten with the menu open', () => {
      tab(1).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      const [entry] = open.mock.calls[0][1] as { action: () => void }[];
      char.chatPalette!.setPalette('◆◆基本\n1d100');
      TestBed.inject(ObjectChangeService).notifyChanged(char.chatPalette!.identifier);
      entry.action();

      expect(`${char.chatPalette!.value}`).toBe('◆◆基本\n1d100');
    });
  });

  describe('rewriting the palette', () => {
    let char: GameCharacter;

    beforeEach(() => {
      char = createChar('術者');
      char.chatPalette!.setPalette('2d6 攻撃');
      char.chatPalette!.dicebot = 'DiceBot';
      show(char);
    });

    function editButton(): HTMLButtonElement | null {
      return (fixture.nativeElement as HTMLElement).querySelector('[data-action="edit-palette"]');
    }

    function beGuest(): void {
      PeerCursor.myCursor.role = PeerRole.Guest;
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
    }

    it('is offered to a player', () => {
      fixture.detectChanges();

      expect(editButton()).not.toBeNull();
    });

    it('is not offered to a guest, nor opened by asking', () => {
      beGuest();
      fixture.detectChanges();
      component.toggleEditMode();

      expect(editButton()).toBeNull();
      expect(component.isEdit()).toBe(false);
    });

    it('opens and writes back only as the rule every palette panel writes through allows', () => {
      const write = TestBed.inject(ChatPaletteWriteService);
      const writeLines = vi.spyOn(write, 'writeLines');
      fixture.detectChanges();
      component.toggleEditMode();
      component.editPalette.set('1d100 書き換え');
      component.toggleEditMode();

      expect(writeLines).toHaveBeenCalledWith(char.chatPalette, '1d100 書き換え');
      expect(char.chatPalette!.value).toBe('1d100 書き換え');

      vi.spyOn(write, 'mayWrite').mockReturnValue(false);
      component.toggleEditMode();

      expect(component.isEdit()).toBe(false);
    });

    it('closes an edit a player made a guest had open, writing none of it back', () => {
      fixture.detectChanges();
      component.toggleEditMode();
      component.editPalette.set('1d100 書き換え');

      beGuest();
      TestBed.tick();

      expect(component.isEdit()).toBe(false);
      expect(char.chatPalette!.value).toBe('2d6 攻撃');
    });

    it('writes none of an edit left open once its panel was withdrawn', () => {
      fixture.detectChanges();
      component.toggleEditMode();
      component.editPalette.set('1d100 書き換え');
      vi.spyOn(TestBed.inject(PanelService), 'isWithdrawn', 'get').mockReturnValue(true);

      fixture.destroy();

      expect(char.chatPalette!.value).toBe('2d6 攻撃');
    });
  });

  describe('a palette parted into tabs', () => {
    function speakerWithTabs(name = '術者'): GameCharacter {
      const speaker = createChar(name);
      speaker.chatPalette!.setPalette('1d100 目星\n◆◆戦闘\n◆攻撃\n2d6+3 攻撃\n◆◆探索\nCC<=50');
      show(speaker);
      return speaker;
    }

    const root = () => fixture.nativeElement as HTMLElement;
    const tabs = () => [...root().querySelectorAll<HTMLElement>('[data-testid="palette-tab"]')];
    const drawnLines = () =>
      [...root().querySelectorAll<HTMLElement>('[data-testid="palette-line-put"]')].map((line) => line.title);

    it('shows the tabs, the lines before the first under their own, and only the open tab’s lines', () => {
      speakerWithTabs();
      fixture.detectChanges();

      expect(tabs().map((tab) => tab.textContent?.trim())).toEqual(['メイン', '戦闘', '探索']);
      expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
      expect(drawnLines()).toEqual(['1d100 目星']);

      tabs()[1].click();
      fixture.detectChanges();

      expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
      expect(drawnLines().join('|')).toContain('2d6+3 攻撃');
      expect(drawnLines().join('|')).not.toContain('CC<=50');
      expect(component.paletteHeadings().map((row) => row.headingName)).toEqual(['攻撃']);
    });

    it('jumps to a heading of the tab open from the row of them over its lines', () => {
      measureScrolled(900);
      speakerWithTabs();
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="palette-heading-chip"]')).toBeNull();
      tabs()[1].click();
      fixture.detectChanges();

      const chips = [...root().querySelectorAll<HTMLElement>('[data-testid="palette-heading-chip"]')];
      expect(chips.map((chip) => chip.textContent?.trim())).toEqual(['攻撃']);
      chips[0].click();

      expect(component.markedLine()).toBe(component.paletteHeadings()[0].lineIndex);
    });

    it('lets another tab be opened after a jump to a heading in one', () => {
      speakerWithTabs();
      fixture.detectChanges();
      component.goToLine(2);
      TestBed.tick();
      fixture.detectChanges();
      expect(tabs()[1].getAttribute('aria-selected')).toBe('true');

      tabs()[2].click();
      TestBed.tick();
      fixture.detectChanges();

      expect(tabs()[2].getAttribute('aria-selected')).toBe('true');
      expect(drawnLines()).toEqual(['CC<=50']);

      tabs()[0].click();
      TestBed.tick();
      fixture.detectChanges();

      expect(drawnLines()).toEqual(['1d100 目星']);
    });

    it('opens the tab it was left on when the character comes back to the panel', () => {
      const speaker = speakerWithTabs();
      fixture.detectChanges();
      tabs()[2].click();

      show(createChar('別人'));
      fixture.detectChanges();
      show(speaker);
      fixture.detectChanges();

      expect(drawnLines()).toEqual(['CC<=50']);
    });

    it('finds lines in every tab when searched', () => {
      speakerWithTabs();
      component.searchQuery.set('50');

      expect(component.searchResults().map((result) => [result.heading, result.row.text])).toEqual([
        ['探索', 'CC<=50'],
      ]);
    });

    it('opens the tab a search result stands in when it is picked', () => {
      speakerWithTabs();
      fixture.detectChanges();
      component.searchQuery.set('50');

      component.pickSearchResult(component.searchResults()[0], new MouseEvent('click'));
      fixture.detectChanges();

      expect(tabs()[2].getAttribute('aria-selected')).toBe('true');
      expect(drawnLines()).toEqual(['CC<=50']);
      expect(component.markedLine()).toBe(5);
    });

    it('shows no tabs on a palette without any', () => {
      const speaker = createChar('術者');
      speaker.chatPalette!.setPalette('◆戦闘\n2d6');
      show(speaker);
      fixture.detectChanges();

      expect(tabs()).toHaveLength(0);
    });
  });

  describe('reaching the headings', () => {
    function speakerWith(palette: string): void {
      const speaker = createChar('術者');
      speaker.chatPalette!.setPalette(palette);
      show(speaker);
      fixture.detectChanges();
    }

    const root = () => fixture.nativeElement as HTMLElement;
    const chips = () =>
      [...root().querySelectorAll<HTMLElement>('[data-testid="palette-heading-chip"]')].map((chip) =>
        chip.textContent?.trim()
      );
    const menuButton = () => root().querySelector<HTMLElement>('[data-testid="palette-headings-menu"]');

    beforeEach(() => measureScrolled(900));

    it('shows none of them while the whole palette is in sight, the search in their place', () => {
      measureScrolled(300);
      speakerWith('◆戦闘\n■攻撃\n2d6+3 攻撃\n◆技能\n1d100<=50');

      expect(chips()).toEqual([]);
      expect(menuButton()).toBeNull();
      expect(root().querySelector('[data-testid="palette-search"]')).not.toBeNull();
    });

    it('brings the one pressed to the top of the list, with the lines under it', () => {
      speakerWith('◆戦闘\n2d6+3 攻撃\n◆技能\n■知覚\n1d100<=50');
      const heading = (line: number) =>
        root().querySelector<HTMLElement>(`[data-testid="palette-heading"][data-line="${line}"]`)!;
      const gone = [2, 3].map((line) => vi.spyOn(heading(line), 'scrollIntoView').mockImplementation(() => undefined));
      root().querySelectorAll<HTMLElement>('[data-testid="palette-heading-chip"]')[1].click();
      expect(gone[0]).toHaveBeenCalledWith({ block: 'start', inline: 'start' });

      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      menuButton()!.click();
      open.mock.calls[0][1][2].action!();
      expect(gone[1]).toHaveBeenCalledWith({ block: 'start', inline: 'start' });
    });

    it('shows them in a row over the lines, with those under another in a menu', () => {
      speakerWith('◆戦闘\n2d6+3 攻撃\n◆技能\n1d100<=50');
      expect(chips()).toEqual(['戦闘', '技能']);
      expect(menuButton()).toBeNull();

      speakerWith('◆戦闘\n■攻撃\n2d6+3 攻撃\n◆技能\n1d100<=50');
      expect(chips()).toEqual(['戦闘', '技能']);
      expect(menuButton()).not.toBeNull();
    });

    it('shows every one of them in the row in a window of its own, where no menu opens', () => {
      TestBed.inject(PanelService).windowed.set(true);
      speakerWith('◆戦闘\n■攻撃\n2d6+3 攻撃\n◆技能\n1d100<=50');

      expect(chips()).toEqual(['戦闘', '攻撃', '技能']);
      expect(menuButton()).toBeNull();
    });

    it('has the search in their place on a palette with none, and as it is asked for on one with them', () => {
      const search = () => root().querySelector('[data-testid="palette-search"]');
      speakerWith('2d6+3 攻撃');
      expect(search()).not.toBeNull();

      speakerWith('◆戦闘\n2d6+3 攻撃');
      expect(search()).toBeNull();
      root().querySelector<HTMLElement>('[data-testid="palette-search-open"]')!.click();
      fixture.detectChanges();

      expect(search()).not.toBeNull();
      expect(chips()).toEqual([]);
    });
  });

  describe('rewriting a palette parted into tabs', () => {
    const PALETTE = ['◆◆基本', '1d100 目星', '◆◆戦闘', '2d6 斬る', '2d6 突く', '◆◆補助', ':MP-3 癒やす'].join('\n');
    let char: GameCharacter;
    const root = () => fixture.nativeElement as HTMLElement;
    const at = <T extends HTMLElement>(id: string) => root().querySelector<T>(`[data-testid="${id}"]`);
    const tabs = () => [...root().querySelectorAll<HTMLElement>('[data-testid="palette-tab"]')];
    const area = () => root().querySelector<HTMLTextAreaElement>('textarea[name="edit-palette"]')!;
    const draw = async () => {
      TestBed.inject(ObjectChangeService).notifyChanged(char.chatPalette!.identifier);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const type = (text: string) => {
      area().value = text;
      area().dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    beforeEach(async () => {
      TestBed.inject(ChatPreferencesService).setRichInput(false);
      char = createChar('術者');
      char.chatPalette!.setPalette(PALETTE);
      show(char);
      tabs()[1].click();
      await draw();
      component.toggleEditMode();
      await draw();
    });

    it('opens the tab open alone, and writes back that and nothing written elsewhere meanwhile', async () => {
      expect(component.editPalette()).toBe('◆◆戦闘\n2d6 斬る\n2d6 突く');
      expect(at('palette-edit-tab')!.textContent!.trim()).toBe('「戦闘」だけ');

      type('◆◆戦闘\n2d6 斬る\n3d6 突く');
      char.chatPalette!.setPalette(PALETTE.replace('癒やす', '大きく癒やす'));
      area().setSelectionRange(14, 14);
      component.toggleEditMode();
      await draw();

      expect(char.chatPalette!.value).toBe(PALETTE.replace('2d6 突く', '3d6 突く').replace('癒やす', '大きく癒やす'));
      expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
      expect(component.markedLine()).toBe(4);
    });

    it('has the keys at once as it is opened, but for a finger, which would bring a keyboard up over it', async () => {
      const button = () => root().querySelector<HTMLElement>('[data-action="edit-palette"]')!;
      const press = async (pointerType: string) => {
        button().dispatchEvent(new PointerEvent('pointerdown', { pointerType, bubbles: true }));
        button().dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
        await draw();
      };
      await press('mouse');
      expect(component.isEdit()).toBe(false);

      await press('mouse');
      expect(document.activeElement).toBe(area());

      area().blur();
      await press('touch');
      await press('touch');
      expect(component.isEdit()).toBe(true);
      expect(document.activeElement).not.toBe(area());

      const whole = at('palette-edit-all')!;
      whole.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true }));
      whole.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
      await draw();
      expect(document.activeElement).toBe(area());
    });

    it('goes on with the whole of it, and back to the tab the caret is in', async () => {
      at('palette-edit-all')!.click();
      await draw();
      expect(component.editPalette()).toBe(PALETTE);

      area().setSelectionRange(PALETTE.length, PALETTE.length);
      at('palette-edit-tab')!.click();
      await draw();

      expect(component.editPalette()).toBe('◆◆補助\n:MP-3 癒やす');
    });

    it('finds words in what is being written, from one to the next and round, by Ctrl+F from anywhere in it', async () => {
      const key = (target: HTMLElement, init: KeyboardEventInit) => {
        const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
        target.dispatchEvent(event);
        fixture.detectChanges();
        return event;
      };
      const heard = vi.fn();
      root().parentElement!.addEventListener('keydown', heard);
      const box = at<HTMLInputElement>('palette-find')!;
      const asked = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true });
      area().dispatchEvent(asked);
      expect(asked.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(box);
      expect(heard).not.toHaveBeenCalled();
      const count = () => at('palette-find-count')!.textContent!.trim();

      box.value = '２D6';
      box.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect([count(), area().selectionStart]).toEqual(['1/2', 5]);
      key(box, { key: 'Enter' });
      expect([count(), area().selectionStart]).toEqual(['2/2', 12]);
      key(box, { key: 'Enter' });
      expect(count()).toBe('1/2');
      key(box, { key: 'Enter', shiftKey: true });
      expect(count()).toBe('2/2');
    });
  });

  describe('mending a line where it stands', () => {
    let char: GameCharacter;
    let open: ReturnType<typeof vi.spyOn>;
    const root = () => fixture.nativeElement as HTMLElement;
    const box = () => root().querySelector<HTMLInputElement>('[data-testid="palette-mend"]');
    const line = (at: number) => root().querySelector<HTMLElement>(`[data-line="${at}"]`)!;
    /** Asks for the menu of something, and answers its entries by name. */
    const menuOf = (target: HTMLElement) => {
      open.mockClear();
      target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      const entries = (open.mock.calls.at(0)?.[1] ?? []) as { name: string; action: () => void }[];
      return new Map(entries.map(({ name, action }) => [name, action]));
    };
    const key = (name: string) => {
      box()!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };

    beforeEach(() => {
      open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      char = createChar('術者');
      char.chatPalette!.setPalette('◆◆基本\n1d100 目星\n◆◆戦闘\n2d6 斬る');
      show(char);
    });

    it('writes it anew with Enter, and leaves it as it was with Escape', async () => {
      menuOf(line(1)).get('この行を直す')!();
      fixture.detectChanges();
      box()!.value = '1d100 聞き耳';
      key('Escape');
      expect([box(), char.chatPalette!.value]).toEqual([null, '◆◆基本\n1d100 目星\n◆◆戦闘\n2d6 斬る']);

      menuOf(line(1)).get('この行を直す')!();
      fixture.detectChanges();
      box()!.value = '1d100 聞き耳';
      key('Enter');

      expect(char.chatPalette!.value).toBe('◆◆基本\n1d100 聞き耳\n◆◆戦闘\n2d6 斬る');
      expect(component.markedLine()).toBe(1);
    });

    it('stays on the line taken up, with what is written for it, as others write over and round it', () => {
      menuOf(line(1)).get('この行を直す')!();
      fixture.detectChanges();
      const write = (palette: string) => {
        char.chatPalette!.setPalette(palette);
        TestBed.inject(ObjectChangeService).notifyChanged(char.chatPalette!.identifier);
        fixture.detectChanges();
        TestBed.tick();
      };
      box()!.value = '1d100 聞き耳';
      box()!.dispatchEvent(new Event('input'));

      write('◆◆基本\n1d100 図書館\n1d100 目星\n◆◆戦闘\n2d6 斬る');
      expect(box()!.value).toBe('1d100 聞き耳');
      expect(box()!.parentElement!.dataset['line']).toBe('2');
      expect(document.activeElement).toBe(box());
      key('Enter');
      expect(char.chatPalette!.value).toBe('◆◆基本\n1d100 図書館\n1d100 聞き耳\n◆◆戦闘\n2d6 斬る');

      menuOf(line(1)).get('この行を直す')!();
      fixture.detectChanges();
      write('◆◆基本\n1d100 書庫\n1d100 聞き耳\n◆◆戦闘\n2d6 斬る');
      expect(box()!.parentElement!.dataset['line']).toBe('1');
      write('◆◆基本\n◆◆戦闘\n2d6 斬る');
      expect(box()).toBeNull();
    });

    it('is offered for a line a search found, which is gone to in its tab', async () => {
      component.searchQuery.set('斬る');
      fixture.detectChanges();

      menuOf(root().querySelector<HTMLElement>('[data-result-line]')!).get('この行を直す')!();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.searchQuery()).toBe('');
      expect(box()?.value).toBe('2d6 斬る');
    });

    it('is not offered to a seat that may not rewrite the palette', () => {
      vi.spyOn(TestBed.inject(ChatPaletteWriteService), 'mayWrite').mockReturnValue(false);
      TestBed.inject(ObjectChangeService).notifyChanged(char.identifier);
      show(char);

      expect(menuOf(line(1)).has('この行を直す')).toBe(false);
    });
  });

  it('writes an edit to every one of a crowd played from the palette, but one written since', () => {
    const crowd = ['ゴブリンA', 'ゴブリンB', 'ゴブリンC'].map(createChar);
    for (const one of crowd) one.chatPalette!.setPalette('2d6 棍棒');
    show(crowd[0]);
    const members = crowd.map((piece, at) => ({ piece, mark: 'ABC'[at] }));
    fixture.componentRef.setInput('crowd', { name: 'ゴブリン', members });
    fixture.detectChanges();

    component.toggleEditMode();
    component.editPalette.set('2d6+1 棍棒');
    crowd[2].chatPalette!.setPalette('2d6 斧');
    component.toggleEditMode();

    expect(crowd.map((one) => one.chatPalette!.value)).toEqual(['2d6+1 棍棒', '2d6+1 棍棒', '2d6 斧']);
  });

  it('writes an edit of a tab to the rest of a crowd though the palette it was opened from was written since', () => {
    const crowd = ['ゴブリンA', 'ゴブリンB'].map(createChar);
    for (const one of crowd) one.chatPalette!.setPalette('◆◆戦闘\n2d6 棍棒\n◆◆補助\n癒やす');
    show(crowd[0]);
    const members = crowd.map((piece, at) => ({ piece, mark: 'AB'[at] }));
    fixture.componentRef.setInput('crowd', { name: 'ゴブリン', members });
    fixture.detectChanges();

    component.toggleEditMode();
    component.editPalette.set('◆◆戦闘\n2d6+1 棍棒');
    crowd[0].chatPalette!.setPalette('◆◆戦闘\n2d6 棍棒\n◆◆補助\n大きく癒やす');
    component.toggleEditMode();

    expect(crowd.map((one) => one.chatPalette!.value)).toEqual([
      '◆◆戦闘\n2d6+1 棍棒\n◆◆補助\n大きく癒やす',
      '◆◆戦闘\n2d6+1 棍棒\n◆◆補助\n癒やす',
    ]);
  });

  describe('folding the headings', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const headings = () => [...root().querySelectorAll<HTMLElement>('[data-testid="palette-heading"]')];
    const drawnLines = () =>
      [...root().querySelectorAll<HTMLElement>('[data-line]')].map((line) => line.getAttribute('data-line'));

    function speaker(name = '術者'): GameCharacter {
      const piece = createChar(name);
      piece.chatPalette!.setPalette('1d100 目星\n◆戦闘\n2d6+3 攻撃\nk20 ダメージ\n◆技能\n1d100<=50');
      show(piece);
      fixture.detectChanges();
      return piece;
    }

    afterEach(() => localStorage.removeItem(STORAGE_KEYS.paletteFolds));

    it('folds the lines under a heading shut when it is pressed, down to the next heading, and opens them again', () => {
      speaker();

      headings()[0].click();
      fixture.detectChanges();

      expect(drawnLines()).toEqual(['0', '1', '4', '5']);
      expect(headings()[0].getAttribute('aria-expanded')).toBe('false');

      headings()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();

      expect(drawnLines()).toEqual(['0', '1', '2', '3', '4', '5']);
      expect(headings()[0].getAttribute('aria-expanded')).toBe('true');
    });

    it('keeps a fold for the piece of that name, in this browser, and for no other piece', () => {
      speaker('術者');
      headings()[1].click();
      fixture.detectChanges();

      speaker('戦士');
      expect(drawnLines()).toEqual(['0', '1', '2', '3', '4', '5']);

      speaker('術者');
      expect(drawnLines()).toEqual(['0', '1', '2', '3', '4']);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.paletteFolds) ?? '[]')).toEqual([['術者', '技能#0']]);
    });

    it('finds a folded line when searched, and opens its heading when the line is picked', () => {
      speaker();
      headings()[0].click();
      fixture.detectChanges();
      component.searchQuery.set('ダメージ');

      component.pickSearchResult(component.searchResults()[0], new MouseEvent('click'));
      fixture.detectChanges();

      expect(drawnLines()).toContain('3');
      expect(component.markedLine()).toBe(3);
    });

    it('folds every heading from the menu of one, and opens them all', () => {
      speaker();
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);

      headings()[0].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      const [foldAll, unfoldAll] = open.mock.calls[0][1];
      foldAll.action!();
      fixture.detectChanges();

      expect(drawnLines()).toEqual(['0', '1', '4']);

      unfoldAll.action!();
      fixture.detectChanges();

      expect(drawnLines()).toEqual(['0', '1', '2', '3', '4', '5']);
    });
  });

  describe('sub-headings', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const heading = (line: number) =>
      root().querySelector<HTMLElement>(`[data-testid="palette-heading"][data-line="${line}"]`)!;
    const drawnLines = () =>
      [...root().querySelectorAll<HTMLElement>('[data-line]')].map((line) => Number(line.getAttribute('data-line')));

    function speaker(text = '■前置き\n◆戦闘\n2d6 振る\n■攻撃\nk20 ダメージ\n■防御\n2d6 回避\n◆技能\n1d100<=50'): void {
      const piece = createChar('術者');
      piece.chatPalette!.setPalette(text);
      show(piece);
      fixture.detectChanges();
    }

    afterEach(() => localStorage.removeItem(STORAGE_KEYS.paletteFolds));

    it('draws a sub-heading as a heading set in under the one above it, with its own mark', () => {
      speaker();

      expect(heading(3).hasAttribute('data-subheading')).toBe(true);
      expect(heading(3).classList).toContain('pl-5!');
      expect(heading(3).textContent).toContain('■');
      expect(heading(1).hasAttribute('data-subheading')).toBe(false);
      expect(heading(1).textContent).toContain('◆');
    });

    it('draws a square line as a line to say where no heading stands above it', () => {
      speaker();

      expect(root().querySelector('[data-testid="palette-heading"][data-line="0"]')).toBeNull();
      expect(root().querySelector('[data-line="0"] button')?.textContent).toBe('■前置き');

      speaker('■攻撃\nk20 ダメージ');

      expect(root().querySelector('[data-testid="palette-heading"]')).toBeNull();
      expect(root().querySelector('[data-line="0"] button')?.textContent).toBe('■攻撃');
    });

    it('folds a sub-heading’s lines alone, and the sub-headings with a heading', () => {
      speaker();

      heading(3).click();
      fixture.detectChanges();
      expect(drawnLines()).toEqual([0, 1, 2, 3, 5, 6, 7, 8]);

      heading(1).click();
      fixture.detectChanges();
      expect(drawnLines()).toEqual([0, 1, 7, 8]);

      heading(1).click();
      fixture.detectChanges();
      expect(drawnLines()).toEqual([0, 1, 2, 3, 5, 6, 7, 8]);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.paletteFolds) ?? '[]')).toEqual([['術者', '戦闘#0\n攻撃#0']]);
    });

    it('opens the heading and the sub-heading folded over a line found by a search', () => {
      speaker();
      heading(3).click();
      heading(1).click();
      fixture.detectChanges();
      component.searchQuery.set('ダメージ');

      component.pickSearchResult(component.searchResults()[0], new MouseEvent('click'));
      fixture.detectChanges();

      expect(drawnLines()).toContain(4);
      expect(component.searchResults()[0].heading).toBe('戦闘 / 攻撃');
    });

    it('lists the sub-headings in the headings menu, set in after their mark', () => {
      measureScrolled(900);
      speaker();
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);

      root().querySelector<HTMLButtonElement>('[data-testid="palette-headings-menu"]')!.click();

      expect(open.mock.calls[0][1].map((item) => [item.line, item.name])).toEqual([
        [1, '戦闘'],
        [3, '　■攻撃'],
        [5, '　■防御'],
        [7, '技能'],
      ]);
    });

    it('opens the heading over a sub-heading picked from the headings menu', () => {
      speaker();
      heading(1).click();
      fixture.detectChanges();

      component.goToLine(5);
      fixture.detectChanges();

      expect(drawnLines()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
      expect(component.markedLine()).toBe(5);
    });
  });

  it('turns to the character data from its button, and back to the palette from the one offered there', () => {
    const speaker = createChar('術者');
    speaker.chatPalette!.setPalette('2d6+3 攻撃');
    show(speaker);
    fixture.detectChanges();
    const button = (testId: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    expect(button('palette-back-to-lines')).toBeNull();

    button('palette-character-data')!.click();
    fixture.detectChanges();

    expect(component.viewMode()).toBe('character');
    expect(button('palette-character-data')).toBeNull();

    button('palette-back-to-lines')!.click();
    fixture.detectChanges();

    expect(component.viewMode()).toBe('palette');
  });

  describe('searching the palette', () => {
    function speaker(text: string): void {
      const char = createChar('術者');
      char.chatPalette!.setPalette(text);
      show(char);
      fixture.detectChanges();
    }

    function root(): HTMLElement {
      return fixture.nativeElement as HTMLElement;
    }

    function searchBox(): HTMLInputElement | null {
      return root().querySelector<HTMLInputElement>('[data-testid="palette-search"]');
    }

    function searchFor(query: string): HTMLInputElement {
      root().querySelector<HTMLElement>('[data-testid="palette-search-open"]')?.click();
      fixture.detectChanges();
      const input = searchBox()!;
      input.value = query;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      return input;
    }

    function resultsArea(): HTMLElement | null {
      return root().querySelector<HTMLElement>('[data-testid="palette-search-results"]');
    }

    function results(): HTMLElement[] {
      return [...(resultsArea()?.querySelectorAll<HTMLElement>('[data-result-line]') ?? [])];
    }

    function press(input: HTMLInputElement, key: string): KeyboardEvent {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      fixture.detectChanges();
      return event;
    }

    it('shows no results until something is searched for', () => {
      speaker('2d6+3 攻撃');

      expect(searchBox()).not.toBeNull();
      expect(resultsArea()).toBeNull();
    });

    it('lists the lines holding what is searched for in place of the palette, those beginning with it first', () => {
      speaker('◆戦闘\n1d100<=50 回避\n2d6+3 攻撃\n回避ロール 1d100\n◆技能\nCCB<=60 目星');

      searchFor('回避');

      expect(results().map((row) => row.dataset['resultLine'])).toEqual(['3', '1']);
      expect(root().querySelector<HTMLElement>('chat-palette-list')!.hidden).toBe(true);

      component.clearSearch();
      fixture.detectChanges();
      expect(root().querySelector<HTMLElement>('chat-palette-list')!.hidden).toBe(false);
    });

    it('tells of a result clicked and picks out its line in the palette, as a palette row does', () => {
      speaker('◆戦闘\n2d6+3 攻撃\n1d100<=50 回避');
      searchFor('回避');

      results()[0].click();
      fixture.detectChanges();

      expect(picked.at(-1)?.text).toBe('1d100<=50 回避');
      expect(component.markedLine()).toBe(2);
    });

    it('moves through the results with the arrows and tells of one taken with Enter apart from one pressed', () => {
      speaker('攻撃 2d6\n2d6 攻撃');
      const input = searchFor('攻撃');

      press(input, 'ArrowDown');
      expect(results()[1].getAttribute('aria-selected')).toBe('true');
      const enter = press(input, 'Enter');

      expect(enter.defaultPrevented).toBe(true);
      expect(taken.map((row) => row.text)).toEqual(['2d6 攻撃']);
      expect(component.markedLine()).toBe(1);
      expect(picked).toEqual([]);
    });

    it('clears the search with Escape', () => {
      speaker('2d6+3 攻撃');
      const input = searchFor('攻撃');

      press(input, 'Escape');

      expect(component.searchQuery()).toBe('');
      expect(resultsArea()).toBeNull();
    });

    it('says so when no line holds what is searched for', () => {
      speaker('2d6+3 攻撃');

      searchFor('回避');

      expect(results()).toEqual([]);
      expect(resultsArea()?.querySelector('[data-testid="palette-search-empty"]')).not.toBeNull();
    });

    it('is not offered while the palette is being edited', () => {
      speaker('2d6+3 攻撃');

      component.toggleEditMode();
      fixture.detectChanges();

      expect(searchBox()).toBeNull();
    });
  });
});

describe('ChatPaletteColumnComponent handing its text area over to the editor', () => {
  let arrive: (module: ChatEditorModule) => void;
  let mounted: ReturnType<typeof vi.fn>;
  let char: GameCharacter;

  beforeEach(() => {
    PeerCursor.createMyCursor();
    mounted = vi.fn(() => ({
      parent: null,
      refresh: vi.fn(),
      refreshSoon: vi.fn(),
      followRoot: vi.fn(),
      destroy: vi.fn(),
      reconfigure: vi.fn(),
      reveal: vi.fn(),
      rangeOf: vi.fn(() => null),
      selection: vi.fn(() => ({ from: 0, to: 0 })),
    }));
    const loader = () =>
      new Promise<ChatEditorModule | null>((resolve) => {
        arrive = resolve;
      });
    TestBed.configureTestingModule({
      imports: [ChatPaletteColumnComponent],
      providers: [...TEST_PROVIDERS, { provide: CHAT_EDITOR_LOADER, useValue: loader }],
    });
    char = GameCharacter.create('術者', 1, '');
    char.chatPalette!.setPalette('2d6 攻撃\n1d100 調べる');
  });

  afterEach(() => {
    ObjectStore.instance.remove(char);
  });

  it('puts the editor in where the caret stood, with the keys, as it arrives while the palette is written', async () => {
    const fixture = TestBed.createComponent(ChatPaletteColumnComponent);
    fixture.componentRef.setInput('piece', char);
    fixture.detectChanges();
    fixture.componentInstance.toggleEditMode();
    fixture.detectChanges();
    await fixture.whenStable();
    const area = (fixture.nativeElement as HTMLElement).querySelector<HTMLTextAreaElement>(
      'textarea[name="edit-palette"]'
    )!;
    area.focus();
    area.setSelectionRange(4, 6);

    arrive({ mountChatEditor: mounted } as unknown as ChatEditorModule);
    await fixture.whenStable();
    fixture.detectChanges();
    TestBed.tick();

    expect(mounted).toHaveBeenCalledWith(
      expect.anything(),
      { text: '2d6 攻撃\n1d100 調べる', selection: { from: 4, to: 6 }, focused: true },
      expect.anything()
    );
  });

  it('puts the editor in where the caret stands as it is put in, moved after the editor arrived', async () => {
    const fixture = TestBed.createComponent(ChatPaletteColumnComponent);
    fixture.componentRef.setInput('piece', char);
    fixture.detectChanges();
    fixture.componentInstance.toggleEditMode();
    fixture.detectChanges();
    await fixture.whenStable();
    const area = (fixture.nativeElement as HTMLElement).querySelector<HTMLTextAreaElement>(
      'textarea[name="edit-palette"]'
    )!;
    area.focus();
    area.setSelectionRange(4, 6);

    arrive({ mountChatEditor: mounted } as unknown as ChatEditorModule);
    await Promise.resolve();
    await Promise.resolve();
    area.setSelectionRange(1, 1);
    fixture.detectChanges();
    TestBed.tick();

    expect(mounted).toHaveBeenCalledWith(
      expect.anything(),
      { text: '2d6 攻撃\n1d100 調べる', selection: { from: 1, to: 1 }, focused: true },
      expect.anything()
    );
  });

  it('colours the editor again as a picture arrives, for the stamps in it to be drawn', async () => {
    const fixture = TestBed.createComponent(ChatPaletteColumnComponent);
    fixture.componentRef.setInput('piece', char);
    fixture.detectChanges();
    fixture.componentInstance.toggleEditMode();
    fixture.detectChanges();
    await fixture.whenStable();
    arrive({ mountChatEditor: mounted } as unknown as ChatEditorModule);
    await fixture.whenStable();
    fixture.detectChanges();
    TestBed.tick();
    const field = mounted.mock.results[0].value as { refreshSoon: ReturnType<typeof vi.fn> };
    field.refreshSoon.mockClear();

    TestBed.inject(ObjectChangeService).fileVersion.update((version) => version + 1);
    TestBed.tick();

    expect(field.refreshSoon).toHaveBeenCalled();
  });

  it('names the editor and its bars again as the language changes', async () => {
    const fixture = TestBed.createComponent(ChatPaletteColumnComponent);
    fixture.componentRef.setInput('piece', char);
    fixture.detectChanges();
    fixture.componentInstance.toggleEditMode();
    fixture.detectChanges();
    await fixture.whenStable();
    arrive({ mountChatEditor: mounted } as unknown as ChatEditorModule);
    await fixture.whenStable();
    fixture.detectChanges();
    TestBed.tick();
    const field = mounted.mock.results[0].value as { reconfigure: ReturnType<typeof vi.fn> };
    field.reconfigure.mockClear();

    TestBed.inject(TranslocoService).setActiveLang('en');
    TestBed.tick();

    expect(field.reconfigure).toHaveBeenCalled();
  });

  it('follows the text area for no editor where the editor could not be fetched', async () => {
    const fixture = TestBed.createComponent(ChatPaletteColumnComponent);
    fixture.componentRef.setInput('piece', char);
    fixture.detectChanges();
    fixture.componentInstance.toggleEditMode();
    fixture.detectChanges();
    await fixture.whenStable();
    const area = (fixture.nativeElement as HTMLElement).querySelector<HTMLTextAreaElement>(
      'textarea[name="edit-palette"]'
    )!;
    const listen = vi.spyOn(area, 'addEventListener');

    arrive(null as unknown as ChatEditorModule);
    await fixture.whenStable();

    expect(listen).not.toHaveBeenCalledWith('focus', expect.anything());
  });

  it('waits for a word being made in the text area to be made before the editor takes its place', async () => {
    const fixture = TestBed.createComponent(ChatPaletteColumnComponent);
    fixture.componentRef.setInput('piece', char);
    fixture.detectChanges();
    fixture.componentInstance.toggleEditMode();
    fixture.detectChanges();
    await fixture.whenStable();
    const area = (fixture.nativeElement as HTMLElement).querySelector<HTMLTextAreaElement>(
      'textarea[name="edit-palette"]'
    )!;
    area.dispatchEvent(new CompositionEvent('compositionstart'));

    arrive({ mountChatEditor: mounted } as unknown as ChatEditorModule);
    await fixture.whenStable();
    TestBed.tick();
    expect(mounted).not.toHaveBeenCalled();

    area.dispatchEvent(new CompositionEvent('compositionend'));
    await new Promise((done) => setTimeout(done));
    fixture.detectChanges();
    TestBed.tick();

    expect(mounted).toHaveBeenCalledOnce();
  });

  it('takes up no caret kept for an editor that was not to be put in, when one is put in later', async () => {
    const preferences = TestBed.inject(ChatPreferencesService);
    preferences.setRichInput(false);
    try {
      const fixture = TestBed.createComponent(ChatPaletteColumnComponent);
      fixture.componentRef.setInput('piece', char);
      fixture.detectChanges();
      fixture.componentInstance.toggleEditMode();
      fixture.detectChanges();
      await fixture.whenStable();
      preferences.setRichInput(true);
      TestBed.tick();
      const area = (fixture.nativeElement as HTMLElement).querySelector<HTMLTextAreaElement>(
        'textarea[name="edit-palette"]'
      )!;
      area.focus();
      area.setSelectionRange(4, 6);
      preferences.setRichInput(false);
      TestBed.tick();

      arrive({ mountChatEditor: mounted } as unknown as ChatEditorModule);
      await fixture.whenStable();
      fixture.detectChanges();
      expect(mounted).not.toHaveBeenCalled();

      preferences.setRichInput(true);
      TestBed.tick();
      fixture.detectChanges();
      TestBed.tick();

      expect(mounted).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ selection: { from: 0, to: 0 }, focused: false }),
        expect.anything()
      );
    } finally {
      preferences.setRichInput(true);
    }
  });
});
