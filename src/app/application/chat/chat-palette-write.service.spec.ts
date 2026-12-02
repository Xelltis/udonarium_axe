import { TestBed } from '@angular/core/testing';
import { ChatPaletteWriteService } from '@axe/application/chat/chat-palette-write.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { BuffPalette, ChatPalette } from '@axe/domain/chat/chat-palette';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatPaletteWriteService', () => {
  let service: ChatPaletteWriteService;
  let palette: BuffPalette;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(ChatPaletteWriteService);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    palette = new BuffPalette();
    palette.initialize();
    palette.setPalette('マッスルベアー DB+2 3');
  });

  /** A palette the piece keeps, as a piece keeps its chat palette. */
  function paletteOf(piece: GameCharacter): ChatPalette {
    const kept = new ChatPalette();
    kept.initialize();
    piece.appendChild(kept);
    return kept;
  }

  afterEach(() => {
    ObjectStore.instance.remove(palette);
    PeerCursor.myCursor = null!;
  });

  it('rewrites a palette and the dice system it rolls under for a seat that may edit the table', () => {
    expect(service.writeLines(palette, 'クリティカルレイ A 18')).toBe(true);
    expect(service.setDiceBot(palette, 'SwordWorld2.5')).toBe(true);
    expect(service.setDiceBot(palette, 'SwordWorld2.5')).toBe(false);

    expect([palette.getPalette(), palette.dicebot]).toEqual([['クリティカルレイ A 18'], 'SwordWorld2.5']);
  });

  it('rewrites nothing for a guest', () => {
    PeerCursor.myCursor.role = PeerRole.Guest;

    expect(service.writeLines(palette, '書き換え')).toBe(false);
    expect(service.setDiceBot(palette, 'SwordWorld2.5')).toBe(false);

    expect([palette.getPalette(), palette.dicebot]).toEqual([['マッスルベアー DB+2 3'], 'DiceBot']);
  });

  it('rewrites the palette of a piece another holds not, where the room keeps a player to their own pieces', () => {
    PeerCursor.myCursor = null!;
    const seat = sitAsPlayerInRoom('me');
    const theirs = pieceHeldBy('someone');
    const mine = pieceHeldBy('me');
    const theirPalette = paletteOf(theirs);
    const myPalette = paletteOf(mine);
    keepPlayersToOwnPieces(true);

    try {
      expect([service.mayWrite(theirPalette), service.mayWrite(myPalette)]).toEqual([false, true]);
      expect(service.writeLines(theirPalette, '書き換え')).toBe(false);
      expect(service.writeLines(myPalette, '書き換え')).toBe(true);
      keepPlayersToOwnPieces(false);
      expect(service.mayWrite(theirPalette)).toBe(true);
    } finally {
      keepPlayersToOwnPieces(false);
      for (const object of [theirs, mine, seat]) object.destroy();
    }
  });
});
