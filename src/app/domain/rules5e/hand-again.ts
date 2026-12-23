import type { Use } from '@axe/domain/rules5e/blows';

/**
 * What a hand does with a spell of its own that is still going on, for a moment of it to be told from the casting of
 * it: `moves` what it left, or whom it holds, elsewhere; `turns` it another way; `strikes` with what it made, or
 * `hurls` that; `calls` down more of it; `changes` what it does to something else; or has it do the same `again`.
 */
export type HandAgain = 'moves' | 'turns' | 'strikes' | 'hurls' | 'calls' | 'changes' | 'again';

/** What a use of a spell still going on comes to, or nothing for a use of anything else. */
export function againOf({ action, cast, standing }: Use): HandAgain | undefined {
  if (!standing || !cast) return undefined;
  const { kind, to, stays, fail, hand, tide } = cast.spell;
  if (action.kind === 'shift') return stays?.moves?.turns ? 'turns' : 'moves';
  if (hand || fail?.lofts) return 'moves';
  if (kind === 'attack') return to === 'ranged' ? 'hurls' : 'strikes';
  if (stays?.under !== undefined) return 'calls';
  return tide || kind === 'gives' || kind === 'shape' ? 'changes' : 'again';
}
