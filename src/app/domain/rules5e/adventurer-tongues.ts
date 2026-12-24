import type { AdventurerRole } from '@axe/domain/rules5e/adventurer-features';
import { type ChoiceAsked, type ChoicesMade, idAtLevel } from '@axe/domain/rules5e/class-choices';
import { foesOfChoice } from '@axe/domain/rules5e/favored-foes';
import { inOrder } from '@axe/domain/rules5e/initiates';
import type { Birth } from '@axe/domain/rules5e/origins/birth';
import { isTool, type Practice, toolsOf } from '@axe/domain/rules5e/proficiencies';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Ranking } from '@axe/domain/rules5e/spell-learning';
import { ALL_TONGUES, RARE_TONGUES, STANDARD_TONGUES, type Tongue } from '@axe/domain/rules5e/tongues';

/** What those a ranger of the older rules may have for its favoured enemies speak, by their kinds and their peoples. */
const SPOKEN_BY: Readonly<Record<string, readonly Tongue[]>> = {
  aberration: ['deep-speech', 'otyugh', 'undercommon'],
  beast: ['giant-eagle', 'giant-elk', 'giant-owl'],
  celestial: ['celestial', 'elvish', 'sylvan'],
  dragon: ['draconic', 'primordial'],
  elemental: ['primordial'],
  fey: ['blink-dog', 'draconic', 'elvish', 'giant', 'primordial', 'sylvan'],
  fiend: ['abyssal', 'infernal', 'primordial'],
  giant: ['giant', 'orc'],
  monstrosity: [
    'abyssal',
    'celestial',
    'draconic',
    'elvish',
    'giant',
    'goblin',
    'infernal',
    'primordial',
    'sphinx',
    'sylvan',
    'undercommon',
    'winter-wolf',
    'worg',
  ],
  plant: ['druidic', 'elvish', 'sylvan'],
  undead: ['abyssal', 'giant'],
  human: STANDARD_TONGUES['5.1'],
  elf: ['elvish', 'undercommon'],
  dwarf: ['dwarvish', 'undercommon'],
  gnome: ['gnomish', 'primordial', 'undercommon'],
  orc: ['orc'],
  goblinoid: ['goblin'],
  gnoll: ['gnoll'],
  kobold: ['draconic'],
  lizardfolk: ['draconic'],
  grimlock: ['undercommon'],
  merfolk: ['primordial'],
  sahuagin: ['sahuagin'],
};

/** The choices of a language, of one a calling brings, of one an enemy speaks, and of a tool or a language of a past of one's own. */
const TONGUE = 'tongue';
const CALLING_TONGUE = 'calling-tongue';
const ENEMY_TONGUE = 'enemy-tongue';
const PAST_TRADE = 'past-trade';
/** What none of them comes to twice. */
const TONGUES_KNOWN = 'tongues';

/** How many languages of the standard ones an adventurer of the newer rules begins with besides Common. */
const CHOSEN_AT_FIRST = 2;
/** The level from which a monk of the older rules understands all that is spoken, and is understood by all. */
const MONK_OF_ALL_TONGUES = 13;
/** The level a ranger of the newer rules learns two languages more at. */
const EXPLORES_AT = 2;
/** What a ranger of the older rules has for its favoured enemies, by the levels it learns a language of theirs at. */
const ENEMIES_AT: Readonly<Record<number, string>> = {
  1: 'favored-enemy',
  6: 'favored-enemy-6',
  14: 'favored-enemy-14',
};

/** One of the callings of an adventurer, the level it has in it, and what has it choose what that brings. */
export interface TaughtBy {
  readonly role: AdventurerRole;
  readonly level: number;
  readonly made: ChoicesMade;
}

/** What an adventurer knows of languages goes by. */
export interface TonguesAsked {
  /** The callings it follows, the first of them first. */
  readonly callings: readonly TaughtBy[];
  readonly edition: RulesEdition;
  readonly birth: Pick<Birth, 'people' | 'past'>;
  /** What it is proficient with so far, which the tools it learns in place of a language go to. */
  readonly practice: Practice;
  /** What draws those nobody chose, by the names of them. */
  readonly rank: Ranking;
}

/** The languages a calling has one know without choosing them. */
function knownBy(role: AdventurerRole, edition: RulesEdition): readonly Tongue[] {
  if (role === 'druid') return ['druidic'];
  if (role === 'rogue') return ['thieves-cant'];
  return role === 'sorcerer' && edition === '5.1' ? ['draconic'] : [];
}

/** What those of a choice of enemies speak, by the choice. */
function spokenBy(choice: string | undefined): readonly Tongue[] {
  return [...new Set(foesOfChoice(choice ?? '').flatMap((kind) => SPOKEN_BY[kind] ?? []))];
}

/** The languages of an adventurer: all it knows, and those of them it has of its people and its past. */
export interface TonguesKnown {
  readonly known: string[];
  readonly born: readonly string[];
}

/**
 * The languages an adventurer knows: those of its people, of its past and of its calling at its level, and so many of
 * its own choice, of which what nobody chose is drawn of the standard ones first, and last of what it may learn of its
 * enemies. Its past may let it choose a tool in place of one.
 */
export function adventurerTongues(made: ChoicesMade, asked: TonguesAsked): TonguesKnown {
  const { callings, edition, birth, practice, rank } = asked;
  const { people, past } = birth;
  const ofPeople: readonly string[] = ['common', ...(people.tongues?.knows ?? [])];
  const taught: readonly string[] = callings.flatMap(({ role }) => knownBy(role, edition));
  const by = (role: AdventurerRole): TaughtBy | undefined => callings.find((one) => one.role === role);
  const ranger = by('ranger');
  const known: string[] = [...new Set([...ofPeople, ...taught])];
  const given = new Set(known);
  const every = [...STANDARD_TONGUES[edition], ...RARE_TONGUES[edition]];
  const enemies = Object.entries(edition === '5.1' && ranger ? ENEMIES_AT : {})
    .filter(([at]) => (ranger?.level ?? 0) >= Number(at))
    .map(([at, choice]) => ({ at: Number(at), speak: spokenBy(ranger?.made.picks[choice]) }));
  const said = made.saidOfAny([TONGUE, CALLING_TONGUE, ENEMY_TONGUE, PAST_TRADE]);
  const isSpare = (one: string): boolean =>
    !said.has(one) && !enemies.some(({ speak }) => speak.some((of) => of === one));
  const choose = (
    from: Pick<ChoiceAsked, 'id' | 'from' | 'are'>,
    many: number,
    of: readonly string[],
    first: readonly string[],
    by: ChoicesMade = made
  ): string[] => {
    const pool = of.filter((one) => !given.has(one));
    const open = pool.filter((one) => !known.includes(one));
    const drawn = inOrder(first, rank).sort((a, b) => Number(isSpare(b)) - Number(isSpare(a)));
    const chosen = by.makeSome({ ...from, of: open, pool, among: TONGUES_KNOWN }, many, drawn);
    known.push(...chosen.filter((one) => !isTool(one)));
    return chosen;
  };
  const learn = (
    id: string,
    [at, many]: readonly [at: number, many: number],
    of: readonly Tongue[],
    first: readonly Tongue[] = of,
    by?: ChoicesMade
  ): void => {
    choose({ id, from: at, are: 'tongues' }, many, of, first, by);
  };

  const atFirst = edition === '5.2.1' ? CHOSEN_AT_FIRST : (people.tongues?.chooses ?? 0) + (past.tongues?.chooses ?? 0);
  learn(TONGUE, [1, atFirst], edition === '5.2.1' ? STANDARD_TONGUES[edition] : every, STANDARD_TONGUES[edition]);
  if (past.trades) {
    const tools = toolsOf(edition).filter((tool) => practice.all[tool] === undefined);
    const of = [...every, ...tools];
    const chosen = choose({ id: PAST_TRADE, from: 1, are: 'trades' }, past.trades, of, STANDARD_TONGUES[edition]);
    practice.give(chosen.filter(isTool));
  }
  const born = known.filter((one) => ofPeople.includes(one) || !taught.includes(one));
  if (edition === '5.2.1') {
    const rogue = by('rogue');
    if (rogue) learn(idAtLevel(CALLING_TONGUE, 1), [1, 1], every, STANDARD_TONGUES[edition], rogue.made);
    if (ranger && ranger.level >= EXPLORES_AT)
      learn(idAtLevel(CALLING_TONGUE, EXPLORES_AT), [EXPLORES_AT, 2], every, STANDARD_TONGUES[edition], ranger.made);
  }
  for (const { at, speak } of enemies) learn(idAtLevel(ENEMY_TONGUE, at), [at, 1], speak, speak, ranger?.made);
  const hearsAll = edition === '5.1' && (by('monk')?.level ?? 0) >= MONK_OF_ALL_TONGUES;
  return { known: hearsAll ? [ALL_TONGUES] : known, born };
}
