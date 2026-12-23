import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { magicItemOf } from '@axe/domain/rules5e/magic-items';
import type {
  Creature,
  Inscribing,
  RulesEdition,
  Spell,
  SpellChange,
  SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** The seconds and the pieces of gold each level of a spell takes to be written into a book. */
const COPIED_S = 7200;
const COPIED_GOLD = 50;
/** What a copy off a scroll is made against, but for the level of the spell. */
const COPIED_DC = 10;

/** A spell somebody may copy off a scroll into its book, what that takes, and how hard it is. */
export interface Copying {
  readonly spell: string;
  /** What the scroll goes by. */
  readonly item: string;
  readonly seconds: number;
  readonly cost: number;
  readonly dc: number;
}

/**
 * How a wizard of a level writes into its spell book, which an evoker of the older rules does evocations into for half.
 */
export function wizardsBook(level: number, edition: RulesEdition, top: number, holds: readonly string[]): Inscribing {
  return { of: 'wizard', top, holds, ...(edition === '5.1' && level >= 2 ? { halves: 'evocation' } : {}) };
}

function bookedOf({ actions = [] }: Creature): (SpellsAction & Required<Pick<SpellsAction, 'inscribes'>>) | undefined {
  return actions.find(
    (one): one is ReturnType<typeof bookedOf> & SpellsAction => one.kind === 'spells' && !!one.inscribes
  );
}

/**
 * The spells of the scrolls the party has that somebody may copy into its book with no fight on, as they can pay for
 * it.
 */
export function copyingOf(battle: Battle, { creature, dead, hp }: Fighter): Copying[] {
  const inscribes = bookedOf(creature)?.inscribes;
  if (!inscribes || dead || hp <= 0) return [];
  const { of, top, holds, halves } = inscribes;
  return Object.entries(battle.pouch ?? {}).flatMap(([item, count]) => {
    const scroll = count > 0 ? magicItemOf(item) : null;
    const spell = scroll?.sort === 'scroll' && scroll.of ? battle.spellOf(scroll.of) : undefined;
    if (!spell || spell.level < 1 || spell.level > top || holds.includes(spell.id)) return [];
    if (of === 'rituals' ? !spell.ritual : !spell.classes?.includes(of)) return [];
    const share = halves !== undefined && spell.school === halves ? 0.5 : 1;
    const cost = spell.level * COPIED_GOLD * share;
    if (cost > (battle.purse ?? 0)) return [];
    return [{ spell: spell.id, item, seconds: spell.level * COPIED_S * share, cost, dc: COPIED_DC + spell.level }];
  });
}

/**
 * Has somebody copy a spell off a scroll into its book: it makes a check of its intelligence (arcana), and the scroll
 * and the gold are gone whether it comes off or not. Nothing where it may not.
 */
export function copyInto(battle: Battle, fighter: Fighter, spell: string, draw: Draw): Beat[] {
  const copying = copyingOf(battle, fighter).find((one) => one.spell === spell);
  if (!copying) return [];
  const { item, cost, dc } = copying;
  battle.pouch = { ...battle.pouch, [item]: (battle.pouch?.[item] ?? 0) - 1 };
  battle.purse = (battle.purse ?? 0) - cost;
  const roll = rollCheck(battle, fighter, { ability: 'int', skill: 'arcana', dc, name: spell }, draw);
  const made = roll.total >= dc;
  if (made) {
    fighter.scribed = [...(fighter.scribed ?? []), spell];
    fighter.creature = withScribed(fighter.creature, [spell], battle.spellOf);
  }
  return [
    { is: 'save', who: fighter.id, name: spell, ability: 'int', dc, roll, made, check: true },
    { is: 'scribes', who: fighter.id, spell, made },
  ];
}

/**
 * A creature with spells written into its book besides those it had: it casts them as rituals, and has them to ready.
 */
export function withScribed(
  creature: Creature,
  scribed: readonly string[] | undefined,
  spellOf: (id: string) => Spell | undefined
): Creature {
  const casting = bookedOf(creature);
  const spells = (scribed ?? []).flatMap((id) => (casting?.inscribes.holds.includes(id) ? [] : (spellOf(id) ?? [])));
  if (!casting || spells.length < 1) return creature;
  const ids = spells.map(({ id }) => id);
  const rituals = spells.filter(({ ritual }) => ritual).map(({ id }) => id);
  const written: SpellsAction = {
    ...casting,
    inscribes: { ...casting.inscribes, holds: [...casting.inscribes.holds, ...ids] },
    ...(rituals.length > 0
      ? { rituals: { ...casting.rituals, book: [...(casting.rituals?.book ?? []), ...rituals] } }
      : {}),
    ...(casting.changes
      ? { changes: casting.changes.map((one) => ({ ...one, come: [...one.come, ...meantFor(one, spells)] })) }
      : {}),
  };
  return { ...creature, actions: creature.actions?.map((one) => (one === casting ? written : one)) };
}

/** Those of the spells written into a book that a change may take out of it (see `SpellChange.fromBook`). */
function meantFor({ fromBook }: SpellChange, spells: readonly Spell[]): string[] {
  if (!fromBook) return [];
  return spells
    .filter(({ level, cast }) => fromBook === 'any' || (level <= 2 && (fromBook === 'masterable' || cast === 'action')))
    .map(({ id }) => id);
}
