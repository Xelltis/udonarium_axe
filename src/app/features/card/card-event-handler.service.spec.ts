import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { objectChanged$ } from '@axe/core/sync/object-event-extension';
import { lazyLoadsSettled } from '@axe/core/util/lazy-loads';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';
import { CardEventHandlerService } from '@axe/features/card/card-event-handler.service';
import { HandDragService } from '@axe/features/card/hand-rail/hand-drag.service';
import { HandDragGhostComponent } from '@axe/features/card/hand-rail/hand-drag-ghost.component';
import { PanelWindowService } from '@axe/features/panels/panel-window.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('CardEventHandlerService', () => {
  let stack: CardStack;
  let other: PeerCursor;

  beforeEach(() => {
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.inject(CardEventHandlerService);
    other = new PeerCursor();
    other.userId = 'player-1';
    other.role = PeerRole.Player;
    other.initialize();
    stack = CardStack.create('山札');
    stack.owner = 'player-1';
  });

  afterEach(() => {
    stack.destroy();
    other.destroy();
  });

  function makeGuest(): void {
    other.role = PeerRole.Guest;
    objectChanged$.emit({ identifier: other.identifier, aliasName: other.aliasName, isSendFromSelf: false });
  }

  it('lets go, on the game master’s screen, of a deck a seat made a guest was looking through', () => {
    PeerCursor.myCursor.role = PeerRole.GameMaster;

    makeGuest();

    expect(stack.owner).toBe('');
  });

  it('leaves it to the game master, writing nothing from a player’s screen', () => {
    PeerCursor.myCursor.role = PeerRole.Player;

    makeGuest();

    expect(stack.owner).toBe('player-1');
  });
});

describe('CardEventHandlerService and the card carried out of a hand', () => {
  const archiver = { addDropTarget: vi.fn(), removeDropTarget: vi.fn() };
  let front: ImageFile;
  let back: ImageFile;
  let held: Card;

  /** Opens a window of its own as a list of the hands moved out would stand in, and hands back its page. */
  function windowOfItsOwn(): Document {
    const page = document.implementation.createHTMLDocument('hands');
    const opened = { document: page, closed: false, focus: vi.fn(), addEventListener: vi.fn(), close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(opened as unknown as Window);
    TestBed.inject(PanelWindowService).popOut({ key: 'room:handOverview', open: () => undefined, restore: vi.fn() });
    return page;
  }

  function ghostIn(page: ParentNode): HTMLElement | null {
    return page.querySelector<HTMLElement>('[data-testid="hand-drag-ghost"]');
  }

  beforeEach(() => {
    AttachedDocuments.reset(document);
    front = ImageStorage.instance.add('card-event-ghost-front.png');
    back = ImageStorage.instance.add('card-event-ghost-back.png');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.role = PeerRole.Player;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS, { provide: FileArchiver, useValue: archiver }] });
    TestBed.inject(CardEventHandlerService);
    held = Card.create('剣', front.identifier, back.identifier);
    held.toHand('them');
  });

  afterEach(() => {
    TestBed.inject(HandDragService).end();
    TestBed.inject(PanelWindowService).closeAll();
    held.destroy();
    ImageStorage.instance.delete(front.identifier);
    ImageStorage.instance.delete(back.identifier);
    vi.restoreAllMocks();
    AttachedDocuments.reset(document);
    PeerCursor.myCursor = null!;
  });

  it('draws it in the window it is carried over, showing the side the reader is shown there, and not in the app’s own page', async () => {
    const own = TestBed.createComponent(HandDragGhostComponent);
    own.detectChanges();
    const page = windowOfItsOwn();
    const drag = TestBed.inject(HandDragService);

    drag.begin(held, 'them', 40, 50, page);
    TestBed.tick();
    await lazyLoadsSettled();
    TestBed.tick();

    expect(ghostIn(page)?.dataset['side']).toBe('back');
    expect(ghostIn(page)?.querySelector('img')?.getAttribute('src')).toBe(back.url);
    expect(ghostIn(own.nativeElement as HTMLElement)).toBeNull();

    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
    TestBed.tick();
    expect(ghostIn(page)?.dataset['side']).toBe('front');

    drag.end();
    TestBed.tick();
    expect(ghostIn(page)).toBeNull();
    own.destroy();
  });

  it('puts no ghost in a window a card was let go of over before the ghost arrived', async () => {
    const page = windowOfItsOwn();
    const drag = TestBed.inject(HandDragService);

    drag.begin(held, 'them', 40, 50, page);
    TestBed.tick();
    drag.end();
    TestBed.tick();
    await lazyLoadsSettled();
    TestBed.tick();

    expect(page.querySelector('hand-drag-ghost')).toBeNull();
  });

  it('leaves the app’s own page to the app’s own ghost, putting none of its own there', () => {
    const own = TestBed.createComponent(HandDragGhostComponent);
    own.detectChanges();

    TestBed.inject(HandDragService).begin(held, 'them', 40, 50, document);
    TestBed.tick();
    own.detectChanges();

    expect(document.querySelectorAll('[data-testid="hand-drag-ghost"]')).toHaveLength(1);
    expect(ghostIn(own.nativeElement as HTMLElement)?.dataset['side']).toBe('back');
    own.destroy();
  });
});
