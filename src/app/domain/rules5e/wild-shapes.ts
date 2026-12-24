import type { ChoiceSheet, ClassPicks } from '@axe/domain/rules5e/class-choices';
import { abilityOfSkill } from '@axe/domain/rules5e/gear-kit';
import type { Creature, CreatureAction, RulesEdition, ShapeAsked, ShapeKept } from '@axe/domain/rules5e/rules-data';
import { ABILITIES, modifierOf } from '@axe/domain/rules5e/rules-data';

/**
 * What a druid may turn itself into from a level on: beasts of so much challenge at the most, which may do no more than
 * that.
 */
interface ShapesAt {
  readonly from: number;
  readonly most: number;
  /** Whether they may neither fly nor, by the older rules, swim. */
  readonly noFly?: true;
  readonly noSwim?: true;
}

const SHAPES_AT: readonly ShapesAt[] = [
  { from: 8, most: 1 },
  { from: 4, most: 0.5, noFly: true },
  { from: 2, most: 0.25, noFly: true, noSwim: true },
];

function shapesAt(level: number): ShapesAt {
  return SHAPES_AT.find(({ from }) => level >= from) ?? SHAPES_AT[SHAPES_AT.length - 1];
}

/** The spell that stands for the shape a druid of a level takes, by its id, which tells what of and for how long. */
export function wildShapeOf(level: number): string {
  return `wild-shape-${shapesAt(level).most}-${level}`;
}

/**
 * What a druid of a level turns itself into: a beast of its choice, whose statistics it has but for its mind and what
 * it is practised at. By the older rules it is one it has seen, and it keeps what its people, its past and its calling give it, and has the hit
 * points of the beast till it is unconscious; by the newer what its calling and its feats do, and its own hit points
 * with as many temporary ones as its level, till it is incapacitated. What it goes about with goes into the beast, falls,
 * or is worn by one that can wear it as it is.
 */
export function wildShapeAsked(level: number, edition: RulesEdition): ShapeAsked {
  const { most, noFly, noSwim } = shapesAt(level);
  const beast: ShapeAsked = {
    kinds: ['beast'],
    most,
    on: 'self',
    mind: true,
    chosen: true,
    wears: 'merged',
    ...(noFly && { noFly }),
  };
  if (edition === '5.2.1') return { ...beast, keeps: 'calling', temp: 'level', while: 'up' };
  return { ...beast, ...(noSwim && { noSwim }), seen: true, keeps: 'people', while: 'awake' };
}

/**
 * The beasts of the newer rules a druid may know the form of, swarms of them among those, by their challenge, and those
 * of them that fly.
 */
const FORMS: readonly (readonly [challenge: number, ids: readonly string[]])[] = [
  [
    0.25,
    [
      'rat',
      'riding-horse',
      'spider',
      'wolf',
      'baboon',
      'badger',
      'boar',
      'camel',
      'cat',
      'constrictor-snake',
      'crab',
      'deer',
      'draft-horse',
      'elk',
      'frog',
      'giant-badger',
      'giant-centipede',
      'giant-crab',
      'giant-fire-beetle',
      'giant-frog',
      'giant-lizard',
      'giant-rat',
      'giant-venomous-snake',
      'giant-weasel',
      'giant-wolf-spider',
      'goat',
      'hyena',
      'jackal',
      'lizard',
      'mastiff',
      'mule',
      'octopus',
      'panther',
      'piranha',
      'pony',
      'scorpion',
      'seahorse',
      'swarm-of-rats',
      'venomous-snake',
      'weasel',
    ],
  ],
  [
    0.5,
    ['ape', 'black-bear', 'crocodile', 'giant-goat', 'giant-seahorse', 'reef-shark', 'swarm-of-insects', 'warhorse'],
  ],
  [
    1,
    [
      'brown-bear',
      'dire-wolf',
      'giant-hyena',
      'giant-octopus',
      'giant-spider',
      'giant-toad',
      'lion',
      'swarm-of-piranhas',
      'tiger',
      'bat',
      'blood-hawk',
      'eagle',
      'giant-bat',
      'giant-wasp',
      'hawk',
      'owl',
      'pteranodon',
      'raven',
      'swarm-of-bats',
      'swarm-of-ravens',
      'vulture',
    ],
  ],
];
const ALL_FORMS = FORMS.flatMap(([, ids]) => ids);

/** What a choice of a form a druid knows goes by, but for its number. */
const KNOWN_FORM = 'known-form';

/**
 * The forms a druid knows where nobody chose others, and the level it learns each at: the first four are the book's
 * own.
 */
const LEARNT: readonly (readonly [form: string, from: number])[] = [
  ['rat', 2],
  ['riding-horse', 2],
  ['spider', 2],
  ['wolf', 2],
  ['black-bear', 4],
  ['crocodile', 4],
  ['brown-bear', 8],
  ['giant-wasp', 8],
];

/** Whether a druid of a level may know a form by the newer rules. */
export function mayKnow(form: string, level: number): boolean {
  const { most } = shapesAt(level);
  return FORMS.some(([challenge, ids]) => challenge <= most && ids.includes(form));
}

/** The choices of the forms a druid by the newer rules knows, one of which it may change as it finishes a long rest. */
export const KNOWN_FORMS: readonly ChoiceSheet[] = LEARNT.map(([form, from], nth) => ({
  id: `${KNOWN_FORM}-${nth + 1}`,
  from,
  edition: '5.2.1',
  of: [form, ...ALL_FORMS.filter((one) => one !== form)],
  isOpen: mayKnow,
  are: 'creatures',
  again: 'longRest',
  group: KNOWN_FORM,
}));

/** The forms a druid of a level knows by the newer rules, as it has chosen them, no one of them twice. */
export function knownFormsOf(level: number, picks: ClassPicks): string[] {
  const chosen = KNOWN_FORMS.filter(({ from }) => level >= from).map(({ id, of }) => picks[id] ?? of[0]);
  return [...new Set(chosen)];
}

/** Whether somebody keeps something it can do in a shape that lets it keep what it has learnt: all but its blows. */
function isKept({ kind }: CreatureAction): boolean {
  return kind !== 'attack' && kind !== 'multi';
}

/**
 * What a creature keeps of its own in a shape besides its mind (see `ShapeKept`): what it is practised at, each at its
 * own bonus or at that of the shape, whichever is better; what its features let it do and make it proof against; and by
 * the newer rules its kind, its hit dice and the senses its feats give it. What it wears is none of that (see
 * `wornInShape`).
 */
export function keptInShape(
  own: Creature,
  form: Creature,
  scores: readonly number[],
  keeps: ShapeKept
): Partial<Creature> {
  const bare = own.bare ?? own;
  const at = (skill: string): number => ABILITIES.indexOf(abilityOfSkill(skill));
  const practised = (bonus: number, ability: number): number =>
    modifierOf(scores[ability]) + bonus - modifierOf(bare.scores[ability]);
  const skills = Object.fromEntries(
    [...new Set([...Object.keys(bare.skills ?? {}), ...Object.keys(form.skills ?? {})])].map((skill) => {
      const [mine, its] = [bare.skills?.[skill], form.skills?.[skill]];
      const plain = modifierOf(scores[at(skill)]);
      return [skill, Math.max(mine === undefined ? plain : practised(mine, at(skill)), its ?? plain)];
    })
  );
  const wise = skills['perception'] ?? modifierOf(scores[ABILITIES.indexOf('wis')]);
  const traits = (bare.traits ?? []).filter(({ of }) => keeps === 'people' || of !== 'people');
  const both = <T>(one: readonly T[] = [], other: readonly T[] = []): T[] => [...new Set([...one, ...other])];
  const list = <K extends 'resists' | 'immune' | 'conditionImmune'>(key: K): Partial<Creature> =>
    form[key] || bare[key] ? { [key]: both<unknown>(form[key], bare[key]) } : {};
  const deeds = (key: 'actions' | 'bonus' | 'reactions'): Partial<Creature> => {
    const kept = (bare[key] ?? []).filter(isKept);
    return kept.length > 0 ? { [key]: [...(form[key] ?? []), ...kept] } : {};
  };
  const senses = Object.assign({}, form.senses, ...traits.map((trait) => trait.senses ?? {}));
  return {
    saves: form.saves.map((save, ability) => Math.max(save, practised(bare.saves[ability], ability))),
    ...(bare.everySave === undefined ? {} : { everySave: bare.everySave }),
    skills,
    ...(bare.tools ? { tools: bare.tools } : {}),
    passivePerception: Math.max(form.passivePerception, 10 + wise),
    traits: [...(form.traits ?? []), ...traits],
    ...list('resists'),
    ...list('immune'),
    ...list('conditionImmune'),
    ...deeds('actions'),
    ...deeds('bonus'),
    ...deeds('reactions'),
    ...(keeps === 'calling' ? { type: bare.type, hp: bare.hp, hitDice: bare.hitDice, senses } : {}),
  };
}
