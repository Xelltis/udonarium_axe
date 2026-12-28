import { gameTypeRolled, gameTypeSpoken } from '@axe/domain/dice/room-game-type';

describe('gameTypeRolled', () => {
  it('stands the plain dice bot for the room default until the seat picks one', () => {
    expect(gameTypeRolled('DiceBot', false, 'SwordWorld2.5')).toBe('SwordWorld2.5');
  });

  it('keeps the plain dice bot the seat picked itself', () => {
    expect(gameTypeRolled('DiceBot', true, 'SwordWorld2.5')).toBe('DiceBot');
  });

  it('keeps a game system the input holds, whoever set it', () => {
    expect(gameTypeRolled('Cthulhu7th', false, 'SwordWorld2.5')).toBe('Cthulhu7th');
  });

  it('keeps the plain dice bot where the room holds no default', () => {
    expect(gameTypeRolled('DiceBot', false, undefined)).toBe('DiceBot');
  });
});

describe('gameTypeSpoken', () => {
  const held = { own: 'SwordWorld2.5', pickedByUser: true, roomDefault: 'Cthulhu7th' };

  it('rolls with the system of the palette of the piece the line is said as', () => {
    expect(gameTypeSpoken('Emoklore', held)).toBe('Emoklore');
  });

  it('goes by the window, and then by the room, where the palette is set to none', () => {
    for (const ofPiece of ['', 'DiceBot']) {
      expect(gameTypeSpoken(ofPiece, held)).toBe('SwordWorld2.5');
      expect(gameTypeSpoken(ofPiece, { ...held, own: 'DiceBot', pickedByUser: false })).toBe('Cthulhu7th');
    }
  });
});
