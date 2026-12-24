import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import type { SpellCast, Use } from '@axe/domain/rules5e/blows';
import { mayCastBeside } from '@axe/domain/rules5e/casts-a-turn';
import type { DamageKind, Spell, SpellBending } from '@axe/domain/rules5e/rules-data';
import { BEND_WAYS, turnKind } from '@axe/domain/rules5e/rules-data';
import { isSent } from '@axe/domain/rules5e/sent-weapons';
import { usesLeftOf } from '@axe/domain/rules5e/stores';

/**
 * One way a spell is bent as it is cast, and what of what is counted by a name that takes, nothing where it is free.
 */
export interface Bent {
  readonly way: SpellBending['way'];
  /** The kind of damage it deals no more, and the kind it deals in place of that, where it changes one. */
  readonly turned?: { readonly from: DamageKind; readonly to: DamageKind };
  readonly pool: string;
  readonly uses: number;
  readonly free?: true;
}

/** The kinds of damage a spell may be bent to deal in place of one another. */
const TURNABLE: readonly DamageKind[] = ['acid', 'cold', 'fire', 'lightning', 'poison', 'thunder'];
/** The rounds of the least a spell has to last to be bent to last longer, and of the longest it lasts then: a day. */
const LONG_ENOUGH = 10;
const A_DAY = 14_400;
/** The feet a spell cast by touch is written to reach, and those it reaches bent to go farther. */
const TOUCH = 5;
const PAST_TOUCH = 30;
/** The ways that go with any other a spell is bent already. */
const BESIDE_OTHERS: readonly SpellBending['way'][] = ['empowered', 'seeking'];
/** The kinds of spell that are turned on one creature, picked for it, and no other thing. */
const AT_ONE: readonly Spell['kind'][] = ['attack', 'save', 'heal', 'gives', 'mark', 'shape', 'cure', 'steady', 'word'];

/** What tells a way a spell is bent from any other: the way, and the kinds of damage it changes where it does. */
export function bendIdOf({ way, turned }: Pick<Bent, 'way' | 'turned'>): string {
  return turned ? `${way}:${turned.from}:${turned.to}` : way;
}

/** The ways somebody has learnt to bend spells. */
export function bendingsOf({ creature: { traits = [] } }: Fighter): SpellBending[] {
  return traits.flatMap(({ bends }) => bends ?? []);
}

/** How somebody bends its spells the better right now: how many ways at once, and whether one of them takes nothing. */
function bendsWell(battle: Battle, { id, creature, effects, spent }: Fighter): { most: number; isFree: boolean } {
  const well = (creature.traits ?? [])
    .flatMap(({ bendsWell }) => bendsWell ?? [])
    .filter((one) => effects.some(({ name, from }) => name === one.while && from === id));
  return {
    most: Math.max(1, ...well.map(({ most = 1 }) => most)),
    isFree: battle.turn === id && !spent.bentFree && well.some(({ free }) => free),
  };
}

/** Whether one bends the next spell one way for nothing (see `BendsWell.free`). */
export function bendsFreely(battle: Battle, fighter: Fighter): boolean {
  return bendsWell(battle, fighter).isFree;
}

/** What bending a spell one way takes of its caster, dear or free, whether or not they have so much. */
function costOf({ uses }: SpellBending, { level }: Pick<SpellCast, 'level'>): number {
  return uses === 'level' ? Math.max(1, level) : uses;
}

/**
 * A spell bent one way more by its caster as it is cast, or null where it may not be: one who has not learnt that way,
 * has not enough left for it, or has bent it that way already, or as many ways as they may at once.
 */
export function mayBend(
  battle: Battle,
  caster: Fighter,
  cast: Pick<SpellCast, 'spell' | 'level' | 'bends'>,
  way: SpellBending['way']
): Bent | null {
  const { spell, bends = [] } = cast;
  const bending = bendingsOf(caster).find((one) => one.way === way);
  if (!bending || spell.notSpell || bends.some((one) => one.way === way)) return null;
  const { most, isFree } = bendsWell(battle, caster);
  const counted = bends.filter((one) => !BESIDE_OTHERS.includes(one.way));
  if (!BESIDE_OTHERS.includes(way) && counted.length >= most) return null;
  const { pool } = bending;
  if (isFree && !bends.some(({ free }) => free)) return { way, pool, uses: 0, free: true };
  const spoken = bends.reduce((sum, one) => sum + (one.pool === pool ? one.uses : 0), 0);
  const uses = costOf(bending, cast);
  return usesLeftOf(caster, pool) - spoken >= uses ? { way, pool, uses } : null;
}

/** Whether a spell is cast at what is some way off: not one that only goes out from its caster. */
function reachesOut({ range = 0, on }: Spell): boolean {
  return range >= TOUCH && on !== 'self';
}

/** Whether a spell can be turned on one creature alone as it is cast, and no other way. */
function isAtOne({ edition }: Battle, { spell, level }: Pick<SpellCast, 'spell' | 'level'>): boolean {
  const { targets = 1, rays = 1, cantripRays = 0, slot, darts, area, anyNumber, leaps, burst } = spell;
  if (edition !== '5.1' || !AT_ONE.includes(spell.kind) || !reachesOut(spell) || spell.afterHit || isSent(spell))
    return false;
  const above = Math.max(0, level - spell.level);
  const isMore = targets + (slot?.targets ?? 0) * above > 1 || rays + (slot?.rays ?? 0) * above > 1;
  return !isMore && cantripRays < 1 && !darts && !area && !anyNumber && leaps === undefined && burst === undefined;
}

/** Whether a spell of an action could be cast as a bonus action instead, as far as the turn of its caster goes. */
function isQuickenable(battle: Battle, caster: Fighter, { spell, slot, ritual }: SpellCast): boolean {
  if (spell.cast !== 'action' || ritual || battle.turn !== caster.id || caster.spent.bonus) return false;
  return mayCastBeside(battle, caster, {
    level: spell.level,
    as: 'bonus',
    quickened: true,
    notSpell: spell.notSpell,
    slot: slot !== undefined,
  });
}

/** Every kind of damage a spell, or any part of one, deals: whatever its rolls are written to be of. */
export function kindsDealtBy(part: unknown): unknown[] {
  if (typeof part !== 'object' || part === null) return [];
  const own = 'dice' in part && 'type' in part ? [part.type] : [];
  return [...new Set([...own, ...Object.values(part).flatMap(kindsDealtBy)])];
}

/** Every kind of damage a spell deals that it may be bent to deal another in place of. */
function turnableOf(spell: Spell): DamageKind[] {
  const dealt = kindsDealtBy(spell);
  return TURNABLE.filter((kind) => dealt.includes(kind));
}

/**
 * The ways a spell may be bent before it is cast, of those a caster has learnt that would do anything about it. What is
 * settled only as it is cast, or later, is none of them (see `asked` of the ways in `spell-bent`).
 */
export function bendsBefore(battle: Battle, caster: Fighter, { as, cast, standing }: Use): Bent[] {
  if (!cast || standing || bendingsOf(caster).length < 1) return [];
  const { spell } = cast;
  const may = (way: SpellBending['way']): Bent[] => {
    const bent = mayBend(battle, caster, cast, way);
    return bent ? [bent] : [];
  };
  const { lasts } = spell;
  const isHeldBetter = battle.edition === '5.2.1' && spell.concentration === true;
  const isLong = lasts !== null && lasts >= LONG_ENOUGH && (lasts < A_DAY || isHeldBetter);
  const isHushable = !spell.wordless || spell.somatic === true || spell.material === 'free';
  const isTwinned = battle.edition === '5.1' ? isAtOne(battle, cast) : (spell.slot?.targets ?? 0) > 0;
  return [
    ...(as === 'action' && isQuickenable(battle, caster, cast) ? may('quickened') : []),
    ...(isHushable ? may('subtle') : []),
    ...(reachesOut(spell) ? may('distant') : []),
    ...(isLong ? may('extended') : []),
    ...turnableOf(spell).flatMap((from) =>
      TURNABLE.filter((to) => to !== from).flatMap((to) =>
        may('transmuted').map((bent) => ({ ...bent, turned: { from, to } }))
      )
    ),
    ...(isTwinned ? may('twinned') : []),
  ];
}

/** A spell as it is once its caster has bent it one way more. */
function bentOnce(battle: Battle, cast: SpellCast, bent: Bent): SpellCast {
  const { spell, level } = cast;
  const bends = [...(cast.bends ?? []), bent];
  switch (bent.way) {
    case 'quickened':
      return { ...cast, bends, spell: { ...spell, cast: 'bonus' } };
    case 'subtle': {
      const isBare = battle.edition === '5.2.1' && spell.material === 'free';
      const plain: Spell = { ...spell, wordless: true, somatic: undefined };
      return { ...cast, bends, spell: isBare ? { ...plain, material: undefined } : plain };
    }
    case 'distant': {
      const { range = 0, distance, area } = spell;
      const far = range === TOUCH ? PAST_TOUCH : range * 2;
      const isStep = spell.kind === 'step' && distance !== undefined;
      return {
        ...cast,
        bends,
        spell: {
          ...spell,
          range: far,
          ...(isStep ? { distance: distance * 2 } : {}),
          ...(area?.range ? { area: { ...area, range: area.range * 2 } } : {}),
        },
      };
    }
    case 'extended':
      return { ...cast, bends, spell: { ...spell, lasts: Math.min(A_DAY, (spell.lasts ?? 0) * 2) } };
    case 'transmuted':
      return { ...cast, bends, spell: bent.turned ? turnKind(spell, bent.turned) : spell };
    case 'twinned':
      if (battle.edition === '5.2.1') return { ...cast, bends, level: level + 1 };
      return {
        ...cast,
        bends,
        spell: { ...spell, targets: 2, within: undefined, ...(spell.kind === 'attack' ? { rays: 2 } : {}) },
      };
    default:
      return { ...cast, bends };
  }
}

/**
 * A use of a spell bent the ways told by their names (see `bendIdOf`), one after another, or null where its caster may
 * not bend it so.
 */
export function bentUse(battle: Battle, caster: Fighter, use: Use, ids: readonly string[]): Use | null {
  const [first, ...rest] = ids;
  if (first === undefined) return use;
  const bent = bendsBefore(battle, caster, use).find((one) => bendIdOf(one) === first);
  if (!bent || !use.cast) return null;
  const as = bent.way === 'quickened' ? 'bonus' : use.as;
  return bentUse(battle, caster, { ...use, as, cast: bentOnce(battle, use.cast, bent) }, rest);
}

/** Spends what bending a spell takes. */
export function payForBends(caster: Fighter, bends: readonly Bent[]): void {
  for (const { pool, uses, free } of bends) {
    if (uses > 0) caster.used[pool] = (caster.used[pool] ?? 0) + uses;
    if (free) caster.spent.bentFree = true;
  }
}

/** Bends a spell one way more as it is being cast, and spends what that takes. */
export function bendNow(caster: Fighter, cast: SpellCast, bent: Bent): void {
  cast.bends = [...(cast.bends ?? []), bent];
  payForBends(caster, [bent]);
}

/** Whether a spell was bent one way as it was cast. */
export function isBent({ bends }: Pick<SpellCast, 'bends'>, way: SpellBending['way']): boolean {
  return bends?.some((one) => one.way === way) === true;
}

/** The names of some ways a spell is bent in the one order they are always told in. */
export function inBendOrder(ids: readonly string[]): string[] {
  const placeOf = (id: string): number => BEND_WAYS.findIndex((way) => id.split(':')[0] === way);
  return [...ids].sort((a, b) => placeOf(a) - placeOf(b));
}
