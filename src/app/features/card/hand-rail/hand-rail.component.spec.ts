import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HandRailService } from '@axe/application/card/hand-rail.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card, CardState } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { handLocationOf } from '@axe/domain/card/hand-location';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { HandRailComponent } from '@axe/features/card/hand-rail/hand-rail.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('HandRailComponent', () => {
  let component: HandRailComponent;
  let fixture: ComponentFixture<HandRailComponent>;
  let ask: ReturnType<typeof vi.fn>;

  function makeCard(locationName: string): Card {
    const card = Card.create('カード', 'front.png', 'back.png');
    card.location.name = locationName;
    return card;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HandRailComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    ask = vi.fn().mockResolvedValue(false);
    TestBed.overrideProvider(ConfirmService, { useValue: { ask } });
    fixture = TestBed.createComponent(HandRailComponent);
    component = fixture.componentInstance;
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.role = PeerRole.Player;
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
  });

  it('lays out only the cards in your own hands', () => {
    const mine = makeCard(handLocationOf('me'));
    makeCard(handLocationOf('other'));
    makeCard('table');

    expect(component.cards()).toEqual([mine]);
  });

  it('leaves a card owned but left on the table out of the hand', () => {
    const peeked = makeCard('table');
    peeked.owner = 'me';

    expect(component.cards()).toEqual([]);
  });

  it('draws the rail only while it is open to somebody who may edit the table', async () => {
    const rail = TestBed.inject(HandRailService);

    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.hand-rail')).toBeNull();

    rail.open();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.hand-rail')).not.toBeNull();

    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.hand-rail')).not.toBeNull();

    PeerCursor.myCursor.role = PeerRole.Guest;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.hand-rail')).toBeNull();
  });

  it('draws the card text in your hand', async () => {
    const card = makeCard(handLocationOf('me'));
    card.faceText = '手札の文章';
    TestBed.inject(HandRailService).open();

    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('card-face-preview')).toBeTruthy();
  });

  it('puts a card face up back onto the table and out of the hand', () => {
    const card = makeCard(handLocationOf('me'));

    (component as unknown as { playFaceUp: (c: Card) => void }).playFaceUp(card);

    expect(card.location.name).toBe('table');
    expect(card.state).toBe(CardState.FRONT);
    expect(component.cards()).toEqual([]);
  });

  it('puts one face down back onto the table still hidden', () => {
    const card = makeCard(handLocationOf('me'));

    (component as unknown as { playFaceDown: (c: Card) => void }).playFaceDown(card);

    expect(card.location.name).toBe('table');
    expect(card.state).toBe(CardState.BACK);
    expect(card.owner).toBe('');
  });

  it('moves the view to the card just played', () => {
    const card = makeCard(handLocationOf('me'));
    card.location.x = 120;
    card.location.y = 80;
    const selection = TestBed.inject(SelectionSignalService);

    (component as unknown as { playFaceUp: (c: Card) => void }).playFaceUp(card);

    expect(selection.focusCoordinate()).toEqual(expect.objectContaining({ x: 120, y: 80 }));
  });

  describe('giving a card from the hand', () => {
    const made: { destroy(): void }[] = [];

    function otherPlayer(userId: string, name: string): void {
      const cursor = new PeerCursor();
      cursor.userId = userId;
      cursor.peerId = `peer-${userId}`;
      cursor.name = name;
      cursor.role = PeerRole.Player;
      cursor.initialize();
      made.push(cursor);
    }

    function handCard(): Card {
      const card = makeCard(handLocationOf('me'));
      made.push(card);
      return card;
    }

    async function hoverOverTheHand(): Promise<void> {
      TestBed.inject(HandRailService).open();
      fixture.detectChanges();
      await fixture.whenStable();
      (fixture.nativeElement.querySelector('.hand-card') as HTMLElement).dispatchEvent(
        new PointerEvent('pointerenter')
      );
      fixture.detectChanges();
      await fixture.whenStable();
    }

    function giveButton(): HTMLElement | null {
      return fixture.nativeElement.querySelector('[data-testid="hand-card-give"]');
    }

    beforeEach(() => {
      // A cursor left behind by an earlier file would count as somebody to give to.
      for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) {
        if (cursor !== PeerCursor.myCursor && cursor.userId !== 'me') ObjectStore.instance.delete(cursor, false);
      }
      vi.spyOn(Network, 'peerIds', 'get').mockImplementation(() =>
        ObjectStore.instance
          .getObjects<PeerCursor>(PeerCursor)
          .filter((cursor) => cursor !== PeerCursor.myCursor)
          .map((cursor) => cursor.peerId)
      );
    });

    afterEach(() => {
      for (const object of made.splice(0)) object.destroy();
      vi.restoreAllMocks();
    });

    it('follows a participant whose link drops and comes back, with nothing else changing', () => {
      otherPlayer('other', 'あいて');
      const targets = () => (component as unknown as { giveTargets: () => { userId: string }[] }).giveTargets();
      const linked = vi.spyOn(Network, 'peerIds', 'get').mockReturnValue([]);
      const networkVersion = TestBed.inject(ObjectChangeService).networkVersion;
      networkVersion.update((version) => version + 1);
      expect(targets()).toEqual([]);

      linked.mockReturnValue(['peer-other']);
      networkVersion.update((version) => version + 1);

      expect(targets().map((seat) => seat.userId)).toEqual(['other']);
    });

    it('offers the other participants and gives the card to the one picked', async () => {
      otherPlayer('other', 'あいて');
      const card = handCard();
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      const announce = vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null!);

      await hoverOverTheHand();
      giveButton()!.click();

      const actions = open.mock.calls[0][1];
      expect(actions.map((action) => action.name)).toEqual(['あいて']);
      actions[0].action!();
      expect(card.location.name).toBe(handLocationOf('other'));
      expect(announce).toHaveBeenCalledOnce();
    });

    it('offers no button while there is nobody else to give to', async () => {
      handCard();

      await hoverOverTheHand();

      expect(giveButton()).toBeNull();
    });
  });

  describe('discarding the whole hand', () => {
    const made: { destroy(): void }[] = [];

    function held(handOrder: number): Card {
      const card = makeCard(handLocationOf('discarder'));
      card.handOrder = handOrder;
      made.push(card);
      return card;
    }

    async function openTheRail(): Promise<void> {
      TestBed.inject(HandRailService).open();
      fixture.detectChanges();
      await fixture.whenStable();
    }

    function discardAll(): HTMLButtonElement {
      return fixture.nativeElement.querySelector('[data-testid="hand-discard-all"]');
    }

    function stacksMade(): CardStack[] {
      return ObjectStore.instance.getObjects<CardStack>(CardStack).filter((stack) => !before.has(stack));
    }

    let before: Set<CardStack>;

    beforeEach(() => {
      // A hand of its own, as cards earlier tests left in the hand of 'me' would count in it.
      PeerCursor.myCursor.userId = 'discarder';
      before = new Set(ObjectStore.instance.getObjects<CardStack>(CardStack));
      vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null!);
    });

    afterEach(() => {
      for (const stack of stacksMade()) stack.destroy();
      for (const object of made.splice(0)) object.destroy();
      vi.restoreAllMocks();
    });

    it('cannot be pressed while the hand is empty', async () => {
      await openTheRail();

      expect(discardAll().disabled).toBe(true);
      discardAll().click();
      await fixture.whenStable();
      expect(ask).not.toHaveBeenCalled();
    });

    it('asks first, then lays the hand on the table as one face-down stack in its order', async () => {
      const first = held(1);
      const second = held(2);
      ask.mockResolvedValue(true);
      await openTheRail();
      expect(discardAll().disabled).toBe(false);

      discardAll().click();
      await fixture.whenStable();

      expect(ask).toHaveBeenCalledOnce();
      expect(String(ask.mock.calls[0][0])).toContain('2');
      const [stack] = stacksMade();
      expect(stack.cards).toEqual([first, second]);
      expect(stack.cards.every((card) => card.state === CardState.BACK && card.owner === '')).toBe(true);
      expect(component.cards()).toEqual([]);
    });

    it('leaves the hand as it is when the reader thinks better of it', async () => {
      const card = held(1);
      await openTheRail();

      discardAll().click();
      await fixture.whenStable();

      expect(ask).toHaveBeenCalledOnce();
      expect(card.location.name).toBe(handLocationOf('discarder'));
      expect(stacksMade()).toEqual([]);
    });
  });

  describe('dragging a card out onto the table', () => {
    let card: Card;
    let surface: HTMLElement;
    const ownElementFromPoint = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
    const ownElementsFromPoint = Object.getOwnPropertyDescriptor(document, 'elementsFromPoint');

    beforeEach(async () => {
      card = makeCard(handLocationOf('me'));
      surface = document.createElement('div');
      surface.dataset['surface'] = 'floor';
      document.body.appendChild(surface);
      // The page here has no layout to find the table under the pointer in, and the rail asks for
      // every element there where the browser can tell it.
      Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => surface });
      Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: () => [surface] });
      vi.spyOn(TestBed.inject(TablePickService), 'faceAt').mockReturnValue('floor');
      vi.spyOn(TestBed.inject(TablePickService), 'landingAt').mockReturnValue({ x: 300, y: 200, z: 0 });
      TestBed.inject(HandRailService).open();
      fixture.detectChanges();
      await fixture.whenStable();
    });

    afterEach(() => {
      if (ownElementFromPoint) Object.defineProperty(document, 'elementFromPoint', ownElementFromPoint);
      else delete (document as { elementFromPoint?: unknown }).elementFromPoint;
      if (ownElementsFromPoint) Object.defineProperty(document, 'elementsFromPoint', ownElementsFromPoint);
      else delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
      surface.remove();
      card.destroy();
      vi.restoreAllMocks();
    });

    function dropOntoTheTable(): void {
      const element = fixture.nativeElement.querySelector('.hand-card') as HTMLElement;
      const at = (x: number) => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: 50 });
      element.dispatchEvent(new PointerEvent('pointerdown', at(10)));
      element.dispatchEvent(new PointerEvent('pointermove', at(60)));
      element.dispatchEvent(new PointerEvent('pointerup', at(60)));
    }

    it('leaves the card in the hand until it is told how the card lies', () => {
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);

      dropOntoTheTable();

      expect(card.location.name).toBe(handLocationOf('me'));
      expect(open).toHaveBeenCalledOnce();
      expect(open.mock.calls[0][0]).toEqual({ x: 60, y: 50 });
    });

    it('lays the card face down where it was dropped when told to', () => {
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      dropOntoTheTable();

      open.mock.calls[0][1][1].action!();

      expect(card.location.name).toBe('table');
      expect(card.state).toBe(CardState.BACK);
      expect(card.location.x).toBe(300 - card.size * 25);
      expect(card.location.y).toBe(200 - card.size * 25);
    });

    it('lays nothing once the card has left the hand while the choice was open', () => {
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      dropOntoTheTable();
      card.toHand('other');

      open.mock.calls[0][1][0].action!();

      expect(card.location.name).toBe(handLocationOf('other'));
    });
  });

  it('looks for the card just played where it stands, through the table focus', () => {
    const card = makeCard(handLocationOf('me'));
    const focusOn = vi.spyOn(TestBed.inject(TableFocusService), 'focusOn').mockImplementation(() => undefined);

    (component as unknown as { playFaceUp: (c: Card) => void }).playFaceUp(card);

    expect(focusOn).toHaveBeenCalledWith(card);
  });
});
