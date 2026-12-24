import type { AdventurerRole } from '@axe/domain/rules5e/adventurer-features';
import type { Made, Numbers } from '@axe/domain/rules5e/adventurer-kit';
import { type Arming, armsMade, bothHandsOf, type MasteredArms, WITH_BOTH } from '@axe/domain/rules5e/arming';
import { ARMOUR_WEIGHTS } from '@axe/domain/rules5e/gear-armour';
import { PACT_BLADE, withPactOf } from '@axe/domain/rules5e/pact-arms';
import type {
  ArmourTraining,
  Creature,
  CreatureAction,
  CreatureSpeed,
  CreatureTrait,
  MultiAction,
  RulesEdition,
  SpellsAction,
  Unarmoured,
} from '@axe/domain/rules5e/rules-data';
import { PACT_SLOTS } from '@axe/domain/rules5e/slot-keys';

/** What one of the callings of an adventurer who follows several makes of its sheet, by the level it has in that. */
export interface CallingMade {
  readonly role: AdventurerRole;
  readonly level: number;
  readonly numbers: Numbers;
  readonly made: Made;
}

/** How what several callings make of a sheet is put together: by which rules, and how far their people walk. */
export interface MixedBy {
  readonly edition: RulesEdition;
  readonly walk: number;
}

/** What a warlock has back a use of for a slot of its pact, and for no other. */
const HURLS = 'Hurl Through Hell';

/** What only one of the callings of somebody gives them by the older rules, however many have it. */
const ONCE_ONLY = 'Unarmored Defense';

const unique = <T>(all: readonly T[]): T[] => [...new Set(all)];

/**
 * What somebody has about them by each of their callings: all of it, but for what one has already that another brings
 * just so; and by the older rules none but the first way of theirs of going without armour.
 */
export function traitsTogether(all: readonly (readonly CreatureTrait[])[], edition: RulesEdition): CreatureTrait[] {
  const [first = [], ...others] = all;
  if (others.length < 1) return [...first];
  const together: CreatureTrait[] = [];
  for (const trait of all.flat()) {
    const isHad = together.some(
      ({ name, text }) => name === trait.name && (text === trait.text || (name === ONCE_ONLY && edition === '5.1'))
    );
    if (!isHad) together.push(trait);
  }
  return together;
}

/** The most any of some callings trains one in of armour, one of which may have them wear no metal. */
function trainingOf(all: readonly (ArmourTraining | undefined)[]): ArmourTraining {
  const weights = all.flatMap((one) => (one?.armour ? [ARMOUR_WEIGHTS.indexOf(one.armour)] : []));
  return {
    ...(weights.length > 0 ? { armour: ARMOUR_WEIGHTS[Math.max(...weights)] } : {}),
    ...(all.some((one) => one?.shield) ? { shield: true as const } : {}),
    ...(all.some((one) => one?.noMetal) ? { noMetal: true as const } : {}),
  };
}

function mastersTogether(all: readonly Arming[]): MasteredArms | undefined {
  const masters = all.flatMap((one) => one.masters ?? []);
  if (masters.length < 1) return undefined;
  return {
    chosen: unique(masters.flatMap(({ chosen }) => chosen)),
    carried: masters.reduce((sum, { carried }) => sum + carried, 0),
    among: unique(masters.flatMap(({ among }) => among)),
  };
}

/** What somebody makes their blows out of by all their callings together, with what the first of them set them out with. */
function armingOf(parts: readonly CallingMade[], times: number): Arming {
  const all = parts.flatMap(({ made }) => (made.arms ? [made.arms] : []));
  const [first] = all;
  const focusOf = Object.fromEntries(
    parts.flatMap(({ role, made }) => (made.arms?.focus ? [[role, made.arms.focus]] : []))
  );
  const masters = mastersTogether(all);
  const swaps = unique(all.flatMap((one) => one.swaps ?? []));
  const aims = Math.max(0, ...all.map((one) => one.aims ?? 0));
  const duels = Math.max(0, ...all.map((one) => one.duels ?? 0));
  const lows = all.find((one) => one.lows)?.lows;
  const monk = all.find((one) => one.monk)?.monk;
  const pact = all.find((one) => one.pact)?.pact;
  return {
    str: first.str,
    dex: first.dex,
    skill: first.skill,
    trained: all.some(({ trained }) => trained === 'all')
      ? 'all'
      : unique(all.flatMap(({ trained }) => (trained === 'all' ? [] : trained))),
    ...(masters ? { masters } : {}),
    ...(swaps.length > 0 ? { swaps } : {}),
    ...(aims > 0 ? { aims } : {}),
    ...(duels > 0 ? { duels } : {}),
    ...(lows ? { lows } : {}),
    ...(all.some((one) => one.twofold) ? { twofold: true as const } : {}),
    ...(monk ? { monk } : {}),
    ...(pact ? { pact: { edition: pact.edition } } : {}),
    ...(Object.keys(focusOf).length > 0 ? { focusOf } : {}),
    times,
    pack: first.pack,
  };
}

const isWeaponBlow = (one: CreatureAction): boolean => one.kind === 'attack' && one.arm !== undefined;

/** The names an action of several attacks goes by, by how many those are. */
const SEVERAL: readonly string[] = ['Extra Attack', 'Two Extra Attacks', 'Three Extra Attacks'];

/** Whether something is the Attack action of one who attacks several times with it, as some callings have one do. */
function isSeveral(one: CreatureAction): one is MultiAction {
  return one.kind === 'multi' && one.attackAction === true && SEVERAL.includes(one.name);
}

const timesOf = ({ steps }: MultiAction): number => steps[0]?.times ?? 1;
const isByPactAlone = ({ steps }: MultiAction): boolean =>
  steps.every(({ of }) => of.every((one) => one === PACT_BLADE));

/**
 * The attacks somebody makes with one action by all their callings: as many as the one of those gives them that gives the
 * most, as none of them adds to another, with whatever they strike with; and those with the weapon of a pact alone where
 * those are more.
 */
function severalOf(all: readonly MultiAction[], blows: readonly string[], hasPact: boolean): MultiAction[] {
  const byPact = all.filter(isByPactAlone);
  const others = all.filter((one) => !isByPactAlone(one));
  const [best] = [...others].sort((a, b) => timesOf(b) - timesOf(a));
  const swap = others.find((one) => one.swap)?.swap;
  const most = best ? timesOf(best) : 1;
  const of = unique([...others.flatMap(({ steps }) => steps.flatMap((step) => step.of)), ...blows]);
  return [
    ...byPact.filter((one) => timesOf(one) > most),
    ...(best
      ? [
          {
            ...best,
            steps: [
              { times: most, of: [...of.filter((name) => blows.includes(name)), ...(hasPact ? [PACT_BLADE] : [])] },
            ],
            ...(swap ? { swap } : {}),
          },
        ]
      : []),
  ];
}

/** Whether something is the casting of the spells of a calling, out of spell slots. */
function isCasting(one: CreatureAction): one is SpellsAction & Required<Pick<SpellsAction, 'slots'>> {
  return one.kind === 'spells' && one.slots !== undefined;
}

/** What of the spells of a calling may be cast out of slots that are not of its own: those that take any slot. */
function throughOthers(casting: SpellsAction, slots: Record<string, number>, apart?: string): SpellsAction | undefined {
  const { readies: _, changes: __, rituals: ___, inscribes: ____, apart: _____, ...rest } = casting;
  const spells = casting.spells.filter(
    ({ slot, perDay, ofPact }) => slot !== undefined && perDay === undefined && !ofPact
  );
  if (spells.length < 1) return undefined;
  return { ...rest, spells, slots, ...(apart === undefined ? {} : { apart }) };
}

/**
 * How somebody casts the spells of their callings: those of each by the ability of that, out of the slots all of them
 * give together. One of them being a pact, its slots are counted apart from the others, and whatever takes a slot may be
 * cast out of either.
 */
function castingsOf(parts: readonly CallingMade[]): Map<CreatureAction, SpellsAction[]> {
  const castings = parts.flatMap(({ role, made }) =>
    (made.actions ?? []).filter(isCasting).map((action) => ({ role, action }))
  );
  const bound = castings.find(({ role }) => role === 'warlock');
  const others = castings.filter((one) => one !== bound);
  const own = Object.assign({}, ...others.map(({ action }) => action.slots)) as Record<string, number>;
  const isBoth = bound !== undefined && others.length > 0;
  return new Map(
    castings.map(({ role, action }): [CreatureAction, SpellsAction[]] => {
      const isBound = role === 'warlock';
      const mine: SpellsAction = {
        ...action,
        calling: role,
        slots: isBound ? action.slots : own,
        ...(isBound && isBoth ? { apart: PACT_SLOTS } : {}),
      };
      if (!isBoth) return [action, [mine]];
      const through = isBound ? throughOthers(mine, own) : throughOthers(mine, bound.action.slots, PACT_SLOTS);
      return [action, through ? [mine, through] : [mine]];
    })
  );
}

/**
 * Some of what somebody does by several callings with what they share a store of evened out: one store is of as many
 * uses as the calling that gives the most of them has in it, and none adds to another.
 */
function evened(all: readonly CreatureAction[], most: ReadonlyMap<string, number>): CreatureAction[] {
  return all.map((one) => {
    const count = one.pool === undefined ? undefined : most.get(one.pool);
    return count === undefined || one.perDay === undefined ? one : { ...one, perDay: count };
  });
}

function mostOf(all: readonly CreatureAction[]): Map<string, number> {
  const most = new Map<string, number>();
  for (const { pool, perDay } of all) {
    if (pool !== undefined && perDay !== undefined) most.set(pool, Math.max(most.get(pool) ?? 0, perDay));
  }
  return most;
}

/** How somebody goes without armour: by the older rules in the first way a calling taught them, and in any of the rest. */
function guardOf(parts: readonly CallingMade[], edition: RulesEdition): Unarmoured | undefined {
  const isDefense = ({ role }: CallingMade): boolean => role === 'barbarian' || role === 'monk';
  const [first] = parts.filter(isDefense);
  const ways = parts.flatMap((one) => {
    return one.made.guard && (edition !== '5.1' || !isDefense(one) || one === first) ? [one.made.guard] : [];
  });
  const [best, ...or] = ways;
  return best && (or.length > 0 ? { ...best, or } : best);
}

/** How fast somebody goes: what each of their callings adds to how far their people walk, and as fast by other ways. */
function speedOf(parts: readonly CallingMade[], walk: number): CreatureSpeed | undefined {
  const speeds = parts.flatMap(({ made: { speed } }) => (speed ? [speed] : []));
  if (speeds.length < 1) return undefined;
  const far = speeds.reduce((sum, speed) => sum + speed.walk - walk, walk);
  const others = speeds.flatMap(({ walk: own, ...rest }) =>
    Object.entries(rest).map(([way, feet]) => [way, feet === own ? far : feet] as const)
  );
  return { ...Object.fromEntries(others), walk: far } as CreatureSpeed;
}

/** What somebody knows of the skills by the most any of their callings makes of them. */
function skillsOf(parts: readonly CallingMade[]): Record<string, number> {
  const skills: Record<string, number> = {};
  for (const [skill, bonus] of parts.flatMap(({ made }) => Object.entries(made.skills ?? {}))) {
    skills[skill] = Math.max(skills[skill] ?? -Infinity, bonus);
  }
  return skills;
}

function sensesOf(parts: readonly CallingMade[]): Creature['senses'] {
  const senses: Record<string, number | true> = {};
  for (const [sense, reach] of parts.flatMap(({ made }) => Object.entries(made.senses ?? {}))) {
    const had = senses[sense];
    senses[sense] = typeof reach === 'number' && typeof had === 'number' ? Math.max(had, reach) : reach;
  }
  return Object.keys(senses).length > 0 ? senses : undefined;
}

/**
 * What several callings together make of the sheet of an adventurer, out of what each of them makes of it by the level
 * they have in it alone: all their features, but those that do not add up. Attacks with one action are as many as the
 * best of the callings gives, a store two of them share is of as many uses as the better gives, and the way of going
 * without armour that guards them best at the time is the one they go by. They carry what the first of the callings set
 * them out with.
 */
export function mixed(parts: readonly CallingMade[], { edition, walk }: MixedBy): Made {
  const all = parts.flatMap(({ made }) => made.actions ?? []);
  const several = all.filter(isSeveral);
  const times = Math.max(1, ...several.filter((one) => !isByPactAlone(one)).map(timesOf));
  const arms = armingOf(parts, times);
  const { blows, other } = armsMade(edition, arms);
  const castings = castingsOf(parts);
  const isRemade = (one: CreatureAction): boolean =>
    isWeaponBlow(one) || (one.kind === 'multi' && one.name === WITH_BOTH) || isSeveral(one);
  const isPactApart = [...castings.values()].flat().some(({ apart }) => apart === PACT_SLOTS);
  const ofPact = (one: CreatureAction): CreatureAction =>
    isPactApart && one.kind === 'spells' && one.name === HURLS ? { ...one, apart: PACT_SLOTS } : one;
  const does = all.filter((one) => !isRemade(one)).flatMap((one): CreatureAction[] => castings.get(one) ?? [one]);
  const quick = parts
    .flatMap(({ made }) => made.bonus ?? [])
    .filter((one) => !isWeaponBlow(one))
    .map(ofPact);
  const strikes = does.filter(({ kind }) => kind === 'attack');
  const named = [...strikes, ...blows].map(({ name }) => name);
  const most = mostOf([...does, ...quick]);
  const guard = guardOf(parts, edition);
  const speed = speedOf(parts, walk);
  const senses = sensesOf(parts);
  const of = <T>(read: (made: Made) => readonly T[] | undefined): T[] =>
    unique(parts.flatMap(({ made }) => read(made) ?? []));
  const [resists, withstands, immune, conditionImmune] = [
    of((made) => made.resists),
    of((made) => made.withstands),
    of((made) => made.immune),
    of((made) => made.conditionImmune),
  ];
  const tags = of((made) => made.tags);
  const reactions = parts.flatMap(({ made }) => made.reactions ?? []);
  const bonus = evened([...other, ...quick], most);
  return withPactOf({
    ...(guard ? { guard } : {}),
    trainedIn: trainingOf(parts.map(({ made }) => made.trainedIn)),
    ...(speed ? { speed } : {}),
    skills: skillsOf(parts),
    arms,
    actions: evened(
      [
        ...severalOf(several, named, arms.pact !== undefined),
        ...bothHandsOf({ blows, other }, times),
        ...strikes,
        ...blows,
        ...does.filter(({ kind }) => kind !== 'attack'),
      ],
      most
    ),
    ...(bonus.length > 0 ? { bonus } : {}),
    ...(reactions.length > 0 ? { reactions } : {}),
    ...(resists.length > 0 ? { resists } : {}),
    ...(withstands.length > 0 ? { withstands } : {}),
    ...(immune.length > 0 ? { immune } : {}),
    ...(conditionImmune.length > 0 ? { conditionImmune } : {}),
    ...(senses ? { senses } : {}),
    ...(tags.length > 0 ? { tags } : {}),
    traits: traitsTogether(
      parts.map(({ made }) => made.traits ?? []),
      edition
    ),
  });
}
