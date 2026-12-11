import { asChohanLook, CHOHAN_LOOKS, isChohanLook } from '@axe/domain/chohan/chohan-look';

describe('chō-han looks', () => {
  it('offers the eight dressings', () => {
    expect(CHOHAN_LOOKS).toEqual(['wa', 'tavern', 'casino', 'neon', 'court', 'pirate', 'starship', 'festival']);
  });

  it('reads a dressing it knows and takes anything else as the default', () => {
    expect(asChohanLook('pirate')).toBe('pirate');
    expect(asChohanLook('')).toBe('wa');
    expect(asChohanLook('moon')).toBe('wa');
    expect(asChohanLook(undefined)).toBe('wa');
    expect(isChohanLook('casino')).toBe(true);
    expect(isChohanLook(3)).toBe(false);
  });
});
