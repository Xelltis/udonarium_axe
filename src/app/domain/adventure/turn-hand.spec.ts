import { actsByItself } from '@axe/domain/adventure/turn-hand';
import type { GameCharacter } from '@axe/domain/character/game-character';

describe('actsByItself', () => {
  it('has foes see to themselves unless told not to, and the party only where told to', () => {
    const band = { id: '0', room: 0, mood: 'guard' as const, boss: false, pieces: [], roused: true };
    const of = (autoPlay: string, isFoe: boolean) =>
      actsByItself({ piece: { autoPlay } as GameCharacter, band: isFoe ? band : null });
    expect(['', '0', '1'].map((set) => [of(set, true), of(set, false)])).toEqual([
      [true, false],
      [false, false],
      [true, true],
    ]);
  });
});
