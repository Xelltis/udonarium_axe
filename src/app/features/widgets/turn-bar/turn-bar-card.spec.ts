import {
  faceCoinOf,
  faceCoinSizeOf,
  faceSizeOf,
  frameColourOf,
  NOW_COLOUR,
  PLAIN_COLOUR,
  sideNameClampOf,
  turnBarLookOf,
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

  describe('the look of the bar', () => {
    const classes = (look: Record<string, string>) =>
      Object.fromEntries(Object.entries(look).map(([part, all]) => [part, all.split(' ')]));

    it('is written light on dark with a shadow, letting the table be pressed through, while it floats', () => {
      const look = classes({ ...turnBarLookOf(false, false) });
      expect(look['bar']).toEqual(expect.arrayContaining(['pointer-events-none', 'text-white', 'items-start']));
      expect(look['face']).toEqual(expect.arrayContaining(['flex-col', 'rounded-md']));
      expect(look['stroke']).toEqual(expect.arrayContaining(['bg-white/60', 'w-px']));
      expect(look['parts']).toEqual(expect.arrayContaining(['border-white/60', 'rounded-[10px]', 'border']));
      expect(look['parts']).not.toEqual(expect.arrayContaining([expect.stringMatching(/^bg-/)]));
      expect(look['aim']).toEqual(['text-[#8fd0ff]']);
      expect(look['side']).toEqual(expect.arrayContaining(['flex-col', 'justify-center']));
    });

    it('is written in the colours of the island it is docked on, a face beside another in a band', () => {
      const look = classes({ ...turnBarLookOf(true, false) });
      expect(look['bar']).toEqual(expect.arrayContaining(['pointer-events-auto', 'text-ui-text', 'text-shadow-none']));
      expect(look['bar']).not.toContain('text-white');
      expect(look['face']).toEqual(expect.arrayContaining(['flex-col', 'rounded-md']));
      expect(look['stroke']).toEqual(['bg-ui-border-panel', 'w-px']);
      expect(look['aim']).toEqual(['text-ui-accent']);
    });

    it('gives each face a line of its own in a column, as wide as the column', () => {
      const look = classes({ ...turnBarLookOf(true, true) });
      expect(look['bar']).toEqual(expect.arrayContaining(['w-48', 'flex-col', 'items-stretch']));
      expect(look['face']).toEqual(expect.arrayContaining(['w-full', 'flex-row', 'rounded-none']));
      expect(look['line']).toEqual(expect.arrayContaining(['flex-col', 'overflow-visible']));
      expect(look['parts']).toEqual(expect.arrayContaining(['flex-col', 'border-l-2', 'border-ui-border-panel']));
      expect(look['stroke']).toEqual(['bg-ui-border-panel', 'h-px']);
      expect(look['side']).toContain('items-center');
      expect(look['side']).not.toContain('flex-col');
    });

    it('cuts a side’s name at as many lines as are left above the buttons that move the side, one at the least', () => {
      expect(sideNameClampOf(60, true)).toBe('line-clamp-2');
      expect(sideNameClampOf(48, true)).toBe('line-clamp-1');
      expect(sideNameClampOf(55.5, true)).toBe('line-clamp-2');
      expect(sideNameClampOf(55, true)).toBe('line-clamp-1');
      expect(sideNameClampOf(20, true)).toBe('line-clamp-1');
      expect(sideNameClampOf(200, true)).toBe('line-clamp-3');
    });

    it('lets a side’s name run to three lines where nothing is kept below it', () => {
      expect(sideNameClampOf(60, false)).toBe('line-clamp-3');
      expect(sideNameClampOf(null, true)).toBe('line-clamp-3');
    });

    it('never gives a part two classes that set the same thing against each other', () => {
      const against = [
        ['flex-col', 'flex-row'],
        ['items-start', 'items-stretch'],
        ['items-start', 'items-center'],
        ['w-px', 'h-px'],
        ['rounded-md', 'rounded-none'],
        ['p-0', 'px-2'],
        ['text-[10px]', 'text-[11px]'],
        ['pointer-events-none', 'pointer-events-auto'],
      ];
      for (const [isDocked, isInColumn] of [
        [false, false],
        [true, false],
        [true, true],
      ]) {
        for (const [part, all] of Object.entries(classes({ ...turnBarLookOf(isDocked, isInColumn) }))) {
          for (const [one, other] of against) {
            expect(all.includes(one) && all.includes(other), `${part} ${isDocked} ${isInColumn}`).toBe(false);
          }
        }
      }
    });
  });
});
