import { asMinigameLook, isMinigameLook, MINIGAME_LOOKS } from '@axe/domain/minigame/minigame-look';

describe('the dressings of the minigames table', () => {
  it('offers the eight dressings', () => {
    expect(MINIGAME_LOOKS).toEqual(['wa', 'tavern', 'casino', 'neon', 'court', 'pirate', 'starship', 'festival']);
  });

  it('reads a dressing it knows and takes anything else as the default', () => {
    expect(asMinigameLook('pirate')).toBe('pirate');
    expect(asMinigameLook('')).toBe('wa');
    expect(asMinigameLook('moon')).toBe('wa');
    expect(asMinigameLook(undefined)).toBe('wa');
    expect(isMinigameLook('casino')).toBe(true);
    expect(isMinigameLook(3)).toBe(false);
  });
});
