import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { bendIdOf, bendsBefore, type Bent, bentUse, inBendOrder } from '@axe/domain/rules5e/bending';
import type { Use } from '@axe/domain/rules5e/blows';
import { storingFor } from '@axe/domain/rules5e/guardian-bond';
import { castThrough } from '@axe/domain/rules5e/shared-senses';
import { isOfWater, settledUse, waterIdsOf } from '@axe/domain/rules5e/water-choices';

/** What of the key of a use tells the ways its spell is bent, and what tells one of those from the next. */
const BENT = '~';
const AND = '+';
/** What stands among those ways for the spell being cast into a guardian, for that to hold it (see `storingFor`). */
const KEPT = 'kept';
/** What stands among them for the spell being cast from the space of another (see `castThrough`). */
const THROUGH = 'through';

/** Casting the spell taken up into a guardian for that to hold it, where whoever takes it up may, or its being so. */
export interface HandKeep {
  readonly guardian: string;
  readonly isOn: boolean;
  /** The key of the same use with the spell cast into the guardian, or no more where it is. */
  readonly key: string;
}

/**
 * Casting the spell taken up from the space of the one through whose senses whoever takes it up perceives, where it
 * may, or its being so.
 */
export interface HandThrough {
  readonly who: string;
  readonly isOn: boolean;
  /** The key of the same use with the spell cast from there, or from its caster's own space where it is so. */
  readonly key: string;
}

/** A way a spell taken up may be bent before it is cast, or is. */
export interface HandBend extends Pick<Bent, 'way' | 'turned'> {
  /** What of what is counted by a name it takes, nothing where it is free. */
  readonly uses: number;
  /** Whether the spell is bent so. */
  readonly isOn: boolean;
  /** The key of the same use bent so as well, or no more where it is. */
  readonly key: string;
}

/** The key of a use without the ways its spell is bent, and the names of those (see `bendIdOf`). */
export function readBentKey(key: string): { base: string; ids: string[] } {
  const [base, bent = ''] = key.split(BENT);
  return { base, ids: bent === '' ? [] : bent.split(AND) };
}

/** The key of a use whose spell is bent some ways, always in the one order. */
export function bentKeyOf(base: string, ids: readonly string[]): string {
  return ids.length < 1 ? base : `${base}${BENT}${inBendOrder(ids).join(AND)}`;
}

/**
 * Whether two keys are of the same spell cast at the same level the same way, by the same of the turn, whatever other
 * ways it is bent.
 */
export function isSameBent(one: string, other: string): boolean {
  const plain = (key: string): string => readBentKey(key).base.replace(/^(action|bonus)/, '');
  const isQuick = (key: string): boolean => readBentKey(key).ids.includes('quickened');
  return plain(one) === plain(other) && isQuick(one) === isQuick(other);
}

/** What of the key of a use tells the ways its spell is bent. */
export function bentKeyPart({ cast, stores, through }: Use): string {
  const ways = [...(stores ? [KEPT] : []), ...(through === undefined ? [] : [THROUGH])];
  return bentKeyOf('', [...(cast?.bends ?? []).map(bendIdOf), ...ways, ...waterIdsOf(cast?.water)]);
}

/** Whether the spell of a use may be cast into a guardian for that to hold it, or is, for whoever takes it up. */
export function keepOffered(battle: Battle, fighter: Fighter, key: string, use: Use): HandKeep | null {
  const { base, ids } = readBentKey(key);
  if (use.stores) {
    const plain = ids.filter((id) => id !== KEPT);
    return { guardian: use.stores, isOn: true, key: bentKeyOf(base, plain) };
  }
  const guardian = storingFor(battle, fighter, use)?.stores;
  return guardian === undefined ? null : { guardian, isOn: false, key: bentKeyOf(base, [...ids, KEPT]) };
}

/** Whether the spell of a use may be cast from the space of another, or is, for whoever takes it up. */
export function throughOffered(battle: Battle, fighter: Fighter, key: string, use: Use): HandThrough | null {
  const { base, ids } = readBentKey(key);
  if (use.through !== undefined) {
    const plain = ids.filter((id) => id !== THROUGH);
    return { who: use.through, isOn: true, key: bentKeyOf(base, plain) };
  }
  const who = castThrough(battle, fighter, use)?.through;
  return who === undefined ? null : { who, isOn: false, key: bentKeyOf(base, [...ids, THROUGH]) };
}

/**
 * The use behind a key whose spell is bent some ways, out of those there are by their keys: one there is bent some of
 * those ways already, bent the rest of them as well, cast into a guardian or from the space of another where the key
 * says so, and the water it rules settled as that does; none where its caster may not have it so.
 */
export function bentBehind(
  battle: Battle,
  fighter: Fighter,
  key: string,
  useOf: (key: string) => Use | undefined
): Use | undefined {
  const { base, ids: all } = readBentKey(key);
  const ids = all.filter((id) => id !== KEPT && id !== THROUGH && !isOfWater(id));
  const [quick, still] = ['quickened', 'subtle'].map((way) => ids.filter((id) => id === way));
  for (const had of [[...quick, ...still], quick, still, []]) {
    const use = useOf(base.replace(/^action/, had.includes('quickened') ? 'bonus' : 'action') + bentKeyOf('', had));
    const left = ids.filter((id) => !had.includes(id));
    const bent = use && bentUse(battle, fighter, use, left);
    const cast = bent && all.includes(THROUGH) ? castThrough(battle, fighter, bent) : bent;
    const placed = cast && settledUse(battle, cast, all);
    if (placed) return all.includes(KEPT) ? storingFor(battle, fighter, placed) : placed;
  }
  return undefined;
}

/**
 * Every way the spell of a use may be bent before it is cast, or is, for whoever takes it up to choose; `isThere` tells
 * whether there is a use behind a key, one that has to be cast bent so as things stand staying that way.
 */
export function bendsOffered(
  battle: Battle,
  fighter: Fighter,
  key: string,
  use: Use,
  isThere: (key: string) => boolean
): HandBend[] {
  const { base, ids } = readBentKey(key);
  const had = (use.cast?.bends ?? []).map((bent): HandBend => {
    const { way, turned, uses } = bent;
    const rest = ids.filter((one) => one !== bendIdOf(bent));
    const plain = bentKeyOf(way === 'quickened' ? base.replace(/^bonus/, 'action') : base, rest);
    return { way, ...(turned ? { turned } : {}), uses, isOn: true, key: isThere(plain) ? plain : key };
  });
  const more = bendsBefore(battle, fighter, use).map((bent): HandBend => {
    const { way, turned, uses } = bent;
    const bentToo = bentKeyOf(base, [...ids, bendIdOf(bent)]);
    return { way, ...(turned ? { turned } : {}), uses, isOn: false, key: bentToo };
  });
  return [...had, ...more];
}
