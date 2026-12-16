import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CardHandsService } from '@axe/application/card/card-hands.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { GUEST_PERSONA, VisionService } from '@axe/application/tabletop/vision.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { Network } from '@axe/core/network/network';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PERF_HAND_OVERVIEW, PERF_HAND_OVERVIEW_CARD, perfCounters } from '@axe/core/util/perf-counters';
import { Card, CardState } from '@axe/domain/card/card';
import { characterHolderOf, handLocationOf } from '@axe/domain/card/hand-location';
import type { HandReveal } from '@axe/domain/card/hand-reveal';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { HandOverviewPanelComponent } from '@axe/features/card/hand-overview/hand-overview-panel.component';
import { HandDragService } from '@axe/features/card/hand-rail/hand-drag.service';
import { HandSortPreferenceService } from '@axe/features/card/hand-rail/hand-sort-preference.service';
import { otherWindowPage } from '@axe/testing/other-window-page';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('HandOverviewPanelComponent', () => {
  let fixture: ComponentFixture<HandOverviewPanelComponent>;
  let front: ImageFile;
  let back: ImageFile;
  let sendSystemNotice: ReturnType<typeof vi.fn>;
  const created: { destroy(): void }[] = [];
  const ownElementsFromPoint = Object.getOwnPropertyDescriptor(document, 'elementsFromPoint');

  function card(holder: string, name = 'カード', order = 0): Card {
    const made = Card.create(name, front.identifier, back.identifier);
    made.toHand(holder, order);
    created.push(made);
    return made;
  }

  function peer(userId: string, name: string, role: PeerRole = PeerRole.Player): PeerCursor {
    const cursor = new PeerCursor();
    cursor.userId = userId;
    cursor.peerId = `peer-${userId}`;
    cursor.name = name;
    cursor.role = role;
    cursor.initialize();
    created.push(cursor);
    return cursor;
  }

  function seatAs(role: PeerRole): void {
    PeerCursor.myCursor.role = role;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
  }

  function changed(...cards: Card[]): void {
    for (const each of cards) TestBed.inject(ObjectChangeService).notifyChanged(each.identifier);
    fixture.detectChanges();
  }

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function section(holder: string): HTMLElement {
    return host().querySelector<HTMLElement>(`[data-hand-holder="${holder}"]`)!;
  }

  function tilesOf(holder: string): HTMLElement[] {
    return [...section(holder).querySelectorAll<HTMLElement>('[data-testid="hand-overview-card"]')];
  }

  function tileOf(target: Card): HTMLElement {
    const preview = [...host().querySelectorAll<HTMLElement>('[data-testid="hand-overview-card"]')];
    const index = fixture.componentInstance
      .sections()
      .flatMap((each) => each.tiles)
      .findIndex((tile) => tile.card === target);
    return preview[index];
  }

  function absentSection(holder: string): HTMLElement {
    return host().querySelector<HTMLElement>(`[data-absent-holder="${holder}"]`)!;
  }

  function absentTilesOf(holder: string): HTMLElement[] {
    return [...absentSection(holder).querySelectorAll<HTMLElement>('[data-testid="hand-overview-card"]')];
  }

  /** Lets the pointer go over the element named, as the page under the pointer would be read. */
  function pointerOver(element: Element): void {
    Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: () => [element] });
  }

  function press(element: HTMLElement, { dragTo }: { dragTo?: Element } = {}): void {
    const at = (x: number) => ({
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: x,
      clientY: 20,
      bubbles: true,
    });
    if (dragTo) pointerOver(dragTo);
    element.dispatchEvent(new PointerEvent('pointerdown', at(10)));
    if (dragTo) element.dispatchEvent(new PointerEvent('pointermove', at(60)));
    element.dispatchEvent(new PointerEvent('pointerup', at(dragTo ? 60 : 10)));
    fixture.detectChanges();
  }

  function setReveal(reveal: HandReveal): void {
    Config.instance.handReveal = reveal;
    TestBed.inject(ObjectChangeService).notifyChanged('Config');
  }

  /** Takes away the cursors and cards an earlier file left behind, which would count as hands and cards here. */
  function clearTheTable(): void {
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) {
      ObjectStore.instance.delete(cursor, false);
    }
    for (const left of ObjectStore.instance.getObjects<Card>(Card)) left.destroy();
    for (const left of ObjectStore.instance.getObjects<GameCharacter>(GameCharacter)) left.destroy();
  }

  beforeEach(() => {
    clearTheTable();
    front = ImageStorage.instance.add('hand-overview-front.png');
    back = ImageStorage.instance.add('hand-overview-back.png');
    PeerCursor.myCursor = null!;
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.name = 'わたし';
    PeerCursor.myCursor.role = PeerRole.Player;
    TestBed.configureTestingModule({ imports: [HandOverviewPanelComponent], providers: [...TEST_PROVIDERS] });
    vi.spyOn(Network, 'peerIds', 'get').mockImplementation(() =>
      ObjectStore.instance
        .getObjects<PeerCursor>(PeerCursor)
        .filter((cursor) => cursor !== PeerCursor.myCursor)
        .map((cursor) => cursor.peerId)
    );
    sendSystemNotice = vi
      .spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice')
      .mockReturnValue(null as unknown as ChatMessage) as unknown as ReturnType<typeof vi.fn>;
  });

  function render(): void {
    fixture = TestBed.createComponent(HandOverviewPanelComponent);
    fixture.detectChanges();
  }

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
    if (ownElementsFromPoint) Object.defineProperty(document, 'elementsFromPoint', ownElementsFromPoint);
    else delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
    TestBed.inject(HandDragService).end();
    for (const object of created.splice(0)) object.destroy();
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) {
      if (cursor !== PeerCursor.myCursor) ObjectStore.instance.delete(cursor, false);
    }
    ImageStorage.instance.delete(front.identifier);
    ImageStorage.instance.delete(back.identifier);
    perfCounters.enabled = false;
    perfCounters.clear();
  });

  describe('the hands it lists', () => {
    it('lists one part for each who may hold cards, this seat’s own first, the empty ones too, with names and counts', () => {
      peer('other', 'あいて');
      peer('gm', 'ジーエム', PeerRole.GameMaster);
      peer('guest', 'けんがく', PeerRole.Guest);
      card('other');
      card('other');
      render();

      const parts = [...host().querySelectorAll<HTMLElement>('[data-testid="hand-overview-section"]')];
      expect(parts.map((part) => part.getAttribute('data-hand-holder'))).toEqual(['me', 'other', 'gm']);
      expect(
        parts.map((part) => part.querySelector('[data-testid="hand-overview-name"]')!.textContent!.trim())
      ).toEqual(['わたし', 'あいて', 'ジーエム']);
      expect(
        parts.map((part) => part.querySelector('[data-testid="hand-overview-count"]')!.textContent!.trim())
      ).toEqual(['0枚', '2枚', '0枚']);
    });

    it('follows cards coming and going, and a hand shown, while it is open', () => {
      peer('other', 'あいて');
      const held = card('other');
      render();
      expect(tilesOf('other')).toHaveLength(1);

      const dealt = card('other');
      changed(dealt);
      expect(tilesOf('other')).toHaveLength(2);

      held.faceUp();
      changed(held);
      expect(tileOf(held).querySelector('[data-testid="hand-overview-revealed"]')).not.toBeNull();

      dealt.location.name = 'table';
      changed(dealt);
      expect(tilesOf('other')).toHaveLength(1);
    });

    it('lays this seat’s own hand out the way it sorts it, and another’s in its holder’s order', () => {
      peer('other', 'あいて');
      const names = (holder: string) =>
        fixture.componentInstance
          .sections()
          .find((each) => each.hand.holder === holder)!
          .tiles.map((tile) => tile.card.name);
      card('me', 'う', 1);
      card('me', 'あ', 2);
      card('other', 'う', 1);
      card('other', 'あ', 2);
      TestBed.inject(HandSortPreferenceService).setSort('name');
      render();

      expect(names('me')).toEqual(['あ', 'う']);
      expect(names('other')).toEqual(['う', 'あ']);
    });
  });

  describe('the side of each card it shows', () => {
    it('shows a player the fronts of its own and the backs of the others’, with the words of each side alone', () => {
      peer('other', 'あいて');
      const mine = card('me');
      mine.faceText = '自分の表';
      mine.backText = '自分の裏';
      const theirs = card('other');
      theirs.faceText = '相手の表';
      theirs.backText = '相手の裏';
      render();

      expect([tileOf(mine).dataset['side'], tileOf(theirs).dataset['side']]).toEqual(['front', 'back']);
      expect(tileOf(mine).querySelector('img')!.getAttribute('src')).toBe(front.url);
      expect(tileOf(theirs).querySelector('img')!.getAttribute('src')).toBe(back.url);
      expect(host().textContent).not.toContain('相手の表');
      expect(host().textContent).not.toContain('自分の裏');
      expect(tileOf(theirs).title).toBe('');
      expect(host().querySelector('[data-testid="hand-overview-kept"]')).toBeNull();
    });

    it('shows everyone the front of a card shown from another’s hand, marked as shown', () => {
      peer('other', 'あいて');
      const shown = card('other');
      shown.faceUp();
      render();

      expect(tileOf(shown).dataset['side']).toBe('front');
      expect(tileOf(shown).querySelector('[data-testid="hand-overview-revealed"]')).not.toBeNull();
    });

    it('shows the game master the front of a card face down in another’s hand, marked as kept, with the words on its front alone', () => {
      seatAs(PeerRole.GameMaster);
      peer('other', 'あいて');
      const kept = card('other', '秘密の札');
      kept.faceText = '表の文';
      kept.backText = '裏の文';
      render();

      expect(tileOf(kept).dataset['side']).toBe('front');
      expect(tileOf(kept).title).toBe('秘密の札');
      expect(tileOf(kept).querySelector('[data-testid="hand-overview-kept"]')).not.toBeNull();
      expect(host().textContent).not.toContain('裏の文');
    });

    it('shows the game master looking at the table as another the sides that one is shown, unmarked, and its own again after', () => {
      seatAs(PeerRole.GameMaster);
      peer('other', 'あいて');
      const mine = card('me');
      const theirs = card('other');
      render();
      const sides = () => [mine, theirs].map((each) => tileOf(each).dataset['side']);
      const keptMarks = () => host().querySelectorAll('[data-testid="hand-overview-kept"]').length;
      expect([sides(), keptMarks()]).toEqual([['front', 'front'], 1]);

      TestBed.inject(VisionService).previewAsUserId.set('other');
      fixture.detectChanges();
      expect([sides(), keptMarks()]).toEqual([['back', 'front'], 0]);
      expect(tileOf(mine).title).toBe('');

      TestBed.inject(VisionService).previewAsUserId.set(GUEST_PERSONA);
      fixture.detectChanges();
      expect([sides(), keptMarks()]).toEqual([['back', 'back'], 0]);

      TestBed.inject(VisionService).previewAsUserId.set(null);
      fixture.detectChanges();
      expect([sides(), keptMarks()]).toEqual([['front', 'front'], 1]);
    });

    it('shows the back of a card whose front a room server kept back, to the game master too', () => {
      vi.spyOn(Network, 'authorityPeerId', 'get').mockReturnValue('@authority');
      seatAs(PeerRole.GameMaster);
      peer('other', 'あいて');
      const withheld = card('other');
      const frontElement = withheld.imageDataElement!.getFirstElementByName('front')!;
      ObjectStore.instance.remove(frontElement);
      withheld.imageDataElement!.removeChild(frontElement);
      render();

      expect(tileOf(withheld).dataset['side']).toBe('back');
      expect(tileOf(withheld).querySelector('img')!.getAttribute('src')).toBe(back.url);
    });
  });

  describe('a guest', () => {
    it('reads the hands and is offered nothing to do with them', () => {
      peer('other', 'あいて');
      peer('second', 'ふたりめ');
      const theirs = card('other');
      seatAs(PeerRole.Guest);
      render();

      expect(host().querySelector('[data-testid="hand-overview-read-only"]')).not.toBeNull();
      expect(host().querySelector('[data-testid="hand-overview-draw"]')).toBeNull();
      expect(tileOf(theirs).dataset['side']).toBe('back');

      press(tileOf(theirs));
      press(tileOf(theirs), { dragTo: section('second') });
      expect(theirs.location.name).toBe(handLocationOf('other'));
      expect(TestBed.inject(HandDragService).card()).toBeNull();
    });

    it('stops at once for a seat made a guest while it is open', () => {
      peer('other', 'あいて');
      const theirs = card('other');
      const mine = card('me');
      render();
      expect(host().querySelector('[data-testid="hand-overview-draw"]')).not.toBeNull();
      expect(tileOf(mine).querySelector('[data-testid="hand-overview-reveal"]')).not.toBeNull();

      seatAs(PeerRole.Guest);
      fixture.detectChanges();

      expect(host().querySelector('[data-testid="hand-overview-draw"]')).toBeNull();
      expect(host().querySelector('[data-testid="hand-overview-reveal"]')).toBeNull();
      expect(host().querySelector('[data-testid="hand-overview-read-only"]')).not.toBeNull();
      press(tileOf(theirs));
      expect(theirs.location.name).toBe(handLocationOf('other'));
    });
  });

  describe('carrying a card between the hands', () => {
    it('draws a card of another’s hand pressed, into this seat’s own, as the list of one other hand did', () => {
      peer('other', 'あいて');
      const drawn = card('other');
      render();

      press(tileOf(drawn));

      expect(drawn.location.name).toBe(handLocationOf('me'));
      expect(sendSystemNotice).toHaveBeenCalledOnce();
    });

    it('draws a card of another’s hand dragged onto this seat’s own, with a ghost of its back on the way', () => {
      peer('other', 'あいて');
      const drawn = card('other');
      render();
      const drag = TestBed.inject(HandDragService);
      const tile = tileOf(drawn);
      const at = (x: number) => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: 20 });
      pointerOver(section('me'));

      tile.dispatchEvent(new PointerEvent('pointerdown', at(10)));
      tile.dispatchEvent(new PointerEvent('pointermove', at(60)));
      expect([drag.card(), drag.from()]).toEqual([drawn, 'other']);
      tile.dispatchEvent(new PointerEvent('pointerup', at(60)));

      expect(drag.card()).toBeNull();
      expect(drawn.location.name).toBe(handLocationOf('me'));
    });

    it('gives a card of this seat’s own hand dragged onto another’s', () => {
      peer('other', 'あいて');
      const given = card('me');
      render();

      press(tileOf(given), { dragTo: section('other') });

      expect(given.location.name).toBe(handLocationOf('other'));
    });

    it('moves nothing let go of over the hand it came from, or over the list outside the hands', () => {
      peer('other', 'あいて');
      const mine = card('me');
      render();

      press(tileOf(mine), { dragTo: section('me') });
      press(tileOf(mine), { dragTo: host().querySelector('[data-testid="hand-overview-hint"]')! });

      expect(mine.location.name).toBe(handLocationOf('me'));
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });

    it('moves a card between two other hands for the game master, and not for a player', () => {
      peer('other', 'あいて');
      peer('third', 'さんにんめ');
      const moved = card('other');
      render();

      press(tileOf(moved), { dragTo: section('third') });
      expect(moved.location.name).toBe(handLocationOf('other'));

      seatAs(PeerRole.GameMaster);
      fixture.detectChanges();
      press(tileOf(moved), { dragTo: section('third') });
      expect(moved.location.name).toBe(handLocationOf('third'));
    });

    it('carries a card over the page of a window the list was moved out into, and lets it go where it lies there', () => {
      peer('other', 'あいて');
      const given = card('me');
      render();
      const page = document.implementation.createHTMLDocument('hands');
      page.body.appendChild(host());
      const drag = TestBed.inject(HandDragService);
      const tile = tileOf(given);
      const at = (x: number) => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: 20 });
      pointerOver(host());
      Object.defineProperty(page, 'elementsFromPoint', { configurable: true, value: () => [section('other')] });

      tile.dispatchEvent(new PointerEvent('pointerdown', at(10)));
      tile.dispatchEvent(new PointerEvent('pointermove', at(60)));
      expect(drag.page()).toBe(page);
      tile.dispatchEvent(new PointerEvent('pointerup', at(60)));

      expect(drag.page()).toBeNull();
      expect(given.location.name).toBe(handLocationOf('other'));
    });

    it('moves nothing where the card has left the hand before it is let go of', () => {
      peer('other', 'あいて');
      const drawn = card('other');
      render();
      const tile = tileOf(drawn);
      const at = (x: number) => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: 20 });
      pointerOver(section('me'));

      tile.dispatchEvent(new PointerEvent('pointerdown', at(10)));
      tile.dispatchEvent(new PointerEvent('pointermove', at(60)));
      drawn.location.name = 'table';
      tile.dispatchEvent(new PointerEvent('pointerup', at(60)));

      expect(drawn.location.name).toBe('table');
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });

    it('stops carrying a card that leaves its hand while it is carried, and moves it on no later letting go', () => {
      peer('other', 'あいて');
      const drawn = card('other');
      render();
      const drag = TestBed.inject(HandDragService);
      const at = (x: number) => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: 20 });
      const moved = () => {
        TestBed.inject(ObjectChangeService).notifyChanged(drawn.identifier);
        fixture.detectChanges();
      };
      pointerOver(section('me'));

      tileOf(drawn).dispatchEvent(new PointerEvent('pointerdown', at(10)));
      tileOf(drawn).dispatchEvent(new PointerEvent('pointermove', at(60)));
      expect(drag.card()).toBe(drawn);
      drawn.location.name = 'table';
      moved();
      expect(drag.card()).toBeNull();

      drawn.toHand('other');
      moved();
      tileOf(drawn).dispatchEvent(new PointerEvent('pointerup', at(60)));

      expect(drawn.location.name).toBe(handLocationOf('other'));
    });

    it('lights up the hands that would take the card carried, and no other', () => {
      peer('other', 'あいて');
      peer('third', 'さんにんめ');
      const theirs = card('other');
      render();
      const lit = () =>
        [...host().querySelectorAll<HTMLElement>('[data-testid="hand-overview-section"]')]
          .filter((part) => part.classList.contains('ring-2'))
          .map((part) => part.getAttribute('data-hand-holder'));

      TestBed.inject(HandDragService).begin(theirs, 'other');
      fixture.detectChanges();
      expect(lit()).toEqual(['me']);

      TestBed.inject(HandDragService).end();
      TestBed.inject(HandDragService).armTableDrag(theirs);
      fixture.detectChanges();
      expect(lit()).toEqual(['me', 'other', 'third']);
      TestBed.inject(HandDragService).disarmTableDrag();
    });
  });

  describe('showing a card of this seat’s own hand', () => {
    it('shows and hides one from its part, as the room’s way of showing hands lets it', () => {
      setReveal('each');
      const mine = card('me');
      render();

      (tileOf(mine).querySelector('[data-testid="hand-overview-reveal"]') as HTMLElement).click();
      changed(mine);
      expect(mine.state).toBe(CardState.FRONT);

      (tileOf(mine).querySelector('[data-testid="hand-overview-hide"]') as HTMLElement).click();
      changed(mine);
      expect(mine.state).toBe(CardState.BACK);

      setReveal('none');
      fixture.detectChanges();
      expect(tileOf(mine).querySelector('[data-testid="hand-overview-reveal"]')).toBeNull();

      const config = ObjectStore.instance.get('Config');
      if (config) ObjectStore.instance.remove(config);
      Config.forget();
    });
  });

  describe('the hands of people who have left', () => {
    it('shows them to the game master alone, and hands one over once the game master confirms', async () => {
      peer('back', 'もどってきた人');
      const held = card('gone');
      render();
      expect(host().querySelector('[data-testid="absent-hand"]')).toBeNull();

      seatAs(PeerRole.GameMaster);
      fixture.detectChanges();
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);
      (host().querySelector('[data-testid="absent-hand-over"]') as HTMLElement).click();
      open.mock.calls[0][1].find((action) => action.name === 'もどってきた人')!.action!();
      await fixture.whenStable();

      expect(ask).toHaveBeenCalledOnce();
      expect(held.location.name).toBe(handLocationOf('back'));
    });

    it('lays out the cards of one to the game master by their fronts, marked as kept, under who left', () => {
      seatAs(PeerRole.GameMaster);
      const kept = card('b78cfa0123', '秘密の札');
      card('b78cfa0123', '二枚目', 1);
      render();

      const left = absentSection('b78cfa0123');
      expect(left.querySelector('[data-testid="absent-hand-name"]')!.textContent).toBe('退室した人（b78cfa）');
      expect(left.querySelector('[data-testid="absent-hand-badge"]')!.textContent!.trim()).toBe('退室');
      expect(left.querySelector('[data-testid="absent-hand-count"]')!.textContent).toContain('2');
      const tiles = absentTilesOf('b78cfa0123');
      expect(tiles.map((tile) => [tile.dataset['side'], tile.title])).toEqual([
        ['front', '秘密の札'],
        ['front', '二枚目'],
      ]);
      expect(tiles[0].querySelector('img')!.getAttribute('src')).toBe(front.url);
      expect(tiles[0].querySelector('[data-testid="hand-overview-kept"]')).not.toBeNull();
      expect(kept.location.name).toBe(handLocationOf('b78cfa0123'));
    });

    it('moves the hand of one who leaves down among those left behind, its cards with it', () => {
      seatAs(PeerRole.GameMaster);
      const leaving = peer('other', 'あいて');
      const held = card('other', '持っていた札');
      render();
      expect(tilesOf('other')).toHaveLength(1);

      vi.spyOn(Network, 'peerIds', 'get').mockReturnValue([]);
      TestBed.inject(ObjectChangeService).networkVersion.update((version) => version + 1);
      fixture.detectChanges();

      expect(section('other')).toBeNull();
      expect(absentSection('other').querySelector('[data-testid="absent-hand-name"]')!.textContent).toBe(leaving.name);
      expect(absentTilesOf('other').map((tile) => tile.title)).toEqual([held.name]);
    });

    it('says of a hand held for one still here only as a guest that they watch', () => {
      vi.spyOn(Network, 'transport', 'get').mockReturnValue('server');
      seatAs(PeerRole.GameMaster);
      peer('claimed', 'みているひと', PeerRole.Guest);
      card('claimed');
      render();

      const watching = absentSection('claimed');
      expect(watching.querySelector('[data-testid="absent-hand-name"]')!.textContent).toBe('みているひと');
      expect(watching.querySelector('[data-testid="absent-hand-badge"]')!.textContent!.trim()).toBe('見学中');
    });

    it('draws a card of one pressed into the game master’s own hand, moves one dragged onto another’s, and takes none', () => {
      seatAs(PeerRole.GameMaster);
      peer('other', 'あいて');
      const drawn = card('gone', 'ひく札');
      const moved = card('gone', 'うごかす札', 1);
      const mine = card('me', '自分の札');
      render();

      press(absentTilesOf('gone')[0]);
      expect(drawn.location.name).toBe(handLocationOf('me'));
      changed(drawn);
      press(absentTilesOf('gone')[0], { dragTo: section('other') });
      expect(moved.location.name).toBe(handLocationOf('other'));
      changed(moved);
      expect(host().querySelector('[data-testid="absent-hand"]')).toBeNull();

      changed(card('gone', 'のこる札'));
      press(tileOf(mine), { dragTo: absentSection('gone') });
      expect(mine.location.name).toBe(handLocationOf('me'));
    });

    it('opens the choice of whom to hand one to under its button in a window the list was moved out into', () => {
      peer('back', 'もどってきた人');
      card('gone');
      render();
      seatAs(PeerRole.GameMaster);
      fixture.detectChanges();
      const other = otherWindowPage();
      try {
        other.page.body.appendChild(host());
        const button = host().querySelector<HTMLElement>('[data-testid="absent-hand-over"]')!;
        vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({ left: 40, bottom: 70 } as DOMRect);
        const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);

        button.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 300, clientY: 200 }));

        expect(open.mock.calls[0][0]).toEqual({ x: 40, y: 72 });
      } finally {
        other.restore();
      }
    });
  });

  describe('the hands characters hold', () => {
    function piece(owner: string, name = 'ゴブリン'): GameCharacter {
      const made = GameCharacter.create(name, 1, '');
      made.setLocation('common');
      made.owner = owner;
      made.handHeld = '1';
      created.push(made);
      TestBed.inject(ObjectChangeService).notifyChanged(made.identifier);
      return made;
    }

    it('lists one after the seats, shows its owner the fronts and others the backs, and follows it changing hands', () => {
      peer('other', 'あいて');
      const goblin = piece('me');
      const held = card(characterHolderOf(goblin.identifier));
      render();

      const part = section(characterHolderOf(goblin.identifier));
      expect(part.querySelector('[data-testid="hand-overview-name"]')!.textContent!.trim()).toBe('ゴブリン');
      expect(part.querySelector('[data-testid="hand-overview-character"]')).not.toBeNull();
      expect(tileOf(held).dataset['side']).toBe('front');
      expect(part.querySelector('[data-testid="hand-overview-reveal"]')).not.toBeNull();

      goblin.owner = 'other';
      TestBed.inject(ObjectChangeService).notifyChanged(goblin.identifier);
      fixture.detectChanges();

      expect(tileOf(held).dataset['side']).toBe('back');
      expect(
        section(characterHolderOf(goblin.identifier)).querySelector('[data-testid="hand-overview-draw"]')
      ).not.toBeNull();
    });

    it('draws a card of another hand into the hand the rail works', () => {
      peer('other', 'あいて');
      const goblin = piece('me');
      const drawn = card('other');
      TestBed.inject(CardHandsService).chooseRailHolder(characterHolderOf(goblin.identifier));
      render();

      press(tileOf(drawn));

      expect(drawn.location.name).toBe(handLocationOf(characterHolderOf(goblin.identifier)));
    });

    it('says where a room server keeps the fronts of characters’ hands from their owners, and offers nothing to do with them', () => {
      vi.spyOn(Network, 'transport', 'get').mockReturnValue('server');
      vi.spyOn(TestBed.inject(ServerFeaturesService), 'protocolVersion').mockReturnValue(7);
      seatAs(PeerRole.GameMaster);
      const npc = piece('');
      card(characterHolderOf(npc.identifier));
      render();

      const part = section(characterHolderOf(npc.identifier));
      expect(part.querySelector('[data-testid="hand-overview-kept-by-server"]')).not.toBeNull();
      expect(part.querySelector('[data-testid="hand-overview-reveal"]')).toBeNull();
      expect(section('me').querySelector('[data-testid="hand-overview-kept-by-server"]')).toBeNull();
    });

    it('tells of a seat on an older version while a character holds a hand', () => {
      const other = peer('other', 'あいて');
      const notice = () => host().querySelector('[data-testid="hand-overview-older-seats"]');
      render();
      expect(notice()).toBeNull();

      piece('other');
      fixture.detectChanges();
      expect(notice()).not.toBeNull();

      other.handProtocol = '1';
      TestBed.inject(ObjectChangeService).notifyChanged(other.identifier);
      fixture.detectChanges();
      expect(notice()).toBeNull();
    });

    it('shows the hand of a character taken away to the game master, to hand over', async () => {
      seatAs(PeerRole.GameMaster);
      peer('back', 'もどってきた人');
      const goblin = piece('');
      const held = card(characterHolderOf(goblin.identifier));
      goblin.destroy();
      render();

      expect(host().querySelector('[data-testid="absent-hand"]')!.textContent).toContain('消えたキャラクター');
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);
      (host().querySelector('[data-testid="absent-hand-over"]') as HTMLElement).click();
      open.mock.calls[0][1].find((action) => action.name === 'もどってきた人')!.action!();
      await fixture.whenStable();

      expect(held.location.name).toBe(handLocationOf('back'));
    });
  });

  describe('with a hundred cards in a hand', () => {
    let hundred: Card[];

    beforeEach(() => {
      peer('other', 'あいて');
      hundred = Array.from({ length: 100 }, (_, at) => card('other', `札${at}`, at));
    });

    it('works the list out once on opening, reading each card once', () => {
      perfCounters.enabled = true;
      perfCounters.clear();
      render();
      const counts = perfCounters.drain();

      expect(tilesOf('other')).toHaveLength(100);
      expect(counts.get(PERF_HAND_OVERVIEW)).toBe(1);
      expect(counts.get(PERF_HAND_OVERVIEW_CARD)).toBe(100);
    });

    it('reads the one card shown again, and no other', () => {
      render();
      perfCounters.enabled = true;
      perfCounters.clear();

      hundred[40].faceUp();
      changed(hundred[40]);
      const counts = perfCounters.drain();

      expect(counts.get(PERF_HAND_OVERVIEW)).toBe(1);
      expect(counts.get(PERF_HAND_OVERVIEW_CARD)).toBe(1);
    });

    it('works nothing out again while a card is moved about the table elsewhere', () => {
      const loose = Card.create('卓の札', front.identifier, back.identifier);
      loose.location.name = 'table';
      created.push(loose);
      render();
      const before = fixture.componentInstance.sections();
      perfCounters.enabled = true;
      perfCounters.clear();

      for (const step of [1, 2, 3]) {
        loose.location.x = step * 50;
        changed(loose);
      }
      const counts = perfCounters.drain();

      expect(fixture.componentInstance.sections()).toBe(before);
      expect(counts.get(PERF_HAND_OVERVIEW) ?? 0).toBe(0);
      expect(counts.get(PERF_HAND_OVERVIEW_CARD) ?? 0).toBe(0);
    });

    it('works nothing out again while this seat plans a move or measures a line, which its cursor carries', () => {
      render();
      const before = fixture.componentInstance.sections();
      perfCounters.enabled = true;
      perfCounters.clear();

      for (const step of [1, 2, 3]) {
        PeerCursor.myCursor.movingPoints = `0,0;${step * 50},0`;
        PeerCursor.myCursor.measuring = `${step}`;
        TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
        fixture.detectChanges();
      }
      const counts = perfCounters.drain();

      expect(fixture.componentInstance.sections()).toBe(before);
      expect(counts.get(PERF_HAND_OVERVIEW) ?? 0).toBe(0);
      expect(counts.get(PERF_HAND_OVERVIEW_CARD) ?? 0).toBe(0);
    });
  });
});
