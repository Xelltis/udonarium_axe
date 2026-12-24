import type { AdventurerRole } from '@axe/domain/rules5e/adventurer-features';
import { type ChoicesMade, idAtLevel } from '@axe/domain/rules5e/class-choices';
import { ABILITIES, type Creature, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { SKILLS } from '@axe/domain/rules5e/skills';

/** The tools of a trade, as both books list them. */
const ARTISANS_TOOLS = [
  'alchemists-supplies',
  'brewers-supplies',
  'calligraphers-supplies',
  'carpenters-tools',
  'cartographers-tools',
  'cobblers-tools',
  'cooks-utensils',
  'glassblowers-tools',
  'jewelers-tools',
  'leatherworkers-tools',
  'masons-tools',
  'painters-supplies',
  'potters-tools',
  'smiths-tools',
  'tinkers-tools',
  'weavers-tools',
  'woodcarvers-tools',
] as const;

/** The instruments of both books. */
const INSTRUMENTS = [
  'bagpipes',
  'drum',
  'dulcimer',
  'flute',
  'horn',
  'lute',
  'lyre',
  'pan-flute',
  'shawm',
  'viol',
] as const;

/** Those of them one blows. */
const WINDS: readonly string[] = ['bagpipes', 'flute', 'horn', 'pan-flute', 'shawm'];

/** Whether somebody is at home with any instrument one blows. */
export function playsWinds({ tools = {} }: Pick<Creature, 'tools'>): boolean {
  return WINDS.some((one) => one in tools);
}

const KITS = [
  'disguise-kit',
  'forgery-kit',
  'herbalism-kit',
  'navigators-tools',
  'poisoners-kit',
  'thieves-tools',
] as const;
const GAMES = ['dice-set', 'playing-cards'] as const;
/** The games only the newer book lists, and what one may be at home with only by the older. */
const GAMES_NEWER = ['dragonchess-set', 'three-dragon-ante-set'] as const;
const VEHICLES = ['land-vehicles', 'water-vehicles'] as const;

const ALL_TOOLS = [
  ...ARTISANS_TOOLS,
  ...INSTRUMENTS,
  ...KITS,
  ...GAMES,
  ...GAMES_NEWER,
  ...VEHICLES,
] as const satisfies readonly string[];

/** What somebody may be proficient with that is no skill. */
export type Tool = (typeof ALL_TOOLS)[number];

/** The tools there are by an edition of the rules. */
export function toolsOf(edition: RulesEdition): readonly Tool[] {
  const others: readonly Tool[] = edition === '5.1' ? GAMES_NEWER : VEHICLES;
  return ALL_TOOLS.filter((tool) => !others.includes(tool));
}

/** Whether something is the name of a tool. */
export function isTool(name: string): name is Tool {
  return ALL_TOOLS.some((tool) => tool === name);
}

/** Whether something is an instrument, to play or for a bard to cast through. */
export function isInstrument(name: string): boolean {
  return INSTRUMENTS.some((one) => one === name);
}

const EVERY_SKILL = Object.keys(SKILLS);

/** Some skills or tools an adventurer comes to be proficient with at a level, so many of those there are to choose. */
export interface PracticeChosen {
  readonly id: string;
  readonly from: number;
  readonly many: number;
  /** What there is to choose from, any skill there is where that is not told. */
  readonly of?: readonly string[];
  /** What it has where nobody chose for it, the first of them first. */
  readonly first: readonly string[];
}

/** Some of what an adventurer is proficient with that it comes to be twice as good at, at a level. */
export interface ExpertiseChosen {
  readonly from: number;
  readonly many: number;
  /** What it has to be one of, any skill it is proficient in where that is not told. */
  readonly of?: readonly string[];
  readonly first: readonly string[];
}

/** What a calling has those of it be proficient with, as an edition of the rules tells it. */
interface CallingPractice {
  readonly given?: readonly string[];
  readonly chosen: readonly PracticeChosen[];
  readonly expert?: readonly ExpertiseChosen[];
}

/** The choice of the skills of a calling. */
export const CLASS_SKILLS = 'skills';
/** What an adventurer is an expert in, by the level it chooses that at. */
export const EXPERTISE = 'expertise';

const skills = (many: number, of: readonly string[] | undefined, first: readonly string[]): PracticeChosen => ({
  id: CLASS_SKILLS,
  from: 1,
  many,
  ...(of ? { of } : {}),
  first,
});

/** What an adventurer is proficient with by its people or its past: what comes with it, and what it chooses of it. */
export interface BornPractice {
  readonly given?: readonly string[];
  readonly chosen?: readonly PracticeChosen[];
}

/** The sets of games somebody may be at home with one of. */
export const GAMES_TO_PLAY: readonly string[] = [...GAMES, ...GAMES_NEWER];

const OF_BARBARIAN = ['animal-handling', 'athletics', 'intimidation', 'nature', 'perception', 'survival'];
const OF_CLERIC = ['history', 'insight', 'medicine', 'persuasion', 'religion'];
const OF_DRUID = ['arcana', 'animal-handling', 'insight', 'medicine', 'nature', 'perception', 'religion', 'survival'];
const OF_FIGHTER = [
  'acrobatics',
  'animal-handling',
  'athletics',
  'history',
  'insight',
  'intimidation',
  'perception',
  'survival',
];
const OF_MONK = ['acrobatics', 'athletics', 'history', 'insight', 'religion', 'stealth'];
const OF_PALADIN = ['athletics', 'insight', 'intimidation', 'medicine', 'persuasion', 'religion'];
const OF_RANGER = [
  'animal-handling',
  'athletics',
  'insight',
  'investigation',
  'nature',
  'perception',
  'stealth',
  'survival',
];
const OF_ROGUE = [
  'acrobatics',
  'athletics',
  'deception',
  'insight',
  'intimidation',
  'investigation',
  'perception',
  'persuasion',
  'sleight-of-hand',
  'stealth',
];
const OF_SORCERER = ['arcana', 'deception', 'insight', 'intimidation', 'persuasion', 'religion'];
const OF_WARLOCK = ['arcana', 'deception', 'history', 'intimidation', 'investigation', 'nature', 'religion'];
const OF_WIZARD = ['arcana', 'history', 'insight', 'investigation', 'medicine', 'religion'];

const THREE_INSTRUMENTS: PracticeChosen = {
  id: 'instruments',
  from: 1,
  many: 3,
  of: INSTRUMENTS,
  first: ['lute', 'flute', 'drum'],
};
const TRADE_OR_INSTRUMENT: PracticeChosen = {
  id: 'trade',
  from: 1,
  many: 1,
  of: [...ARTISANS_TOOLS, ...INSTRUMENTS],
  first: ['calligraphers-supplies'],
};
const loreSkills = (...first: readonly string[]): PracticeChosen => ({ id: 'lore-skills', from: 3, many: 3, first });

/** What those of each calling are proficient with by each edition, and expert in, with what nobody chose for them. */
const BY_CALLING: Readonly<Record<AdventurerRole, Readonly<Record<RulesEdition, CallingPractice>>>> = {
  barbarian: {
    '5.1': { chosen: [skills(2, OF_BARBARIAN, ['perception', 'survival'])] },
    '5.2.1': {
      chosen: [
        skills(2, OF_BARBARIAN, ['perception', 'survival']),
        { id: 'primal-knowledge', from: 3, many: 1, of: OF_BARBARIAN, first: ['animal-handling'] },
      ],
    },
  },
  bard: {
    '5.1': {
      chosen: [
        skills(3, undefined, ['performance', 'persuasion', 'stealth']),
        THREE_INSTRUMENTS,
        loreSkills('athletics', 'investigation', 'arcana'),
      ],
      expert: [
        { from: 3, many: 2, first: ['persuasion', 'performance'] },
        { from: 10, many: 2, first: ['perception', 'stealth'] },
      ],
    },
    '5.2.1': {
      chosen: [
        skills(3, undefined, ['performance', 'persuasion', 'stealth']),
        THREE_INSTRUMENTS,
        loreSkills('acrobatics', 'athletics', 'investigation'),
      ],
      expert: [
        { from: 2, many: 2, first: ['persuasion', 'performance'] },
        { from: 9, many: 2, first: ['perception', 'stealth'] },
      ],
    },
  },
  cleric: {
    '5.1': { chosen: [skills(2, OF_CLERIC, ['medicine', 'persuasion'])] },
    '5.2.1': { chosen: [skills(2, OF_CLERIC, ['medicine', 'persuasion'])] },
  },
  druid: {
    '5.1': { given: ['herbalism-kit'], chosen: [skills(2, OF_DRUID, ['perception', 'survival'])] },
    '5.2.1': { given: ['herbalism-kit'], chosen: [skills(2, OF_DRUID, ['perception', 'survival'])] },
  },
  fighter: {
    '5.1': { chosen: [skills(2, OF_FIGHTER, ['perception', 'survival'])] },
    '5.2.1': { chosen: [skills(2, [...OF_FIGHTER, 'persuasion'], ['perception', 'survival'])] },
  },
  monk: {
    '5.1': { chosen: [skills(2, OF_MONK, ['acrobatics', 'stealth']), TRADE_OR_INSTRUMENT] },
    '5.2.1': { chosen: [skills(2, OF_MONK, ['acrobatics', 'stealth']), TRADE_OR_INSTRUMENT] },
  },
  paladin: {
    '5.1': { chosen: [skills(2, OF_PALADIN, ['insight', 'persuasion'])] },
    '5.2.1': { chosen: [skills(2, OF_PALADIN, ['insight', 'persuasion'])] },
  },
  ranger: {
    '5.1': { chosen: [skills(3, OF_RANGER, ['athletics', 'nature', 'survival'])] },
    '5.2.1': {
      chosen: [skills(3, OF_RANGER, ['athletics', 'nature', 'survival'])],
      expert: [
        { from: 2, many: 1, first: ['perception'] },
        { from: 9, many: 2, first: ['stealth', 'survival'] },
      ],
    },
  },
  rogue: {
    '5.1': {
      given: ['thieves-tools'],
      chosen: [skills(4, [...OF_ROGUE, 'performance'], ['acrobatics', 'insight', 'investigation', 'perception'])],
      expert: [
        { from: 1, many: 2, of: [...EVERY_SKILL, 'thieves-tools'], first: ['stealth', 'sleight-of-hand'] },
        { from: 6, many: 2, of: [...EVERY_SKILL, 'thieves-tools'], first: ['perception', 'investigation'] },
      ],
    },
    '5.2.1': {
      given: ['thieves-tools'],
      chosen: [skills(4, OF_ROGUE, ['acrobatics', 'insight', 'investigation', 'perception'])],
      expert: [
        { from: 1, many: 2, first: ['stealth', 'sleight-of-hand'] },
        { from: 6, many: 2, first: ['perception', 'investigation'] },
      ],
    },
  },
  sorcerer: {
    '5.1': { chosen: [skills(2, OF_SORCERER, ['arcana', 'persuasion'])] },
    '5.2.1': { chosen: [skills(2, OF_SORCERER, ['arcana', 'persuasion'])] },
  },
  warlock: {
    '5.1': { chosen: [skills(2, OF_WARLOCK, ['arcana', 'deception'])] },
    '5.2.1': { chosen: [skills(2, OF_WARLOCK, ['arcana', 'deception'])] },
  },
  wizard: {
    '5.1': { chosen: [skills(2, OF_WIZARD, ['insight', 'investigation'])] },
    '5.2.1': {
      chosen: [skills(2, [...OF_WIZARD, 'nature'], ['insight', 'investigation'])],
      expert: [
        {
          from: 2,
          many: 1,
          of: ['arcana', 'history', 'investigation', 'medicine', 'nature', 'religion'],
          first: ['arcana'],
        },
      ],
    },
  },
};

/** Anything a calling has those choose or be proficient with who take it up beside another. */
const TAKEN_UP: Readonly<Partial<Record<AdventurerRole, CallingPractice>>> = {
  bard: {
    chosen: [
      skills(1, undefined, ['persuasion', 'performance']),
      { id: 'instruments', from: 1, many: 1, of: INSTRUMENTS, first: ['lute'] },
    ],
  },
  ranger: { chosen: [skills(1, OF_RANGER, ['survival', 'nature', 'athletics'])] },
  rogue: {
    given: ['thieves-tools'],
    chosen: [skills(1, OF_ROGUE, ['stealth', 'perception', 'acrobatics'])],
  },
};
const NOTHING_GAINED: CallingPractice = { chosen: [] };

/** What a calling has those be proficient with who take it up beside another: of its first level, that alone. */
function takenUp(role: AdventurerRole, edition: RulesEdition): CallingPractice {
  const { given, chosen } = TAKEN_UP[role] ?? NOTHING_GAINED;
  const { chosen: own, expert } = BY_CALLING[role][edition];
  const ofRogue =
    role === 'rogue' && edition === '5.1'
      ? chosen.map((one) => ({ ...one, of: [...OF_ROGUE, 'performance'] }))
      : chosen;
  return {
    ...(given ? { given } : {}),
    chosen: [...ofRogue, ...own.filter(({ from }) => from > 1)],
    ...(expert ? { expert } : {}),
  };
}

/** Which of its callings has somebody be proficient with something, and what has it choose that. */
export interface PracticedBy {
  readonly role: AdventurerRole;
  readonly isFirst: boolean;
  readonly made: ChoicesMade;
}

/** How many times over somebody adds its proficiency bonus to a check, by the skill or the tool of it. */
export type Practised = Readonly<Record<string, 1 | 2>>;

/** What nothing is learnt twice of, whichever of its choices an adventurer learns it by. */
const LEARNT = 'learnt';
/** What it learns by a feat, whatever its calling and its birth. */
const LEARNT_LATER: readonly string[] = ['skilled'];

/** What an adventurer is proficient with, as it comes to that level by level. */
export class Practice {
  private readonly by: Record<string, 1 | 2> = {};
  /** What of it nobody chose. */
  private readonly given = new Set<string>();
  /** What it may come to by one of its choices or another. */
  private readonly sorts = new Set<string>(LEARNT_LATER);

  constructor(
    private readonly made: ChoicesMade,
    private readonly role: AdventurerRole,
    private readonly edition: RulesEdition
  ) {}

  /** All of it so far. */
  get all(): Practised {
    return this.by;
  }

  /** Has it be proficient with some skills and tools it does not choose. */
  give(names: readonly string[]): void {
    for (const name of names) this.given.add(name);
    this.take(names);
  }

  private take(names: readonly string[]): void {
    for (const name of names) this.by[name] ??= 1;
  }

  /**
   * Has it choose some it is not proficient with yet, what is drawn giving way to what was said of another choice. By
   * the older rules somebody that would come to the same proficiency twice takes any other of its kind instead: as many
   * of those it chooses may be such as there are it has already of what they are chosen from.
   */
  learn({ id, from, many, of = EVERY_SKILL, first }: PracticeChosen, made: ChoicesMade = this.made): void {
    const said = made.saidOfAny([...this.sorts]);
    const newOf = (names: readonly string[]) => ({
      of: names.filter((name) => this.by[name] === undefined),
      pool: names.filter((name) => !this.given.has(name)),
    });
    const open = newOf(of);
    const twice = this.edition === '5.1' ? of.length - open.of.length : 0;
    const any = newOf(of.some(isTool) ? toolsOf(this.edition) : EVERY_SKILL);
    const drawn = [...first, ...open.of];
    const spared = [...drawn.filter((name) => !said.has(name)), ...drawn.filter((name) => said.has(name))];
    const asked = { id, from, are: 'skills', among: LEARNT, ...open } as const;
    this.take(made.makeSome(asked, many, spared, (nth) => (nth <= twice ? any : {})));
  }

  /**
   * Has it be proficient with all that its calling, its people and its past come with, and only then choose what the last
   * two let it, so that nothing it chooses is what it has anyway.
   */
  begin(born: readonly BornPractice[]): void {
    const calling = BY_CALLING[this.role][this.edition];
    for (const { given = [] } of [calling, ...born]) this.give(given);
    for (const { chosen = [] } of [calling, ...born]) for (const { id } of chosen) this.sorts.add(id);
    for (const { chosen = [] } of born) for (const one of chosen) this.learn(one);
  }

  /**
   * Has it come to all one of its callings gives it at a level in that, what it is an expert in out of what it has by
   * then.
   */
  reach(level: number, { role, isFirst, made }: PracticedBy): void {
    const {
      given = [],
      chosen,
      expert = [],
    } = isFirst ? { ...BY_CALLING[role][this.edition], given: [] } : takenUp(role, this.edition);
    if (level === 1) this.give(given);
    for (const one of chosen) if (one.from === level) this.learn(one, made);
    for (const one of expert) if (one.from === level) this.master(one, made);
  }

  private master({ from, many, of = EVERY_SKILL, first }: ExpertiseChosen, made: ChoicesMade): void {
    const open = of.filter((name) => this.by[name] === 1);
    const id = idAtLevel(EXPERTISE, from);
    for (const name of made.makeSome({ id, from, of: open, are: 'skills' }, many, first)) this.by[name] = 2;
  }
}

/**
 * What somebody adds to a check of each skill it is proficient in, by its ability modifiers and its proficiency bonus,
 * with what else is added to some.
 */
export function skillsOf(
  { practised, mod, skill }: { practised: Practised; mod: readonly number[]; skill: number },
  more: Readonly<Record<string, number>> = {}
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(SKILLS)
      .filter(([name]) => practised[name] !== undefined || more[name] !== undefined)
      .map(([name, ability]) => [
        name,
        mod[ABILITIES.indexOf(ability)] + skill * (practised[name] ?? 0) + (more[name] ?? 0),
      ])
  );
}

/** What somebody adds to a check with each tool it is proficient with, besides the modifier of an ability. */
export function toolBonuses(practised: Practised, skill: number): Record<string, number> {
  return Object.fromEntries(
    ALL_TOOLS.flatMap((tool) => (practised[tool] === undefined ? [] : [[tool, skill * practised[tool]]]))
  );
}
