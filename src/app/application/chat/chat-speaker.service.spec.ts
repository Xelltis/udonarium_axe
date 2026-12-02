import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { localDispatch } from '@axe/core/network/network-messaging';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatSpeakerService', () => {
  let service: ChatSpeakerService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(ChatSpeakerService);
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
  });

  it('speaks as nobody until the chat says otherwise', () => {
    expect(service.current()).toBeNull();
  });

  it('names the piece the chat is set to', () => {
    const character = GameCharacter.create('発言者', 1, '');

    service.set(character.identifier);

    expect(service.current()).toBe(character);
    expect(service.identifier()).toBe(character.identifier);
  });

  it('names no piece when the chat speaks as the reader', () => {
    PeerCursor.createMyCursor();

    service.set(PeerCursor.myCursor.identifier);

    expect(service.current()).toBeNull();
  });

  it('names no piece once the one it named is gone', () => {
    const character = GameCharacter.create('去った者', 1, '');
    service.set(character.identifier);
    character.destroy();

    expect(service.current()).toBeNull();
  });

  describe('where the room keeps a player to their own pieces', () => {
    const made: GameCharacter[] = [];

    function heldBy(owner: string): GameCharacter {
      const piece = pieceHeldBy(owner);
      made.push(piece);
      return piece;
    }

    beforeEach(() => {
      sitAsPlayerInRoom('me');
    });

    afterEach(() => {
      keepPlayersToOwnPieces(false);
      for (const piece of made.splice(0)) piece.destroy();
    });

    it('lets the reader speak as themselves, anything not a piece, their own piece and everyone’s, and no other', () => {
      keepPlayersToOwnPieces(true);
      const masters = heldBy('');
      masters.isNpc = true;
      const named = [
        PeerCursor.myCursor.identifier,
        '',
        'no-such-thing',
        heldBy('me').identifier,
        heldBy('').identifier,
        masters.identifier,
        heldBy('someone').identifier,
      ];

      expect(named.map((identifier) => service.maySpeakAs(identifier))).toEqual([
        true,
        true,
        true,
        true,
        true,
        false,
        false,
      ]);
      keepPlayersToOwnPieces(false);
      expect(named.map((identifier) => service.maySpeakAs(identifier))).toEqual(Array(7).fill(true));
    });

    it('lets the game master and a guest speak as anyone’s piece, as before', () => {
      keepPlayersToOwnPieces(true);
      const theirs = heldBy('someone');

      PeerCursor.myCursor.role = PeerRole.GameMaster;
      expect(service.maySpeakAs(theirs.identifier)).toBe(true);
      PeerCursor.myCursor.role = PeerRole.Guest;
      expect(service.maySpeakAs(theirs.identifier)).toBe(true);
    });

    it('names no piece the chat speaks as once the room keeps the reader from it', () => {
      const theirs = heldBy('someone');
      service.set(theirs.identifier);
      expect(service.current()).toBe(theirs);

      keepPlayersToOwnPieces(true);

      expect(service.current()).toBeNull();
      expect(service.identifier()).toBe(theirs.identifier);
    });

    it('asks again whom the reader may speak as when a piece, the room’s settings or a seat changes, or the seat goes into a room', async () => {
      const destroyRef = TestBed.inject(DestroyRef);
      const recheck = vi.fn();
      service.followWhoMaySpeak(recheck, destroyRef);
      const piece = heldBy('someone');
      await Promise.resolve();
      recheck.mockClear();

      piece.owner = 'me';
      await Promise.resolve();
      expect(recheck).toHaveBeenCalled();

      recheck.mockClear();
      Config.instance.plOwnPiecesOnly = true;
      await Promise.resolve();
      expect(recheck).toHaveBeenCalled();

      recheck.mockClear();
      PeerCursor.myCursor.userId = 'me-again';
      await Promise.resolve();
      expect(recheck).toHaveBeenCalled();

      recheck.mockClear();
      localDispatch('OPEN_NETWORK', { peerId: 'me-peer' });
      expect(recheck).toHaveBeenCalled();
    });
  });
});
