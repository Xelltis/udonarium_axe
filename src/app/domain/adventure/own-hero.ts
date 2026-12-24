import {
  armsInLines,
  damageDiceOf,
  MOST_ARMS,
  MOST_REACH,
  type OwnArm,
  ownArmOf,
} from '@axe/domain/adventure/own-arms';
import {
  markRulesField,
  type RulesField,
  rulesFieldsOf,
  rulesSectionsOf,
  unmarkRulesField,
} from '@axe/domain/adventure/rules-fields';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement, DataElementAttribute, DataElementFieldType } from '@axe/domain/data/data-element';
import { type CalcPass, createCalcPass, evaluateCalcElement } from '@axe/domain/data/data-element-calc-env';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { MOUNT } from '@axe/domain/rules5e/mounted';
import {
  ABILITIES,
  type Ability,
  type AttackAction,
  type Creature,
  type CreatureAction,
  type CreatureSize,
  modifierOf,
  proficiencyOf,
} from '@axe/domain/rules5e/rules-data';

/** What the sheet of a character somebody brings of their own is read for, in the order it is asked about. */
export const OWN_FIELDS = [
  'hp',
  'level',
  'ac',
  'initiative',
  'speed',
  'stealth',
  ...ABILITIES.map((ability) => `score:${ability}` as const),
  ...ABILITIES.map((ability) => `save:${ability}` as const),
] as const satisfies readonly RulesField[];
export type OwnField = (typeof OWN_FIELDS)[number];

/** The most blows one of them strikes in a turn. */
export const MOST_BLOWS = 4;
const MOST_OWN_LEVEL = 20;
const PLAIN_CELLS = 6;
const MOST_CELLS = 60;

/** Where one of the numbers comes from: an item of the sheet, or what somebody wrote in its stead. */
export type OwnPick = { readonly item: DataElement } | { readonly typed: number };

/** The numbers a character of somebody's own is played by. */
export interface OwnNumbers {
  /** The most hit points they have, or nothing where the sheet has no such item. */
  readonly hp: number;
  readonly level: number;
  readonly ac: number;
  readonly initiative: number;
  /** How far they walk in a turn, in cells. */
  readonly speed: number;
  readonly stealth: number;
  readonly scores: readonly number[];
  readonly saves: readonly number[];
}

/** A character of somebody's own as the rules are to play them. */
export interface OwnSheet {
  /** Where each number comes from, those nothing is told of left out. */
  readonly picks: ReadonlyMap<OwnField, OwnPick>;
  readonly numbers: OwnNumbers;
  readonly arms: readonly OwnArm[];
  /** How many blows they strike with one action. */
  readonly blows: number;
}

/** What somebody wrote for a character besides what its sheet says. */
interface OwnWritten {
  readonly typed: Partial<Record<OwnField, number>>;
  /** The attacks they chose, or null where nobody has said. */
  readonly arms: readonly OwnArm[] | null;
  readonly blows: number;
}

type Sheeted = Pick<
  GameCharacter,
  'detailDataElement' | 'rulesOwn' | 'size' | 'name' | 'chatPalette' | 'rootDataElement'
>;

/**
 * Reads a character of somebody's own off its sheet.
 *
 * Each number is what somebody wrote for it, or what the item chosen for it holds; what neither says is
 * worked out from the rest as the rules do. Where nobody has chosen yet, `guesses` goes by the names the
 * items go by, and by the rolls of the chat palette for the attacks.
 */
export function readOwnSheet(piece: Sheeted, guesses = false): OwnSheet {
  const written = readOwnWritten(piece.rulesOwn);
  const marked = rulesFieldsOf(piece);
  const guessed = guesses ? guessItems(piece) : null;
  const picks = new Map<OwnField, OwnPick>();
  for (const field of OWN_FIELDS) {
    const typed = written.typed[field];
    const item = marked.get(field) ?? guessed?.get(field);
    if (typed !== undefined) picks.set(field, { typed });
    else if (item) picks.set(field, { item });
  }
  const arms = written.arms ?? (guesses ? armsOffered(piece).slice(0, MOST_ARMS) : []);
  return { picks, numbers: numbersOf(picks), arms, blows: written.blows };
}

/** The creature the rules play a character of somebody's own as. */
export function ownCreatureOf(piece: Sheeted & Partial<Pick<GameCharacter, 'mountable'>>): Creature {
  const { numbers, arms, blows } = readOwnSheet(piece);
  const { level, scores, stealth } = numbers;
  const attacks = arms.length > 0 ? namedApart(arms).map(attackOf) : [bareHands(level, scores[0])];
  const several: CreatureAction = {
    kind: 'multi',
    name: 'Multiattack',
    text: '',
    steps: [{ times: blows, of: attacks.map(({ name }) => name) }],
  };
  return {
    id: 'own',
    name: piece.name,
    size: SIZES[Math.min(SIZES.length, Math.max(1, Math.round(piece.size) || 1)) - 1],
    type: 'humanoid',
    alignment: '',
    ac: numbers.ac,
    initiative: numbers.initiative,
    hp: numbers.hp,
    hitDice: `${level}d8`,
    speed: { walk: numbers.speed * FEET_A_CELL },
    scores: [...scores],
    saves: [...numbers.saves],
    skills: { stealth },
    passivePerception: 10 + modifierOf(scores[4]),
    cr: level,
    xp: 0,
    actions: [...(blows > 1 ? [several] : []), ...attacks],
    ...(piece.mountable === '1' ? { tags: [MOUNT] } : {}),
  };
}

const SIZES: readonly CreatureSize[] = ['medium', 'large', 'huge', 'gargantuan'];

/**
 * Settles what a character is read by, so that it goes on being read so however its items are renamed:
 * the items found by their names are marked, and the attacks found in the palette written down.
 */
export function settleOwnSheet(piece: GameCharacter): void {
  const { picks, arms } = readOwnSheet(piece, true);
  for (const [field, pick] of picks) if ('item' in pick) markRulesField(pick.item, field);
  writeOwn(piece, { arms });
}

/** Has one of the numbers of a character be read off an item of its sheet. */
export function pickOwnItem(piece: GameCharacter, field: OwnField, item: DataElement): void {
  const before = rulesFieldsOf(piece).get(field);
  if (before && before !== item) unmarkRulesField(before, field);
  markRulesField(item, field);
  const { [field]: _, ...typed } = readOwnWritten(piece.rulesOwn).typed;
  writeOwn(piece, { typed });
}

/** Has one of the numbers of a character be what somebody writes for it. */
export function typeOwnNumber(piece: GameCharacter, field: OwnField, value: number): void {
  const { typed } = readOwnWritten(piece.rulesOwn);
  writeOwn(piece, { typed: { ...typed, [field]: value } });
}

/** Writes the attacks a character is played by, and how many of them it strikes with one action. */
export function writeOwnArms(piece: GameCharacter, change: { arms?: readonly OwnArm[]; blows?: number }): void {
  writeOwn(piece, change);
}

/** An attack for somebody to write over, such as a character of these numbers would make with a weapon at hand. */
export function freshArmOf({ level, scores }: OwnNumbers, name: string): OwnArm {
  const plus = modifierOf(scores[0]);
  const sum = plus === 0 ? '' : `${plus > 0 ? '+' : ''}${plus}`;
  return { name, bonus: plus + proficiencyOf(level), damage: `1d8${sum}`, kind: 'slashing', cells: 1 };
}

/** Every attack the chat palette of a character makes, filled in with its sheet as it stands. */
export function armsOffered({ chatPalette, rootDataElement }: Sheeted): OwnArm[] {
  if (!chatPalette) return [];
  const lines = chatPalette.paletteLines.map((line) => chatPalette.evaluate(line, rootDataElement ?? undefined));
  const named = new Set<string>();
  return armsInLines(lines).filter(({ name }) => !named.has(name) && named.add(name));
}

/** An item of a sheet a number may be read off. */
export interface OwnItem {
  readonly item: DataElement;
  /** The section it lies in, by its name. */
  readonly section: string;
  readonly name: string;
  /** What it holds, as the sheet shows it. */
  readonly text: string;
}

/** The items of a character's sheet one of its numbers may be read off: for the hit points, those with an amount left. */
export function ownItemsOf(piece: Sheeted, field: OwnField): OwnItem[] {
  const pass = createCalcPass();
  return itemsBelow(piece)
    .filter(({ item }) => item.isNumberResource || field !== 'hp')
    .filter(({ item }) => numberIn(textOf(item, pass)) !== null)
    .map(({ item, groups }) => ({ item, section: groups[0] ?? '', name: item.name, text: shownOf(item, pass) }));
}

interface Found {
  readonly item: DataElement;
  /** The names of the section and the groups it lies in, from the outside in. */
  readonly groups: readonly string[];
}

/** The kinds of item a number is written in. */
const NUMBERED: ReadonlySet<string> = new Set([
  DataElementFieldType.TEXT,
  DataElementFieldType.NUMBER,
  DataElementFieldType.RESOURCE,
  DataElementFieldType.SELECT,
  DataElementFieldType.CALC,
]);

/** The items of a sheet that may hold a number, those an adventure lent it left aside. */
function itemsBelow(piece: Sheeted): Found[] {
  const found: Found[] = [];
  const lent = new Set(rulesSectionsOf(piece, 'lent'));
  const look = (root: DataElement, groups: readonly string[]): void => {
    for (const child of root.children) {
      if (!(child instanceof DataElement) || lent.has(child)) continue;
      if (child.children.length > 0) look(child, [...groups, child.name]);
      else if (groups.length > 0 && NUMBERED.has(child.fieldType)) found.push({ item: child, groups });
    }
  };
  if (piece.detailDataElement) look(piece.detailDataElement, []);
  return found;
}

const ABILITY_WORDS: Readonly<Record<Ability, string>> = {
  str: '筋力|筋|str|strength',
  dex: '敏捷力|敏捷|敏|dex|dexterity',
  con: '耐久力|耐久|耐|con|constitution',
  int: '知力|知|int|intelligence',
  wis: '判断力|判断|判|wis|wisdom',
  cha: '魅力|魅|cha|charisma',
};
const SAVE_WORDS = 'セーヴィング・?スロー|セービング・?スロー|セーヴ|セーブ|saving ?throws?|saves?';
const SAVE_GROUP = new RegExp(SAVE_WORDS);

const NAMED: Readonly<Record<string, RegExp>> = {
  hp: /^(hp|ヒット・?ポイント|hit ?points?|体力|生命力)$/,
  level: /^((キャラクター|合計|総合|クラス・?)?レベル|((character|class|total) ?)?level|lvl?\.?)$/,
  ac: /^(ac|アーマー・?クラス|armou?r ?class)$/,
  initiative: /^(イニシアチブ|イニシアティブ|initiative|init\.?)(修正値?|ボーナス| ?(bonus|modifier|mod))?$/,
  speed: /^(移動力|移動速度|移動|歩行速度|速度|速さ|(walking |walk )?speed)$/,
  stealth: /^(隠密|stealth)$/,
};

/** The items of a sheet that by their names are what each number is read off, the first with a number in it. */
function guessItems(piece: Sheeted): Map<OwnField, DataElement> {
  const pass = createCalcPass();
  const items = itemsBelow(piece).map(({ item, groups }) => ({
    item,
    name: bare(item.name),
    isSave: groups.some((group) => SAVE_GROUP.test(bare(group))),
    hasNumber: numberIn(textOf(item, pass)) !== null,
  }));
  const found = new Map<OwnField, DataElement>();
  for (const field of OWN_FIELDS) {
    const [what, of] = field.split(':') as [string, Ability | undefined];
    const fits = ({ item, name, isSave }: (typeof items)[number]): boolean => {
      if (!of) return NAMED[what].test(name) && (field !== 'hp' || item.isNumberResource);
      const words = ABILITY_WORDS[of];
      if (what === 'score') return !isSave && new RegExp(`^(${words})(値)?$`).test(name);
      if (isSave && new RegExp(`^(${words})$`).test(name)) return true;
      return new RegExp(`^((${words})(の|・| |-)?(${SAVE_WORDS}|st)|(${SAVE_WORDS}|st)(・| |-|:)?(${words}))$`).test(
        name
      );
    };
    const one = items.find((item) => item.hasNumber && fits(item));
    if (one) found.set(field, one.item);
  }
  return found;
}

/** A name with what is only about it taken off: brackets, what stands in round ones, and the width of its letters. */
function bare(name: string): string {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\([^()]*\)/g, '')
    .replace(/[【】《》〈〉「」『』[\]]/g, '')
    .trim();
}

function numbersOf(picks: ReadonlyMap<OwnField, OwnPick>): OwnNumbers {
  const pass = createCalcPass();
  const read = (field: OwnField): number | null => {
    const pick = picks.get(field);
    if (!pick) return null;
    if ('typed' in pick) return pick.typed;
    if (field === 'speed') return cellsIn(pick.item, pass);
    return numberIn(field === 'hp' ? `${pick.item.value}` : textOf(pick.item, pass));
  };
  const whole = (field: OwnField, least: number, most: number, otherwise: number): number =>
    Math.min(most, Math.max(least, Math.round(read(field) ?? otherwise)));
  const scores = ABILITIES.map((ability) => whole(`score:${ability}`, 1, 30, 10));
  const saves = ABILITIES.map((ability, at) => whole(`save:${ability}`, -10, 30, modifierOf(scores[at])));
  const quick = modifierOf(scores[1]);
  return {
    hp: whole('hp', 0, 9999, 0),
    level: whole('level', 1, MOST_OWN_LEVEL, 1),
    ac: whole('ac', 1, 40, 10 + quick),
    initiative: whole('initiative', -10, 30, quick),
    speed: whole('speed', 0, MOST_CELLS, PLAIN_CELLS),
    stealth: whole('stealth', -10, 40, quick),
    scores,
    saves,
  };
}

/** How many cells an item says somebody walks: cells as they are, and feet or metres by what they come to. */
function cellsIn(item: DataElement, pass: CalcPass): number | null {
  const text = `${textOf(item, pass)}${item.getAttribute(DataElementAttribute.UNIT) ?? ''}`
    .normalize('NFKC')
    .toLowerCase();
  const value = numberIn(text);
  if (value === null) return null;
  if (/\d\s*(m(?!i)|メートル)/.test(text)) return Math.floor(value / METRES_A_CELL);
  if (/\d\s*(ft|feet|フィート|')/.test(text) || value >= LEAST_FEET) return Math.floor(value / FEET_A_CELL);
  return value;
}

const METRES_A_CELL = 1.5;
/** The least number that is taken for feet rather than for cells, where an item does not say which. */
const LEAST_FEET = 15;

/** What an item holds as it stands now: the result of one worked out, and what is left of one that runs down. */
function textOf(item: DataElement, pass: CalcPass): string {
  if (item.fieldType === DataElementFieldType.CALC) return evaluateCalcElement(item, pass);
  return `${(item.isNumberResource ? item.currentValue : item.value) ?? ''}`;
}

function shownOf(item: DataElement, pass: CalcPass): string {
  const text = textOf(item, pass);
  if (item.isNumberResource) return `${text}/${item.value}`;
  return `${text}${item.getAttribute(DataElementAttribute.UNIT) ?? ''}`;
}

/** The first number in a text, or null where there is none. */
function numberIn(text: string): number | null {
  const found = /[+-]?\s*\d+(?:\.\d+)?/.exec(text.normalize('NFKC').replace(/[−–]/g, '-').replace(/,/g, ''));
  return found ? Number(found[0].replace(/\s+/g, '')) : null;
}

function attackOf({ name, bonus, damage, kind, cells }: OwnArm): AttackAction {
  const feet = cells * FEET_A_CELL;
  const isLoosed = cells > MOST_REACH;
  return {
    kind: 'attack',
    name,
    text: '',
    to: isLoosed ? 'ranged' : 'melee',
    bonus,
    ...(isLoosed ? { range: [feet, feet] } : { reach: feet }),
    hit: { damage: (damageDiceOf(damage) ?? []).map((dice) => ({ dice, type: kind })) },
  };
}

function bareHands(level: number, strength: number): AttackAction {
  const plus = modifierOf(strength);
  return {
    kind: 'attack',
    name: 'Unarmed Strike',
    text: '',
    to: 'melee',
    bonus: plus + proficiencyOf(level),
    reach: FEET_A_CELL,
    hit: { damage: [{ dice: `${Math.max(1, 1 + plus)}`, type: 'bludgeoning' }] },
  };
}

/** The attacks with names that tell them apart, as the rules go by the names of what is done. */
function namedApart(arms: readonly OwnArm[]): OwnArm[] {
  const taken = new Set<string>(['Multiattack']);
  return arms.map((arm) => {
    let name = arm.name;
    for (let nth = 2; taken.has(name); nth++) name = `${arm.name} ${nth}`;
    taken.add(name);
    return { ...arm, name };
  });
}

/** Reads what somebody wrote for a character besides its sheet, what makes no sense left out. */
function readOwnWritten(raw: unknown): OwnWritten {
  let read: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(typeof raw === 'string' && raw ? raw : 'null');
    if (parsed && typeof parsed === 'object') read = parsed as Record<string, unknown>;
  } catch {
    read = {};
  }
  const numbers = (read['typed'] ?? {}) as Record<string, unknown>;
  const typed: Partial<Record<OwnField, number>> = {};
  for (const field of OWN_FIELDS) {
    const value = numbers[field];
    if (typeof value === 'number' && Number.isFinite(value)) typed[field] = value;
  }
  const arms = Array.isArray(read['arms']) ? read['arms'].flatMap((one) => ownArmOf(one) ?? []) : null;
  const blows = Number(read['blows']);
  return {
    typed,
    arms: arms && arms.slice(0, MOST_ARMS),
    blows: Number.isInteger(blows) ? Math.min(MOST_BLOWS, Math.max(1, blows)) : 1,
  };
}

function writeOwn(piece: GameCharacter, change: Partial<OwnWritten>): void {
  const { typed, arms, blows } = { ...readOwnWritten(piece.rulesOwn), ...change };
  const next = JSON.stringify({ typed, ...(arms ? { arms } : {}), blows });
  if (piece.rulesOwn !== next) piece.rulesOwn = next;
}
