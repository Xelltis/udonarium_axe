import {
  faceSizeOf,
  frameColourOf,
  NOW_COLOUR,
  pictureLookOf,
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

  it('draws near to the head of a whole figure, and any other picture as it is', () => {
    expect(pictureLookOf(1.5).transform).not.toBe('none');
    expect(pictureLookOf(1).transform).toBe('none');
    expect(pictureLookOf(undefined).transform).toBe('none');
  });
});
