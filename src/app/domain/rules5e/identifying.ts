import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { homeOf, isHere } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { gearOn, type ItemState } from '@axe/domain/rules5e/item-charges';
import { isCurse, itemBehind, learnedName, storesOf } from '@axe/domain/rules5e/magic-items';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { cursedThingsBeside, uncursesThings } from '@axe/domain/rules5e/uncursing';

/** What stands before what goes by the name of a thing in a way of casting a spell on it. */
const TOUCHES = 'touch@';
/** The way such a spell is cast on a creature. */
export const ON_CREATURE = 'touch-creature';
/** How far off what somebody touches throughout a casting is, in feet. */
const TOUCH_FEET = 5;

/** How much there is left in one store of something, and the most there is in it. */
export interface StoreLeft {
  readonly name: string;
  readonly left: number;
  readonly most: number;
}

/** What a spell has told of something magic: what it is known by from now on, and what is left in its stores. */
export interface Identified {
  readonly item: string;
  readonly stores: readonly StoreLeft[];
  /** The spells on it, where any are. */
  readonly spells: readonly string[];
}

/** Whether a way of casting a spell is what its caster touches: a creature, or a thing by what that goes by. */
export function isTouching(way: string): boolean {
  return way === ON_CREATURE || way.startsWith(TOUCHES);
}

/** What a way of casting a spell on a thing has its caster touch, by what that goes by; nothing for any other way. */
export function itemOfWay(way: string): string | undefined {
  return way.startsWith(TOUCHES) ? way.slice(TOUCHES.length) : undefined;
}

/**
 * The ways a spell that tells what is on a creature it is cast on is cast on a thing in its place: one for each thing
 * magic the party carries, or somebody of it beside its caster wears, and one for each plain weapon in the hands of
 * those that a spell fills; or one for each cursed thing that has hold of one of them, for a spell that ends curses.
 */
export function itemWaysOf(battle: Battle, caster: Fighter, spell: Spell): { spell: Spell; way: string }[] {
  const { works } = spell;
  if (!works) return cursedWaysOf(battle, caster, spell);
  if (works?.does !== 'tells' || works.telling.what !== 'spells') return [];
  const carried = homeOf(caster) === 'party' ? Object.keys(battle.pouch ?? {}) : [];
  const beside = besideOnes(battle, caster);
  const magic = [...beside.flatMap((one) => allGearOn(battle, one)), ...carried].filter(
    (id) => !isCurse(id) && itemBehind(id) !== null
  );
  const filled = beside.flatMap((one) =>
    fillsOf(battle, one).flatMap(({ weapon }) => (gearOn(one).some((id) => isSameArm(id, weapon)) ? [] : [weapon]))
  );
  const all = [...new Set([...magic, ...filled])];
  return all.map((item) => ({
    spell: { ...spell, works: { does: 'tells', telling: { what: 'item', item } } },
    way: `${TOUCHES}${item}`,
  }));
}

/** The ways a spell that ends every curse on a creature it is cast on is cast on a cursed thing that has hold of one. */
function cursedWaysOf(battle: Battle, caster: Fighter, spell: Spell): { spell: Spell; way: string }[] {
  if (!uncursesThings(spell)) return [];
  return cursedThingsBeside(battle, caster).map((item) => ({
    spell: { ...spell, kind: 'works', works: { does: 'looses', item }, lifts: undefined },
    way: `${TOUCHES}${item}`,
  }));
}

/** Everything magic somebody has on them, whether it does anything to them or not. */
function allGearOn({ idleGear = {} }: Battle, fighter: Fighter): readonly string[] {
  return [...gearOn(fighter), ...(Object.hasOwn(idleGear, fighter.id) ? idleGear[fighter.id] : [])];
}

/** Those of a caster's own beside it, itself with them. */
function besideOnes(battle: Battle, caster: Fighter): Fighter[] {
  const { grid } = battle.ground;
  return battle.fighters.filter(
    (one) =>
      one === caster || (isHere(one) && homeOf(one) === homeOf(caster) && feetBetween(grid, caster, one) <= TOUCH_FEET)
  );
}

/**
 * Has somebody learn what something magic is: it is written down as known from then on, and all of it is told, how much
 * is left in what it holds with it.
 */
export function identify(battle: Battle, caster: Fighter, item: string): Identified {
  const wearer = besideOnes(battle, caster).find(
    (one) => allGearOn(battle, one).includes(item) || fillsOf(battle, one).some(({ weapon }) => weapon === item)
  );
  const known = learnedName(item, 'spell');
  if (known !== item) battle.gearCame = [...(battle.gearCame ?? []), { who: caster.id, id: item, as: 'known' }];
  const kept: ItemState = battle.pouchKept?.[item]?.[0] ?? {};
  const spentOf = (name: string): number => (wearer ? wearer.used[name] : kept[name]?.used) ?? 0;
  const stores = [...storesOf(item, battle.edition)].map(([name, { most }]) => ({
    name,
    most,
    left: Math.max(0, most - spentOf(name)),
  }));
  const fills = wearer ? fillsOf(battle, wearer).filter(({ weapon }) => isSameArm(item, weapon)) : [];
  return { item: known, stores, spells: [...new Set(fills.map(({ name }) => name))] };
}

/** The spells that fill the weapons somebody has, and the blow each of those is struck with (see `BoonGiven.arms`). */
function fillsOf(battle: Battle, { effects }: Fighter): { readonly name: string; readonly weapon: string }[] {
  return effects.flatMap(({ name, boon }) =>
    boon?.arms && battle.spellOf(name) ? [{ name, weapon: boon.arms.weapon }] : []
  );
}

/** Whether something is the weapon a blow is struck with, by what each goes by. */
function isSameArm(item: string, weapon: string): boolean {
  const { of, name } = itemBehind(item) ?? { of: item, name: item };
  return of === weapon || name === weapon;
}
