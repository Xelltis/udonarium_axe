import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';

/**
 * What something magic does only so often: how often, and when it can again. It is counted of the thing and not of
 * whoever has it on, so that it goes with it from hand to hand; and it is written down once, in the book of the thing,
 * where every one of its deeds that draws on it finds it (see {@link stamped}).
 */

/** When what is spent of something comes back to it. */
export const STORE_BACKS = [
  'dawn',
  'dusk',
  'midnight',
  'shortRest',
  'longRest',
  'hours',
  'idle',
  'steady',
  'never',
] as const;
/**
 * Each day at dawn, at dusk or at midnight; with a rest of whoever has it, for whom alone it is counted then; so many
 * hours after it was spent; for each so many hours it is not in use; one at a time, one every so many seconds, for as
 * long as any is left; or not at all.
 */
export type StoreBack = (typeof STORE_BACKS)[number];

/** What one store of something magic holds, and how it fills again. */
export interface ItemStore {
  /** The most there is in it: its charges, or how often it does what it does. */
  readonly most: number;
  readonly back: StoreBack;
  /** The hours it takes, for one that fills after hours or by lying idle, as dice: `24`, `1d12`, `7d4`. */
  readonly hours?: string;
  /**
   * What those hours are counted from: each use by itself, from when it was, or from when what came of it is over; or
   * all of it at once, from when nothing is left in it. From when it was where it says none.
   */
  readonly from?: 'use' | 'end' | 'empty';
  /** How much comes back at a time, as dice; all of it where it says none. */
  readonly dice?: string;
  /** The seconds it takes for each one to come back, for a store that fills one at a time. */
  readonly each?: number;
  /** Whether what it holds are the hit points of the thing itself, which nothing but a blow takes (see `ThingHad.back`). */
  readonly hitPoints?: true;
  /** Whether what it holds are charges, as the books call them. */
  readonly charges?: true;
  /** Whether what it holds are the minutes what it does goes on for (see `SmallAction.byMinutes`). */
  readonly minutes?: true;
  /** What comes of the last of it being spent, by the d20 rolled then. */
  readonly last?: LastCharge;
  /** How much there is in it as it is found, as dice, where that is not the most there may be (see `asFound`). */
  readonly found?: string;
  /** How much of it is spent as it is found, as dice. */
  readonly filled?: string;
  /** How many levels of spells are in it as it is found, as dice, for what spells are cast into (see `spellsFound`). */
  readonly spells?: string;
  /** Whether a creature may be in it as it is found, for what one is shut in (see `foundInFlask`). */
  readonly captive?: true;
}

/** What the last charge of something being spent brings, by the d20 rolled for it. */
export interface LastCharge {
  /**
   * What it is on a 1: gone, only a thing like any other of its kind, or something else magic, by what that goes by.
   * Nothing comes of a 1 where it says none.
   */
  readonly breaks?: 'gone' | 'plain' | (string & {});
  /** The charges it regains on a 20, as dice. */
  readonly regains?: string;
  /** Whether it breaks so whatever comes up, with no roll of any die. */
  readonly always?: true;
}

/**
 * What something holds: one store that all it does draws on, counted by what it goes by itself; or one for each of the
 * things it does, each by the name of that part of it (see {@link partOf}).
 */
export type StoresHeld = ItemStore | Readonly<Record<string, ItemStore>>;

/** What stands between what a thing goes by and one part of what it does. */
const PART = ':';

/** What one part of what something magic does goes by, as `staff-of-thunder-and-lightning:thunderclap`. */
export function partOf(id: string, part: string): string {
  return `${id}${PART}${part}`;
}

/** The part of a magic weapon that is but a weapon: all there is of one nobody is attuned to that asks for that. */
const PLAINLY = 'plain';

/** What a magic weapon goes by of which nothing but the weapon does anything (see {@link isOnlyWeapon}). */
export function asOnlyWeapon(id: string): string {
  return partOf(id, PLAINLY);
}

/** Whether a name is of a magic weapon whose magic does nothing for whoever has it, who strikes with it all the same. */
export function isOnlyWeapon(name: string): boolean {
  return wholeOfPart(name).part === PLAINLY;
}

/** What the thing goes by that a name is of a part of, and that part; the name itself and nothing for a whole one. */
export function wholeOfPart(name: string): { readonly id: string; readonly part: string } {
  const at = name.lastIndexOf(PART);
  return at < 0 ? { id: name, part: '' } : { id: name.slice(0, at), part: name.slice(at + 1) };
}

/** Every store something has in an edition, by what is counted under it. */
export function storesIn(
  held: StoresHeld | ((edition: RulesEdition) => StoresHeld | undefined) | undefined,
  id: string,
  edition: RulesEdition
): ReadonlyMap<string, ItemStore> {
  const stores = typeof held === 'function' ? held(edition) : held;
  if (!stores) return new Map();
  if (isOne(stores)) return new Map([[id, stores]]);
  return new Map(Object.entries(stores).map(([part, store]) => [part === '' ? id : partOf(id, part), store]));
}

function isOne(stores: StoresHeld): stores is ItemStore {
  return typeof (stores as ItemStore).most === 'number';
}

/** Whether a store is one of whoever has the thing, which their own rests fill, and not of the thing itself. */
export function isOfItsWearer({ back }: ItemStore): boolean {
  return back === 'shortRest' || back === 'longRest';
}

/**
 * A creature with everything that draws on some stores told how much there is in them, among all it does and has about
 * it: whoever writes what a thing does names the store it draws on, by the name of it or as what it shares.
 */
export function stamped(creature: Creature, stores: ReadonlyMap<string, ItemStore>): Creature {
  if (stores.size < 1) return creature;
  const mark = <T extends { name: string; pool?: string }>(one: T): T => {
    const store = stores.get(one.pool ?? one.name);
    if (!store) return one;
    return { ...one, store, perDay: store.most, ...(store.back === 'shortRest' ? { shortRest: 'all' as const } : {}) };
  };
  const { actions, bonus, reactions, traits } = creature;
  return {
    ...creature,
    ...(actions ? { actions: actions.map(mark) } : {}),
    ...(bonus ? { bonus: bonus.map(mark) } : {}),
    ...(reactions ? { reactions: reactions.map(mark) } : {}),
    ...(traits ? { traits: traits.map(mark) } : {}),
  };
}
