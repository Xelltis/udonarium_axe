import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HotbarStoreService } from '@axe/application/hotbar/hotbar-store.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { writeChatOffer } from '@axe/domain/chat/chat-offer';
import { emptyHotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ChatOfferPanelComponent } from '@axe/features/chat/chat-offer/chat-offer-panel.component';
import { PanelLayoutService } from '@axe/features/panels/panel-layout.service';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatOfferPanelComponent', () => {
  let fixture: ComponentFixture<ChatOfferPanelComponent>;
  let layouts: {
    canApply: ReturnType<typeof signal<boolean>>;
    canPutBack: ReturnType<typeof signal<boolean>>;
    takeOffer: ReturnType<typeof vi.fn>;
    putBack: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    localStorage.removeItem('ui-hotbar');
    localStorage.removeItem('ui-widgets');
    beMyself('me');
    layouts = { canApply: signal(true), canPutBack: signal(false), takeOffer: vi.fn(() => true), putBack: vi.fn() };
    TestBed.configureTestingModule({ imports: [ChatOfferPanelComponent], providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(PanelLayoutService, { useValue: layouts });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.role = PeerRole.Player;
  });

  afterEach(() => {
    const hotbar = TestBed.inject(HotbarStoreService).own();
    for (const slot of hotbar?.slots ?? []) slot.destroy();
    localStorage.removeItem('ui-hotbar');
    localStorage.removeItem('ui-widgets');
  });

  /** The panel showing a line that carries what is given, said by a seat of the role given. */
  function shown(offer: string, senderRole = 'pl'): HTMLElement {
    const line = new ChatMessage();
    line.initialize();
    line.name = 'アリス';
    line.offer = offer;
    line.senderRole = senderRole;
    fixture = TestBed.createComponent(ChatOfferPanelComponent);
    fixture.componentInstance.show(line.identifier);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const all = (host: HTMLElement, testId: string) =>
    Array.from(host.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`));
  const one = (host: HTMLElement, testId: string) => host.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`);
  const said = (key: string, params?: Record<string, unknown>) => TestBed.inject(TRANSLATE_FN)(key, params);

  describe('a page of a hotbar', () => {
    const page = (...slots: object[]) => writeChatOffer('hotbarPage', { page: 1, slots })!;

    it('shows every slot it would put, by its words, without reading any of them as markup', () => {
      const host = shown(
        page(
          { slotIndex: 0, kind: 'chat', value: '2d6', label: '<img src=x onerror="alert(1)">' },
          { slotIndex: 4, kind: 'effect', value: '爆炎' }
        )
      );

      const labels = all(host, 'chat-offer-slot-label').map((label) => label.textContent?.trim());
      expect(labels).toEqual(['<img src=x onerror="alert(1)">', '爆炎']);
      expect(host.querySelector('img')).toBeNull();
    });

    it('tells what a slot changing a piece’s look does to the effects on its picture', () => {
      const look = (pictureEffect: string, pictureEffectCode = '') => ({
        kind: 'appearance',
        payload: { pictureEffect, pictureEffectCode },
      });
      const host = shown(
        page(
          { slotIndex: 0, ...look('lay', 'blink:flash/green') },
          { slotIndex: 1, ...look('clear') },
          { slotIndex: 2, ...look('keep', 'blink:flash/green') }
        )
      );

      const rows = all(host, 'chat-offer-slot').map((row) => row.textContent ?? '');
      expect(rows[0]).toContain(
        said('feature.chatOffer.hotbar.pictureEffects', { look: said('feature.character.pictureEffect.preset.poison') })
      );
      expect(rows[1]).toContain(
        said('feature.chatOffer.hotbar.pictureEffects', { look: said('feature.character.pictureEffect.clear') })
      );
      expect(rows[2]).not.toContain(said('feature.chatOffer.hotbar.pictureEffects', { look: '' }).trim());
    });

    it('tells which slots it would not take, and why', () => {
      const host = shown(page({ slotIndex: 0, kind: 'formatDisk', value: 'x' }, { slotIndex: 1, kind: 'chat' }));

      expect(all(host, 'chat-offer-slot')).toHaveLength(1);
      expect(one(host, 'chat-offer-slot-refused')?.textContent).toContain(
        said('feature.chatOffer.hotbar.refused.unknownKind')
      );
    });

    it('lands on the first empty page, and puts it there with a press', () => {
      TestBed.inject(HotbarStoreService)
        .ensureOwn()!
        .put(0, 0, { ...emptyHotbarSlotDraft('chat'), value: 'mine' });
      const host = shown(page({ slotIndex: 2, kind: 'chat', value: '1d20' }));

      expect(one(host, 'chat-offer-take')?.textContent).toContain(said('feature.chatOffer.hotbar.take', { page: 2 }));
      one(host, 'chat-offer-take')!.click();
      fixture.detectChanges();

      const hotbar = TestBed.inject(HotbarStoreService).own()!;
      expect(hotbar.slotAt(1, 2)?.argument).toBe('1d20');
      expect(hotbar.slotAt(0, 0)?.argument).toBe('mine');
      expect(one(host, 'chat-offer-taken')).not.toBeNull();
    });

    it('says a page it was asked to land on is replaced, and puts the bar back as it stood', () => {
      const hotbar = TestBed.inject(HotbarStoreService).ensureOwn()!;
      hotbar.put(0, 5, { ...emptyHotbarSlotDraft('chat'), value: 'mine' });
      const host = shown(page({ slotIndex: 2, kind: 'chat', value: '1d20' }));

      all(host, 'chat-offer-page')[0].click();
      fixture.detectChanges();
      expect(one(host, 'chat-offer-take')?.textContent).toContain(
        said('feature.chatOffer.hotbar.replace', { page: 1 })
      );
      one(host, 'chat-offer-take')!.click();
      fixture.detectChanges();
      expect(hotbar.slotsOn(0).map((slot) => slot.argument)).toEqual(['1d20']);

      one(host, 'chat-offer-put-back')!.click();
      fixture.detectChanges();

      expect(hotbar.slotsOn(0).map((slot) => slot.argument)).toEqual(['mine']);
    });

    it('takes nothing for a guest, and says why', () => {
      PeerCursor.myCursor.role = PeerRole.Guest;

      const host = shown(page({ slotIndex: 0, kind: 'chat', value: 'x' }));

      expect(one(host, 'chat-offer-take')).toBeNull();
      expect(one(host, 'chat-offer-refused')?.textContent).toContain(said('feature.chatOffer.refused.notAllowed'));
    });

    it('takes nothing from a line a guest said, who may hand nothing round', () => {
      const host = shown(page({ slotIndex: 0, kind: 'chat', value: 'x' }), 'guest');

      expect(one(host, 'chat-offer-take')).toBeNull();
    });
  });

  it('says why what a line carries cannot be read', () => {
    const host = shown(JSON.stringify({ kind: 'macroBook', form: 1, body: {} }));

    expect(one(host, 'chat-offer-refused')?.textContent).toContain(said('feature.chatOffer.refused.unknownKind'));
    expect(one(host, 'chat-offer-take')).toBeNull();
  });

  describe('an arrangement of windows', () => {
    const arrangement = writeChatOffer('panelLayout', {
      name: '戦闘用',
      view: { width: 1600, height: 900 },
      frames: [
        { left: 0, top: 0, width: 300, height: 200, folded: false, panels: ['jukebox', 'objectList'], front: 0 },
      ],
    })!;

    it('shows its panels, marking those this seat’s role may not open as passed over', () => {
      const host = shown(arrangement);

      const names = all(host, 'chat-offer-panel-name').map((name) => name.dataset['skipped']);
      expect(names).toEqual(['false', 'true']);
    });

    it('brings this screen to it with a press, and offers to put back what stood', () => {
      const host = shown(arrangement);

      one(host, 'chat-offer-take')!.click();
      layouts.canPutBack.set(true);
      fixture.detectChanges();

      expect(layouts.takeOffer).toHaveBeenCalledTimes(1);
      expect(layouts.takeOffer.mock.calls[0][0]).toMatchObject({ name: '戦闘用' });
      one(host, 'chat-offer-put-back')!.click();
      expect(layouts.putBack).toHaveBeenCalledTimes(1);
    });

    it('cannot be taken on a narrow screen, and says so', () => {
      layouts.canApply.set(false);

      const host = shown(arrangement);

      expect(one(host, 'chat-offer-take')?.disabled).toBe(true);
      expect(one(host, 'chat-offer-narrow')).not.toBeNull();
    });

    it('is taken by a guest, who arranges a screen of their own', () => {
      PeerCursor.myCursor.role = PeerRole.Guest;

      const host = shown(arrangement);

      expect(one(host, 'chat-offer-take')?.disabled).toBe(false);
    });
  });
});
