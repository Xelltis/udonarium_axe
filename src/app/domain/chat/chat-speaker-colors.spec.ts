import { GameCharacter } from '@axe/domain/character/game-character';
import { speaksInPieceColors } from '@axe/domain/chat/chat-speaker-colors';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';

describe('speaksInPieceColors()', () => {
  it('says a line in the colours of the piece it is said as, by a seat that may edit pieces', () => {
    const hero = GameCharacter.create('ヒロ', 1, '');
    try {
      expect(speaksInPieceColors(hero, PeerRole.GameMaster)).toBe(true);
      expect(speaksInPieceColors(hero, PeerRole.Player)).toBe(true);
      expect(speaksInPieceColors(hero, PeerRole.Guest)).toBe(false);
    } finally {
      hero.destroy();
    }
  });

  it('says a line said as no piece in the seat’s own colours', () => {
    expect(speaksInPieceColors(new PeerCursor(), PeerRole.GameMaster)).toBe(false);
    expect(speaksInPieceColors(null, PeerRole.GameMaster)).toBe(false);
  });
});
