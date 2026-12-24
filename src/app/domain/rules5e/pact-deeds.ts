import type { RulesEdition, SmallAction } from '@axe/domain/rules5e/rules-data';

/** What having the weapon of a pact in one's hand is called, and what else the older rules have one do with it. */
export const PACT_DEED = 'Pact of the Blade';
export const PACT_BIND = 'Bind a Magic Weapon';
export const PACT_BREAK = 'Break the Bond';
export const PACT_DISMISS = 'Dismiss Pact Weapon';

/** How long the older rules have the ritual take by which a magic weapon is bound, or let go of again. */
const RITUAL_S = 60 * 60;

/** What one with a weapon by a pact does with that: with a bonus action by the newer rules, and an action by the older. */
export function pactDeeds(edition: RulesEdition): { readonly actions: SmallAction[]; readonly bonus: SmallAction[] } {
  if (edition === '5.2.1') {
    const text =
      'It conjures a pact weapon in its hand, a simple or martial melee weapon of its choice, or bonds with a magic weapon it carries. The one it had is its pact weapon no more.';
    return { actions: [], bonus: [{ kind: 'bonds', bonds: 'makes', name: PACT_DEED, text }] };
  }
  return {
    actions: [
      {
        kind: 'bonds',
        bonds: 'makes',
        name: PACT_DEED,
        text: 'It creates a pact weapon in its empty hand, in the form of a melee weapon of its choice, or has the magic weapon it bound appear there.',
      },
      {
        kind: 'bonds',
        bonds: 'binds',
        name: PACT_BIND,
        text: 'With a ritual of an hour it makes a magic weapon it holds its pact weapon.',
        seconds: RITUAL_S,
      },
      {
        kind: 'bonds',
        bonds: 'breaks',
        name: PACT_BREAK,
        text: 'With a ritual of an hour it breaks its bond with the magic weapon that is its pact weapon.',
        seconds: RITUAL_S,
      },
    ],
    bonus: [
      {
        kind: 'bonds',
        bonds: 'dismisses',
        name: PACT_DISMISS,
        text: 'It has its pact weapon disappear.',
        free: true,
      },
    ],
  };
}
