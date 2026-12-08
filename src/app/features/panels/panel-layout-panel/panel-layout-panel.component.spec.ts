import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChatOfferService } from '@axe/application/chat/chat-offer.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PanelService } from '@axe/application/ui/panel.service';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { PanelLayout } from '@axe/domain/ui/panel-layout';
import { PanelLayoutService } from '@axe/features/panels/panel-layout.service';
import { PanelLayoutPanelComponent } from '@axe/features/panels/panel-layout-panel/panel-layout-panel.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function layoutOf(id: string, name: string, panels = 2): PanelLayout {
  const frames = [
    { left: 0, top: 0, width: 300, height: 200, folded: false, panels: ['chatWindow', 'inventory'] as const, front: 0 },
    { left: 0, top: 0, width: 300, height: 200, folded: false, panels: ['peerMenu'] as const, front: 0 },
  ];
  return { id, name, frames: panels > 2 ? frames : frames.slice(0, 1) };
}

describe('PanelLayoutPanelComponent', () => {
  let fixture: ComponentFixture<PanelLayoutPanelComponent>;
  let kept: ReturnType<typeof signal<readonly PanelLayout[]>>;
  let full: ReturnType<typeof signal<boolean>>;
  let canApply: ReturnType<typeof signal<boolean>>;
  let applying: ReturnType<typeof signal<string | null>>;
  let canPutBack: ReturnType<typeof signal<boolean>>;
  let handRound: ReturnType<typeof vi.fn>;
  let layouts: {
    keep: ReturnType<typeof vi.fn>;
    keepOver: ReturnType<typeof vi.fn>;
    rename: ReturnType<typeof vi.fn>;
    forget: ReturnType<typeof vi.fn>;
    apply: ReturnType<typeof vi.fn>;
    putBack: ReturnType<typeof vi.fn>;
    offerOf: ReturnType<typeof vi.fn>;
  };
  let raise: ReturnType<typeof vi.fn>;

  const root = () => fixture.nativeElement as HTMLElement;
  const find = <T extends HTMLElement>(testId: string, within: ParentNode = root()) =>
    within.querySelector(`[data-testid="${testId}"]`) as T | null;
  const rows = () => [...root().querySelectorAll<HTMLElement>('[data-testid="panel-layout-row"]')];

  function press(testId: string, within: ParentNode = root()): void {
    find(testId, within)!.click();
    fixture.detectChanges();
  }

  async function type(testId: string, text: string, within: ParentNode = root()): Promise<void> {
    const input = find<HTMLInputElement>(testId, within)!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    kept = signal<readonly PanelLayout[]>([]);
    full = signal(false);
    canApply = signal(true);
    applying = signal<string | null>(null);
    canPutBack = signal(false);
    handRound = vi.fn(() => ({ sent: {} }));
    raise = vi.fn();
    PeerCursor.createMyCursor().role = PeerRole.Player;
    layouts = {
      keep: vi.fn((name: string) => layoutOf('new', name)),
      keepOver: vi.fn(),
      rename: vi.fn(() => true),
      forget: vi.fn(),
      apply: vi.fn((_id: string, settled?: () => void) => settled?.()),
      putBack: vi.fn((settled?: () => void) => settled?.()),
      offerOf: vi.fn((layout: PanelLayout) => ({ name: layout.name, frames: layout.frames })),
    };
    await TestBed.configureTestingModule({
      imports: [PanelLayoutPanelComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    TestBed.overrideProvider(PanelLayoutService, {
      useValue: { ...layouts, layouts: kept, isFull: full, canApply, applying, canPutBack, standingCount: () => 4 },
    });
    TestBed.overrideProvider(ChatOfferService, { useValue: { handRound } });
    TestBed.overrideProvider(PanelService, { useValue: { standingFrame: { raise } } });
    fixture = TestBed.createComponent(PanelLayoutPanelComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('says there is nothing kept yet, and how many panels keeping now would hold', () => {
    expect(root().textContent).toContain('保存した配置はまだありません');
    expect(root().textContent).toContain('今開いているパネル4枚');
  });

  it('keeps the panels standing under the name typed, and empties the box', async () => {
    await type('panel-layout-name', '戦闘用');
    press('panel-layout-keep');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(layouts.keep).toHaveBeenCalledExactlyOnceWith('戦闘用');
    expect(find<HTMLInputElement>('panel-layout-name')!.value).toBe('');
  });

  it('keeps them under the first numbered name no arrangement has where nothing is typed', () => {
    kept.set([layoutOf('a', '配置1'), layoutOf('b', '配置3')]);
    fixture.detectChanges();

    expect(find<HTMLInputElement>('panel-layout-name')!.placeholder).toBe('配置2');
    press('panel-layout-keep');

    expect(layouts.keep).toHaveBeenCalledExactlyOnceWith('配置2');
  });

  it('offers no keeping once the browser keeps as many as it may, and says so', () => {
    full.set(true);
    fixture.detectChanges();

    expect(find<HTMLButtonElement>('panel-layout-keep')!.disabled).toBe(true);
    expect(root().textContent).toContain('保存できるのは12件までです');
  });

  it('lists each arrangement with how many panels it holds, and brings one back by its name, coming back in front', () => {
    kept.set([layoutOf('a', '戦闘用', 3), layoutOf('b', '準備用')]);
    fixture.detectChanges();

    expect(rows().map((row) => row.dataset['layoutName'])).toEqual(['戦闘用', '準備用']);
    expect(rows()[0].textContent).toContain('パネル3枚');

    press('panel-layout-apply', rows()[1]);

    expect(layouts.apply).toHaveBeenCalledTimes(1);
    expect(layouts.apply.mock.calls[0][0]).toBe('b');
    expect(raise).toHaveBeenCalledTimes(1);
  });

  it('marks the arrangement being brought back while the panels it opens are fetched', () => {
    kept.set([layoutOf('a', '戦闘用'), layoutOf('b', '準備用')]);
    applying.set('b');
    fixture.detectChanges();

    const busy = rows().map((row) => find('panel-layout-apply', row)!.getAttribute('aria-busy'));
    expect(busy).toEqual(['false', 'true']);
    expect(find('panel-layout-apply', rows()[1])!.textContent).toContain('hourglass_empty');
  });

  it('names an arrangement kept with nothing typed even where the name cannot take its number', () => {
    const t = TestBed.inject(TRANSLATE_FN);
    expect(t('feature.panelLayout.defaultName', { number: 3 })).toBe('配置3');
    kept.set([layoutOf('a', '配置1')]);
    fixture.detectChanges();

    expect(find<HTMLInputElement>('panel-layout-name')!.placeholder).toBe('配置2');
  });

  it('asks before keeping over an arrangement, and does nothing where the reader says no', () => {
    kept.set([layoutOf('a', '戦闘用')]);
    fixture.detectChanges();

    press('panel-layout-keep-over');
    expect(find('panel-layout-ask')!.textContent).toContain('今の配置で上書きしますか？');
    press('panel-layout-cancel');
    expect(find('panel-layout-ask')).toBeNull();
    expect(layouts.keepOver).not.toHaveBeenCalled();

    press('panel-layout-keep-over');
    press('panel-layout-confirm');
    expect(layouts.keepOver).toHaveBeenCalledExactlyOnceWith('a');
    expect(find('panel-layout-ask')).toBeNull();
  });

  it('asks before it stops keeping an arrangement', () => {
    kept.set([layoutOf('a', '戦闘用'), layoutOf('b', '準備用')]);
    fixture.detectChanges();

    press('panel-layout-forget', rows()[1]);
    expect(find('panel-layout-ask', rows()[1])!.textContent).toContain('この配置を削除しますか？');
    expect(find('panel-layout-ask', rows()[0])).toBeNull();
    expect(layouts.forget).not.toHaveBeenCalled();

    press('panel-layout-confirm', rows()[1]);
    expect(layouts.forget).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('renames an arrangement in its row, starting from the name it has', async () => {
    kept.set([layoutOf('a', '戦闘用')]);
    fixture.detectChanges();

    press('panel-layout-rename');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(find<HTMLInputElement>('panel-layout-rename-name')!.value).toBe('戦闘用');

    await type('panel-layout-rename-name', 'ボス戦');
    press('panel-layout-confirm');

    expect(layouts.rename).toHaveBeenCalledExactlyOnceWith('a', 'ボス戦');
    expect(find('panel-layout-rename-name')).toBeNull();
  });

  it('keeps the row open for another name where the one given is refused', async () => {
    kept.set([layoutOf('a', '戦闘用')]);
    layouts.rename.mockReturnValue(false);
    fixture.detectChanges();

    press('panel-layout-rename');
    await type('panel-layout-rename-name', '   ');
    press('panel-layout-confirm');

    expect(find('panel-layout-rename-name')).not.toBeNull();
  });

  it('lets no arrangement be kept or brought back where the screen cannot stand panels apart, and says why', async () => {
    kept.set([layoutOf('a', '戦闘用')]);
    canApply.set(false);
    fixture.detectChanges();
    // A field of a form takes being disabled a moment after the template says so.
    await fixture.whenStable();
    fixture.detectChanges();

    expect(find<HTMLButtonElement>('panel-layout-apply')!.disabled).toBe(true);
    expect(find<HTMLButtonElement>('panel-layout-keep')!.disabled).toBe(true);
    expect(find<HTMLInputElement>('panel-layout-name')!.disabled).toBe(true);
    expect(root().textContent).toContain('この画面の広さでは');

    press('panel-layout-keep-over');
    expect(find('panel-layout-ask')).toBeNull();
  });

  describe('handing an arrangement round the chat', () => {
    it('hands it round from its row, under words naming it, and says it did', () => {
      kept.set([layoutOf('a', '戦闘用', 3)]);
      fixture.detectChanges();

      press('panel-layout-hand-round');

      expect(handRound).toHaveBeenCalledTimes(1);
      expect(handRound.mock.calls[0][0]).toBe('panelLayout');
      expect(layouts.offerOf.mock.calls[0][0]).toMatchObject({ id: 'a' });
      expect(handRound.mock.calls[0][2]).toContain('戦闘用');
      expect(find('panel-layout-handed')!.textContent).toContain('戦闘用');
    });

    it('says why where it went nowhere', () => {
      handRound.mockReturnValue({ refused: 'noTab' });
      kept.set([layoutOf('a', '戦闘用')]);
      fixture.detectChanges();

      press('panel-layout-hand-round');

      expect(find('panel-layout-handed')!.textContent).toContain(
        TestBed.inject(TRANSLATE_FN)('feature.chatOffer.sendRefused.noTab')
      );
    });

    it('is not offered to a guest, who hands nothing round', () => {
      PeerCursor.myCursor.role = PeerRole.Guest;
      fixture = TestBed.createComponent(PanelLayoutPanelComponent);
      kept.set([layoutOf('a', '戦闘用')]);
      fixture.detectChanges();

      expect(find('panel-layout-hand-round')).toBeNull();
    });
  });

  it('puts back what stood before an arrangement was taken from the chat, only once there is something to', () => {
    expect(find('panel-layout-put-back')).toBeNull();

    canPutBack.set(true);
    fixture.detectChanges();
    press('panel-layout-put-back');

    expect(layouts.putBack).toHaveBeenCalledTimes(1);
    expect(raise).toHaveBeenCalledTimes(1);
  });
});
