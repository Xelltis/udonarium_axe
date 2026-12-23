import { type Battle, type Fighter, homeOf } from '@axe/domain/rules5e/battle';
import { isOnStone } from '@axe/domain/rules5e/battle-ground';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import { magicItemOf } from '@axe/domain/rules5e/magic-items';
import type { CreatureAction, RulesEdition, Spell, SpellKnown, SpellsAction } from '@axe/domain/rules5e/rules-data';
import type { MaterialNeeded } from '@axe/domain/rules5e/spell-materials';
import { materialsOf, needsOf, setAside } from '@axe/domain/rules5e/spell-materials';

/** The seconds a round lasts, which is what an action takes with no fight on. */
export const ACTION_S = 6;
/** The seconds casting a spell as a ritual takes besides what casting it takes. */
export const RITUAL_S = 600;

/** The spell two rings of a price are worn for, for as long as it lasts. */
const WARDING_BOND = 'warding-bond';

/** The callings of the older rules that cast the spells of theirs they have at hand as rituals. */
const RITUAL_ROLES: readonly string[] = ['bard', 'cleric', 'druid', 'wizard'];

/**
 * How the calling of an adventurer lets it cast rituals: by the older rules those of its spells it has at hand, which
 * by the newer ones anybody may and needs no calling for; and for a wizard those of its spell book besides.
 */
export function ritualsFor(
  role: string,
  edition: RulesEdition,
  spells: readonly Spell[],
  book: readonly string[] = []
): SpellsAction['rituals'] {
  const isOwn = edition === '5.1' && RITUAL_ROLES.includes(role);
  const rituals = new Set(spells.filter(({ ritual }) => ritual).map(({ id }) => id));
  const inBook = book.filter((id) => rituals.has(id));
  if (!isOwn && inBook.length < 1) return undefined;
  return { ...(isOwn ? { own: true as const } : {}), ...(inBook.length > 0 ? { book: inBook } : {}) };
}

/**
 * Whether a spell may be cast at all as things stand: with no fight on, whether or not only words tell of it, but as no
 * reaction; in a fight, what does something there, one that takes longer than a turn over as many as it takes (see
 * `turnsToCast`). What it takes that has a price has to be among what the party has (see {@link lackingFor}).
 */
export function isCastNow(battle: Battle, caster: Fighter, action: SpellsAction, spell: Spell): boolean {
  if (!isSupplied(battle, caster, action, spell) || (spell.rooted && isOnStone(battle.ground))) return false;
  if (battle.leisure) return spell.cast !== 'reaction';
  return spell.kind !== 'text' || spell.ways?.some(({ kind = 'text' }) => kind !== 'text') === true;
}

/**
 * What a casting of a spell takes that has a price: nothing where nobody counts what the party has, for a foe, for one
 * who needs no materials for it, and for something magic that casts it.
 */
export function neededFor(
  { goods, edition }: Battle,
  caster: Fighter,
  { without, pouch, name }: SpellsAction,
  spell: Spell
): readonly MaterialNeeded[] {
  if (goods === undefined || homeOf(caster) !== 'party') return [];
  const isBare = without?.includes('material') || spell.material === undefined;
  return isBare || pouch || magicItemOf(name) ? [] : needsOf(edition, spell);
}

/** What of all that the party has not enough of, what others wear for a spell left out (see `wornForSpells`). */
export function lackingFor(
  battle: Battle,
  caster: Fighter,
  action: SpellsAction,
  spell: Spell
): readonly MaterialNeeded[] {
  const left = goodsLess(battle.goods ?? {}, wornForSpells(battle));
  return neededFor(battle, caster, action, spell).filter((need) =>
    need.stuff === 'coins' ? (battle.purse ?? Infinity) < need.gp : setAside(left, need) === undefined
  );
}

/**
 * A spell as it is about to be cast, with what it takes told of it where it takes that for each corpse or for each hit
 * die of its target, for whom it is cast on to be looked at by (see {@link timesPaidFor}).
 */
export function withPrices(battle: Battle, caster: Fighter, action: SpellsAction, spell: Spell): Spell {
  const priced = neededFor(battle, caster, action, spell);
  return !battle.unasked && priced.some(({ each }) => each !== undefined) ? { ...spell, priced } : spell;
}

/** For how many corpses, or hit dice, up to a number the party has what a spell takes for each (see `each`). */
export function timesPaidFor(
  { goods = {} }: Battle,
  { priced = [] }: Pick<Spell, 'priced'>,
  each: NonNullable<MaterialNeeded['each']>,
  most: number
): number {
  const asked = priced.filter((need) => need.each === each);
  let times = most;
  while (times > 0 && !asked.every((need) => setAside(goods, need, times))) times -= 1;
  return times;
}

/** Whether the party has all a casting of a spell takes that has a price. */
function isSupplied(battle: Battle, caster: Fighter, action: SpellsAction, spell: Spell): boolean {
  return battle.unasked === true || lackingFor(battle, caster, action, spell).length < 1;
}

/** The rings those under a spell that takes them wear for as long as it lasts, among what the party has. */
function wornForSpells({ goods = {}, fighters, edition }: Battle): Goods {
  const pairs = fighters.filter(({ effects }) => effects.some(({ name }) => name === WARDING_BOND)).length;
  const [rings] = materialsOf(edition, WARDING_BOND);
  return pairs > 0 ? (setAside(goods, rings, pairs) ?? {}) : {};
}

/** Some goods with others taken out of them. */
function goodsLess(goods: Goods, taken: Goods): Goods {
  return Object.fromEntries(
    Object.entries(goods)
      .map(([id, count]) => [id, count - (Object.hasOwn(taken, id) ? taken[id] : 0)] as const)
      .filter(([, count]) => count > 0)
  );
}

/** Whether a creature may cast one of its spells as a ritual, by how what casts it lets it. */
export function mayCastAsRitual(
  { leisure, edition }: Battle,
  { rituals }: SpellsAction,
  known: SpellKnown,
  { ritual }: Spell
): boolean {
  if (!leisure || !ritual || !known.slot) return false;
  if (known.asRitual) return true;
  return edition === '5.2.1' || (rituals?.own === true && known.of !== undefined);
}

/** The spells only a book lets a creature cast as rituals, being none of those it has at hand to cast so. */
export function ritualsOfBook(battle: Battle, action: SpellsAction): SpellKnown[] {
  if (!battle.leisure) return [];
  const isAtHand = (id: string): boolean =>
    action.spells.some((known) => {
      const spell = known.spell === id ? battle.spellOf(id) : undefined;
      return spell !== undefined && mayCastAsRitual(battle, action, known, spell);
    });
  return (action.rituals?.book ?? []).filter((id) => !isAtHand(id)).map((spell) => ({ spell }));
}

/** The seconds a casting of a spell takes with no fight on. */
export function secondsToCast({ seconds = ACTION_S }: Pick<Spell, 'seconds'>, isRitual = false): number {
  return isRitual ? seconds + RITUAL_S : seconds;
}

/** Takes what a casting of a spell uses up out of what the party has. */
export function payFor(battle: Battle, caster: Fighter, action: CreatureAction, spell: Spell): void {
  if (action.kind !== 'spells') return;
  for (const need of neededFor(battle, caster, action, spell)) {
    if (!need.used) continue;
    if (need.stuff === 'coins') battle.purse = (battle.purse ?? 0) - need.gp;
    else battle.goods = goodsLess(battle.goods!, setAside(battle.goods!, need) ?? {});
  }
}
