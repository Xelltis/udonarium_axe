import type { HandUse } from '@axe/domain/rules5e/hand';

/** The ways of a spell whose caster chooses a shape by it to choose that by: those of the way of the spell taken up. */
export function pickedFormsOf(ways: readonly HandUse[], { how }: HandUse): HandUse[] {
  return ways.filter((one) => one.form !== undefined && one.how === how);
}

/**
 * The ways such a spell itself may be cast, each with the first shape there is to choose by it, but for the way taken up,
 * which has the one that is chosen; none for a spell that is cast but one way.
 */
export function pickedHowsOf(ways: readonly HandUse[], armed: HandUse): HandUse[] {
  const hows = new Set(ways.flatMap(({ how }) => how ?? []));
  return [...hows].flatMap((how) => (how === armed.how ? armed : (ways.find((one) => one.how === how) ?? [])));
}
