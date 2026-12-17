import { DAMAGE_KINDS, type DamageKind } from '@axe/domain/rules5e/rules-data';
import { diceOf, type DiceRoll, diceText } from '@axe/domain/rules5e/rules-dice';

/** An attack a character of somebody's own may make, as they wrote it or their chat palette has it. */
export interface OwnArm {
  readonly name: string;
  /** What is added to the roll to hit. */
  readonly bonus: number;
  /** The dice of its damage and what is added to them, as `1d8+3`, or of several kinds of dice, `1d8+1d6+3`. */
  readonly damage: string;
  readonly kind: DamageKind;
  /** How many cells away it strikes; one that reaches past {@link MOST_REACH} is loosed or thrown. */
  readonly cells: number;
}

/** The most attacks of somebody's own an adventure plays a character by. */
export const MOST_ARMS = 3;
/** The furthest a blow struck by hand reaches, in cells. */
export const MOST_REACH = 2;
/** The furthest anything is loosed here, in cells. */
export const MOST_ARM_CELLS = 120;
/** How far a bow or the like is taken to reach where nothing says, in cells. */
const BOW_CELLS = 16;

const LONGEST_NAME = 40;
const MOST_DICE = 40;
const MOST_SIDES = 100;
const MOST_PLUS = 99;

/** Reads the damage of an attack as dice of one kind after another, the first with what is added; null for what is none. */
export function damageDiceOf(text: string): string[] | null {
  const packed = plain(text).replace(/\s+/g, '').toLowerCase();
  const terms = packed.match(/[+-]?[^+-]+/g) ?? [];
  if (terms.join('') !== packed) return null;
  let plus = 0;
  const dice: DiceRoll[] = [];
  for (const term of terms) {
    const read = diceOf(term.replace(/^[+-]/, ''));
    if (!read) return null;
    const isLess = term.startsWith('-');
    if (read.count < 1) plus += isLess ? -read.plus : read.plus;
    else if (isLess || read.count > MOST_DICE || read.sides < 1 || read.sides > MOST_SIDES) return null;
    else dice.push(read);
  }
  if (Math.abs(plus) > MOST_PLUS) return null;
  if (dice.length < 1) return plus > 0 ? [`${plus}`] : null;
  return dice.map((one, at) => diceText({ ...one, plus: at === 0 ? plus : 0 }));
}

/** An attack as it may be kept, or null for one nothing can be made of. */
export function ownArmOf(raw: unknown): OwnArm | null {
  const read = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const name = typeof read['name'] === 'string' ? read['name'].trim().slice(0, LONGEST_NAME) : '';
  const damage = typeof read['damage'] === 'string' ? (damageDiceOf(read['damage'])?.join('+') ?? '') : '';
  if (!name || !damage) return null;
  return {
    name,
    bonus: wholeOf(read['bonus'], -MOST_PLUS, MOST_PLUS, 0),
    damage,
    kind: DAMAGE_KINDS.find((kind) => kind === read['kind']) ?? 'bludgeoning',
    cells: wholeOf(read['cells'], 1, MOST_ARM_CELLS, 1),
  };
}

function wholeOf(value: unknown, least: number, most: number, otherwise: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(most, Math.max(least, Math.round(value)))
    : otherwise;
}

/** A roll to hit: a d20 with what is added to it, or the attack of the dice bot of these rules. */
const TO_HIT =
  /^(?:x\d+\s+|\d+#)?s?(?:1?d20|at(?=[+\-\d@]))((?:\s*[+-]?\s*\d+(?!d))*)(?:@\d+)?\s*(?:[<>=]+\s*\d*)?(?:\s+|(?=[^\s\w+-]))(.*)$/i;
/** A roll of damage: dice, and more dice or numbers added to them. */
const DAMAGE = /^(?:x\d+\s+|\d+#)?s?(\d+d\d+(?:\s*[+-]\s*\d+(?:d\d+)?)*)(?:\s+|(?=[^\s\w+-]))(.*)$/i;

/** The words of a line of a palette that say what is rolled, and not what with. */
const SAID_OF_ROLLS =
  /命中|攻撃(?=判定|ロール|ボーナス|$)|ダメージ|威力|判定|ロール|ボーナス|\b(?:to[ -]hit|attack|hit|damage|dmg|roll)\b/gi;

/** The words each kind of damage goes by, the longer first. */
const KIND_WORDS: Readonly<Record<DamageKind, readonly string[]>> = {
  acid: ['acid', '強酸', '酸'],
  bludgeoning: ['bludgeoning', '殴打', '打撃', '打'],
  cold: ['cold', '冷気', '氷'],
  fire: ['fire', '火炎', '炎', '火'],
  force: ['force', '力場'],
  lightning: ['lightning', '電撃', '雷撃', '電気', '電'],
  necrotic: ['necrotic', '壊死', '死霊'],
  piercing: ['piercing', '刺突', '貫通', '刺'],
  poison: ['poison', '毒'],
  psychic: ['psychic', '精神'],
  radiant: ['radiant', '光輝'],
  slashing: ['slashing', '斬撃', '斬'],
  thunder: ['thunder', '雷鳴', '轟音', '音波'],
};

const LOOSED = /弓|ボウ|スリング|ダート|銃|射撃|遠隔|\b(?:long|short|cross)?bow\b|\bsling\b|\bgun\b|\branged\b/i;

/**
 * The attacks the lines of a chat palette make, each a roll to hit with the roll of damage that goes by the
 * same name, or that comes right after it and goes by none. Rolls with no damage are something else: a save,
 * or a test. The lines are read as they would be sent, so whoever asks fills them in first.
 */
export function armsInLines(lines: readonly string[]): OwnArm[] {
  interface Found {
    readonly name: string;
    readonly said: string;
    readonly bonus: number;
    readonly at: number;
    damage?: { readonly dice: string; readonly kind: DamageKind | null };
  }
  const found: Found[] = [];
  let count = 0;
  for (const raw of lines) {
    const line = plain(raw).trim();
    if (!line) continue;
    count++;
    const hit = TO_HIT.exec(line);
    if (hit) {
      found.push({ name: nameIn(hit[2]), said: hit[2].trim(), bonus: sumOf(hit[1]), at: count });
      continue;
    }
    const rolled = DAMAGE.exec(line);
    const dice = rolled && damageDiceOf(rolled[1]);
    if (!rolled || !dice) continue;
    const { kind, rest } = kindIn(rolled[2]);
    const name = nameIn(rest);
    const waiting = found.filter(({ damage }) => !damage);
    const same = name ? [...waiting].reverse().find((one) => one.name !== '' && alike(one.name, name)) : undefined;
    const before = waiting.find(({ at }) => at === count - 1);
    const to = same ?? (name === '' || before?.name === '' ? before : undefined);
    if (to) to.damage = { dice: rolled[1], kind };
  }
  return found.flatMap(({ name, said, bonus, damage }) => {
    const arm =
      damage &&
      ownArmOf({
        name: name || said,
        bonus,
        damage: damage.dice,
        kind: damage.kind ?? 'slashing',
        cells: LOOSED.test(said) ? BOW_CELLS : 1,
      });
    return arm ? [arm] : [];
  });
}

/** Text with its full-width letters and signs made plain. */
function plain(text: string): string {
  return text.normalize('NFKC').replace(/[−–—]/g, '-');
}

function sumOf(terms: string): number {
  return (terms.replace(/\s+/g, '').match(/[+-]?\d+/g) ?? []).reduce((sum, term) => sum + Number(term), 0);
}

function nameIn(text: string): string {
  return text
    .replace(/[【】《》〈〉「」『』[\]()]/g, ' ')
    .replace(SAID_OF_ROLLS, ' ')
    .replace(/^[\s:/、,・-]+|[\s:/、,・-]+$/g, '')
    .replace(/(?<=.)の$/, '')
    .replace(/\s+/g, ' ');
}

/** Whether two names are of one thing, the one perhaps with more said of it. */
function alike(one: string, other: string): boolean {
  return one === other || one.startsWith(other) || other.startsWith(one);
}

/** The kind of damage a line names as a word of its own, or with a word for damage after it, and what is left of the line. */
function kindIn(text: string): { kind: DamageKind | null; rest: string } {
  for (const kind of DAMAGE_KINDS) {
    for (const word of KIND_WORDS[kind]) {
      const named = new RegExp(`(^|[\\s([/・:の])${word}(?:属性)?(?:ダメージ)?(?=$|[\\s)\\]/・:])`, 'i');
      if (named.test(text)) return { kind, rest: text.replace(named, ' ') };
    }
  }
  return { kind: null, rest: text };
}
