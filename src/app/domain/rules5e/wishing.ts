import { type Battle, type Fighter, isAble } from '@axe/domain/rules5e/battle';
import { hears } from '@axe/domain/rules5e/hushed';
import { askedFor } from '@axe/domain/rules5e/interventions';
import { trulyOf } from '@axe/domain/rules5e/own-shapes';
import type { CreatureAction, Spell, SpellKnown, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { sharesTongue } from '@axe/domain/rules5e/tongues';

/** The spell, by its id, and what the spells it is cast for go under. */
const WISH = 'wish';
const WISHES = 'Wish';
/** The level of the slot it takes, and the highest one of a spell it stands in for. */
const SLOT = 9;
const MOST_WISHED = 8;

/**
 * What one with Wish at hand casts by it beside the spell itself: any spell of the eighth level or lower that is no
 * reaction, whoever else's it is and as an action whatever it takes otherwise, with none of what that asks for but its
 * words, and out of one of the slots of the ninth level it has.
 */
export function wishesOf(actions: readonly CreatureAction[], book: readonly Spell[]): SpellsAction[] {
  return actions.flatMap((one): SpellsAction[] => {
    if (one.kind !== 'spells' || !one.spells.some(({ spell }) => spell === WISH)) return [];
    const { ability, dc, bonus, slots } = one;
    const perDay = slots?.[SLOT] ?? 0;
    const spells = wishedFor(book);
    if (perDay < 1 || spells.length < 1) return [];
    return [
      {
        kind: 'spells',
        name: WISHES,
        text: 'It casts any spell of level 8 or lower that is no reaction, without its components.',
        ability,
        dc,
        bonus,
        pool: slotPoolOf(SLOT),
        perDay,
        asked: true,
        without: ['somatic', 'material'],
        spells,
      },
    ];
  });
}

/** The spells of a book a wish stands in for, each as an action. */
function wishedFor(book: readonly Spell[]): SpellKnown[] {
  return askedFor(book, ({ level, cast }) => level <= MOST_WISHED && cast !== 'reaction', 'action');
}

/** What was worked out of each book of spells by {@link wishedOf}. */
const WISHED = new WeakMap<readonly Spell[], readonly SpellKnown[]>();

/** What something that casts Wish casts besides the spell itself: what that stands in for, of the books at hand. */
export function wishedOf({ book }: Pick<Battle, 'book'>, { wishes }: SpellsAction): readonly SpellKnown[] {
  if (!wishes || !book) return [];
  const known = WISHED.get(book) ?? wishedFor(book);
  WISHED.set(book, known);
  return known;
}

/** How often one that grants wishes does before it takes a year to do so again. */
const WISHES_GRANTED = 3;
const DAYS_A_YEAR = 365;
/** The word its book calls those by who may not have a wish of theirs granted. */
const GENIE = 'genie';

/**
 * The wishes a creature that has learnt to cast Wish grants others by the spellcasting of its own (see
 * `SpellsAction.behalf`): the spell itself, for whatever else is wished for, and any it stands in for.
 */
export function grantedWishes(actions: readonly CreatureAction[], book: readonly Spell[]): SpellsAction[] {
  const own = actions.find((one): one is SpellsAction => one.kind === 'spells' && one.ability !== undefined);
  if (!own || !book.some(({ id }) => id === WISH)) return [];
  const { ability, dc } = own;
  return [
    {
      kind: 'spells',
      name: WISHES,
      text: 'It casts Wish on behalf of a creature that is no genie and communicates a wish, three times in all.',
      ability,
      dc,
      perDay: WISHES_GRANTED,
      daysFor: DAYS_A_YEAR,
      asked: true,
      behalf: true,
      without: ['somatic', 'material'],
      spells: [{ spell: WISH }, ...wishedFor(book)],
    },
  ];
}

/**
 * Whether there is somebody whose wish a genie may grant: one that is none itself, is awake to tell of the wish, is
 * heard by it, and has a language in common with it.
 */
export function isWishedOf(battle: Battle, fighter: Fighter): boolean {
  return battle.fighters.some(
    (one) =>
      isAble(one) && !trulyOf(one).tags?.includes(GENIE) && hears(battle, fighter, one) && sharesTongue(fighter, one)
  );
}

const SLOTS = 'slot:';

/** The name of the store the slots of a level are counted in, for what draws on them by itself (see `ActionBase.pool`). */
export function slotPoolOf(level: number): string {
  return `${SLOTS}${level}`;
}

/** Whether what an action draws on is slots for spells. */
export function drawsOnSlots({ pool }: Pick<CreatureAction, 'pool'>): boolean {
  return pool?.startsWith(SLOTS) ?? false;
}
