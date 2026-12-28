import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { HotbarFillService } from '@axe/application/hotbar/hotbar-fill.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import {
  ChatPaletteListComponent,
  type PaletteLinePress,
} from '@axe/features/chat/chat-palette/chat-palette-list.component';
import { PaletteListView } from '@axe/features/chat/chat-palette/palette-list-view';
import { measureScrolled } from '@axe/testing/list-room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatPaletteListComponent', () => {
  let fixture: ComponentFixture<ChatPaletteListComponent>;
  let view: PaletteListView;
  const speaker = signal<GameCharacter | null>(null);
  const pieces: GameCharacter[] = [];
  let picked: PaletteLinePress[];
  let said: PaletteLinePress[];

  const root = () => fixture.nativeElement as HTMLElement;
  const drawnLines = () =>
    [...root().querySelectorAll<HTMLElement>('[data-line]')].map((line) => Number(line.getAttribute('data-line')));
  const line = (index: number) => root().querySelector<HTMLElement>(`[data-line="${index}"]`)!;
  const put = (index: number) => line(index).querySelector<HTMLElement>('[data-testid="palette-line-put"]')!;
  const mark = (index: number) => line(index).querySelector<HTMLElement>('[data-testid="palette-line-send"]')!;
  /** A line as it is read off the list: its name, and its command after it. */
  const read = (index: number) =>
    [...put(index).querySelectorAll('span')].map((part) => part.textContent?.trim()).join(' | ');
  const tabs = () => [...root().querySelectorAll<HTMLElement>('[data-testid="palette-tab"]')];

  function speakWith(palette: string, name = '術者'): GameCharacter {
    const piece = GameCharacter.create(name, 1, '');
    piece.chatPalette!.setPalette(palette);
    pieces.push(piece);
    speaker.set(piece);
    fixture.detectChanges();
    return piece;
  }

  beforeEach(() => {
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({
      imports: [ChatPaletteListComponent],
      providers: [...TEST_PROVIDERS],
    });
    speaker.set(null);
    view = TestBed.runInInjectionContext(() => new PaletteListView(() => speaker()));
    fixture = TestBed.createComponent(ChatPaletteListComponent);
    fixture.componentRef.setInput('view', view);
    picked = [];
    fixture.componentInstance.picked.subscribe((press) => picked.push(press));
    said = [];
    fixture.componentInstance.said.subscribe((press) => said.push(press));
  });

  afterEach(() => {
    fixture.destroy();
    for (const piece of pieces.splice(0)) piece.destroy();
    localStorage.removeItem(STORAGE_KEYS.paletteFolds);
  });

  it('lists nothing without a piece', () => {
    fixture.detectChanges();

    expect(drawnLines()).toEqual([]);
  });

  it('keeps the width of its columns in a strip as the bar it is scrolled by comes and goes', () => {
    let tell: (entries: unknown[]) => void = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(told: (entries: unknown[]) => void) {
          tell = told;
        }
        observe(): void {}
        disconnect(): void {}
      }
    );
    fixture.componentRef.setInput('flows', true);
    speakWith(Array.from({ length: 29 }, (_, at) => `2d6+${at} 判定${at}`).join('\n'));
    const list = root().querySelector<HTMLElement>('[data-testid="chat-palette-list"]')!;
    Object.defineProperty(list, 'offsetWidth', { value: 954 });
    Object.defineProperty(list, 'offsetHeight', { value: 246 });
    const widthAt = (height: number) => {
      tell([{ contentRect: { width: 954, height } }]);
      fixture.detectChanges();
      return list.style.columnWidth;
    };

    const without = widthAt(246);
    expect(widthAt(236)).toBe(without);
    expect(parseFloat(without) * 4).toBeLessThanOrEqual(954);
    vi.unstubAllGlobals();
  });

  it('draws every line of the palette, one to say by its name before its command', () => {
    speakWith('◆戦闘\n2d6+3 攻撃\n//修正=2\n\n1d100<=50 回避');

    expect(drawnLines()).toEqual([0, 1, 2, 3, 4]);
    expect(read(1)).toBe('攻撃 | 2d6+3');
    expect(put(1).title).toBe('2d6+3 攻撃');
    expect(line(2).textContent).toBe('//修正=2');
  });

  describe('drawn as the reader has it', () => {
    const look = () => TestBed.inject(PaletteLookService);
    const written = '2d6+{探索合計}=>　\\n【探索判定】　道具を使う';

    beforeEach(() => speakWith(`//探索合計=9\n◆探索\n\n${written}`));

    it('lists lines as they are written where they are to stand close together, and says them the same', () => {
      expect(read(3)).toBe('【探索判定】　道具を使う | 2d6+9=>');
      put(3).click();
      look().setLayout('dense');
      fixture.detectChanges();

      expect([...put(3).querySelectorAll('span')].map((part) => part.textContent)).toEqual([written]);
      expect(put(3).title).toBe(written);
      put(3).click();
      mark(3).click();
      expect(picked.map(({ row }) => row.text)).toEqual([written, written]);
      expect(said.map(({ row }) => row.text)).toEqual([written]);
    });

    it('keeps a long line to one row or lets it go on to the next, as asked for in each way', () => {
      const cut = () => put(3).matches('.text-ellipsis, :has(.text-ellipsis)');
      const shown: boolean[] = [];
      for (const layout of ['named', 'dense'] as const) {
        look().setLayout(layout);
        for (const wraps of [true, false]) {
          look().setWraps(wraps);
          fixture.detectChanges();
          shown.push(cut());
        }
      }
      expect(shown).toEqual([false, true, false, true]);
    });

    it('leaves out the mark that sends a line at one press', () => {
      expect(mark(3)).not.toBeNull();
      look().setSendMark(false);
      fixture.detectChanges();

      expect(mark(3)).toBeNull();
      expect(put(3)).not.toBeNull();
    });
  });

  it('hands on a line to say as it is pressed, and nothing for a heading or a variable', () => {
    speakWith('◆戦闘\n2d6+3 攻撃\n//修正=2');

    line(0).click();
    line(2).click();
    put(1).click();

    expect(picked.map(({ row }) => row.text)).toEqual(['2d6+3 攻撃']);
    expect(said).toEqual([]);
  });

  it('picks out the line it is told to', () => {
    speakWith('2d6+3 攻撃\n1d100<=50 回避');
    fixture.componentRef.setInput('selectedLine', 1);
    fixture.detectChanges();

    expect(line(1).classList).toContain('bg-ui-accent-bg!');
    expect(line(0).classList).not.toContain('bg-ui-accent-bg!');
  });

  it('picks out the heading it is told to, for the one jumped to to be seen where the list goes no further', () => {
    speakWith('◆戦闘\n2d6+3 攻撃\n◆技能\n1d100<=50');
    fixture.componentRef.setInput('selectedLine', 2);
    fixture.detectChanges();

    expect(line(2).classList).toContain('bg-ui-accent-bg!');
    expect(line(0).classList).not.toContain('bg-ui-accent-bg!');
  });

  describe('telling whether there is more of it than is in sight', () => {
    const LINES = '◆戦闘\n2d6+3 攻撃\n◆技能\n1d100<=50';
    const runsOn = () => fixture.componentInstance.runsOn();

    it('has more once its lines are past the room it has, by more than a hair', () => {
      measureScrolled(303);
      speakWith(LINES);
      expect(runsOn()).toBe(false);

      measureScrolled(340);
      line(0).click();
      fixture.detectChanges();
      expect(runsOn()).toBe(true);

      measureScrolled(300);
      line(0).click();
      fixture.detectChanges();
      expect(runsOn()).toBe(false);
    });

    it('stays as it was while the list is out of sight', () => {
      measureScrolled(340);
      speakWith(LINES);
      vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(0);
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(0);
      line(0).click();
      fixture.detectChanges();

      expect(runsOn()).toBe(true);
    });

    it('goes by how far it runs across in a strip, once the strip has been measured', () => {
      let tell: () => void = () => undefined;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(told: (entries: unknown[]) => void) {
            tell = () => told([{ contentRect: { width: 300, height: 200 } }]);
          }
          observe(): void {}
          disconnect(): void {}
        }
      );
      measureScrolled(300);
      vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(900);
      const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300);
      fixture.componentRef.setInput('flows', true);
      speakWith(LINES);
      expect(runsOn()).toBe(false);

      tell();
      fixture.detectChanges();
      expect(runsOn()).toBe(true);
      width.mockRestore();
      vi.unstubAllGlobals();
    });
  });

  it('folds the lines under a heading pressed, and keeps the fold for the piece of that name', () => {
    speakWith('1d100 目星\n◆戦闘\n2d6+3 攻撃\n◆技能\n1d100<=50');

    line(1).click();
    fixture.detectChanges();

    expect(drawnLines()).toEqual([0, 1, 3, 4]);
    expect(picked).toEqual([]);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.paletteFolds) ?? '[]')).toEqual([['術者', '戦闘#0']]);
  });

  it('folds every heading from the menu of one, and opens them all', () => {
    speakWith('◆戦闘\n2d6+3 攻撃\n◆技能\n1d100<=50');
    const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);

    line(0).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const [foldAll, unfoldAll] = open.mock.calls[0][1];
    foldAll.action!();
    fixture.detectChanges();

    expect(drawnLines()).toEqual([0, 2]);

    unfoldAll.action!();
    fixture.detectChanges();

    expect(drawnLines()).toEqual([0, 1, 2, 3]);
  });

  it('shows the tabs of a palette parted into them, and the lines of the one open', () => {
    speakWith('1d100 目星\n◆◆戦闘\n2d6+3 攻撃\n◆◆探索\nCC<=50');

    expect(tabs().map((tab) => tab.textContent?.trim())).toEqual(['メイン', '戦闘', '探索']);
    expect(drawnLines()).toEqual([0]);

    tabs()[2].click();
    fixture.detectChanges();

    expect(drawnLines()).toEqual([4]);
  });

  it('shows its tabs a row at a time as they are parted into rows, each row wrapped or scrolled across', () => {
    speakWith('◆◆基本\\n1d100\\n◆◆探索\\n◆◆↓　2段目\\n◆◆戦闘\\n2d6'.replaceAll('\\n', '\n'));
    const rows = () => [...root().querySelectorAll<HTMLElement>('[data-testid="palette-tab-row"]')];
    expect(rows().map((row) => [...row.children].map((tab) => tab.textContent!.trim()))).toEqual([
      ['基本', '探索'],
      ['戦闘'],
    ]);
    expect(rows().every((row) => row.classList.contains('flex-wrap'))).toBe(true);
    TestBed.inject(PaletteLookService).setWrapsTabs(false);
    fixture.detectChanges();
    expect(rows().some((row) => row.classList.contains('flex-wrap'))).toBe(false);

    tabs()[2].click();
    fixture.detectChanges();
    expect(tabs().map((tab) => tab.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true']);
    expect(drawnLines()).toEqual([5]);
  });

  it('draws tabs with less room round their names once a row of them would run over, and not back and forth', async () => {
    const wide = (px: number) => {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(px);
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return this.role === 'tab' ? (this.classList.contains('px-2.5') ? 60 : 54) : px;
      });
    };
    const tight = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      return tabs().map((tab) => tab.classList.contains('min-h-5'));
    };
    // Three tabs of 60px and the gaps between them: 184px.
    wide(184);
    speakWith('◆◆甲\n1\n◆◆乙\n2\n◆◆丙\n3');
    expect(await tight()).toEqual([false, false, false]);

    wide(183);
    speakWith('◆◆甲\n1\n◆◆乙\n2\n◆◆丙\n4');
    expect(await tight()).toEqual([true, true, true]);
    expect(await tight()).toEqual([true, true, true]);

    TestBed.inject(PaletteLookService).setWrapsTabs(false);
    expect(await tight()).toEqual([false, false, false]);
  });

  it('lists nothing for a line that parts tabs into rows in a palette with none', () => {
    speakWith('2d6\n◆◆↓\n1d100');

    expect(tabs()).toEqual([]);
    expect(drawnLines()).toEqual([0, 2]);
  });

  it('offers a line to say for the hotbar from its menu, under the piece it is said as', () => {
    const piece = speakWith('2d6+3 攻撃');
    const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
    const fill = vi.spyOn(TestBed.inject(HotbarFillService), 'fill').mockImplementation(() => null);

    line(0).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    open.mock.calls[0][1][0].action!();

    expect(fill).toHaveBeenCalledWith(
      expect.objectContaining({ value: '2d6+3 攻撃', characterIdentifier: piece.identifier, characterName: '術者' })
    );
  });

  it('leaves the browser its own menu on a line for a reader who may not change the table', () => {
    vi.spyOn(TestBed.inject(RolePermissionService), 'canEditTabletop').mockReturnValue(false);
    speakWith('2d6+3 攻撃');
    const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });

    line(0).dispatchEvent(menu);

    expect(open).not.toHaveBeenCalled();
    expect(menu.defaultPrevented).toBe(false);
  });

  it('says a line at one press on the mark at its end, and puts it in no box', () => {
    speakWith('2d6+3 攻撃\n1d100<=50 回避');

    mark(1).click();

    expect(said.map(({ row }) => row.text)).toEqual(['1d100<=50 回避']);
    expect(picked).toEqual([]);
  });

  it('tells a line pressed by a finger from one pressed by a mouse or a key', () => {
    speakWith('2d6+3 攻撃');
    const press = (pointerType: string, detail: number) => {
      put(0).dispatchEvent(new PointerEvent('pointerdown', { pointerType, bubbles: true }));
      put(0).dispatchEvent(new MouseEvent('click', { detail, bubbles: true }));
    };

    press('touch', 1);
    press('mouse', 1);
    press('touch', 0);

    expect(picked.map(({ byTouch }) => byTouch)).toEqual([true, false, false]);
  });

  it('runs its lines on across a strip, gone through by a wheel turned up or down, and down anywhere else', () => {
    speakWith('2d6+3 攻撃');
    const list = () => root().querySelector<HTMLElement>('[data-testid="chat-palette-list"]')!;
    const turn = () => {
      const wheel = new WheelEvent('wheel', { deltaY: 120, cancelable: true });
      list().dispatchEvent(wheel);
      return wheel.defaultPrevented;
    };
    vi.spyOn(list(), 'scrollWidth', 'get').mockReturnValue(2000);
    vi.spyOn(list(), 'clientWidth', 'get').mockReturnValue(900);
    expect(list().className).toContain('overflow-y-auto');
    expect([turn(), list().scrollLeft]).toEqual([false, 0]);

    fixture.componentRef.setInput('flows', true);
    fixture.detectChanges();

    expect(list().className).toContain('overflow-x-auto');
    expect([turn(), list().scrollLeft]).toEqual([true, 120]);
  });

  it('draws the palette anew as it is rewritten', () => {
    const piece = speakWith('2d6+3 攻撃');

    piece.chatPalette!.setPalette('2d6+3 攻撃\n1d100<=50 回避');
    TestBed.inject(ObjectChangeService).notifyChanged(piece.chatPalette!.identifier);
    fixture.detectChanges();

    expect(drawnLines()).toEqual([0, 1]);
  });

  describe('bringing a line into view', () => {
    it('opens the heading folded over it', () => {
      speakWith('◆戦闘\n2d6+3 攻撃\n◆技能\n1d100<=50');
      line(0).click();
      fixture.detectChanges();

      expect(view.openTo(1)).toBe(false);
      fixture.detectChanges();

      expect(drawnLines()).toEqual([0, 1, 2, 3]);
    });

    it('opens the tab it stands in, saying the rows come later', () => {
      speakWith('1d100 目星\n◆◆戦闘\n2d6+3 攻撃');

      expect(view.openTo(2)).toBe(true);
      fixture.detectChanges();

      expect(drawnLines()).toEqual([2]);
      expect(view.openTo(2)).toBe(false);
    });
  });
});
