import type { Pack } from '@axe/domain/rules5e/arming';
import {
  ammoIn,
  readPack,
  silveredOf,
  weaponsIn,
  withAmmo,
  withWeapons,
  writePack,
} from '@axe/domain/rules5e/carried-arms';
import { describe, expect, it } from 'vitest';

const PACK: Pack = {
  weapons: [
    { of: 'longsword', count: 1 },
    { of: 'dagger', count: 2 },
    { of: 'dagger', count: 1, metal: 'silvered' },
  ],
  ammo: { arrow: 20 },
  armour: 'chain-mail',
  shield: true,
};

describe('what somebody carries to fight with', () => {
  it('counts weapons and ammunition by their kind and by what they are plated with', () => {
    expect(weaponsIn(PACK, { of: 'dagger' })).toBe(2);
    expect(weaponsIn(PACK, silveredOf('dagger'))).toBe(1);
    expect(weaponsIn(PACK, { of: 'mace' })).toBe(0);
    expect(ammoIn(PACK, { kind: 'arrow' })).toBe(20);
    expect(ammoIn(PACK, { kind: 'arrow', silvered: true })).toBe(0);
  });

  it('has more of a weapon, or fewer down to none, with all else as it was', () => {
    expect(withWeapons(PACK, { of: 'dagger' }, 3).weapons).toEqual([
      { of: 'longsword', count: 1 },
      { of: 'dagger', count: 5 },
      { of: 'dagger', count: 1, metal: 'silvered' },
    ]);
    expect(withWeapons(PACK, silveredOf('dagger'), -1).weapons).toEqual(PACK.weapons.slice(0, 2));
    expect(withWeapons(PACK, { of: 'mace' }, 1).weapons.at(-1)).toEqual({ of: 'mace', count: 1 });
    expect(withWeapons(PACK, { of: 'mace' }, -1)).toBe(PACK);
    expect(withWeapons(PACK, { of: 'dagger' }, -9).weapons).toHaveLength(2);
    expect(withWeapons(PACK, { of: 'dagger' }, 1)).toMatchObject({ ammo: { arrow: 20 }, shield: true });
  });

  it('has more ammunition of a kind, or less down to none, plain and silvered apart', () => {
    expect(withAmmo(PACK, { kind: 'arrow' }, 20).ammo).toEqual({ arrow: 40 });
    expect(withAmmo(PACK, { kind: 'arrow', silvered: true }, 10)).toMatchObject({
      ammo: { arrow: 20 },
      silvered: { arrow: 10 },
    });
    expect(withAmmo(PACK, { kind: 'arrow' }, -20)).not.toHaveProperty('ammo');
    expect(withAmmo(PACK, { kind: 'bolt' }, 5).ammo).toEqual({ arrow: 20, bolt: 5 });
  });

  it('is written down and read again as it was, one with nothing in it as well', () => {
    expect(readPack(writePack(PACK))).toEqual(PACK);
    expect(readPack(writePack({ weapons: [] }))).toEqual({ weapons: [] });
    expect(readPack('dagger')).toBeNull();
  });
});
