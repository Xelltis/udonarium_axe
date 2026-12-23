import type { RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';

/** What a monk may add to a hit of its own with a point of its focus, by the id it goes by. */
export const STUNNING_STRIKE = 'stunning-strike';
/** What a monk of the open hand adds to the strikes of its flurry. */
export const OPEN_HAND = 'open-hand-technique';
/** The blows of the flurry that is added to. */
export const FLURRY_STRIKE = 'Flurry Unarmed Strike';
/** What a warlock with a pact weapon may add to a hit of it. */
export const ELDRITCH_SMITE = 'eldritch-smite';
export const LIFEDRINKER = 'lifedrinker';
/** The blow of that weapon. */
export const PACT_BLADE = 'Pact Blade';
/** What a warlock of a fiend does to one it hits. */
export const HURL_THROUGH_HELL = 'hurl-through-hell';

/** What a monk of the open hand sets trembling in one it hits, to bring to an end when it likes. */
export const QUIVERING_PALM = 'quivering-palm';

/** What all of these have alike: done as part of the hit, at no action of its own, and no spell. */
export const AFTER_HIT = { level: 0, cast: 'free', range: 0, lasts: 0, notSpell: true, text: '' } as const;

/** What is there after a hit by either edition, or by both alike, by the id of each. */
const FOLLOWS: Readonly<Record<string, (newer: boolean) => Spell | undefined>> = {
  [STUNNING_STRIKE]: (newer) => ({
    ...AFTER_HIT,
    id: STUNNING_STRIKE,
    name: 'Stunning Strike',
    school: 'necromancy',
    kind: 'save',
    save: 'con',
    afterHit: newer ? { by: 'monks', creature: true, once: true } : { by: 'melee', creature: true },
    fail: { conditions: [{ is: 'stunned', until: newer ? 'sourceStart' : 'sourceEnd' }] },
    ...(newer ? { made: { gives: { speedTimes: 0.5, easyToHit: true, once: true, until: 'sourceStart' } } } : {}),
  }),
  [OPEN_HAND]: (newer) => ({
    ...AFTER_HIT,
    id: OPEN_HAND,
    name: 'Open Hand Technique',
    school: 'evocation',
    kind: 'save',
    save: 'dex',
    afterHit: { by: 'unarmed', creature: true, with: [FLURRY_STRIKE] },
    fail: { conditions: [{ is: 'prone' }] },
    ways: [
      { id: 'topple' },
      ...[15, 10, 5].map((feet) => ({ id: `push-${feet}`, save: 'str' as const, fail: { push: feet } })),
      {
        id: 'addle',
        kind: 'gives',
        save: undefined,
        fail: undefined,
        gives: {
          onHit: newer ? { noOpportunity: true, until: 'targetStart' } : { noReactions: true, until: 'sourceEnd' },
        },
      },
    ],
  }),
  [QUIVERING_PALM]: () => ({
    ...AFTER_HIT,
    id: QUIVERING_PALM,
    name: 'Quivering Palm',
    school: 'necromancy',
    kind: 'gives',
    holdsOne: true,
    afterHit: { by: 'unarmed', creature: true },
    gives: { onHit: { trembles: true } },
  }),
  [ELDRITCH_SMITE]: (newer) =>
    newer
      ? {
          ...AFTER_HIT,
          id: ELDRITCH_SMITE,
          name: 'Eldritch Smite',
          level: 1,
          school: 'evocation',
          kind: 'gives',
          on: 'self',
          afterHit: { by: 'melee', creature: true, with: [PACT_BLADE], once: true },
          gives: { hits: [{ dice: '2d8', type: 'force' }], hitsBy: 'melee', once: true },
          slot: { dice: '1d8' },
          ways: [
            {
              id: 'topple',
              hit: { sizedMore: { noLarger: 'huge', effect: { conditions: [{ is: 'prone' }] } } },
            },
            { id: 'strike' },
          ],
        }
      : undefined,
  [LIFEDRINKER]: (newer) =>
    newer
      ? {
          ...AFTER_HIT,
          id: LIFEDRINKER,
          name: 'Lifedrinker',
          school: 'necromancy',
          kind: 'heal',
          on: 'self',
          plusAbility: true,
          dice: '1d8',
          afterHit: { by: 'melee', creature: true, with: [PACT_BLADE], once: true },
        }
      : undefined,
  [HURL_THROUGH_HELL]: (newer) => ({
    ...AFTER_HIT,
    id: HURL_THROUGH_HELL,
    name: 'Hurl Through Hell',
    school: 'conjuration',
    kind: 'save',
    save: 'cha',
    afterHit: { by: 'any', creature: true, once: true },
    ...(newer
      ? {
          fail: {
            damage: [{ dice: '8d10', type: 'psychic', not: ['fiend'] }],
            conditions: [{ is: 'incapacitated', until: 'sourceEnd' }],
            gone: 'sourceEnd',
          },
        }
      : {
          sure: true,
          fail: { gone: 'sourceEnd' },
          full: { damage: [{ dice: '10d10', type: 'psychic', not: ['fiend'] }] },
        }),
  }),
};

/**
 * What callings let one do as part of a hit, told of as spells are so that it is offered, chosen and done as what is
 * cast after a hit is (see `Spell.afterHit`): a monk stuns whom it hits, or has it fall, be pushed or lose track of
 * things with the strikes of its flurry, or sets its body trembling; a warlock has its pact weapon smite or feed it, or
 * hurls whom it hits through the lower planes. None of these is a spell.
 */
export function afterHitSpellOf(id: string, edition: RulesEdition): Spell | undefined {
  return Object.hasOwn(FOLLOWS, id) ? FOLLOWS[id](edition === '5.2.1') : undefined;
}
