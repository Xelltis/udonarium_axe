import { react } from '@axe/domain/rules5e/answering';
import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter, SpellStored, StoredWhen } from '@axe/domain/rules5e/battle';
import {
  canReact,
  comesAt,
  fighterOf,
  foesOf,
  freshTurn,
  homeOf,
  isUp,
  makesHelpless,
  STORED_WHEN,
  takeReaction,
} from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, hasLine } from '@axe/domain/rules5e/battle-ground';
import { kindsDealtBy } from '@axe/domain/rules5e/bending';
import { castsOf, type SpellCast, spend, type Use } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { outlook } from '@axe/domain/rules5e/hand';
import { hears } from '@axe/domain/rules5e/hushed';
import type { CreatureTrait, SpellsAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { castIntoThing, keeperFor, keeperNamed } from '@axe/domain/rules5e/spells-in-things';
import { wearerOf } from '@axe/domain/rules5e/stood-by';

/** What a guardian holding a spell for whoever wears its amulet is called in the books, and casting that. */
export const STORING = 'Spell Storing';

/**
 * What a guardian has that has it hold a spell for whoever wears its amulet, if anything (see `CreatureTrait.stores`).
 */
function storesOf({ creature: { traits = [] } }: Fighter): CreatureTrait['stores'] {
  return traits.find(({ stores }) => stores !== undefined)?.stores;
}

/**
 * The guardian that takes half of what somebody is dealt, being bound to the amulet they wear and near enough to it,
 * and the name of what has it do so; nothing where there is none.
 */
export function bearsWith(battle: Battle, wearer: Fighter): { guardian: Fighter; name: string } | undefined {
  for (const guardian of battle.fighters) {
    const trait = guardian.creature.traits?.find(({ bound }) => bound !== undefined);
    if (!trait?.bound || guardian === wearer || guardian.dead || guardian.gone || !comesAt(guardian, wearer)) continue;
    if (feetBetween(battle.ground.grid, guardian, wearer) > trait.bound.within) continue;
    if (wearerOf(battle, guardian) === wearer) return { guardian, name: trait.name };
  }
  return undefined;
}

/**
 * The use of a spell in which whoever wears the amulet of a guardian casts it into that, for it to be held there, where
 * they may: one of a level the guardian holds, turned on it from as near as the rules have that done. Nothing for a
 * spell that is bent, takes turns to cast, or is cast only as something else happens.
 */
export function storingFor(battle: Battle, wearer: Fighter, use: Use): Use | undefined {
  const { cast, standing, chants, released, stores, through } = use;
  if (!cast || standing || chants || released || stores || through !== undefined) return undefined;
  const { spell, bends = [] } = cast;
  if (bends.length > 0 || spell.notSpell || spell.afterHit || spell.cast === 'reaction') return undefined;
  const guardian = battle.fighters.find(
    (one) => holdsFor(battle, one, wearer, cast) && isInReach(battle, wearer, one, cast)
  );
  const into = guardian?.id ?? keeperFor(battle, wearer, use);
  return into === undefined ? undefined : { ...use, stores: into };
}

/**
 * Whether a guardian would hold a spell for somebody: for whoever wears its amulet, and of no higher a level than it
 * may.
 */
function holdsFor(battle: Battle, guardian: Fighter, wearer: Fighter, { level }: Pick<SpellCast, 'level'>): boolean {
  const stores = storesOf(guardian);
  return stores !== undefined && level <= stores.level && isUp(guardian) && wearerOf(battle, guardian) === wearer;
}

/**
 * Whether somebody is near enough to a guardian to cast a spell on it: as near as the newer rules say, and by the older
 * ones as near as the spell reaches, or beside it where the spell goes no farther than its caster.
 */
function isInReach({ ground }: Battle, wearer: Fighter, guardian: Fighter, { spell }: SpellCast): boolean {
  const feet = feetBetween(ground.grid, wearer, guardian);
  const within = storesOf(guardian)?.within ?? Math.max(FEET_A_CELL, spell.range ?? 0);
  return comesAt(wearer, guardian) && feet <= within && (feet <= FEET_A_CELL || hasLine(ground, wearer, guardian));
}

/**
 * Has a spell cast into a guardian be held there in place of doing anything, any other it held being lost. One that
 * casts it at the word of whoever wears its amulet may be told as well when else it is to (see `StoredWhen`).
 */
export function storeSpell(battle: Battle, caster: Fighter, into: string, cast: SpellCast): Beat[] {
  if (keeperNamed(into)) return castIntoThing(battle, caster, into, heldAs(caster, cast), cast);
  const guardian = fighterOf(battle, into);
  if (!guardian) return [];
  const when = storesOf(guardian)?.ordered ? whenChosen(battle, caster, guardian, cast) : undefined;
  guardian.stored = heldAs(caster, cast, when);
  return [{ is: 'stores', who: caster.id, at: guardian.id, spell: cast.spell.id, level: cast.level, as: 'kept' }];
}

function heldAs(caster: Fighter, cast: SpellCast, when?: StoredWhen): SpellStored {
  const { spell, known, level, way, dc, bonus, plus } = cast;
  return {
    known: {
      spell: spell.id,
      level,
      cr: caster.creature.cr,
      ...(known.as ? { as: known.as } : {}),
      ...(way ? { way } : {}),
    },
    by: caster.id,
    dc,
    bonus,
    plus,
    ...(when ? { when } : {}),
  };
}

/** When a guardian is to cast a spell cast into it without being told to, where its caster has it do so at all. */
function whenChosen(battle: Battle, caster: Fighter, guardian: Fighter, cast: SpellCast): StoredWhen | undefined {
  const { spell, level } = cast;
  const options = STORED_WHEN.map((when): AskOption => ({ id: when, name: STORING, way: `when-${when}` }));
  const about = { is: 'stores', who: caster.id, at: guardian.id, name: spell.id, level } as const;
  const picked = decide(battle, caster, about, options, () => likeliestWhen(cast));
  return picked === PASS ? undefined : STORED_WHEN.find((when) => when === picked);
}

/**
 * When one left to itself has its guardian cast a spell: at once as it is hurt where that harms, or as it needs help.
 */
function likeliestWhen({ spell }: SpellCast): StoredWhen {
  return kindsDealtBy(spell).length > 0 ? 'hurt' : 'bloodied';
}

/**
 * The spell a guardian holds, as it may be cast now: with what whoever cast it into it adds, and with none of what the
 * spell takes. By the older rules it is cast only where whoever wears the amulet has it cast.
 */
export function storedLists(battle: Battle, guardian: Fighter): SpellsAction[] {
  const { stored } = guardian;
  if (!stored || !mayCastStored(battle, guardian, stored)) return [];
  const { known, dc, bonus, plus } = stored;
  const without: SpellsAction['without'] = ['verbal', 'somatic', 'material'];
  return [{ kind: 'spells', name: STORING, text: '', without, dc, bonus, plus, spells: [known] }];
}

function mayCastStored(battle: Battle, guardian: Fighter, { due }: SpellStored): boolean {
  if (due || !storesOf(guardian)?.ordered) return true;
  const wearer = wearerOf(battle, guardian);
  return wearer !== undefined && (battle.asking?.byItself(wearer) ?? true) && isHeeded(battle, wearer, guardian);
}

/** Whether somebody may tell a guardian something for it to hear: not while they can do nothing. */
function isHeeded(battle: Battle, wearer: Fighter, guardian: Fighter): boolean {
  return isUp(wearer) && !wearer.effects.some(makesHelpless) && hears(battle, guardian, wearer);
}

/**
 * The guardian somebody may tell to cast the spell it holds, where it only does so at their word and has not had it.
 */
export function toBeOrdered(battle: Battle, wearer: Fighter): Fighter | undefined {
  return battle.fighters.find(
    (one) =>
      one.stored !== undefined &&
      !one.stored.due &&
      storesOf(one)?.ordered === true &&
      isUp(one) &&
      wearerOf(battle, one) === wearer &&
      isHeeded(battle, wearer, one)
  );
}

/** Has somebody tell the guardian bound to their amulet to cast the spell it holds, which it may from then on. */
export function orderGuardian(battle: Battle, wearer: Fighter): Beat[] {
  const guardian = toBeOrdered(battle, wearer);
  return guardian?.stored ? [setOff(guardian, guardian.stored, wearer, 'ordered')] : [];
}

function setOff(guardian: Fighter, stored: SpellStored, by: Fighter, as: 'ordered' | 'due'): Beat {
  guardian.stored = { ...stored, due: true };
  const { spell, level = 0 } = stored.known;
  return { is: 'stores', who: by.id, at: guardian.id, spell, level, as };
}

/** Whether a spell is cast out of what a guardian holds. */
export function isStored({ kind, name }: Pick<Use['action'], 'kind' | 'name'>): boolean {
  return kind === 'spells' && name === STORING;
}

/**
 * What a guardian left to itself chooses from: the spell it was told to cast and nothing else, where that would do any
 * good as things stand.
 */
export function asOrdered(battle: Battle, guardian: Fighter, uses: Use[]): Use[] {
  if (!guardian.stored?.due) return uses;
  const temper = temperOf(guardian);
  const told = uses.filter((use) => isStored(use.action) && bestAim(battle, guardian, use, temper).worth > 0);
  return told.length > 0 ? told : uses;
}

/**
 * Has each guardian that was to cast the spell it holds as something came to pass do so with its reaction, now that it
 * has, where that would do any good: at whatever it does the most to.
 */
export function heedWhen(battle: Battle, beats: readonly Beat[], draw: Draw): Beat[] {
  return battle.fighters.flatMap((guardian) => {
    const { stored } = guardian;
    const by = stored?.when && canReact(guardian) && isUp(guardian) ? fighterOf(battle, stored.by) : undefined;
    return stored?.when && by && hasCome(stored.when, by, beats) ? castWhenDue(battle, guardian, stored, by, draw) : [];
  });
}

/** Whether what a guardian waits for has come to pass with whoever cast the spell into it, by what was done. */
export function hasCome(when: StoredWhen, { id, maxHp }: Fighter, beats: readonly Beat[]): boolean {
  const hurt = beats.flatMap((beat) => (beat.is === 'hurt' && beat.who === id && beat.amount > 0 ? [beat] : []));
  if (when === 'down')
    return hurt.some(({ hp }) => hp <= 0) || beats.some((beat) => beat.is === 'dead' && beat.who === id);
  return hurt.some(({ hp }) => when === 'hurt' || hp * 2 <= maxHp);
}

function castWhenDue(battle: Battle, guardian: Fighter, stored: SpellStored, by: Fighter, draw: Draw): Beat[] {
  const { spent } = guardian;
  const told = setOff(guardian, stored, by, 'due');
  guardian.spent = freshTurn();
  const temper = temperOf(guardian);
  const [best] = [...castsOf(battle, guardian, 'action'), ...castsOf(battle, guardian, 'bonus')]
    .filter(({ action, chants }) => isStored(action) && !chants)
    .map((use) => ({ use, looked: bestAim(battle, guardian, use, temper) }))
    .filter(({ looked }) => looked.worth > 0)
    .sort((a, b) => b.looked.worth - a.looked.worth);
  guardian.spent = spent;
  if (!best) {
    guardian.stored = stored;
    return [];
  }
  takeReaction(guardian);
  return [told, ...react(battle, guardian, best.use, best.looked.aim, draw)];
}

/**
 * Has each guardian that comes into a fight among the foes with no spell in it hold one that whoever wears its amulet
 * cast into it before, out of what they have left for the day: of those it may hold, the one that harms the most.
 */
export function stockGuardians(battle: Battle, coming: readonly Fighter[]): void {
  for (const guardian of coming) {
    if (!storesOf(guardian) || guardian.stored || homeOf(guardian) === 'party') continue;
    const wearer = wearerOf(battle, guardian);
    const [foe] = foesOf(battle, guardian);
    if (!wearer || !foe) continue;
    const harmOf = (use: Use & { cast: SpellCast }): number =>
      outlook(battle, wearer, { use }, foe).amount * (use.cast.spell.area ? 2 : 1);
    const [best] = castsOf(battle, wearer, 'action')
      .filter((use): use is Use & { cast: SpellCast } => use.cast !== undefined && !use.chants)
      .filter(({ cast }) => cast.level > 0 && !cast.bends?.length && holdsFor(battle, guardian, wearer, cast))
      .map((use) => ({ use, harm: harmOf(use) }))
      .filter(({ harm }) => harm > 0)
      .sort((a, b) => b.harm - a.harm);
    if (!best) continue;
    const { spent } = wearer;
    wearer.spent = freshTurn();
    spend(wearer, best.use);
    wearer.spent = spent;
    const when = storesOf(guardian)?.ordered ? likeliestWhen(best.use.cast) : undefined;
    guardian.stored = heldAs(wearer, best.use.cast, when);
  }
}
