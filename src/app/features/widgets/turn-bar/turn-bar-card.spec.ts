import {
  faceCoinOf,
  faceCoinSizeOf,
  faceSizeOf,
  frameColourOf,
  NOW_COLOUR,
  PLAIN_COLOUR,
  type TurnCard,
} from '@axe/features/widgets/turn-bar/turn-bar-card';

describe('a face of the turn order', () => {
  it('stands larger for whoever is up, smaller on a narrow screen, and alike in a column', () => {
    const [now, other] = [faceSizeOf(true, false, false), faceSizeOf(false, false, false)];
    expect(now.height).toBeGreaterThan(other.height);
    expect(faceSizeOf(true, true, false).height).toBeLessThan(now.height);
    expect(faceSizeOf(true, false, true)).toEqual(faceSizeOf(false, false, true));
  });

  it('is framed in gold for whoever is up, and in the colour of its party for anybody else', () => {
    const card = { color: '#7dd3fc' } as TurnCard;
    expect(frameColourOf(card, true)).toBe(NOW_COLOUR);
    expect(frameColourOf(card, false)).toBe('#7dd3fc');
    expect(frameColourOf({ color: '' } as TurnCard, false)).toBe(PLAIN_COLOUR);
    expect(frameColourOf(null, false)).toBe(PLAIN_COLOUR);
  });

  it('has the coin of its kind laid on it, unless it is of no kind or is that coin already', () => {
    const undead = 'assets/images/creatures/undead.webp';
    expect(faceCoinOf({ creatureType: 'undead', image: 'ghoul.webp' } as TurnCard)).toBe(undead);
    expect(faceCoinOf({ creatureType: 'undead', image: undead } as TurnCard)).toBeNull();
    expect(faceCoinOf({ creatureType: null, image: 'fighter.webp' } as TurnCard)).toBeNull();
    expect(faceCoinOf(null)).toBeNull();
  });

  it('has the coin about half as wide as the face it is laid on', () => {
    expect(faceCoinSizeOf(faceSizeOf(false, false, false))).toBe(22);
    expect(faceCoinSizeOf(faceSizeOf(false, true, false))).toBe(18);
    expect(faceCoinSizeOf(faceSizeOf(false, false, true))).toBe(16);
  });
});
