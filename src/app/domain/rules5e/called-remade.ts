import { type AskOption, decide } from '@axe/domain/rules5e/asking';
import type { Battle, CalledUp, Fighter } from '@axe/domain/rules5e/battle';
import type {
  CalledMade,
  Creature,
  CreatureAction,
  CreatureSpeed,
  CreatureTrait,
  DamageKind,
  DamageRoll,
} from '@axe/domain/rules5e/rules-data';

/** Where the intelligence of a creature stands among its scores. */
const INT = 3;
/** The kinds of damage a familiar its caster has invested may deal others than, and those it may deal instead. */
const PLAIN: readonly string[] = ['bludgeoning', 'piercing', 'slashing'];
const DARKER = ['necrotic', 'radiant'] as const;
/** How fast a familiar its caster has invested flies or swims, in feet, and what those go by where one is chosen. */
const INVESTED_SPEED = 40;
const MOVES = { flies: 'fly', swims: 'swim' } as const;

/** A creature as whoever called it up has it be: of another kind, cleverer, faster, or with some of the caller's might. */
export function calledRemade(
  creature: Creature,
  { type, countsAs, made }: Pick<CalledUp, 'type' | 'countsAs' | 'made'>
): Creature {
  const kind =
    type || countsAs ? { ...creature, ...(type ? { type } : {}), ...(countsAs ? { countsAs } : {}) } : creature;
  return made
    ? dreaded(invested(withSenses(withWits(withSpeed(kind, made.speed), made.wits), made), made), made)
    : kind;
}

function withSpeed(creature: Creature, walk: number | undefined): Creature {
  return walk === undefined ? creature : { ...creature, speed: { ...creature.speed, walk } };
}

/** A creature with an intelligence of no less than some, where that is said. */
function withWits(creature: Creature, wits: number | undefined): Creature {
  if (wits === undefined || creature.scores[INT] >= wits) return creature;
  const plusOf = (score: number): number => Math.floor((score - 10) / 2);
  const more = plusOf(wits) - plusOf(creature.scores[INT]);
  const raised = (all: readonly number[], to: (one: number) => number): number[] =>
    all.map((one, at) => (at === INT ? to(one) : one));
  return {
    ...creature,
    scores: raised(creature.scores, () => wits),
    saves: raised(creature.saves, (one) => one + more),
  };
}

/** A creature that perceives more than its book has it, and is brought under less, where that is said. */
function withSenses(creature: Creature, { senses, seesInvisible, unmoved, tongues }: CalledMade): Creature {
  const { traits = [], conditionImmune = [] } = creature;
  const sees: CreatureTrait = { name: 'Keen Sight', text: '', boon: { seesInvisible } };
  return {
    ...creature,
    ...(senses ? { senses: { ...creature.senses, ...senses } } : {}),
    ...(seesInvisible ? { traits: [...traits, sees] } : {}),
    ...(unmoved ? { conditionImmune: [...new Set([...conditionImmune, ...unmoved])] } : {}),
    ...(tongues ? { tongues } : {}),
  };
}

/** A familiar with a measure of the might of its caster, whose difficulty its own saving throws are of from then on. */
function invested(creature: Creature, { dc, moves }: CalledMade): Creature {
  if (dc === undefined) return creature;
  const { speed, actions, bonus } = creature;
  const eased = (all: CreatureAction[] | undefined): CreatureAction[] | undefined =>
    all?.map((one) => bettered(one, dc));
  return {
    ...creature,
    speed: aloft(speed, moves),
    actions: eased(actions),
    ...(bonus ? { bonus: eased(bonus) } : {}),
  };
}

function aloft(speed: CreatureSpeed, moves = likelierFor(speed)): CreatureSpeed {
  return { ...speed, [moves]: Math.max(speed[moves] ?? 0, INVESTED_SPEED) };
}

/** What a familiar has more of being let do: flying, unless it flies as fast already. */
function likelierFor({ fly = 0 }: CreatureSpeed): 'fly' | 'swim' {
  return fly < INVESTED_SPEED ? 'fly' : 'swim';
}

/**
 * How a familiar goes about besides as its caller invests it with some of its might, which is as that one chooses.
 */
export function movesChosen(battle: Battle, caster: Fighter, spell: string, { speed }: Creature): 'fly' | 'swim' {
  const options = Object.keys(MOVES).map((way): AskOption => ({ id: way, name: spell, way }));
  const itself = (): string => (likelierFor(speed) === 'fly' ? 'flies' : 'swims');
  const pick = decide(battle, caster, { is: 'gaits', who: caster.id, name: spell }, options, itself);
  return pick === 'swims' ? MOVES.swims : MOVES.flies;
}

function bettered(action: CreatureAction, dc: number): CreatureAction {
  if (action.kind === 'save') return { ...action, dc };
  if (action.kind !== 'attack') return action;
  const { hit, then } = action;
  return {
    ...action,
    ...(hit ? { hit: { ...hit, ...(hit.damage ? { damage: hit.damage.map(darkened) } : {}) } } : {}),
    ...(then ? { then: { ...then, dc } } : {}),
  };
}

function darkened(dealt: DamageRoll): DamageRoll {
  if (dealt.type === 'same') return dealt;
  const kinds: DamageKind[] = [dealt.type].flat();
  return kinds.some((kind) => PLAIN.includes(kind)) ? { ...dealt, type: [...new Set([...kinds, ...DARKER])] } : dealt;
}

/** How hard the look of a goat of terror is to bear, and how far it goes, in feet. */
const TERROR = { dc: 15, feet: 30 } as const;

/** One with as many hit points as it is to have, and a terror to those near it as long as somebody rides it. */
function dreaded(creature: Creature, { hp, dreadful }: CalledMade): Creature {
  const made = hp === undefined ? creature : { ...creature, hp };
  if (!dreadful) return made;
  const terror: CreatureTrait = {
    name: 'Goat of Terror',
    text: '',
    does: 'aura',
    whileRidden: true,
    choosy: true,
    save: 'wis',
    dc: TERROR.dc,
    area: { shape: 'emanation', size: TERROR.feet },
    byMagic: true,
    inures: { after: 'saved' },
    fail: { conditions: [{ is: 'frightened', until: 'minute', saveEnds: true }] },
  };
  return { ...made, traits: [...(made.traits ?? []), terror] };
}
