import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { SpellCast, Use } from '@axe/domain/rules5e/blows';
import type { Spell, SpellKnown, SpellsAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** What a hat has come out of it in place of the spell that was meant (see `SpellsAction.pulls`). */
export const HAT_WONDER = 'hat-of-many-spells:wonder';
/** What becomes of whoever an amulet takes to another plane than they meant: what the room says. */
export const ASTRAY = 'amulet-of-the-planes:astray';

/** The most what a spell takes may be worth for it to be pulled out of a hat, in pieces of gold. */
const MOST_WORTH = 1000;

/** What was worked out of each book of spells by {@link pulledOf}. */
const PULLED = new WeakMap<readonly Spell[], readonly SpellKnown[]>();

/**
 * The spells somebody may try to pull out of a hat, each out of a slot of its own level: those of a wizard that they do
 * not have, whose materials are not worth too much.
 */
export function pulledOf(
  { book }: Pick<Battle, 'book'>,
  { creature: { actions = [] } }: Fighter,
  { pulls }: SpellsAction
): readonly SpellKnown[] {
  if (!pulls || !book) return [];
  const all =
    PULLED.get(book) ??
    book.flatMap(({ id, level, classes, consumes = 0, kind }) =>
      level > 0 && classes?.includes('wizard') && consumes <= MOST_WORTH && kind !== 'counter'
        ? [{ spell: id, slot: level }]
        : []
    );
  PULLED.set(book, all);
  const has = new Set(
    actions.flatMap((one) => (one.kind === 'spells' && !one.pulls ? one.spells : [])).map(({ spell }) => spell)
  );
  return all.filter(({ spell }) => !has.has(spell));
}

/** Whether a spell comes off that a thing casts only by a check, and what comes in its place where it does not. */
export interface Misfired {
  readonly beats: Beat[];
  /** What is cast instead, by its id; nothing where the spell comes off. */
  readonly instead?: string;
}

/**
 * Has somebody make the check some things ask of whoever casts by them: of arcana for a spell pulled out of a hat, the
 * harder the higher that is; or of their wits alone for being taken to the plane they mean.
 */
export function misfire(battle: Battle, fighter: Fighter, { action, cast }: Use, draw: Draw): Misfired {
  if (action.kind !== 'spells' || !cast || !(action.pulls || action.asksWits)) return { beats: [] };
  const dc = action.asksWits ?? 10 + cast.level;
  const asked = { ability: 'int' as const, ...(action.pulls ? { skill: 'arcana' } : {}), dc, name: action.name };
  const roll = rollCheck(battle, fighter, asked, draw);
  const made = roll.total >= dc;
  const beats: Beat[] = [
    { is: 'save', who: fighter.id, name: action.name, ability: 'int', dc, roll, made, check: true },
  ];
  if (made) return { beats };
  if (action.pulls) fighter.used[action.name] = Math.max(0, (fighter.used[action.name] ?? 0) - 1);
  return { beats, instead: action.pulls ? HAT_WONDER : ASTRAY };
}

/** A cast with another spell in the place of its own. */
export function insteadOf(battle: Battle, cast: SpellCast, instead: string): SpellCast | undefined {
  const spell = battle.spellOf(instead);
  return spell && { ...cast, spell, known: { spell: instead } };
}
