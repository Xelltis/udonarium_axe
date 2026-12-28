import { TestBed } from '@angular/core/testing';
import { ChatGameTypeService } from '@axe/application/chat/chat-game-type.service';
import { ChatPaletteWriteService } from '@axe/application/chat/chat-palette-write.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatGameTypeService', () => {
  let service: ChatGameTypeService;
  let piece: GameCharacter;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(ChatGameTypeService);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    piece = GameCharacter.create('ゴブリン', 1, '');
  });

  afterEach(() => {
    piece.destroy();
    PeerCursor.myCursor = null!;
  });

  it('rolls a piece’s line with the dice bot of its palette, over the one this seat holds', () => {
    piece.chatPalette!.dicebot = 'Cthulhu7th';

    expect(service.of(piece.identifier, 'SwordWorld2.5')).toBe('Cthulhu7th');
  });

  it('rolls with the one this seat holds where the palette names none, or nobody’s piece speaks', () => {
    piece.chatPalette!.dicebot = '';
    service.pick('me', 'SwordWorld2.5');

    expect(service.of(piece.identifier, 'SwordWorld2.5')).toBe('SwordWorld2.5');
    expect(service.of('me', 'SwordWorld2.5')).toBe('SwordWorld2.5');
  });

  it('writes a pick for a piece to its palette, and leaves one for this seat to whoever asked', () => {
    expect(service.pick(piece.identifier, 'Cthulhu7th')).toBe(true);
    expect(piece.chatPalette!.dicebot).toBe('Cthulhu7th');

    expect(service.pick('me', 'SwordWorld2.5')).toBe(false);
    expect(piece.chatPalette!.dicebot).toBe('Cthulhu7th');
  });

  it('keeps a pick for a piece whose palette this seat may not rewrite to this seat, until the palette’s own changes', () => {
    piece.chatPalette!.dicebot = 'Cthulhu';
    const write = vi.spyOn(TestBed.inject(ChatPaletteWriteService), 'setDiceBot').mockReturnValue(false);

    service.pick(piece.identifier, 'SwordWorld2.5');
    expect(piece.chatPalette!.dicebot).toBe('Cthulhu');
    expect(service.of(piece.identifier, '')).toBe('SwordWorld2.5');

    piece.chatPalette!.dicebot = 'Cthulhu7th';
    expect(service.of(piece.identifier, '')).toBe('Cthulhu7th');
    write.mockRestore();
  });
});
