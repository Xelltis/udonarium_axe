import { coatableAmmo, coatAmmo, SHARPER, type Shooter } from '@axe/domain/rules5e/ammo';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { blowNamed } from '@axe/domain/rules5e/gear-kit';
import { weaponsOwned } from '@axe/domain/rules5e/grips';
import { grant } from '@axe/domain/rules5e/harm';
import { magicItemOf, takeOutOfPouch } from '@axe/domain/rules5e/magic-items';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { weaponNamed } from '@axe/domain/rules5e/weapons';
import { isPlainWeapon } from '@axe/domain/rules5e/wearing';

/** The rounds of an hour, for which an oil that wears off keeps a weapon sharp. */
const HOUR = 600;
/** The seconds it takes to put an oil on something. */
export const COATING_S = 60;

/** Something of somebody's an oil may be put on: a weapon by its name, or some ammunition by what it is counted by. */
export interface Coatable {
  readonly id: string;
  /** How many pieces of ammunition; nothing for a weapon. */
  readonly count?: number;
}

/** What stands between an oil and what it is put on, in what somebody asks for. */
const ON = '>';

/** An oil and what it is put on, in one, for somebody to ask for that by (see {@link readCoating}). */
export function coatingAsked(oil: string, id: string): string {
  return `${oil}${ON}${id}`;
}

/** Which oil is to be put on what, out of what somebody asked for. */
export function readCoating(asked: string): { readonly oil: string; readonly id: string } {
  const [oil, ...rest] = asked.split(ON);
  return { oil, id: rest.join(ON) };
}

/** What came of putting an oil on something: what is told of it, and the magic weapon it is from then on, if any. */
export interface Coated {
  readonly beats: readonly Beat[];
  readonly made?: string;
}

/**
 * Everything of somebody's own the oil that sharpens may be put on: what cuts or pierces, any weapon that shoots nothing
 * by the older rules, and by the newer one to strike with from near that no magic is in, or ammunition.
 */
export function coatablesOf(battle: Pick<Battle, 'edition'>, fighter: Shooter): Coatable[] {
  const { edition } = battle;
  const isFit = (blow: AttackAction): boolean => {
    const sheet = weaponNamed(edition, blow.name);
    if (!sheet || sheet.shoots || !sheet.damage || sheet.damage[1] === 'bludgeoning') return false;
    return edition === '5.1' || (sheet.kind === 'melee' && isPlainWeapon(fighter.creature, blow));
  };
  const weapons = weaponsOwned(battle, fighter).filter((name) => {
    const blow = blowNamed(fighter.creature, name);
    return blow !== undefined && isFit(blow);
  });
  return [...weapons.map((id) => ({ id })), ...coatableAmmo(battle, fighter).map(({ id, count }) => ({ id, count }))];
}

/**
 * Puts an oil out of the pouch on something of somebody's own (see {@link coatablesOf}): by the older rules that is magic
 * and sharper for an hour, and by the newer for good, a weapon being one of magic from then on. Null where it cannot be.
 */
export function coat(battle: Battle, fighter: Fighter, oil: string, id: string, draw: Draw): Coated | null {
  const shot = coatableAmmo(battle, fighter).find((one) => one.id === id);
  if (magicItemOf(oil)?.arms !== 'coats' || !coatablesOf(battle, fighter).some((one) => one.id === id)) return null;
  if (!takeOutOfPouch(battle, oil)) return null;
  const isForGood = battle.edition === '5.2.1';
  if (shot) coatAmmo(battle, fighter, shot);
  if (isForGood) return { beats: [], ...(shot ? {} : { made: `weapon-${SHARPER}/${id}` }) };
  const arms = { weapon: id, toHit: SHARPER, toHarm: SHARPER, magical: true as const, stays: true as const };
  const others = fighter.effects.filter(({ name, boon }) => name === oil && boon?.arms?.weapon !== arms.weapon);
  const from = { name: oil, by: fighter.id, turns: HOUR, magic: true as const };
  const beats = grant(battle, fighter, shot ? {} : { arms }, from, draw);
  fighter.effects.push(...others.filter(({ boon }) => boon?.arms !== undefined || !shot));
  return { beats };
}
