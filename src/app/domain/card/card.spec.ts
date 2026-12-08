import { TestBed } from '@angular/core/testing';
import { Network } from '@axe/core/network/network';
import { IPeerContext } from '@axe/core/network/peer-context';
import { resetPeerContextProvider, setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ImageFile } from '@axe/core/storage/image-file';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card, CardState } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

describe('Card', () => {
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = ObjectStore.instance;
    // Clear any existing objects from previous tests
  });

  afterEach(() => {
    // Cleanup after each test
    vi.clearAllMocks();
  });

  describe('create()', () => {
    it('should create a card with name, images, and size', () => {
      const card = Card.create('Test Card', 'front.png', 'back.png', 2);

      expect(card).toBeTruthy();
      expect(card.name).toBe('Test Card');
      expect(card.size).toBe(2);
    });

    it('should create card with default size of 2', () => {
      const card = Card.create('Test', 'front.png', 'back.png');

      expect(card.size).toBe(2);
    });

    it('should create card with custom identifier', () => {
      const card = Card.create('Test', 'front.png', 'back.png', 2, 'custom-id');

      expect(card.identifier).toBe('custom-id');
    });

    it('should create face text fields with compatible defaults', () => {
      const card = Card.create('Test', 'front.png', 'back.png');
      expect(card.faceText).toBe('');
      expect(card.faceFontSize).toBe(18);
      expect(card.commonDataElement!.getFirstElementByName('text')!.type).toBe('note');
      expect(card.commonDataElement!.getFirstElementByName('text')!.currentValue).toBe('');
    });

    it('should lazily add missing face text fields to legacy cards', () => {
      const card = new Card();
      card.createDataElements();
      expect(card.faceText).toBe('');
      card.faceText = 'Legacy text';
      card.faceFontSize = 42;
      expect(card.faceText).toBe('Legacy text');
      expect(card.faceFontSize).toBe(42);
      expect(card.commonDataElement!.getFirstElementByName('text')!.type).toBe('note');
      expect(card.commonDataElement!.getFirstElementByName('text')!.identifier).toBe(`text_${card.identifier}`);
      expect(card.commonDataElement!.getFirstElementByName('fontsize')!.identifier).toBe(`fontsize_${card.identifier}`);
    });

    it('should keep the note value and its current value in step', () => {
      const card = Card.create('Test', 'front.png', 'back.png');
      try {
        card.faceText = 'written later';
        const element = card.commonDataElement!.getFirstElementByName('text')!;
        expect(element.value).toBe('written later');
        expect(element.currentValue).toBe('written later');
      } finally {
        card.destroy();
      }
    });

    it('should normalize invalid face font sizes', () => {
      const card = Card.create('Test', 'front.png', 'back.png');
      card.faceFontSize = Number.NaN;
      expect(card.faceFontSize).toBe(Card.DEFAULT_FACE_FONT_SIZE);
      card.faceFontSize = 999;
      expect(card.faceFontSize).toBe(120);
    });

    it('should add card to object store', () => {
      const card = Card.create('Test', 'front.png', 'back.png');

      expect(store.get(card.identifier)).toBe(card);
    });

    it('should create front and back image data elements', () => {
      const card = Card.create('Test', 'front.png', 'back.png');

      const frontElement = card.imageDataElement!.getFirstElementByName('front');
      const backElement = card.imageDataElement!.getFirstElementByName('back');

      expect(frontElement).toBeTruthy();
      expect(backElement).toBeTruthy();
      expect(frontElement!.value).toBe('front.png');
      expect(backElement!.value).toBe('back.png');
    });
  });

  describe('face text compatibility', () => {
    it('reads text and font size from a Fly-compatible card XML', () => {
      const restored = ObjectSerializer.instance.parseXml(`<card state="0">
        <data name="card">
          <data name="image"><data name="imageIdentifier" type="image"></data></data>
          <data name="common">
            <data name="name">Information</data>
            <data name="size">2</data>
            <data name="fontsize">24</data>
            <data name="text" type="note">First line\nSecond line</data>
            <data name="color" type="color">#555555</data>
          </data>
          <data name="detail"></data>
        </data>
      </card>`) as Card;

      expect(restored.faceText).toBe('First line\nSecond line');
      expect(restored.faceFontSize).toBe(24);
      expect(restored.commonDataElement!.getFirstElementByName('color')?.value).toBe('#555555');
    });

    it('round-trips face text through XML', () => {
      const card = Card.create('Information', 'front.png', 'back.png');
      card.faceText = 'Sword & shield\n|剣《つるぎ》';
      card.faceFontSize = 32;
      // happy-dom's XML parser rejects attribute names containing dots, so remove only location data.
      // The assertion still verifies that every card-specific face value survives the round trip.
      const xml = card.toXml().replace(/location\.[a-z]+="[^"]*"\s*/g, '');
      for (const object of store.getObjects()) store.delete(object, false);
      store.clearDeleteHistory();

      const restored = ObjectSerializer.instance.parseXml(xml) as Card;

      expect(restored.faceText).toBe('Sword & shield\n|剣《つるぎ》');
      expect(restored.faceFontSize).toBe(32);
    });
  });

  describe('aliasName', () => {
    it('should return "card"', () => {
      const card = new Card();
      expect(card.aliasName).toBe('card');
    });
  });

  describe('state management', () => {
    it('should initialize with FRONT state', () => {
      const card = new Card();
      expect(card.state).toBe(CardState.FRONT);
    });

    it('should have isFront true when state is FRONT', () => {
      const card = new Card();
      card.state = CardState.FRONT;

      expect(card.isFront).toBe(true);
    });

    it('should have isFront false when state is BACK', () => {
      const card = new Card();
      card.state = CardState.BACK;

      expect(card.isFront).toBe(false);
    });

    it('should change state with faceUp()', () => {
      const card = new Card();
      card.state = CardState.BACK;
      card.owner = 'user123';

      card.faceUp();

      expect(card.state).toBe(CardState.FRONT);
      expect(card.owner).toBe('');
    });

    it('should change state with faceDown()', () => {
      const card = new Card();
      card.state = CardState.FRONT;
      card.owner = 'user123';

      card.faceDown();

      expect(card.state).toBe(CardState.BACK);
      expect(card.owner).toBe('');
    });

    it('should clear owner when facing up', () => {
      const card = Card.create('Test', 'front.png', 'back.png');
      card.owner = 'user123';

      card.faceUp();

      expect(card.owner).toBe('');
      expect(card.hasOwner).toBe(false);
    });

    it('should clear owner when facing down', () => {
      const card = Card.create('Test', 'front.png', 'back.png');
      card.owner = 'user123';

      card.faceDown();

      expect(card.owner).toBe('');
      expect(card.hasOwner).toBe(false);
    });
  });

  describe('lock functionality', () => {
    it('should initialize with isLock false', () => {
      const card = new Card();
      expect(card.isLock).toBe(false);
    });

    it('should allow setting isLock', () => {
      const card = new Card();
      card.isLock = true;

      expect(card.isLock).toBe(true);
    });

    it('should initialize with dispLockMark true', () => {
      const card = new Card();
      expect(card.dispLockMark).toBe(true);
    });

    it('should allow hiding lock mark', () => {
      const card = new Card();
      card.dispLockMark = false;

      expect(card.dispLockMark).toBe(false);
    });
  });

  describe('owner management', () => {
    it('should initialize without owner', () => {
      const card = new Card();
      expect(card.owner).toBe('');
      expect(card.hasOwner).toBe(false);
    });

    it('should detect when card has owner', () => {
      const card = new Card();
      card.owner = 'user123';

      expect(card.hasOwner).toBe(true);
    });

    it('should return empty ownerName when no owner', () => {
      const card = new Card();

      expect(card.ownerName).toBe('');
    });

    it('should detect owner online status when owner exists', () => {
      const card = new Card();
      card.owner = 'user123';

      vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([
        { userId: 'user123', isOpen: true } as IPeerContext,
      ]);

      expect(card.ownerIsOnline).toBe(true);
    });

    it('should detect owner offline status', () => {
      const card = new Card();
      card.owner = 'user123';

      vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([
        { userId: 'user123', isOpen: false } as IPeerContext,
      ]);

      expect(card.ownerIsOnline).toBe(false);
    });

    it('should return false for ownerIsOnline when no owner', () => {
      const card = new Card();

      expect(card.ownerIsOnline).toBe(false);
    });

    it('should detect if card is in current user hand', () => {
      const card = new Card();
      const mockUserId = 'current-user';

      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId: mockUserId } as IPeerContext);
      card.owner = mockUserId;

      expect(card.isPeeking).toBe(true);
    });

    it('should return false for isPeeking when owned by different user', () => {
      const card = new Card();

      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId: 'user1' } as IPeerContext);
      card.owner = 'user2';

      expect(card.isPeeking).toBe(false);
    });
  });

  describe('hand', () => {
    it('moves a card into a hand face down, and out of its owners keeping', () => {
      const card = new Card();
      card.state = CardState.FRONT;
      card.owner = 'me';

      card.toHand('me');

      expect(card.location.name).toBe('hand:me');
      expect(card.state).toBe(CardState.BACK);
      expect(card.owner).toBe('');
    });

    it('moves a card into a hand face up, shown to everyone, where asked, and still out of its owners keeping', () => {
      const card = new Card();
      card.state = CardState.BACK;
      card.owner = 'me';

      card.toHand('other', 7, true);

      expect([card.location.name, card.state, card.owner, card.handOrder]).toEqual([
        'hand:other',
        CardState.FRONT,
        '',
        7,
      ]);
    });

    it('puts a card played face up back on the table', () => {
      const card = new Card();
      card.toHand('me');

      card.playFaceUp();

      expect(card.location.name).toBe('table');
      expect(card.state).toBe(CardState.FRONT);
      expect(card.isInAnyHand).toBe(false);
    });

    it('puts one played face down back still hidden', () => {
      const card = new Card();
      card.toHand('me');

      card.playFaceDown();

      expect(card.location.name).toBe('table');
      expect(card.state).toBe(CardState.BACK);
      expect(card.owner).toBe('');
    });

    it('leaves it where it was before it went into the hand', () => {
      const card = new Card();
      card.location.x = 320;
      card.location.y = 240;

      card.toHand('me');
      card.playFaceUp();

      expect(card.location.x).toBe(320);
      expect(card.location.y).toBe(240);
    });
  });

  describe('visibility', () => {
    it('should be visible when in hand', () => {
      const card = new Card();

      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId: 'user1' } as IPeerContext);
      card.owner = 'user1';

      expect(card.isVisible).toBe(true);
    });

    it('should be visible when face up', () => {
      const card = new Card();
      card.state = CardState.FRONT;

      expect(card.isVisible).toBe(true);
    });

    it('a card in your own hand can be seen', () => {
      const card = new Card();
      card.state = CardState.BACK;

      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId: 'me' } as IPeerContext);
      card.toHand('me');

      expect(card.isInMyHand).toBe(true);
      expect(card.isVisible).toBe(true);
    });

    it('one in somebody elses cannot', () => {
      const card = new Card();

      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId: 'me' } as IPeerContext);
      card.toHand('other');

      expect(card.isInMyHand).toBe(false);
      expect(card.isInAnyHand).toBe(true);
      expect(card.isVisible).toBe(false);
    });

    it('one shown from somebody elses hand can, its front and its words alike', () => {
      const card = Card.create('切り札', 'front.webp', 'back.webp');
      card.faceText = '表の文字';
      card.backText = '裏の文字';

      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId: 'me' } as IPeerContext);
      card.toHand('other', 1, true);

      expect([card.isInMyHand, card.isVisible]).toEqual([false, true]);
      expect([card.wordsShownOn(), card.wordsShownOn('front')]).toEqual(['表の文字', '表の文字']);
      card.destroy();
    });

    it('should not be visible when face down and not in hand', () => {
      const card = new Card();
      card.state = CardState.BACK;
      card.owner = '';

      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId: 'someone' } as IPeerContext);
      expect(card.isVisible).toBe(false);
    });

    it('should use front image when visible', () => {
      const card = Card.create('Test', 'front.png', 'back.png');
      card.state = CardState.FRONT;

      const image = card.imageFile;
      expect(image).toBe(card.frontImage ?? ImageFile.Empty);
    });

    it('should use back image when not visible', () => {
      const card = Card.create('Test', 'front.png', 'back.png');
      card.state = CardState.BACK;
      card.owner = '';

      const image = card.imageFile;
      expect(image).toBe(card.backImage ?? ImageFile.Empty);
    });
  });

  describe('rotation and z-index', () => {
    it('should initialize with rotate 0', () => {
      const card = new Card();
      expect(card.rotate).toBe(0);
    });

    it('should allow setting rotation', () => {
      const card = new Card();
      card.rotate = 90;

      expect(card.rotate).toBe(90);
    });

    it('should initialize with zindex 0', () => {
      const card = new Card();
      expect(card.zindex).toBe(0);
    });

    it('should allow setting z-index', () => {
      const card = new Card();
      card.zindex = 5;

      expect(card.zindex).toBe(5);
    });
  });

  describe('size management', () => {
    it('should allow changing size', () => {
      const card = Card.create('Test', 'front.png', 'back.png', 2);

      card.size = 3;

      expect(card.size).toBe(3);
    });

    it('should get size from common data', () => {
      const card = Card.create('Test', 'front.png', 'back.png', 4);

      expect(card.size).toBe(4);
    });
  });

  describe('overview dimensions', () => {
    it('should have default overViewWidth of 250', () => {
      const card = new Card();
      expect(card.overViewWidth).toBe(250);
    });

    it('should allow setting overViewWidth', () => {
      const card = new Card();
      card.overViewWidth = 300;

      expect(card.overViewWidth).toBe(300);
    });

    it('should have default overViewMaxHeight of 250', () => {
      const card = new Card();
      expect(card.overViewMaxHeight).toBe(250);
    });

    it('should allow setting overViewMaxHeight', () => {
      const card = new Card();
      card.overViewMaxHeight = 400;

      expect(card.overViewMaxHeight).toBe(400);
    });
  });

  describe('who may read its front', () => {
    const seat = (userId: string) =>
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId } as IPeerContext);
    let made: Card[];
    const card = (state: CardState, owner = '') => {
      const made1 = Card.create('札', 'front.png', 'back.png');
      made1.state = state;
      made1.owner = owner;
      made.push(made1);
      return made1;
    };

    let cursorBefore: PeerCursor;

    beforeEach(() => {
      made = [];
      cursorBefore = PeerCursor.myCursor;
      PeerCursor.myCursor = null!;
      seat('me');
    });

    afterEach(() => {
      for (const each of made) each.destroy();
      PeerCursor.myCursor = cursorBefore;
      vi.restoreAllMocks();
    });

    it('opens to a seat a card that shows it its face, lying on its own', () => {
      const inMyHand = card(CardState.BACK);
      inMyHand.toHand('me');
      expect(card(CardState.FRONT).isFrontOpenTo(false)).toBe(true);
      expect(card(CardState.BACK, 'me').isFrontOpenTo(false)).toBe(true);
      expect(inMyHand.isFrontOpenTo(false)).toBe(true);
    });

    it('keeps from a seat one face down, one in another hand, and one another seat peeks at even face up', () => {
      const inTheirHand = card(CardState.BACK);
      inTheirHand.toHand('them');
      expect(card(CardState.BACK).isFrontOpenTo(false)).toBe(false);
      expect(inTheirHand.isFrontOpenTo(false)).toBe(false);
      expect(card(CardState.BACK, 'them').isFrontOpenTo(false)).toBe(false);
      expect(card(CardState.FRONT, 'them').isFrontOpenTo(false)).toBe(false);
    });

    it('keeps from a seat the front of every card inside a stack, face up or its own', () => {
      const stack = CardStack.create('山札');
      const faceUp = card(CardState.FRONT);
      stack.putOnBottom(faceUp);
      try {
        expect(faceUp.isFrontOpenTo(false)).toBe(false);
        faceUp.owner = 'me';
        expect(faceUp.isFrontOpenTo(false)).toBe(false);
        expect(faceUp.isFrontOpenTo(true)).toBe(true);
      } finally {
        stack.destroy();
      }
    });

    it('opens every front to a seat that sees what is kept back', () => {
      const inTheirHand = card(CardState.BACK);
      inTheirHand.toHand('them');
      expect(card(CardState.BACK).isFrontOpenTo(true)).toBe(true);
      expect(card(CardState.BACK, 'them').isFrontOpenTo(true)).toBe(true);
      expect(inTheirHand.isFrontOpenTo(true)).toBe(true);
    });
  });

  describe('a card another seat peeks at', () => {
    let cursorBefore: PeerCursor;

    beforeEach(() => {
      cursorBefore = PeerCursor.myCursor;
      PeerCursor.myCursor = null!;
    });

    afterEach(() => {
      PeerCursor.myCursor = cursorBefore;
      resetPeerContextProvider();
      vi.restoreAllMocks();
    });

    const among = (contexts: { userId: string; isOpen: boolean }[]) =>
      setPeerContextProvider({
        peerContext: { userId: 'me', isOpen: true } as IPeerContext,
        peerContexts: contexts as IPeerContext[],
        peerIds: [],
        peerId: 'me',
      });

    it('is theirs while they are connected, and nobody else’s', () => {
      const card = Card.create('札', 'front.png', 'back.png');
      card.state = CardState.BACK;
      card.owner = 'them';
      try {
        among([{ userId: 'them', isOpen: true }]);
        expect(card.isPeekedByAnother).toBe(true);

        among([{ userId: 'them', isOpen: false }]);
        expect(card.isPeekedByAnother).toBe(false);

        among([{ userId: 'me', isOpen: true }]);
        card.owner = 'me';
        expect(card.isPeekedByAnother).toBe(false);

        card.owner = '';
        expect(card.isPeekedByAnother).toBe(false);
      } finally {
        card.destroy();
      }
    });
  });

  describe('table visibility', () => {
    it('should detect when on table without parent', () => {
      const card = Card.create('Test', 'front.png', 'back.png');
      card.setLocation('table');

      expect(card.isVisibleOnTable).toBe(true);
    });

    it('should not be visible on table when in different location', () => {
      const card = Card.create('Test', 'front.png', 'back.png');
      card.setLocation('graveyard');

      expect(card.isVisibleOnTable).toBe(false);
    });
  });

  describe('CardState enum', () => {
    it('should have FRONT state', () => {
      expect(CardState.FRONT).toBeDefined();
    });

    it('should have BACK state', () => {
      expect(CardState.BACK).toBeDefined();
    });

    it('should have distinct values', () => {
      expect(CardState.FRONT).not.toBe(CardState.BACK);
    });
  });

  describe('isOwnedBy', () => {
    it('is true for the owner', () => {
      const card = new Card();
      card.owner = 'user-A';
      expect(card.isOwnedBy('user-A')).toBe(true);
    });

    it('is false for anybody else', () => {
      const card = new Card();
      card.owner = 'user-A';
      expect(card.isOwnedBy('user-B')).toBe(false);
    });

    it('is false for an empty id, which a card nobody holds has as its owner', () => {
      const card = new Card();
      expect(card.isOwnedBy('')).toBe(false);
    });
  });

  describe('played offline, where no connection hands this seat a user id', () => {
    let card: Card;

    beforeEach(() => {
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId: '', isOpen: false } as IPeerContext);
      PeerCursor.createMyCursor();
      card = Card.create('伏せ札', 'front.png', 'back.png');
      card.state = CardState.BACK;
    });

    afterEach(() => {
      vi.restoreAllMocks();
      card.destroy();
      PeerCursor.myCursor = null!;
    });

    it('keeps a card laid face down from showing its face to this seat', () => {
      expect(card.isMine).toBe(false);
      expect(card.isVisible).toBe(false);
    });

    it('lets this seat look at one alone, and take one into its hand, by the id on its own cursor', () => {
      PeerCursor.myCursor.userId = 'me';

      card.owner = PeerCursor.myUserId;
      expect(card.isPeeking).toBe(true);

      card.toHand(PeerCursor.myUserId);
      expect(card.isInMyHand).toBe(true);
      expect(card.isVisible).toBe(true);
    });
  });

  describe('isOwnerOnline', () => {
    it('is true while the owner is here', () => {
      const card = new Card();
      card.owner = 'user-A';
      const contexts = [{ userId: 'user-A', isOpen: true }];
      expect(card.isOwnerOnline(contexts)).toBe(true);
    });

    it('is false once they are gone', () => {
      const card = new Card();
      card.owner = 'user-A';
      const contexts = [{ userId: 'user-A', isOpen: false }];
      expect(card.isOwnerOnline(contexts)).toBe(false);
    });

    it('is false for an owner nobody has seen', () => {
      const card = new Card();
      card.owner = 'user-A';
      const contexts: { userId: string; isOpen: boolean }[] = [];
      expect(card.isOwnerOnline(contexts)).toBe(false);
    });
  });
});

describe('the colour of a card face', () => {
  it('keeps a colour that was chosen and falls back to the ink for anything else', () => {
    const card = Card.create('coloured', 'front.png', 'back.png');
    try {
      expect(card.faceFontColor).toBe(Card.DEFAULT_FACE_FONT_COLOR);
      expect(card.commonDataElement!.getFirstElementByName('fontcolor')).toBeNull();

      card.faceFontColor = '#Ff8800';
      expect(card.faceFontColor).toBe('#Ff8800');

      card.faceFontColor = 'red';
      expect(card.faceFontColor).toBe(Card.DEFAULT_FACE_FONT_COLOR);
    } finally {
      card.destroy();
    }
  });
});

describe('the words on the back of a card', () => {
  const seat = (userId: string) =>
    vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId } as IPeerContext);
  const made: (Card | CardStack)[] = [];
  let cursorBefore: PeerCursor;

  function card(state: CardState = CardState.BACK, owner = ''): Card {
    const made1 = Card.create('札', 'front.png', 'back.png');
    made1.state = state;
    made1.owner = owner;
    made.push(made1);
    return made1;
  }

  const backElementOf = (target: Card) => target.commonDataElement!.getFirstElementByName('backtext');

  beforeEach(() => {
    cursorBefore = PeerCursor.myCursor;
    PeerCursor.myCursor = null!;
    seat('me');
  });

  afterEach(() => {
    for (const each of made.splice(0)) each.destroy();
    PeerCursor.myCursor = cursorBefore;
    vi.restoreAllMocks();
  });

  it('reads as empty, with nothing kept for it, on a card just made and on one cleared that had none', () => {
    const fresh = card();

    expect(fresh.backText).toBe('');
    expect(backElementOf(fresh)).toBeNull();

    fresh.backText = '';
    expect(backElementOf(fresh)).toBeNull();
  });

  it('is kept as a note beside the face text, its value and its current value in step', () => {
    const written = card();

    written.backText = '罠';
    const element = backElementOf(written)!;
    expect([element.type, element.identifier, element.value, element.currentValue]).toEqual([
      'note',
      `backtext_${written.identifier}`,
      '罠',
      '罠',
    ]);

    written.backText = 'イベント';
    expect([element.value, element.currentValue]).toEqual(['イベント', 'イベント']);

    written.backText = '';
    expect(written.backText).toBe('');
    expect(backElementOf(written)).toBe(element);
  });

  describe('which words a place draws over the card for this seat', () => {
    function written(state: CardState, owner = ''): Card {
      const made1 = card(state, owner);
      made1.faceText = '表の文';
      made1.backText = '裏の文';
      return made1;
    }

    const shown = (target: Card) => ({
      seen: target.wordsShownOn(),
      front: target.wordsShownOn('front'),
      back: target.wordsShownOn('back'),
    });

    it('draws the back text, never the face text, over a card whose front this seat does not see', () => {
      const inTheirHand = written(CardState.BACK);
      inTheirHand.toHand('them');
      for (const target of [written(CardState.BACK), written(CardState.BACK, 'them'), inTheirHand]) {
        expect(target.isVisible).toBe(false);
        expect(shown(target)).toEqual({ seen: '裏の文', front: '', back: '裏の文' });
      }
    });

    it('draws the face text, and no back text over it, where this seat sees the front, though the card lie face down', () => {
      const inMyHand = written(CardState.BACK);
      inMyHand.toHand('me');
      for (const target of [written(CardState.FRONT), written(CardState.BACK, 'me'), inMyHand]) {
        expect(target.isVisible).toBe(true);
        expect(shown(target)).toEqual({ seen: '表の文', front: '表の文', back: '裏の文' });
      }
    });

    it('draws nothing where there are no words on the side drawn', () => {
      const plain = card(CardState.BACK);
      plain.faceText = '表の文';

      expect(shown(plain)).toEqual({ seen: '', front: '', back: '' });
    });

    it('draws the face text over the front shown to a seat that sees what is kept back, and never the back text there', () => {
      const inTheirHand = written(CardState.BACK);
      inTheirHand.toHand('them');
      for (const target of [written(CardState.BACK), written(CardState.BACK, 'them'), inTheirHand]) {
        target.faceTextFormatted = true;
        expect(target.isVisible).toBe(false);
        expect({
          seen: target.wordsShownOn('seen', true),
          front: target.wordsShownOn('front', true),
          back: target.wordsShownOn('back', true),
          frontFormatted: target.wordsFormattedOn('front', true),
        }).toEqual({ seen: '裏の文', front: '表の文', back: '裏の文', frontFormatted: true });
      }
    });
  });

  describe('compatibility of saves and of peers of other versions', () => {
    const legacyXml = `<card state="1">
        <data name="card">
          <data name="image">
            <data name="front" type="image">front.png</data>
            <data name="back" type="image">back.png</data>
          </data>
          <data name="common">
            <data name="name">古い札</data>
            <data name="size">2</data>
            <data name="fontsize">18</data>
            <data name="text" type="note" currentValue="昔の文">昔の文</data>
          </data>
          <data name="detail"></data>
        </data>
      </card>`;

    function read(xml: string): Card {
      const restored = ObjectSerializer.instance.parseXml(xml.replace(/location\.[a-z]+="[^"]*"\s*/g, '')) as Card;
      made.push(restored);
      return restored;
    }

    it('reads a card saved before there was back text as having none, and draws nothing on its back', () => {
      const restored = read(legacyXml);

      expect(restored.backText).toBe('');
      expect(backElementOf(restored)).toBeNull();
      expect(restored.isVisible).toBe(false);
      expect(restored.wordsShownOn()).toBe('');
      expect(restored.faceText).toBe('昔の文');
    });

    it('adds one element to what an older version reads, and changes none of the others', () => {
      const saved = card(CardState.BACK);
      saved.faceText = '表の文';
      const without = saved.toXml();

      saved.backText = '罠';
      const withText = saved.toXml();
      const element = backElementOf(saved)!.toXml();

      expect(withText).not.toBe(without);
      expect(withText.replace(element, '')).toBe(without);

      const restored = read(withText);
      expect([restored.backText, restored.faceText, restored.name, restored.size, restored.state]).toEqual([
        '罠',
        '表の文',
        '札',
        2,
        CardState.BACK,
      ]);
    });

    it('reads back text that arrives empty as none, saved or sent by a peer', () => {
      const restored = read(
        legacyXml.replace(
          '</data>\n          </data>\n          <data name="detail">',
          '</data><data name="backtext" type="note"></data></data><data name="detail">'
        )
      );
      expect(backElementOf(restored)).not.toBeNull();
      expect(restored.backText).toBe('');

      const sent = card(CardState.BACK);
      sent.backText = '罠';
      const element = backElementOf(sent)!;
      const context = element.toContext();
      element.apply({
        ...context,
        majorVersion: context.majorVersion + 1,
        syncData: { ...context.syncData, value: '' },
      });
      expect(sent.backText).toBe('');
      expect(sent.wordsShownOn()).toBe('');

      sent.faceText = '表の文';
      const face = sent.commonDataElement!.getFirstElementByName('text')!;
      for (const [words, read] of [
        [element, () => sent.backText],
        [face, () => sent.faceText],
      ] as const) {
        const { value: _left, ...withoutValue } = words.toContext().syncData;
        for (const syncData of [withoutValue, { ...withoutValue, value: null }]) {
          words.apply({ ...words.toContext(), majorVersion: words.majorVersion + 1, syncData });
          expect(read()).toBe('');
        }
      }
    });

    it('keeps the back text when a peer that knows nothing of it writes the card or its common data again', () => {
      const shared = card(CardState.BACK);
      const cardAsTheyHaveIt = shared.toContext();
      const commonAsTheyHaveIt = shared.commonDataElement!.toContext();

      shared.backText = '罠';
      expect(shared.toContext().syncData).toEqual(cardAsTheyHaveIt.syncData);

      shared.apply({
        ...cardAsTheyHaveIt,
        majorVersion: shared.majorVersion + 1,
        syncData: { ...cardAsTheyHaveIt.syncData, state: CardState.FRONT },
      });
      shared.commonDataElement!.apply({
        ...commonAsTheyHaveIt,
        majorVersion: shared.commonDataElement!.majorVersion + 1,
      });

      expect(shared.backText).toBe('罠');
      expect([shared.name, shared.size, shared.faceText, shared.faceFontSize]).toEqual(['札', 2, '', 18]);
    });
  });

  it('goes with the card when it, or the stack it lies in, is copied', () => {
    const copied = card(CardState.BACK);
    copied.backText = '罠';
    const stack = CardStack.create('山札');
    made.push(stack);
    const inStack = card(CardState.BACK);
    inStack.backText = 'イベント';
    stack.putOnBottom(inStack);

    const copy = ObjectSerializer.instance.parseXml(copied.toXml().replace(/location\.[a-z]+="[^"]*"\s*/g, '')) as Card;
    const stackCopy = ObjectSerializer.instance.parseXml(
      stack.toXml().replace(/location\.[a-z]+="[^"]*"\s*/g, '')
    ) as CardStack;
    made.push(copy, stackCopy);

    expect(copy.identifier).not.toBe(copied.identifier);
    expect(copy.backText).toBe('罠');
    expect(stackCopy.cards.map((each) => each.backText)).toEqual(['イベント']);
  });
});

describe('the words on a card drawn with formatting', () => {
  const seat = (userId: string) =>
    vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId } as IPeerContext);
  const made: Card[] = [];
  let cursorBefore: PeerCursor;

  function card(state: CardState = CardState.FRONT): Card {
    const made1 = Card.create('札', 'front.png', 'back.png');
    made1.state = state;
    made1.faceText = '# 表';
    made.push(made1);
    return made1;
  }

  const element = (target: Card, name: string) => target.commonDataElement!.getFirstElementByName(name);

  beforeEach(() => {
    cursorBefore = PeerCursor.myCursor;
    PeerCursor.myCursor = null!;
    seat('me');
  });

  afterEach(() => {
    for (const each of made.splice(0)) each.destroy();
    PeerCursor.myCursor = cursorBefore;
    vi.restoreAllMocks();
  });

  it('draws the face and the back as typed until each is asked otherwise, the words left as they were', () => {
    const target = card();
    expect([target.faceTextFormatted, target.backTextFormatted]).toEqual([false, false]);

    target.faceTextFormatted = true;
    expect(element(target, 'text')!.isFormatted).toBe(true);
    expect([target.faceText, target.backTextFormatted]).toEqual(['# 表', false]);

    target.faceTextFormatted = false;
    expect(target.faceTextFormatted).toBe(false);
  });

  it('adds nothing to a card with no back text to draw it as typed, and an empty element to draw it formatted', () => {
    const target = card();

    target.backTextFormatted = false;
    expect(element(target, 'backtext')).toBeNull();

    target.backTextFormatted = true;
    expect([element(target, 'backtext')!.isFormatted, target.backText]).toEqual([true, '']);

    target.backText = '- 罠';
    expect([target.backText, target.backTextFormatted]).toEqual(['- 罠', true]);
  });

  it('draws the words a side shows as the element they are kept in asks, and nothing where it shows none', () => {
    const target = card(CardState.BACK);
    target.backText = '裏';
    target.backTextFormatted = true;
    const formatted = (side: 'seen' | 'front' | 'back') => [target.wordsShownOn(side), target.wordsFormattedOn(side)];

    expect(target.isVisible).toBe(false);
    expect([formatted('seen'), formatted('front'), formatted('back')]).toEqual([
      ['裏', true],
      ['', false],
      ['裏', true],
    ]);

    target.state = CardState.FRONT;
    expect([formatted('seen'), formatted('front'), formatted('back')]).toEqual([
      ['# 表', false],
      ['# 表', false],
      ['裏', true],
    ]);
  });

  it('keeps each mark through a save and a copy, and reads a card saved before there were any as typed', () => {
    const target = card();
    target.faceTextFormatted = true;
    const copy = ObjectSerializer.instance.parseXml(target.toXml().replace(/location\.[a-z]+="[^"]*"\s*/g, '')) as Card;
    const older = ObjectSerializer.instance.parseXml(`<card state="0">
        <data name="card">
          <data name="image"><data name="front" type="image">front.png</data></data>
          <data name="common"><data name="text" type="note"># 昔の文</data></data>
          <data name="detail"></data>
        </data>
      </card>`) as Card;
    made.push(copy, older);

    expect([copy.faceText, copy.faceTextFormatted, copy.backTextFormatted]).toEqual(['# 表', true, false]);
    expect([older.faceText, older.faceTextFormatted]).toEqual(['# 昔の文', false]);
  });
});
