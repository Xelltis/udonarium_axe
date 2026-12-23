import type { Creature, CreatureAction, RulesEdition } from '@axe/domain/rules5e/rules-data';

/** What comes alive by what a creature does, each made out of the stat block of that creature. */
export const ANIMATED_THINGS = ['animated-chain', 'animated-tree'] as const;
export type AnimatedThing = (typeof ANIMATED_THINGS)[number];

export function isAnimatedThing(id: string): id is AnimatedThing {
  return (ANIMATED_THINGS as readonly string[]).includes(id);
}

/** What nothing without a life of its own is brought under. */
export const ANIMATED_IMMUNE = [
  'blinded',
  'charmed',
  'deafened',
  'exhaustion',
  'frightened',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'stunned',
  'unconscious',
] as const;

/**
 * The stat block of a thing that has come alive: a chain, which strikes as its devil does with one and can do nothing
 * else (5.1), or a tree, which is as the treant that woke it is but for its wits and its tongue, and does no more than
 * slam by the older rules, or all but wake others by the newer. Nothing for one the books have no such creature for.
 */
export function animatedThingOf(
  id: AnimatedThing,
  book: ReadonlyMap<string, Creature>,
  edition: RulesEdition
): Creature | undefined {
  const maker = book.get(id === 'animated-chain' ? 'chain-devil' : 'treant');
  if (!maker) return undefined;
  return id === 'animated-chain' ? chainOf(maker) : treeOf(maker, edition);
}

function chainOf({ actions = [], cr }: Creature): Creature {
  const lash = actions.filter(({ kind, name }) => kind === 'attack' && name === 'Chain');
  return {
    id: 'animated-chain',
    name: 'Animated Chain',
    size: 'medium',
    type: 'construct',
    alignment: 'unaligned',
    ac: 20,
    hp: 20,
    hitDice: '',
    initiative: 0,
    speed: { walk: 0 },
    scores: [18, 10, 10, 1, 1, 1],
    saves: [4, 0, 0, -5, -5, -5],
    passivePerception: 5,
    senses: { blindsight: 60 },
    resists: ['piercing'],
    immune: ['psychic', 'thunder'],
    conditionImmune: [...ANIMATED_IMMUNE],
    cr,
    xp: 0,
    actions: lash,
  };
}

function treeOf(treant: Creature, edition: RulesEdition): Creature {
  const isKept = ({ name }: CreatureAction): boolean =>
    edition === '5.1' ? name === 'Slam' : name !== 'Animate Trees';
  const { tongues: _tongues, ...as } = treant;
  const dulled = (at: number): boolean => at === 3 || at === 5;
  return {
    ...as,
    id: 'animated-tree',
    name: 'Animated Tree',
    scores: treant.scores.map((score, at) => (dulled(at) ? 1 : score)),
    saves: treant.saves.map((save, at) => (dulled(at) ? -5 : save)),
    actions: (treant.actions ?? []).filter(isKept),
  };
}
