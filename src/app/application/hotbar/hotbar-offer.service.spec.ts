import { TestBed } from '@angular/core/testing';
import { ActiveChatTabService } from '@axe/application/chat/active-chat-tab.service';
import { ChatOfferSent } from '@axe/application/chat/chat-offer.service';
import { HotbarOfferService } from '@axe/application/hotbar/hotbar-offer.service';
import { HotbarStoreService } from '@axe/application/hotbar/hotbar-store.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { HotbarPreferenceService } from '@axe/application/ui/hotbar-preference.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { readChatOffer } from '@axe/domain/chat/chat-offer';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { Hotbar } from '@axe/domain/hotbar/hotbar';
import { emptyHotbarSlotDraft, HotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import { HotbarPageOffer, readHotbarPageOffer } from '@axe/domain/hotbar/hotbar-page-offer';
import { HotbarSlotKind } from '@axe/domain/hotbar/hotbar-slot-kind';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('HotbarOfferService', () => {
  let service: HotbarOfferService;
  let tab: ChatTab;
  let hotbar: Hotbar;

  function draft(kind: HotbarSlotKind, value: string, extra: Partial<HotbarSlotDraft> = {}): HotbarSlotDraft {
    return { ...emptyHotbarSlotDraft(kind), value, ...extra };
  }

  function piece(name: string, extra: (held: GameCharacter) => void = () => undefined): GameCharacter {
    const held = GameCharacter.create(name, 1, '');
    held.setLocation('table');
    extra(held);
    return held;
  }

  /** The page the last line handed round, as a reader reads it off the line. */
  function handedRound(result: ChatOfferSent): HotbarPageOffer {
    if (!('sent' in result)) throw new Error(`nothing was sent: ${result.refused}`);
    const read = readChatOffer(result.sent.offer);
    if (!read.ok) throw new Error(read.reason);
    return readHotbarPageOffer(read.body)!;
  }

  beforeEach(() => {
    localStorage.removeItem('ui-hotbar');
    localStorage.removeItem('ui-widgets');
    beMyself('me');
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: TRANSLATE_FN, useValue: (key: string, params?: object) => `${key} ${JSON.stringify(params)}` },
      ],
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.role = PeerRole.Player;
    tab = ChatTabList.instance.addChatTab('メイン');
    TestBed.inject(ActiveChatTabService).set(tab.identifier);
    service = TestBed.inject(HotbarOfferService);
    hotbar = TestBed.inject(HotbarStoreService).ensureOwn()!;
  });

  afterEach(() => {
    for (const slot of hotbar.slots) slot.destroy();
    tab.destroy();
    localStorage.removeItem('ui-hotbar');
    localStorage.removeItem('ui-widgets');
  });

  describe('handing a page round', () => {
    it('puts the page on a line, with words saying what it is for whoever cannot take it', () => {
      hotbar.put(2, 0, draft('chat', '2d6'));
      hotbar.put(2, 3, draft('effect', '爆炎'));

      const result = service.sharePage(2);

      expect('sent' in result && result.sent.text).toBe('feature.chatOffer.words.hotbarPage {"page":3,"count":2}');
      expect(handedRound(result).slots.map((slot) => slot.slotIndex)).toEqual([0, 3]);
    });

    it('hands nothing round for an empty page', () => {
      expect(service.sharePage(0)).toEqual({ refused: 'empty' });
      expect(tab.chatMessages).toHaveLength(0);
    });

    it('names a piece a slot acts as only where the whole room may know it by name', () => {
      const shown = piece('勇者');
      const hidden = piece('黒幕', (held) => (held.hideName = true));
      const concealed = piece('伏兵', (held) => held.setLocation(CONCEALED_LOCATION));
      const sneaking = piece('密偵', (held) => (held.stealth = '1'));
      const bound = [shown, hidden, concealed, sneaking];
      bound.forEach((held, at) =>
        hotbar.put(0, at, draft('chat', `${at}`, { characterIdentifier: held.identifier, characterName: held.name }))
      );
      hotbar.put(0, 9, draft('chat', 'gone', { characterIdentifier: 'nobody', characterName: '昔の名前' }));

      const result = service.sharePage(0);
      const line = 'sent' in result ? result.sent.offer : '';

      expect(handedRound(result).slots.map((slot) => slot.draft.characterName)).toEqual(['勇者', '', '', '', '']);
      for (const kept of ['黒幕', '伏兵', '密偵', '昔の名前', hidden.identifier, concealed.identifier]) {
        expect(line).not.toContain(kept);
      }
    });
  });

  describe('taking a page', () => {
    function offerOf(...slots: Record<string, unknown>[]): HotbarPageOffer {
      return readHotbarPageOffer({ page: 0, slots })!;
    }

    it('puts it on the page chosen in place of what stood there, and brings the bar out at that page', () => {
      hotbar.put(3, 7, draft('chat', 'replaced'));
      const widgets = TestBed.inject(WidgetVisibilityService);
      widgets.hotbar.set(false);

      const taken = service.take(offerOf({ slotIndex: 1, kind: 'effect', value: '氷雪' }), 3);

      expect(taken).toEqual({ put: 1 });
      expect(hotbar.slotsOn(3).map((slot) => [slot.slotNo, slot.argument])).toEqual([[1, '氷雪']]);
      expect(widgets.hotbar()).toBe(true);
      expect(TestBed.inject(HotbarPreferenceService).page()).toBe(3);
    });

    it('puts the bar back as it stood before the page was taken', () => {
      hotbar.put(3, 7, draft('chat', 'replaced'));
      service.take(offerOf({ slotIndex: 1, kind: 'effect', value: '氷雪' }), 3);

      expect(service.putBack()).toBe(true);

      expect(hotbar.slotsOn(3).map((slot) => [slot.slotNo, slot.argument])).toEqual([[7, 'replaced']]);
    });

    it('takes nothing for a guest, whose bar the room would take back', () => {
      PeerCursor.myCursor.role = PeerRole.Guest;

      expect(service.take(offerOf({ slotIndex: 0, kind: 'chat', value: 'x' }), 0)).toEqual({ refused: 'notAllowed' });
      expect(hotbar.slots).toEqual([]);
    });

    it('keeps the piece a slot acts as only where the reader may work it', () => {
      const mine = piece('自分の騎士', (held) => (held.owner = 'me'));
      const theirs = piece('他人の騎士', (held) => (held.owner = 'someone-else'));

      service.take(
        offerOf(
          { slotIndex: 0, kind: 'chat', value: 'a', characterIdentifier: mine.identifier, characterName: mine.name },
          { slotIndex: 1, kind: 'chat', value: 'b', characterIdentifier: theirs.identifier, characterName: theirs.name }
        ),
        0
      );

      expect(hotbar.slotsOn(0).map((slot) => slot.characterIdentifier)).toEqual([mine.identifier, '']);
      expect(hotbar.slotAt(0, 1)?.characterName).toBe('');
    });

    it('tells how full each page of the bar is', () => {
      hotbar.put(1, 0, draft('chat', 'a'));

      expect(service.pageFill()).toEqual([0, 1, 0, 0, 0]);
    });
  });
});
