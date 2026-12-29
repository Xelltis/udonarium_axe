import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ChatPaletteTabsComponent } from '@axe/features/chat/chat-palette/chat-palette-tabs.component';
import { PaletteListView } from '@axe/features/chat/chat-palette/palette-list-view';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatPaletteTabsComponent', () => {
  let fixture: ComponentFixture<ChatPaletteTabsComponent>;
  let view: PaletteListView;
  const speaker = signal<GameCharacter | null>(null);
  const pieces: GameCharacter[] = [];

  const root = () => fixture.nativeElement as HTMLElement;
  const tabs = () => [...root().querySelectorAll<HTMLElement>('[data-testid="palette-tab"]')];
  const shownLines = () => view.drawnRows().map((row) => row.lineIndex);

  function speakWith(palette: string): void {
    const piece = GameCharacter.create('術者', 1, '');
    piece.chatPalette!.setPalette(palette);
    pieces.push(piece);
    speaker.set(piece);
    fixture.detectChanges();
  }

  beforeEach(() => {
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({ imports: [ChatPaletteTabsComponent], providers: [...TEST_PROVIDERS] });
    speaker.set(null);
    view = TestBed.runInInjectionContext(() => new PaletteListView(() => speaker()));
    fixture = TestBed.createComponent(ChatPaletteTabsComponent);
    fixture.componentRef.setInput('view', view);
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    for (const piece of pieces.splice(0)) piece.destroy();
  });

  it('names the tabs of a palette parted into them, and opens the one pressed', () => {
    speakWith('1d100 目星\n◆◆戦闘\n2d6+3 攻撃\n◆◆探索\nCC<=50');
    const chosen: number[] = [];
    fixture.componentInstance.chosen.subscribe((at) => chosen.push(at));
    expect(tabs().map((tab) => tab.textContent?.trim())).toEqual(['メイン', '戦闘', '探索']);
    expect(shownLines()).toEqual([0]);

    tabs()[2].click();
    fixture.detectChanges();

    expect([shownLines(), chosen]).toEqual([[4], [2]]);
  });

  it('shows nothing for a palette with none', () => {
    speakWith('2d6\n◆◆↓\n1d100');

    expect(tabs()).toEqual([]);
  });

  it('shows its tabs a row at a time as they are parted into rows, each row wrapped or scrolled across', () => {
    speakWith('◆◆基本\n1d100\n◆◆探索\n◆◆↓　2段目\n◆◆戦闘\n2d6');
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
    expect(shownLines()).toEqual([5]);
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
      return tabs().map((tab) => tab.classList.contains('leading-normal'));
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

  it('draws every tab as wide as the next where the reader has them so, and says the whole of a name cut short', () => {
    speakWith('◆◆甲\n1\n◆◆とても長い名前のタブ\n2');
    const widths = () => tabs().map((tab) => [...tab.classList].filter((name) => name.startsWith('w-[')));
    expect(widths()).toEqual([[], []]);

    TestBed.inject(PaletteLookService).setTabWidth('small');
    fixture.detectChanges();
    const [[one], [other]] = widths();
    expect(one).toBeTruthy();
    expect(other).toBe(one);
    expect(tabs()[1].hasAttribute('data-text-tooltip')).toBe(true);
  });
});
