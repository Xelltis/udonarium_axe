import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { localDispatch } from '@axe/core/network/network-messaging';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ControllerInputComponent } from '@axe/features/controller/controller-input/controller-input.component';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ControllerInputComponent', () => {
  let component: ControllerInputComponent;
  let fixture: ComponentFixture<ControllerInputComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ControllerInputComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    PeerCursor.createMyCursor();
    fixture = TestBed.createComponent(ControllerInputComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('moves a whisper onto the cursor its target came back on, once the one it left is taken away', () => {
    const before = new PeerCursor('bob-before');
    before.initialize();
    before.userId = 'user-bob';
    const after = new PeerCursor('bob-after');
    after.initialize();
    after.userId = 'user-bob';
    try {
      component.sendTo.set('bob-before');

      ObjectStore.instance.remove(before);
      localDispatch('DELETE_GAME_OBJECT', { aliasName: PeerCursor.aliasName, identifier: 'bob-before' }, 'peer-b');

      expect(component.sendTo()).toBe('bob-after');
    } finally {
      ObjectStore.instance.remove(after);
    }
  });

  it('leaves a piece kept from the reader out of those to speak as, but keeps the one it speaks as', () => {
    const seen = GameCharacter.create('勇者', 1, '');
    const unseen = GameCharacter.create('闇の魔物', 1, '');
    vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation((character) => character !== unseen);
    try {
      expect(component.gameCharacters()).toContain(seen);
      expect(component.gameCharacters()).not.toContain(unseen);

      component.sendFrom.set(unseen.identifier);
      expect(component.gameCharacters()).toContain(unseen);
    } finally {
      seen.destroy();
      unseen.destroy();
    }
  });

  describe('where the room keeps a player to their own pieces', () => {
    let own: GameCharacter;
    let theirs: GameCharacter;

    beforeEach(() => {
      sitAsPlayerInRoom('me');
      own = pieceHeldBy('me', '自分の駒');
      theirs = pieceHeldBy('someone', 'よその駒');
    });

    afterEach(() => {
      keepPlayersToOwnPieces(false);
      own.destroy();
      theirs.destroy();
    });

    it('leaves out a piece it may not speak as, and speaks as the reader again once the room says so', async () => {
      component.sendFrom.set(theirs.identifier);
      expect(component.gameCharacters()).toEqual(expect.arrayContaining([own, theirs]));

      keepPlayersToOwnPieces(true);
      await Promise.resolve();

      expect(component.gameCharacters()).toContain(own);
      expect(component.gameCharacters()).not.toContain(theirs);
      expect(component.sendFrom()).toBe(PeerCursor.myCursor.identifier);
    });

    it('gives way, where only pieces are listed, to the first it may speak as', async () => {
      fixture.componentRef.setInput('onlyCharacters', true);
      component.sendFrom.set(theirs.identifier);

      keepPlayersToOwnPieces(true);
      await Promise.resolve();

      expect(component.sendFrom()).not.toBe(theirs.identifier);
      expect(component.sendFrom()).toBe(component.gameCharacters()[0].identifier);
    });
  });

  describe('signal-driven CD', () => {
    it('holds the sender in a model signal', () => {
      expect(typeof component.sendFrom).toBe('function');
    });

    it('holds the portrait index in a linked one', () => {
      expect(typeof component.portraitIndex).toBe('function');
    });

    it('computes the image', () => {
      expect(typeof component.imageFile).toBe('function');
    });

    it('computes the characters', () => {
      expect(typeof component.gameCharacters).toBe('function');
      expect(Array.isArray(component.gameCharacters())).toBe(true);
    });
  });
});
