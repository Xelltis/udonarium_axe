import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HotbarFillService } from '@axe/application/hotbar/hotbar-fill.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PaletteRow } from '@axe/domain/chat/palette-rows';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ChatPaletteListComponent } from '@axe/features/chat/chat-palette/chat-palette-list.component';
import { PaletteListView } from '@axe/features/chat/chat-palette/palette-list-view';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatPaletteListComponent', () => {
  let fixture: ComponentFixture<ChatPaletteListComponent>;
  let view: PaletteListView;
  const speaker = signal<GameCharacter | null>(null);
  const pieces: GameCharacter[] = [];
  let picked: PaletteRow[];

  const root = () => fixture.nativeElement as HTMLElement;
  const drawnLines = () =>
    [...root().querySelectorAll<HTMLElement>('[data-line]')].map((line) => Number(line.getAttribute('data-line')));
  const line = (index: number) => root().querySelector<HTMLElement>(`[data-line="${index}"]`)!;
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
    fixture.componentInstance.picked.subscribe((row) => picked.push(row));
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

  it('draws every line of the palette, each as it is written', () => {
    speakWith('◆戦闘\n2d6+3 攻撃\n//修正=2\n\n1d100<=50 回避');

    expect(drawnLines()).toEqual([0, 1, 2, 3, 4]);
    expect(line(1).textContent).toBe('2d6+3 攻撃');
    expect(line(2).textContent).toBe('//修正=2');
  });

  it('hands on a line to say as it is pressed, and nothing for a heading or a variable', () => {
    speakWith('◆戦闘\n2d6+3 攻撃\n//修正=2');

    line(0).click();
    line(2).click();
    line(1).click();

    expect(picked.map((row) => row.text)).toEqual(['2d6+3 攻撃']);
  });

  it('picks out the line it is told to', () => {
    speakWith('2d6+3 攻撃\n1d100<=50 回避');
    fixture.componentRef.setInput('selectedLine', 1);
    fixture.detectChanges();

    expect(line(1).classList).toContain('bg-ui-accent-bg!');
    expect(line(0).classList).not.toContain('bg-ui-accent-bg!');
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

  it('takes the room left in its column, or only as much as its lines need', () => {
    speakWith('2d6+3 攻撃');
    const list = () => root().querySelector<HTMLElement>('[data-testid="chat-palette-list"]')!;

    expect(list().classList).toContain('grow');

    fixture.componentRef.setInput('fills', false);
    fixture.detectChanges();

    expect(list().classList).not.toContain('grow');
    expect(list().classList).toContain('min-h-0');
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
