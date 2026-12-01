import { gameTypeRolled } from '@axe/domain/dice/room-game-type';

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
