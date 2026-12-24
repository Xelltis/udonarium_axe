import { type CarriedWeapon, type Pack, type Quiver, together } from '@axe/domain/rules5e/arming';
import { isArmourName } from '@axe/domain/rules5e/gear-armour';
import type { Metal } from '@axe/domain/rules5e/rules-data';
import { AMMO_KINDS, type AmmoKind, isWeaponId, type WeaponId } from '@axe/domain/rules5e/weapons';

/**
 * What stands before a pack that is written down, between the things in it, and between a thing and how many there are.
 */
const PACK_SIGN = '+';
const BETWEEN = ',';
const TIMES = '*';
/** What stands between a weapon and what it is plated with, and before ammunition that is silvered. */
const OF_METAL = '~';
const SHIELD = 'shield';
const METALS: readonly Metal[] = ['silvered', 'adamantine'];
/** The most of one thing anybody goes about with. */
const MOST = 9999;

/** A weapon of the tables, and what it is plated with or made of, where that is told. */
export type ArmOf = Pick<CarriedWeapon, 'of' | 'metal'>;
/** Ammunition of a kind, plain or silvered. */
export interface AmmoOf {
  readonly kind: AmmoKind;
  readonly silvered?: boolean;
}

/** Writes all somebody carries to fight with, as `+dagger*2,longsword~silvered,arrow*20,~bolt*10,chain-mail,shield`. */
export function writePack({ weapons, ammo = {}, silvered = {}, armour, shield }: Pack): string {
  const counted = (what: string, count: number): string => (count === 1 ? what : `${what}${TIMES}${count}`);
  const shots = (of: Quiver, sign: string): string[] =>
    AMMO_KINDS.flatMap((kind) => (of[kind] ? [counted(`${sign}${kind}`, of[kind])] : []));
  const all = [
    ...weapons.map(({ of, metal, count }) => counted(metal ? `${of}${OF_METAL}${metal}` : of, count)),
    ...shots(ammo, ''),
    ...shots(silvered, OF_METAL),
    ...(armour ? [armour] : []),
    ...(shield ? [SHIELD] : []),
  ];
  return `${PACK_SIGN}${all.join(BETWEEN)}`;
}

/** Whether something written down is a pack, and nothing else that may stand where one does. */
export function isPackWritten(written: string): boolean {
  return written.startsWith(PACK_SIGN);
}

/** Reads what {@link writePack} wrote, or null for what it never would. */
export function readPack(written: string): Pack | null {
  if (!isPackWritten(written)) return null;
  const parts = written
    .slice(PACK_SIGN.length)
    .split(BETWEEN)
    .filter((one) => one !== '')
    .map(readPart);
  return parts.includes(null) ? null : together(...(parts as Pack[]));
}

function readPart(part: string): Pack | null {
  if (part === SHIELD) return { weapons: [], shield: true };
  if (isArmourName(part)) return { weapons: [], armour: part };
  const [what, times = '1', ...more] = part.split(TIMES);
  const count = Number(times);
  if (more.length > 0 || !Number.isInteger(count) || count < 1 || count > MOST) return null;
  const [name, metal, ...others] = what.split(OF_METAL);
  if (others.length > 0) return null;
  if (name === '') {
    const kind = AMMO_KINDS.find((one) => one === metal);
    return kind ? { weapons: [], silvered: { [kind]: count } } : null;
  }
  if (isWeaponId(name)) {
    const of = METALS.find((one) => one === metal);
    return metal === undefined || of ? { weapons: [{ of: name, count, ...(of ? { metal: of } : {}) }] } : null;
  }
  const kind = AMMO_KINDS.find((one) => one === name);
  return kind && metal === undefined ? { weapons: [], ammo: { [kind]: count } } : null;
}

/** How many weapons of one sort there are in a pack. */
export function weaponsIn({ weapons }: Pack, { of, metal }: ArmOf): number {
  return weapons.reduce((sum, one) => sum + (one.of === of && one.metal === metal ? one.count : 0), 0);
}

/** How much ammunition of a kind there is in a pack, plain or silvered. */
export function ammoIn({ ammo = {}, silvered = {} }: Pack, { kind, silvered: isSilvered }: AmmoOf): number {
  return (isSilvered ? silvered : ammo)[kind] ?? 0;
}

/** A pack with so many more weapons of one sort, or fewer for a number below nothing, down to none. */
export function withWeapons(pack: Pack, arm: ArmOf, more: number): Pack {
  const count = Math.max(0, weaponsIn(pack, arm) + more);
  const { of, metal } = arm;
  const one: CarriedWeapon = { of, count, ...(metal ? { metal } : {}) };
  const isIt = (other: CarriedWeapon): boolean => other.of === of && other.metal === metal;
  const at = pack.weapons.findIndex(isIt);
  if (at < 0) return count > 0 ? { ...pack, weapons: [...pack.weapons, one] } : pack;
  const weapons = pack.weapons.flatMap((other, nth) => (nth === at ? [one] : isIt(other) ? [] : [other]));
  return { ...pack, weapons: weapons.filter((other) => other.count > 0) };
}

/** A pack with so much more ammunition of a kind, or less for a number below nothing, down to none. */
export function withAmmo(pack: Pack, { kind, silvered }: AmmoOf, more: number): Pack {
  const which = silvered ? 'silvered' : 'ammo';
  const count = Math.max(0, ammoIn(pack, { kind, silvered }) + more);
  const { [kind]: _, ...others } = pack[which] ?? {};
  const now: Quiver = count > 0 ? { ...others, [kind]: count } : others;
  const { [which]: __, ...rest } = pack;
  return Object.keys(now).length > 0 ? { ...rest, [which]: now } : rest;
}

/** The weapon of a sort with silver on it, for one with neither that nor any other metal told of it. */
export function silveredOf(of: WeaponId): ArmOf {
  return { of, metal: 'silvered' };
}
