import { choicesIn, portraitLabelOf, type PortraitShelf, steppedPortrait } from '@axe/domain/character/portrait-shelf';

/** Six portraits, those at 1, 2 and 4 in 戦闘. */
function shelf(folder: string): PortraitShelf {
  const choices = ['', '怒り', '', '笑顔', '叫び', '涙'].map((name, index) => ({
    index,
    name,
    url: `blob:${index}`,
    folder: [1, 2, 4].includes(index) ? '戦闘' : '',
  }));
  return { choices, folders: ['戦闘'], folder };
}

describe('the shelf portraits are chosen from', () => {
  it('lists the portraits of a folder, and all of them for none', () => {
    expect(choicesIn(shelf(''), '戦闘').map(({ index }) => index)).toEqual([1, 2, 4]);
    expect(choicesIn(shelf('戦闘'), '')).toHaveLength(6);
  });

  it('steps along the folder in use, and no further than its ends', () => {
    expect(steppedPortrait(shelf('戦闘'), 2, 1)).toBe(4);
    expect(steppedPortrait(shelf('戦闘'), 2, -1)).toBe(1);
    expect(steppedPortrait(shelf('戦闘'), 4, 1)).toBeNull();
    expect(steppedPortrait(shelf(''), 4, 1)).toBe(5);
  });

  it('steps from a portrait outside the folder to the nearest in it', () => {
    expect(steppedPortrait(shelf('戦闘'), 3, 1)).toBe(4);
    expect(steppedPortrait(shelf('戦闘'), 3, -1)).toBe(2);
  });

  it('calls a portrait by its name, or by its place among all of them, whatever folder is in use', () => {
    expect(portraitLabelOf(shelf('戦闘'), 1)).toBe('怒り');
    expect(portraitLabelOf(shelf('戦闘'), 2)).toBe('3/6');
  });
});
