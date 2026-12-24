import type { RulesWords } from '@axe/application/adventure/rules-words';
import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { AskAbout, AskOption, AskSort } from '@axe/domain/rules5e/asking';
import { ACTS_FIRST } from '@axe/domain/rules5e/initiative';
import type { AskPlace } from '@axe/features/dungeon-run/ask-band/ask-places';

const GROUP = 'feature.dungeonRun.ask';
const ROLL_GROUP = 'feature.dungeonRun.roll';

/** What an ask is about, in the words it is put to somebody in. */
export interface AskSaid {
  readonly what: string;
  /** What was rolled, and against what; blank where nothing was. */
  readonly rolled: string;
  /** What the roll came to, blank where that is not told yet or there is none, and whether it came off. */
  readonly end: string;
  readonly made: boolean;
  /** Whether it is to be settled before anybody is told whether the roll comes off. */
  readonly isUntold: boolean;
  /** The words of doing none of what they may: that they are done, where they pick one after another. */
  readonly pass: string;
}

/** One thing somebody may do about it, with what it takes and what it adds. */
export interface OptionSaid {
  readonly id: string;
  readonly name: string;
  readonly notes: readonly string[];
}

/** Whom the words name, by their mark. */
export type NameOf = (mark: string) => string;

/** The words of doing none of it, where they say more than that nothing is done. */
const PASSES: Partial<Record<AskSort, string>> = {
  kinds: 'done',
  calms: 'done',
  bidden: 'done',
  drawn: 'leavesHere',
  shares: 'anyOfThem',
  coats: 'anyOfThem',
  takesIn: 'done',
  stores: 'onWord',
  escapes: 'stay',
  shoved: 'nearer',
  shapes: 'sameShape',
  wears: 'wearsAsItMay',
  beyond: 'remain',
  comesHome: 'remain',
  strikes: 'strikesNone',
  unseats: 'atTheMount',
  puts: 'putsThere',
  bursts: 'waitOn',
  fells: 'slays',
  yields: 'resists',
  ties: 'asItStands',
  tempHp: 'keepsThese',
  urges: 'urgesOff',
  bolts: 'noMore',
  besides: 'anywhere',
  splits: 'anywhere',
  falls: 'letsFall',
  goesOff: 'staysPut',
  mends: 'noMoreDice',
  regains: 'done',
  staysIn: 'ownShape',
  fetches: 'anyOfThem',
  fetchesTo: 'anywhere',
};

/** Puts what somebody is asked about in words. */
export function askSaid(about: AskAbout, words: RulesWords, nameOf: NameOf, t: TranslateFn): AskSaid {
  const { is, who, at, name, level, ability, faces = [], total, dc, made, left } = about;
  const isTest = is === 'attack' || is === 'check' || is === 'save' || is === 'death';
  const isAttack = is === 'attack' || is === 'hit';
  const against = dc === undefined ? '' : t(`${ROLL_GROUP}.${isAttack ? 'againstArmour' : 'against'}`, { against: dc });
  const came =
    is === 'mends'
      ? t(`${GROUP}.cameUp`, { faces: faces.join('/') })
      : t(`${GROUP}.rolled`, { total, faces: faces.join('/'), against });
  const rolled = total === undefined || faces.length < 1 ? '' : came;
  const params = {
    who: nameOf(who),
    target: at === undefined ? '' : nameOf(at),
    what: name ? words.doing(name) : '',
    level,
    left,
    total,
    most: dc,
    test: testSaid(about, words, t),
    ability: ability ? words.ability(ability) : '',
  };
  const end = is === 'attack' ? (made ? 'hit' : 'miss') : made ? 'made' : 'failed';
  return {
    what: t(`${GROUP}.${keyOf(about)}`, params),
    rolled: rolled.trim(),
    end: isTest && made !== undefined ? t(`${ROLL_GROUP}.end.${end}`) : '',
    made: made === true,
    isUntold: isTest && made === undefined && name !== ACTS_FIRST,
    pass: t(`${GROUP}.${PASSES[is] ?? 'pass'}`, params),
  };
}

/** Puts a place there is to pick in words, by the number it goes by on the board, which way it lies and how far. */
export function placeSaid({ id, toward, feet, runs }: AskPlace, nth: number, t: TranslateFn): OptionSaid {
  const name = `${nth}. ${t(`${GROUP}.toward.${toward}`, { feet })}`;
  return { id, name, notes: runs ? [t(`${GROUP}.runs.${runs}`)] : [] };
}

/** Puts one thing somebody may do in words: whom it is about, where it is one of several to be picked. */
export function optionSaid(option: AskOption, words: RulesWords, nameOf: NameOf, t: TranslateFn): OptionSaid {
  const { id, name, who, dice, against, condition, creature, way, feet, slot, left, initiative, ac } = option;
  const { reaction, thing, ability, gear, count, face, eases, charges, castWith, scroll, stands, at, takes } = option;
  const itself = gear
    ? t(`${GROUP}.gear.${gear}`)
    : thing === 'ammo' && count !== undefined
      ? words.shots({ [name]: count })
      : count !== undefined
        ? t(`${GROUP}.pieces`, { count })
        : thing === 'good'
          ? words.good(name)
          : thing
            ? words.gear({ what: thing, ...(name ? { item: name } : {}) })
            : stands
              ? words.sought(stands)
              : words.doing(name);
  return {
    id,
    name: creature
      ? words.creatureType(creature)
      : condition
        ? words.condition(condition)
        : ability
          ? words.ability(ability)
          : who === undefined
            ? itself
            : nameOf(who),
    notes: [
      ...(way ? [words.way(way)] : []),
      ...(ac === undefined ? [] : [t(`${GROUP}.guardsBy`, { ac })]),
      ...(feet === undefined ? [] : [t(`${GROUP}.${feet > 0 ? 'height' : 'ground'}`, { feet })]),
      ...(dice ? [face === undefined ? dice : t(`${GROUP}.dieFace`, { die: dice, face })] : []),
      ...(eases ? [t(`${GROUP}.eases`)] : []),
      ...(against ? [words.damage(against)] : []),
      ...(slot ? [t('feature.dungeonRun.hand.slot', { level: slot })] : []),
      ...(scroll ? [t(`${GROUP}.scroll`)] : []),
      ...(castWith && castWith !== name ? [words.action(castWith)] : []),
      ...(at ? [nameOf(at)] : []),
      ...(takes ? [t(`${GROUP}.takes`, { count: takes })] : []),
      ...(charges ? [t('feature.dungeonRun.hand.charges', { count: charges })] : []),
      ...(left === undefined ? [] : [t('feature.dungeonRun.hand.uses', { count: left })]),
      ...(initiative === undefined ? [] : [t(`${GROUP}.initiative`, { total: initiative })]),
      ...(reaction ? [t(`${GROUP}.reaction`)] : []),
    ],
  };
}

/** The words an ask is put in: some go another way without a target, a name or a level to say. */
function keyOf({ is, who, at, name, level, left }: AskAbout): string {
  if (is === 'save' && !name) return 'saveAlone';
  if ((is === 'attack' || is === 'damage') && at === undefined) return `${is}Alone`;
  if (is === 'damage' && at === who) return 'damageOwn';
  if (name === ACTS_FIRST) return 'actsFirst';
  if (is === 'casts' && !level) return 'castsCantrip';
  if (is === 'regains' && left === undefined) return 'regainsUses';
  if (is === 'order' && at !== undefined) return 'orderAsked';
  return is;
}

/** What a test is of: the ability, with the skill it is made with. */
function testSaid({ ability, skill }: AskAbout, words: RulesWords, t: TranslateFn): string {
  if (!ability) return skill ? words.skill(skill) : '';
  const said = words.ability(ability);
  return skill ? t('feature.dungeonRun.rules.skilled', { ability: said, skill: words.skill(skill) }) : said;
}
