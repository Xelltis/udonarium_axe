import { putAway } from '@axe/domain/adventure/run-gear';
import { cladBy, type RunPouch } from '@axe/domain/adventure/run-pouch';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { homeOf } from '@axe/domain/rules5e/battle';
import { allOf, type Goods, without } from '@axe/domain/rules5e/gear-goods';
import { thoseOn } from '@axe/domain/rules5e/mounted';
import { hasBack } from '@axe/domain/rules5e/riding';
import { asksForExoticSaddle, isSaddle, tackPlaceOf } from '@axe/domain/rules5e/tack';

/** A pouch with what the party has of goods written down. */
export type PouchWithGoods = RunPouch & { readonly goods: Goods };

/**
 * Why something of the goods may not be put on an animal, or taken off it: it does not go on one, or not on that one, as
 * no saddle to be ridden in does on one that flies but what is made for that; or somebody sits on it.
 */
export type CladBar = 'unfit' | 'ridden';

/** Whether something is an animal of the party’s that may have something on, by the shape it has of its own. */
export function mayBeClad(one: Fighter): boolean {
  return homeOf(one) === 'party' && !one.unshaped && !one.unshifted && !one.dead && hasBack(one.creature);
}

/** Why something of the goods may not be put on an animal as things stand, or null where it may. */
export function cladBar(battle: Battle, mount: Fighter, id: string): CladBar | null {
  const isOther = isSaddle(id) && id !== 'saddle-exotic' && id !== 'saddle-pack' && asksForExoticSaddle(mount.creature);
  if (!tackPlaceOf(id) || isOther || !mayBeClad(mount)) return 'unfit';
  return thoseOn(battle, mount).length > 0 ? 'ridden' : null;
}

/**
 * The pouch with something of the goods on an animal, and what that had on in its place back among them; nothing where
 * there is none of it.
 */
export function cladIn(pouch: PouchWithGoods, mark: string, id: string): PouchWithGoods | null {
  const left = without(pouch.goods, id);
  if (!left) return null;
  const on = cladBy(pouch, mark);
  const off = on.filter((one) => tackPlaceOf(one) === tackPlaceOf(id));
  const goods = allOf(left, ...off.map((one) => ({ [one]: 1 })));
  return withClad({ ...pouch, goods }, mark, [...on.filter((one) => !off.includes(one)), id]);
}

/** The pouch with something an animal had on back among the goods, or nothing where it had none of it on. */
export function cladOff(pouch: PouchWithGoods, mark: string, id: string): PouchWithGoods | null {
  const on = cladBy(pouch, mark);
  if (!on.includes(id)) return null;
  const goods = allOf(pouch.goods, { [id]: 1 });
  return withClad(
    { ...pouch, goods },
    mark,
    on.filter((one) => one !== id)
  );
}

/**
 * The pouch with all that those had on who are not with the party any more back in it, of what is magic too; nothing
 * where none of them had anything.
 */
export function thingsOfThose(pouch: PouchWithGoods, isWithThem: (mark: string) => boolean): PouchWithGoods | null {
  const gone = [...new Set([...Object.keys(pouch.clad ?? {}), ...Object.keys(pouch.worn)])].filter(
    (mark) => !isWithThem(mark)
  );
  if (gone.length < 1) return null;
  return gone.reduce((all, mark) => {
    const bare = cladBy(all, mark).reduce((now, id) => cladOff(now, mark, id) ?? now, all);
    const { [mark]: had = [], ...worn } = bare.worn;
    return had.reduce<PouchWithGoods>((now, id) => ({ ...putAway(now, id, undefined), goods: now.goods }), {
      ...bare,
      worn,
    });
  }, pouch);
}

function withClad(pouch: PouchWithGoods, mark: string, on: readonly string[]): PouchWithGoods {
  const { clad = {}, ...others } = pouch;
  const { [mark]: _, ...rest } = clad;
  const now = on.length > 0 ? { ...rest, [mark]: on } : rest;
  return Object.keys(now).length > 0 ? { ...others, clad: now } : others;
}
