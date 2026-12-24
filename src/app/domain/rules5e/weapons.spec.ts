import { withGear } from '@axe/domain/rules5e/magic-items';
import {
  BY_POWER,
  handsToStrike,
  heldAs,
  isStruckWith,
  isWeaponName,
  WEAPON_IDS,
  weaponNamed,
  weaponNameOf,
  weaponOf,
  WEAPONS,
  weaponsWith,
} from '@axe/domain/rules5e/weapons';
import { armedHero } from '@axe/testing/rules5e-weapons';

describe('the tables of weapons', () => {
  it('has those of each book: the net of the older alone, and the firearms of the newer', () => {
    const only = (one: '5.1' | '5.2.1', other: '5.1' | '5.2.1') =>
      WEAPONS[one].map(({ id }) => id).filter((id) => !weaponOf(other, id));
    expect([WEAPONS['5.1'].length, WEAPONS['5.2.1'].length]).toEqual([37, 38]);
    expect(only('5.1', '5.2.1')).toEqual(['net']);
    expect(only('5.2.1', '5.1')).toEqual(['musket', 'pistol']);
    expect(WEAPON_IDS.every((id) => weaponNameOf(id) !== id)).toBe(true);
  });

  it('tells the few apart that the books have otherwise', () => {
    const [older, newer] = (['5.1', '5.2.1'] as const).map(
      (edition) => (id: Parameters<typeof weaponOf>[1]) => weaponOf(edition, id)
    );
    expect([older('lance')?.damage?.[0], older('lance')?.heavy, older('lance')?.special]).toEqual([
      '1d12',
      undefined,
      'lance',
    ]);
    expect([newer('lance')?.damage?.[0], newer('lance')?.heavy, newer('lance')?.special]).toEqual([
      '1d10',
      true,
      undefined,
    ]);
    expect([older('trident')?.damage?.[0], older('trident')?.versatile]).toEqual(['1d6', '1d8']);
    expect([newer('trident')?.damage?.[0], newer('trident')?.versatile]).toEqual(['1d8', '1d10']);
    expect([older('war-pick')?.versatile, newer('war-pick')?.versatile]).toEqual([undefined, '1d10']);
  });

  it('gives every weapon of the newer a mastery, and none of the older', () => {
    expect(WEAPONS['5.2.1'].filter(({ mastery }) => !mastery)).toEqual([]);
    expect(WEAPONS['5.1'].filter(({ mastery }) => mastery)).toEqual([]);
    expect(weaponsWith('5.2.1', ({ mastery }) => mastery === 'nick')).toEqual([
      'dagger',
      'light-hammer',
      'sickle',
      'scimitar',
    ]);
    expect(weaponsWith('5.2.1', ({ mastery }) => mastery === 'cleave')).toEqual(['greataxe', 'halberd']);
  });

  it('has only what is thrown or shot fly', () => {
    for (const { thrown, shoots, kind, damage } of WEAPONS['5.1']) {
      expect(kind === 'ranged' ? !!(thrown ?? shoots) : !shoots).toBe(true);
      expect(damage === undefined).toBe(kind === 'ranged' && thrown?.[1] === 15);
    }
  });
});

describe('weapons by the names of blows', () => {
  it('goes by the longest name a blow ends with', () => {
    expect(weaponNamed('5.1', 'Holy Mace')?.id).toBe('mace');
    expect(weaponNamed('5.1', 'Off-Hand Dagger')?.id).toBe('dagger');
    expect(weaponNamed('5.1', 'Heavy Crossbow')?.id).toBe('heavy-crossbow');
    expect(weaponNamed('5.1', 'Bite')).toBeUndefined();
    expect(weaponNamed('5.1', 'Pistol')).toBeUndefined();
  });

  it('takes both hands for what is held with both, and for what is loaded with the other', () => {
    const hands = (name: string, isMounted = false) => handsToStrike('5.1', name, isMounted);
    expect(['Longsword', 'Dart', 'Net', 'Claw'].map((name) => hands(name))).toEqual([1, 1, 1, 1]);
    expect(['Greatsword', 'Longbow', 'Sling', 'Hand Crossbow'].map((name) => hands(name))).toEqual([2, 2, 2, 2]);
    expect([hands('Lance'), hands('Lance', true)]).toEqual([2, 1]);
    expect(handsToStrike('5.2.1', 'Bone Bow')).toBe(2);
  });

  it('knows the weapons of a pact, and those the creatures of the newer carry by names of their own', () => {
    expect([isWeaponName('5.1', 'Pact Blade'), isWeaponName('5.2.1', 'Pact Blade')]).toEqual([true, true]);
    expect([isWeaponName('5.1', 'Flame Sword'), isWeaponName('5.2.1', 'Flame Sword')]).toEqual([false, true]);
    expect(isWeaponName('5.2.1', 'Slam')).toBe(false);
  });

  it('has the blow of the other hand be struck with the one weapon there is of a kind, and else with another', () => {
    const struck = (count: number) => {
      const one = armedHero('fighter', '5.2.1', [
        { of: 'dagger', count },
        { of: 'shortsword', count: 1 },
      ]);
      const other = one.bonus?.find(({ name }) => heldAs(name) === 'Dagger');
      if (other?.kind !== 'attack') throw new Error('no blow with the other hand');
      return isStruckWith(one, other, 'Dagger');
    };
    expect([struck(1), struck(2)]).toEqual([true, false]);
  });

  it('has a plain weapon told apart from a magic one of its kind, and one by another way of it from none', () => {
    const plain = armedHero('fighter', '5.2.1', [
      { of: 'dagger', count: 1 },
      { of: 'shortsword', count: 1 },
    ]);
    const one = withGear(plain, ['weapon-1/Dagger'], '5.2.1');
    const other = one.bonus?.find(({ name }) => name === 'Off-Hand Dagger');
    if (other?.kind !== 'attack') throw new Error('no blow with the other hand');
    expect(isStruckWith(one, other, 'Dagger')).toBe(true);
    const more = { ...other, offHand: undefined, name: `${BY_POWER}weapon-1 Dagger` };
    expect([isStruckWith(one, more, 'weapon-1 Dagger'), isStruckWith(one, more, 'Dagger')]).toEqual([true, false]);
  });
});
