import type { RulesEdition, Spell, SpellBent, SummonAsked } from '@axe/domain/rules5e/rules-data';

/** The spell that calls up a familiar. */
export const FIND_FAMILIAR = 'find-familiar';
/** The forms a familiar of a warlock with a pact for it may take besides those of anybody's, by the edition. */
export const PACT_FORMS: Readonly<Record<RulesEdition, readonly string[]>> = {
  '5.1': ['imp', 'quasit', 'pseudodragon', 'sprite'],
  '5.2.1': ['sphinx-of-wonder', 'imp', 'quasit', 'sprite', 'pseudodragon', 'skeleton', 'venomous-snake'],
};
/** The seconds an action takes. */
const ACTION_S = 6;

/**
 * What of the spell that calls up a familiar is otherwise as a feature has it cast: its forms before those of the book
 * where it brings some, and what else of those it calls is of its own; with an action where it is cast `quickly`, and
 * out of no material where it is `bare`.
 */
export function familiarBent(
  book: readonly Spell[],
  {
    forms = [],
    quickly,
    bare,
    ...over
  }: { forms?: readonly string[]; quickly?: true; bare?: true } & Partial<SummonAsked>
): SpellBent {
  const asked = book.find(({ id }) => id === FIND_FAMILIAR)?.summon;
  return {
    ...(quickly ? { cast: 'action' as const, seconds: ACTION_S, ritual: undefined } : {}),
    ...(bare ? { material: undefined } : {}),
    ...(asked
      ? {
          summon: {
            ...asked,
            ways: asked.ways.map((way) => (forms.length > 0 ? { ...way, ids: [...forms, ...(way.ids ?? [])] } : way)),
            ...over,
          },
        }
      : {}),
  };
}
