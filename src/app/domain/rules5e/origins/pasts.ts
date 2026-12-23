import { CHA, CON, DEX, has, INT, STR, WIS } from '@axe/domain/rules5e/adventurer-kit';
import type { ByEdition, Past } from '@axe/domain/rules5e/origins/origin-kit';
import { GAMES_TO_PLAY } from '@axe/domain/rules5e/proficiencies';

/** The past of one's own by the older book, out of what the pasts there are made of. */
export const OWN_PAST = 'own';
/** The two skills it comes with. */
export const PAST_SKILLS = 'past-skills';

/** What each past of a book comes with, but for what it sets one out with. */
export const PASTS = {
  '5.2.1': {
    acolyte: {
      raises: [INT, WIS, CHA],
      feat: { id: 'magic-initiate', list: 'cleric' },
      practice: { given: ['insight', 'religion', 'calligraphers-supplies'] },
    },
    criminal: {
      raises: [DEX, CON, INT],
      feat: { id: 'alert' },
      practice: { given: ['sleight-of-hand', 'stealth', 'thieves-tools'] },
    },
    sage: {
      raises: [CON, INT, WIS],
      feat: { id: 'magic-initiate', list: 'wizard' },
      practice: { given: ['arcana', 'history', 'calligraphers-supplies'] },
    },
    soldier: {
      raises: [STR, DEX, CON],
      feat: { id: 'savage-attacker' },
      practice: {
        given: ['athletics', 'intimidation'],
        chosen: [{ id: 'gaming-set', from: 1, many: 1, of: GAMES_TO_PLAY, first: ['dice-set'] }],
      },
    },
  },
  '5.1': {
    acolyte: {
      practice: { given: ['insight', 'religion'] },
      tongues: { chooses: 2 },
      features: [
        has(
          'Shelter of the Faithful',
          'Those of its faith look up to it. At a temple of that it and its companions are healed and cared for, and give no more than what the spells need for it; its faithful support it, and it alone, in a modest way of life. The priests of the one temple it is tied to help it while it is near, as long as that is no danger to them.'
        ),
      ],
    },
    [OWN_PAST]: {
      practice: { chosen: [{ id: PAST_SKILLS, from: 1, many: 2, first: ['athletics', 'perception'] }] },
      trades: 2,
    },
  },
} as const satisfies ByEdition<Past>;
