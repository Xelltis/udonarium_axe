import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { CardHandsService } from '@axe/application/card/card-hands.service';
import { HandRailService } from '@axe/application/card/hand-rail.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { WidgetLayoutService } from '@axe/application/ui/widget-layout.service';
import { WIDGET_HAND_RAIL } from '@axe/application/ui/widget-place';
import { Network } from '@axe/core/network/network';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card, CardState } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { characterHolderOf, handLocationOf } from '@axe/domain/card/hand-location';
import type { HandReveal } from '@axe/domain/card/hand-reveal';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { DOCK_TOOL_COLUMN_MOST_PX } from '@axe/domain/ui/panel-dock';
import { HandDragService } from '@axe/features/card/hand-rail/hand-drag.service';
import { fitHandFanOptions, handFanWidthPx } from '@axe/features/card/hand-rail/hand-fan';
import { HandRailComponent } from '@axe/features/card/hand-rail/hand-rail.component';
import { HandSortPreferenceService } from '@axe/features/card/hand-rail/hand-sort-preference.service';
import { dockStandIns } from '@axe/testing/docked-stand-ins';
import { keepPlayersFromMaking, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { CardFacePreviewComponent } from '@axe/ui/components/card-face-preview/card-face-preview.component';
import { ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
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

  it('opens in the middle across the table beside panels docked at the sides', async () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    dockStandIns({ left: 300, right: 200 });
    TestBed.inject(HandRailService).open();
    fixture.detectChanges();
    await fixture.whenStable();
    const rail = fixture.nativeElement.querySelector('.hand-rail') as HTMLElement;

    expect(rail.style.left).toBe(`${300 + (780 - rail.offsetWidth) / 2}px`);
    vi.restoreAllMocks();
  });

  it('opens where a hand last put it in this browser', async () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    const layout = TestBed.inject(WidgetLayoutService);
    layout.remember(WIDGET_HAND_RAIL, { left: 400, top: 500 });
    TestBed.inject(HandRailService).open();
    fixture.detectChanges();
    await fixture.whenStable();
    const rail = fixture.nativeElement.querySelector('.hand-rail') as HTMLElement;

    expect([rail.style.left, rail.style.top]).toEqual(['400px', '500px']);
    layout.forget(WIDGET_HAND_RAIL);
    vi.restoreAllMocks();
  });

  describe('docked in a column', () => {
    function dockRailAt(side: 'left' | 'top'): void {
      TestBed.inject(HandRailService).open();
      fixture.detectChanges();
      const dock = fixture.debugElement.query(By.directive(ToolDockDirective)).injector.get(ToolDockDirective);
      dock.docking.set({ spot: { side, order: 1 }, before: { left: 0, top: 0, width: 300, height: 200 } });
      fixture.detectChanges();
    }

    function fanWidth(): number {
      return parseFloat((fixture.nativeElement.querySelector('[data-testid="hand-fan"]') as HTMLElement).style.width);
    }

    beforeEach(() => {
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
      for (let i = 0; i < 12; i++) makeCard(handLocationOf('me'));
    });

    afterEach(() => vi.restoreAllMocks());

    it('fans the hand out across the column where it stands beside a panel', () => {
      dockStandIns({ left: 200 });
      dockRailAt('left');

      expect(fanWidth()).toBe(handFanWidthPx(fitHandFanOptions(200)));
      expect(fanWidth()).toBeLessThan(handFanWidthPx(fitHandFanOptions(1280 - 200)));
    });

    it('fans the hand out as wide as a column of tools alone may be, which takes its width from the rail', () => {
      dockRailAt('left');

      expect(fanWidth()).toBe(handFanWidthPx(fitHandFanOptions(DOCK_TOOL_COLUMN_MOST_PX)));
    });

    it('fans the hand out across the table in a band beside a panel', () => {
      dockStandIns({ left: 200, top: 120 });
      dockRailAt('top');

      expect(fanWidth()).toBe(handFanWidthPx(fitHandFanOptions(1280 - 200)));
    });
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

  it('lays the words on the front over a card of your own hand, and never those on its back', async () => {
    PeerCursor.myCursor.userId = 'back-reader';
    const front = ImageStorage.instance.add('hand-rail-words-front.png');
    const card = Card.create('札', front.identifier, 'back.png');
    card.faceText = '宝の地図';
    card.backText = '罠';
    card.toHand('back-reader');
    TestBed.inject(HandRailService).open();

    try {
      fixture.detectChanges();
      await fixture.whenStable();
      const preview = fixture.debugElement.query(By.directive(CardFacePreviewComponent));
      (preview.componentInstance as unknown as { onImageLoad(image: HTMLImageElement): void }).onImageLoad({
        naturalWidth: 200,
        naturalHeight: 300,
      } as HTMLImageElement);
      fixture.detectChanges();

      expect(card.isVisible).toBe(true);
      expect((preview.nativeElement as HTMLElement).textContent).toContain('宝の地図');
      expect((preview.nativeElement as HTMLElement).textContent).not.toContain('罠');
    } finally {
      card.destroy();
      ImageStorage.instance.delete(front.identifier);
    }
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
      const targets = () => (component as unknown as { giveTargets: () => { holder: string }[] }).giveTargets();
      const linked = vi.spyOn(Network, 'peerIds', 'get').mockReturnValue([]);
      const networkVersion = TestBed.inject(ObjectChangeService).networkVersion;
      networkVersion.update((version) => version + 1);
      expect(targets()).toEqual([]);

      linked.mockReturnValue(['peer-other']);
      networkVersion.update((version) => version + 1);

      expect(targets().map((hand) => hand.holder)).toEqual(['other']);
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

    it('offers no button to a player the room keeps from making things, as the stack it lays is a thing made', async () => {
      sitAsPlayerInRoom('discarder');
      held(1);
      keepPlayersFromMaking(true);
      try {
        await openTheRail();
        expect(discardAll()).toBeNull();

        keepPlayersFromMaking(false);
        fixture.detectChanges();
        expect(discardAll()).not.toBeNull();
      } finally {
        keepPlayersFromMaking(false);
      }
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

  describe('working the hand of a character', () => {
    const made: { destroy(): void }[] = [];

    function piece(owner: string): GameCharacter {
      const goblin = GameCharacter.create('ゴブリン', 1, '');
      goblin.setLocation('common');
      goblin.owner = owner;
      goblin.handHeld = '1';
      made.push(goblin);
      return goblin;
    }

    async function draw(): Promise<void> {
      fixture.detectChanges();
      await fixture.whenStable();
    }

    function shown(testId: string): HTMLElement | null {
      return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
    }

    beforeEach(() => {
      PeerCursor.myCursor.userId = 'railer';
      vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null!);
    });

    afterEach(() => {
      for (const object of made.splice(0)) object.destroy();
      TestBed.inject(CardHandsService).chooseRailHolder('');
      vi.restoreAllMocks();
    });

    it('offers no choice of hand while this seat works its own alone', async () => {
      piece('someone-else');
      TestBed.inject(HandRailService).open();
      await draw();

      expect(shown('hand-whose')).toBeNull();
    });

    it('turns to the hand of a piece this seat owns, named in its title, and shows and lays down that hand', async () => {
      const goblin = piece('railer');
      const holder = characterHolderOf(goblin.identifier);
      const own = makeCard(handLocationOf('railer'));
      const theirs = makeCard(handLocationOf(holder));
      theirs.state = CardState.BACK;
      made.push(own, theirs);
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      TestBed.inject(HandRailService).open();
      await draw();

      shown('hand-whose')!.click();
      open.mock.calls[0][1].find((action) => action.name === 'ゴブリン')!.action!();
      await draw();

      expect(component.cards()).toEqual([theirs]);
      expect(shown('hand-title-character')!.textContent).toContain('ゴブリン');

      (component as unknown as { revealCard(card: Card): void }).revealCard(theirs);
      expect(theirs.isFront).toBe(true);

      ask.mockResolvedValue(true);
      await (component as unknown as { discardHand(): Promise<void> }).discardHand();
      expect(theirs.location.name).toBe('table');
      expect(own.location.name).toBe(handLocationOf('railer'));
      const stack = ObjectStore.instance.getObjects<CardStack>(CardStack).find((each) => each.cards.includes(theirs));
      if (stack) made.push(stack);
    });
  });

  describe('showing the hand to everyone', () => {
    const made: { destroy(): void }[] = [];

    function held(state: CardState, handOrder: number): Card {
      const card = makeCard(handLocationOf('revealer'));
      card.state = state;
      card.handOrder = handOrder;
      made.push(card);
      return card;
    }

    async function draw(): Promise<void> {
      fixture.detectChanges();
      await fixture.whenStable();
    }

    async function openTheRail(): Promise<void> {
      TestBed.inject(HandRailService).open();
      await draw();
    }

    async function roomShows(reveal: HandReveal): Promise<void> {
      Config.instance.handReveal = reveal;
      TestBed.inject(ObjectChangeService).notifyChanged('Config');
      await draw();
    }

    async function hover(card: Card | null): Promise<void> {
      (component as unknown as { setHovered(card: Card | null): void }).setHovered(card);
      await draw();
    }

    function shown(testId: string): HTMLButtonElement | null {
      return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
    }

    beforeEach(() => {
      // A hand of its own, as cards earlier tests left in the hand of 'me' would count in it.
      PeerCursor.myCursor.userId = 'revealer';
      vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null!);
    });

    afterEach(() => {
      for (const object of made.splice(0)) object.destroy();
      const config = ObjectStore.instance.get('Config');
      if (config) ObjectStore.instance.remove(config);
      Config.forget();
      vi.restoreAllMocks();
    });

    it('marks a card shown from the hand, and offers to hide it again and to show one still hidden', async () => {
      const open = held(CardState.FRONT, 1);
      const closed = held(CardState.BACK, 2);
      await openTheRail();

      expect(fixture.nativeElement.querySelectorAll('[data-testid="hand-card-revealed"]')).toHaveLength(1);
      await hover(open);
      expect([shown('hand-card-reveal'), shown('hand-card-hide')]).toEqual([null, expect.anything()]);

      shown('hand-card-hide')!.click();
      await draw();
      expect(open.isFront).toBe(false);
      expect(fixture.nativeElement.querySelector('[data-testid="hand-card-revealed"]')).toBeNull();

      await hover(closed);
      shown('hand-card-reveal')!.click();
      await draw();
      expect([closed.isFront, closed.location.name]).toEqual([true, handLocationOf('revealer')]);
    });

    it('offers no hiding where every hand is shown, and no showing where none is', async () => {
      const card = held(CardState.FRONT, 1);
      await openTheRail();
      expect([shown('hand-reveal-all'), shown('hand-hide-all')]).toEqual([expect.anything(), expect.anything()]);

      await roomShows('all');
      expect([shown('hand-reveal-all'), shown('hand-hide-all')]).toEqual([expect.anything(), null]);
      await hover(card);
      expect([shown('hand-card-reveal'), shown('hand-card-hide')]).toEqual([null, null]);

      card.state = CardState.BACK;
      TestBed.inject(ObjectChangeService).notifyChanged(card.identifier);
      await roomShows('none');
      expect([shown('hand-reveal-all'), shown('hand-hide-all')]).toEqual([null, null]);
      expect([shown('hand-card-reveal'), shown('hand-card-hide')]).toEqual([null, null]);
    });

    it('asks before showing the whole hand, and shows nothing when the reader thinks better of it', async () => {
      const cards = [held(CardState.BACK, 1), held(CardState.BACK, 2)];
      await openTheRail();

      shown('hand-reveal-all')!.click();
      await fixture.whenStable();
      expect(ask).toHaveBeenCalledOnce();
      expect(String(ask.mock.calls[0][0])).toContain('2');
      expect(cards.some((card) => card.isFront)).toBe(false);

      ask.mockResolvedValue(true);
      shown('hand-reveal-all')!.click();
      await fixture.whenStable();
      await draw();
      expect(cards.every((card) => card.isFront)).toBe(true);
      expect(shown('hand-reveal-all')!.disabled).toBe(true);

      shown('hand-hide-all')!.click();
      await draw();
      expect(cards.some((card) => card.isFront)).toBe(false);
      expect(ask).toHaveBeenCalledTimes(2);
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

    it('stops carrying a card that leaves the hand while it is carried, and lays it as the others once it is back', async () => {
      const drag = TestBed.inject(HandDragService);
      const element = fixture.nativeElement.querySelector('.hand-card') as HTMLElement;
      const at = (x: number) => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: 50 });
      const moved = async () => {
        TestBed.inject(ObjectChangeService).notifyChanged(card.identifier);
        fixture.detectChanges();
        await fixture.whenStable();
      };
      element.dispatchEvent(new PointerEvent('pointerdown', at(10)));
      element.dispatchEvent(new PointerEvent('pointermove', at(60)));
      expect(drag.card()).toBe(card);

      card.toHand('other');
      await moved();
      expect(drag.card()).toBeNull();
      card.toHand('me');
      await moved();

      expect(fixture.nativeElement.querySelector('.hand-card').classList).not.toContain('opacity-40');
    });

    it('lays nothing once the card has left the hand while the choice was open', () => {
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      dropOntoTheTable();
      card.toHand('other');

      open.mock.calls[0][1][0].action!();

      expect(card.location.name).toBe(handLocationOf('other'));
    });
  });

  describe('dragging a card onto the list of everyone’s hands', () => {
    const made: { destroy(): void }[] = [];
    let card: Card;
    let list: HTMLElement;
    const ownElementFromPoint = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
    const ownElementsFromPoint = Object.getOwnPropertyDescriptor(document, 'elementsFromPoint');

    beforeEach(async () => {
      for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) {
        if (cursor !== PeerCursor.myCursor && cursor.userId !== 'me') ObjectStore.instance.delete(cursor, false);
      }
      const other = new PeerCursor();
      other.userId = 'other';
      other.peerId = 'peer-other';
      other.name = 'あいて';
      other.role = PeerRole.Player;
      other.initialize();
      made.push(other);
      vi.spyOn(Network, 'peerIds', 'get').mockReturnValue(['peer-other']);
      vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null!);
      card = makeCard(handLocationOf('me'));
      made.push(card);
      list = document.createElement('div');
      list.setAttribute('data-hand-overview', '');
      list.innerHTML = '<section data-hand-holder="me"></section><section data-hand-holder="other"></section><p></p>';
      document.body.appendChild(list);
      TestBed.inject(HandRailService).open();
      fixture.detectChanges();
      await fixture.whenStable();
    });

    afterEach(() => {
      if (ownElementFromPoint) Object.defineProperty(document, 'elementFromPoint', ownElementFromPoint);
      else delete (document as { elementFromPoint?: unknown }).elementFromPoint;
      if (ownElementsFromPoint) Object.defineProperty(document, 'elementsFromPoint', ownElementsFromPoint);
      else delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
      list.remove();
      for (const object of made.splice(0)) object.destroy();
      vi.restoreAllMocks();
    });

    function dropOver(element: Element): void {
      Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => element });
      Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: () => [element] });
      const tile = fixture.nativeElement.querySelector('.hand-card') as HTMLElement;
      const at = (x: number) => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: 50 });
      tile.dispatchEvent(new PointerEvent('pointerdown', at(10)));
      tile.dispatchEvent(new PointerEvent('pointermove', at(60)));
      tile.dispatchEvent(new PointerEvent('pointerup', at(60)));
    }

    it('gives the card to the other hand it is let go of over, and asks nothing of how it lies', () => {
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);

      dropOver(list.querySelector('[data-hand-holder="other"]')!);

      expect(card.location.name).toBe(handLocationOf('other'));
      expect(open).not.toHaveBeenCalled();
    });

    it('does nothing let go of over this seat’s own hand, or over the list outside its hands', () => {
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      const faceAt = vi.spyOn(TestBed.inject(TablePickService), 'faceAt');

      dropOver(list.querySelector('[data-hand-holder="me"]')!);
      dropOver(list.querySelector('p')!);

      expect(card.location.name).toBe(handLocationOf('me'));
      expect(open).not.toHaveBeenCalled();
      expect(faceAt).not.toHaveBeenCalled();
    });
  });

  describe('laying the hand out', () => {
    const made: Card[] = [];
    let sort: HandSortPreferenceService;
    const ownElementsFromPoint = Object.getOwnPropertyDescriptor(document, 'elementsFromPoint');

    function trump(code: string, handOrder: number): Card {
      const card = Card.create(code, `./assets/images/trump/${code}.webp`, 'back.png');
      card.toHand('sorter', handOrder);
      made.push(card);
      return card;
    }

    async function openTheRail(): Promise<void> {
      TestBed.inject(HandRailService).open();
      fixture.detectChanges();
      await fixture.whenStable();
    }

    function railedNames(): string[] {
      return [...fixture.nativeElement.querySelectorAll('.hand-card > div')].map(
        (face: Element) => face.getAttribute('title') ?? ''
      );
    }

    async function dragTheFirstCardToTheEndOfTheRail(): Promise<void> {
      const rail = fixture.nativeElement.querySelector('.hand-rail') as HTMLElement;
      Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: () => [rail] });
      const element = fixture.nativeElement.querySelector('.hand-card') as HTMLElement;
      const at = (x: number) => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: 50 });
      element.dispatchEvent(new PointerEvent('pointerdown', at(10)));
      element.dispatchEvent(new PointerEvent('pointermove', at(5000)));
      element.dispatchEvent(new PointerEvent('pointerup', at(5000)));
      fixture.detectChanges();
      await fixture.whenStable();
    }

    beforeEach(() => {
      localStorage.removeItem(STORAGE_KEYS.handSort);
      PeerCursor.myCursor.userId = 'sorter';
      sort = TestBed.inject(HandSortPreferenceService);
      sort.setSort('manual');
    });

    afterEach(() => {
      if (ownElementsFromPoint) Object.defineProperty(document, 'elementsFromPoint', ownElementsFromPoint);
      else delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
      for (const card of made.splice(0)) card.destroy();
      localStorage.removeItem(STORAGE_KEYS.handSort);
      vi.restoreAllMocks();
    });

    it('lays the hand out the way picked, and shows the order arranged by hand again when that is picked', async () => {
      const kingOfSpades = trump('s13', 1);
      const aceOfClubs = trump('c01', 2);
      const fiveOfHearts = trump('h05', 3);
      await openTheRail();
      expect(railedNames()).toEqual(['s13', 'c01', 'h05']);

      sort.setSort('suit');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(railedNames()).toEqual(['c01', 'h05', 's13']);
      expect(component.cards()).toEqual([kingOfSpades, aceOfClubs, fiveOfHearts]);
      expect([kingOfSpades, aceOfClubs, fiveOfHearts].map((card) => card.handOrder)).toEqual([1, 2, 3]);

      sort.setSort('manual');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(railedNames()).toEqual(['s13', 'c01', 'h05']);
    });

    it('offers the ways from its button and keeps the one picked in this browser', async () => {
      trump('s13', 1);
      trump('c01', 2);
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      await openTheRail();

      (fixture.nativeElement.querySelector('[data-testid="hand-sort"]') as HTMLButtonElement).click();
      open.mock.calls[0][1][2].action!();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(sort.sort()).toBe('rank');
      expect(localStorage.getItem(STORAGE_KEYS.handSort)).toBe('rank');
      expect(railedNames()).toEqual(['c01', 's13']);
    });

    it('rearranges the hand by a drag along the rail only while it is laid out as arranged by hand', async () => {
      const kingOfSpades = trump('s13', 1);
      const aceOfClubs = trump('c01', 2);
      sort.setSort('suit');
      await openTheRail();

      await dragTheFirstCardToTheEndOfTheRail();

      expect([kingOfSpades.handOrder, aceOfClubs.handOrder]).toEqual([1, 2]);
      expect(railedNames()).toEqual(['c01', 's13']);

      sort.setSort('manual');
      fixture.detectChanges();
      await fixture.whenStable();
      await dragTheFirstCardToTheEndOfTheRail();

      expect(component.cards()).toEqual([aceOfClubs, kingOfSpades]);
    });

    it('plays the card the buttons stand on, wherever the way picked has put it', async () => {
      const kingOfSpades = trump('s13', 1);
      const aceOfClubs = trump('c01', 2);
      vi.spyOn(TestBed.inject(TableFocusService), 'focusOn').mockImplementation(() => undefined);
      sort.setSort('suit');
      await openTheRail();

      (fixture.nativeElement.querySelector('.hand-card') as HTMLElement).dispatchEvent(
        new PointerEvent('pointerenter')
      );
      fixture.detectChanges();
      await fixture.whenStable();
      (fixture.nativeElement.querySelector('.hand-card button') as HTMLButtonElement).click();

      expect(aceOfClubs.location.name).toBe('table');
      expect(kingOfSpades.location.name).toBe(handLocationOf('sorter'));
    });
  });

  it('looks for the card just played where it stands, through the table focus', () => {
    const card = makeCard(handLocationOf('me'));
    const focusOn = vi.spyOn(TestBed.inject(TableFocusService), 'focusOn').mockImplementation(() => undefined);

    (component as unknown as { playFaceUp: (c: Card) => void }).playFaceUp(card);

    expect(focusOn).toHaveBeenCalledWith(card);
  });
});
