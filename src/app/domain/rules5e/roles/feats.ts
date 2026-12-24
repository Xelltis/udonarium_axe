import type { AdventurerRole } from '@axe/domain/rules5e/adventurer-features';
import { CHA, CON, DEX, INT, STR, WIS } from '@axe/domain/rules5e/adventurer-kit';
import type { ClassPicks } from '@axe/domain/rules5e/class-choices';
import { type PracticeChosen, toolsOf } from '@axe/domain/rules5e/proficiencies';
import { STYLE_FEATS } from '@axe/domain/rules5e/roles/fighting-styles';
import { ACTS_EARLY, SAVAGE } from '@axe/domain/rules5e/roles/shared-features';
import type { Creature, CreatureAction, CreatureTrait, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { DAMAGE_KINDS } from '@axe/domain/rules5e/rules-data';
import { SKILLS } from '@axe/domain/rules5e/skills';

/** One of the callings somebody follows so far, the level it has in that, and what it chose by it. */
export interface FollowedSoFar {
  readonly role: AdventurerRole;
  readonly level: number;
  readonly picks: ClassPicks;
}

/** A feat an adventurer may take in place of raising its abilities, and what it asks of it. */
export interface Feat {
  id: string;
  trait: CreatureTrait;
  /** The abilities one of which it raises by one, where it raises any. */
  raises?: readonly number[];
  /** Whether it may be taken by one with these scores and spells who follows these callings. */
  may?: (scores: readonly number[], casts: boolean, followed: readonly FollowedSoFar[]) => boolean;
  /**
   * Which of the kinds of its book it is: one of a past, one of those anybody of the fourth level may take, a style of
   * fighting for those whose calling teaches any, or a boon of the nineteenth.
   */
  kind: 'origin' | 'general' | 'style' | 'epic';
  /** Whether it may be taken more than once. */
  repeats?: true;
  /** The skills and tools it lets one choose to be proficient with. */
  learns?: Omit<PracticeChosen, 'id' | 'from'>;
  /** Whether it has one choose some spells out of the list of a calling (see `initiatesOf`). */
  initiates?: true;
  /** The senses it gives. */
  senses?: Creature['senses'];
  /** What of its trait goes by the score of the ability it raised. */
  scales?: (score: number) => Partial<CreatureTrait>;
  /** What it lets one do with a bonus action, or for nothing. */
  bonus?: readonly CreatureAction[];
}

/** The trait a feat gives one whose score of the ability it raised is that, where it raised one. */
export function traitOfFeat({ trait, scales, senses }: Feat, score: number | undefined): CreatureTrait {
  return {
    ...trait,
    ...(senses ? { senses } : {}),
    ...(score === undefined || !scales ? {} : scales(score)),
  };
}

const BLINK_STEPS = 'Blink Steps';
/** What of all the kinds of damage a body of shadow takes half of. */
const ALL_BUT_PSYCHIC_AND_RADIANT = DAMAGE_KINDS.filter((kind) => kind !== 'psychic' && kind !== 'radiant');

const ALL = [STR, DEX, CON, INT, WIS, CHA];

/** The feat that has one choose spells out of the list of another calling, or its own. */
export const MAGIC_INITIATE = 'magic-initiate';
/** The feat that has one act early in a fight. */
export const ALERT = 'alert';

/** The feats the newer book has those of a past come with, which anybody may take later. */
const OF_A_PAST: readonly Feat[] = [
  { id: ALERT, kind: 'origin', trait: ACTS_EARLY.trait },
  {
    id: MAGIC_INITIATE,
    kind: 'origin',
    repeats: true,
    initiates: true,
    trait: {
      name: 'Magic Initiate',
      text: 'It knows two cantrips and has a level 1 spell ready out of the list of a calling it chose, and casts that spell once between two long rests without a slot.',
    },
  },
  { id: 'savage-attacker', kind: 'origin', trait: SAVAGE.trait },
  {
    id: 'skilled',
    kind: 'origin',
    repeats: true,
    learns: {
      many: 3,
      of: [...Object.keys(SKILLS), ...toolsOf('5.2.1')],
      first: ['perception', 'insight', 'athletics'],
    },
    trait: { name: 'Skilled', text: 'Proficient with three skills or tools it chose. Already counted in.' },
  },
];

/** The feats each edition of the rules has. */
export const FEATS: Readonly<Record<RulesEdition, readonly Feat[]>> = {
  '5.1': [
    {
      id: 'grappler',
      kind: 'general',
      trait: {
        name: 'Grappler',
        text: 'Advantage on attack rolls against a creature it is grappling, and it can try to pin one it grapples.',
        does: 'pins',
        leastScore: { ability: 'str', score: 13 },
        boon: { attacksWell: true, attacksWellOn: 'held' },
      },
      may: (scores) => scores[STR] >= 13,
    },
  ],
  '5.2.1': [
    ...OF_A_PAST,
    ...STYLE_FEATS,
    {
      id: 'grappler',
      kind: 'general',
      trait: {
        name: 'Grappler',
        text: 'Once a turn, when it hits with an unarmed strike of its Attack action, it can both deal damage and grapple. It has advantage on attacks against a creature it is grappling, and moving one of its own size or smaller costs it nothing more.',
        does: 'wrestles',
        boon: { attacksWell: true, attacksWellOn: 'held' },
      },
      raises: [STR, DEX],
      may: (scores) => scores[STR] >= 13 || scores[DEX] >= 13,
    },
    {
      id: 'boon-of-combat-prowess',
      kind: 'epic',
      trait: {
        name: 'Boon of Combat Prowess',
        text: 'When it misses with an attack it can hit instead, and not again until the start of its next turn.',
        perDay: 1,
        renews: 'turn',
        mends: [{ tests: ['attack'], how: 'comes' }],
      },
      raises: ALL,
    },
    {
      id: 'boon-of-dimensional-travel',
      kind: 'epic',
      trait: {
        name: 'Boon of Dimensional Travel',
        text: 'Right after it takes the Attack action or the Magic action, it can teleport up to 30 feet to a space it can see.',
        onAction: BLINK_STEPS,
      },
      raises: ALL,
      bonus: [
        {
          kind: 'step',
          name: BLINK_STEPS,
          text: 'Right after its Attack action or its Magic action it teleports up to 30 feet to a space it can see. It takes no action.',
          distance: 30,
          free: true,
          opened: true,
        },
      ],
    },
    {
      id: 'boon-of-fate',
      kind: 'epic',
      trait: {
        name: 'Boon of Fate',
        text: 'When it or somebody else within 60 feet succeeds or fails at a d20 test, it can add 2d4 to the roll or take them away, and not again until it rolls initiative or finishes a rest.',
        perDay: 1,
        shortRest: true,
        renews: 'initiative',
        mends: [{ tests: ['attack', 'check', 'save'], how: 'either', dice: '2d4', whose: 'any', feet: 60 }],
      },
      raises: ALL,
    },
    {
      id: 'boon-of-irresistible-offense',
      kind: 'epic',
      trait: {
        name: 'Boon of Irresistible Offense',
        text: 'Its bludgeoning, piercing and slashing damage ignores resistance, and an attack it rolls a 20 for deals as much damage more as the ability this raised.',
        does: 'unresisted',
      },
      raises: [STR, DEX],
      scales: (score) => ({ onTwenty: score }),
    },
    {
      id: 'boon-of-spell-recall',
      kind: 'epic',
      trait: {
        name: 'Boon of Spell Recall',
        text: 'Whenever it casts a spell with a slot of level 1 to 4 it rolls 1d4, and the slot is not spent where that comes up as its level.',
        onCast: { by: 'slot', upTo: 4, die: 4 },
      },
      raises: [INT, WIS, CHA],
      may: (_, casts) => casts,
    },
    {
      id: 'boon-of-the-night-spirit',
      kind: 'epic',
      trait: {
        name: 'Boon of the Night Spirit',
        text: 'While in dim light or darkness it can become invisible as a bonus action, until right after it takes an action, a bonus action or a reaction, and it has resistance to all damage but psychic and radiant there.',
        boon: { resists: ALL_BUT_PSYCHIC_AND_RADIANT },
        counts: 'dim',
      },
      raises: ALL,
      bonus: [
        {
          kind: 'gives',
          name: 'Merge with Shadows',
          text: 'In dim light or darkness it becomes invisible as a bonus action, until right after it takes an action, a bonus action or a reaction.',
          on: 'self',
          unlit: true,
          gives: { conditions: ['invisible'], endsOnAct: 'any' },
        },
      ],
    },
    {
      id: 'boon-of-truesight',
      kind: 'epic',
      trait: { name: 'Boon of Truesight', text: 'It has truesight out to 60 feet.' },
      raises: ALL,
      senses: { truesight: 60 },
    },
  ],
};

/**
 * The name a feat goes by in its book, for the id of one; nothing for the styles of fighting, which go by the names
 * those have wherever they are chosen, and for what is no feat.
 */
export function featNamed(id: string): string | undefined {
  const feat = [...FEATS['5.2.1'], ...FEATS['5.1']].find((one) => one.id === id);
  return feat === undefined || feat.kind === 'style' ? undefined : feat.trait.name;
}
