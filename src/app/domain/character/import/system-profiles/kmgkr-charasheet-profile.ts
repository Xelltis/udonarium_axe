import { toHalfWidth } from '@axe/core/util/string-util';
import { parseCharasheetCharacter } from '@axe/domain/character/import/charasheet-character-parser';
import {
  asString,
  FieldLabel,
  ImportedCharacter,
  ImportedField,
  ImportedParam,
  ImportedSection,
  ImportedStatus,
  isNonEmptyScalar,
  paletteWords,
  profileSectionOf,
  scalarField,
  toFiniteNumber,
} from '@axe/domain/character/import/imported-character';
import {
  asArray,
  buildParallelSection,
  charasheetCharacterOf,
  Column,
  isCharasheetGame,
  paramsOf,
} from '@axe/domain/character/import/system-profiles/charasheet-shared';

/** The value of each ability rolled with, in the order the sheet keeps them. */
const ABILITIES: FieldLabel[] = [
  { key: 'NB1', label: '体力' },
  { key: 'NB2', label: '敏捷' },
  { key: 'NB3', label: '知性' },
  { key: 'NB4', label: '精神' },
  { key: 'NB5', label: '幸運' },
];

/** The base value of each ability, named apart from the value rolled with so that each reference finds one field. */
const BASE_ABILITIES: FieldLabel[] = [
  { key: 'NK1', label: '体力基本値' },
  { key: 'NK2', label: '敏捷基本値' },
  { key: 'NK3', label: '知性基本値' },
  { key: 'NK4', label: '精神基本値' },
  { key: 'NK5', label: '幸運基本値' },
];

/** The combat values as the sheet totals them, the evasion and the action with the equipment added. */
const COMBAT_VALUES: FieldLabel[] = [
  { key: 'NP1', label: '命中' },
  { key: 'kaihi', label: '回避' },
  { key: 'NP3', label: '発動' },
  { key: 'NP4', label: '抵抗' },
  { key: 'NP5', label: '看破' },
  { key: 'NP6', label: '物D' },
  { key: 'NP7', label: '魔D' },
  { key: 'act', label: '行動値' },
  { key: 'ido', label: '移動力' },
  { key: 'zenryoku_ido', label: '全力移動' },
  { key: 'def', label: '装甲' },
  { key: 'mdef', label: '結界' },
  { key: 'arms_total_hit', label: '両手攻撃の命中値' },
  { key: 'arms_total_damage', label: '両手攻撃のダメージ値' },
];

/** The combat values a check is rolled with. */
const ROLLED_COMBAT_VALUES = ['命中', '回避', '発動', '抵抗', '看破'];

const LIFE_KEY = 'NP9';

const PROFILE_FIELDS: FieldLabel[] = [
  { key: 'omote_face', label: '表の職業' },
  { key: 'shuzoku', label: '組織' },
  { key: 'sex', label: '性別' },
  { key: 'age', label: '年齢' },
  { key: 'shutuji_name', label: '経緯' },
  { key: 'kyougu_name', label: '霊紋の位置' },
  { key: 'shape_name', label: '霊紋の形' },
  { key: 'unmei_name', label: '目的' },
  { key: 'money', label: '所持金' },
  { key: 'pc_making_memo', label: 'その他メモ' },
];

/**
 * The keys the profile section reads besides `PROFILE_FIELDS`, the race and the titles. The keys of
 * their types are read only where the number has a word.
 */
const PROFILE_KEYS = ['Level', 'manual_shuzoku', 'main_class', 'support_class'];

/** The choices of the creation page, by the number it keeps. */
const RACE_TYPES: Record<number, string> = { 1: '戦士', 2: '汎用', 3: '魔法' };
const MAIN_CLASS_TYPES: Record<number, string> = { 0: 'A', 1: 'B' };
const SUB_CLASS_TYPES: Record<number, string> = { 1: 'A', 2: 'B' };
/** A sub title kept as 0 takes the type the main title does not, as the sheet's own page shows it. */
const OTHER_CLASS_TYPES: Record<string, string> = { A: 'B', B: 'A' };
const WEAPON_HANDS: Record<string, string> = { '1': '両手', '0': '片手', '': '片手' };
const WEAPON_CATEGORIES: Record<string, string> = {
  '1': '肉弾/剣',
  '2': '肉弾/槍',
  '3': '肉弾/斧',
  '4': '肉弾/槌',
  '5': '射撃',
  '6': '射撃/※',
  '7': '魔法',
  '8': '盾',
};

interface Table {
  label: string;
  family: string;
  columns: { suffix: string; label: string }[];
}

/** Columns are named apart from the combat values, so that a reference to one of those finds one field. */
const WEAPONS: Table = {
  label: '武器',
  family: 'arms',
  columns: [
    { suffix: 'is_equip', label: '装備' },
    { suffix: 'yoho', label: '用法' },
    { suffix: 'cate', label: 'カテゴリ' },
    { suffix: 'range', label: '距離' },
    { suffix: 'target', label: '対象' },
    { suffix: 'resist', label: '抵抗時' },
    { suffix: 'hit', label: '命中値' },
    { suffix: 'damage', label: 'ダメージ値' },
    { suffix: 'memo', label: '備考' },
  ],
};

const TALENTS: Table = {
  label: '特性とタレント',
  family: 'skill',
  columns: [
    { suffix: 'timing', label: 'タイミング' },
    { suffix: 'range', label: '距離' },
    { suffix: 'taisho', label: '対象' },
    { suffix: 'cost', label: 'コスト' },
    { suffix: 'limit', label: '制限' },
    { suffix: 'memo', label: '効果' },
    { suffix: 'shozoku', label: '取得元' },
  ],
};

const ITEMS: Table = {
  label: '所持品',
  family: 'item',
  columns: [
    { suffix: 'num', label: '個数' },
    { suffix: 'memo', label: '備考' },
  ],
};

const CONNECTIONS: Table = {
  label: 'コネクション',
  family: 'cone',
  columns: [{ suffix: 'kankei', label: '関係' }],
};

/** Whether the pasted json is an archive sheet under the `kmgkr` system token. */
export function isKmgkrCharasheetCharacter(parsed: unknown): boolean {
  return isCharasheetGame(parsed, 'kmgkr');
}

/** A number the creation page keeps for a choice, read as its page reads it: blank is 0. */
function choiceNumber(raw: unknown): number {
  const text = toHalfWidth(asString(raw)).trim();
  return text === '' ? 0 : toFiniteNumber(text, Number.NaN);
}

function joined(...parts: string[]): string {
  return parts.filter((part) => part !== '').join(' ');
}

function textField(label: string, value: string): ImportedField | null {
  return value === '' ? null : { label, value, kind: 'text' };
}

/** The word of each choice of the race and the titles, by the key that keeps its number. */
function choiceWords(record: Record<string, unknown>): Record<string, string | undefined> {
  const main = MAIN_CLASS_TYPES[choiceNumber(record['main_class_type_id'])];
  const subNumber = choiceNumber(record['sub_class_type_id']);
  return {
    shuzoku_type_id: RACE_TYPES[choiceNumber(record['shuzoku_type_id'])],
    main_class_type_id: main,
    sub_class_type_id: subNumber === 0 ? OTHER_CLASS_TYPES[main ?? ''] : SUB_CLASS_TYPES[subNumber],
  };
}

function buildProfileSection(record: Record<string, unknown>): ImportedSection | null {
  const words = choiceWords(record);
  const raceType = words['shuzoku_type_id'];
  const race = joined(asString(record['manual_shuzoku']).trim(), raceType ? `${raceType}型` : '');
  const titleOf = (nameKey: string, typeKey: string) =>
    isNonEmptyScalar(record[nameKey]) || isNonEmptyScalar(record[typeKey])
      ? joined(asString(record[nameKey]).trim(), words[typeKey] ? `タイプ${words[typeKey]}` : '')
      : '';

  const leading = [
    scalarField('レベル', record['Level']),
    textField('種族', race),
    textField('メイン称号', titleOf('main_class', 'main_class_type_id')),
    textField('サブ称号', titleOf('support_class', 'sub_class_type_id')),
  ].filter((field): field is ImportedField => field != null);
  return profileSectionOf(record, PROFILE_FIELDS, leading);
}

/** The table's arrays the profile has no name for, kept under their own keys beside the named columns. */
function otherColumns(record: Record<string, unknown>, table: Table): Column[] {
  const named = new Set([`${table.family}_name`, ...table.columns.map((column) => `${table.family}_${column.suffix}`)]);
  return Object.keys(record)
    .filter((key) => key.startsWith(`${table.family}_`) && !named.has(key) && Array.isArray(record[key]))
    .map((key) => ({ key, label: key }));
}

function hasTable(record: Record<string, unknown>, table: Table): boolean {
  return Array.isArray(record[`${table.family}_name`]);
}

function tableSection(record: Record<string, unknown>, table: Table): ImportedSection | null {
  if (!hasTable(record, table)) return null;
  const columns = [
    ...table.columns.map((column) => ({ key: `${table.family}_${column.suffix}`, label: column.label })),
    ...otherColumns(record, table),
  ];
  return buildParallelSection(table.label, `${table.family}_name`, columns, record);
}

/** The weapon columns kept as the numbers of the creation page's choices, put into its words. */
function weaponWords(record: Record<string, unknown>): Record<string, unknown> {
  const words = (key: string, word: (cell: unknown) => string) =>
    Array.isArray(record[key]) ? { [key]: asArray(record[key]).map(word) } : {};
  return {
    ...record,
    ...words('arms_is_equip', (cell) => {
      const equipped = choiceNumber(cell);
      return Number.isNaN(equipped) ? asString(cell) : equipped > 0 ? '○' : '';
    }),
    ...words('arms_yoho', (cell) => (cell == null ? '' : (WEAPON_HANDS[asString(cell).trim()] ?? asString(cell)))),
    ...words('arms_cate', (cell) => WEAPON_CATEGORIES[asString(cell).trim()] ?? asString(cell)),
  };
}

function buildStatuses(record: Record<string, unknown>): ImportedStatus[] {
  if (!isNonEmptyScalar(record[LIFE_KEY])) return [];
  const life = toFiniteNumber(record[LIFE_KEY], 0);
  return [{ label: '生命力', value: life, max: life }];
}

/**
 * Everything this profile does not read itself, handed to the general reading under the sheet's own
 * keys: the headings generated for this system give one name to many fields, and a reference to
 * that name would find none of them.
 */
function readLeftovers(record: Record<string, unknown>): ImportedCharacter | null {
  const read = new Set<string>([
    LIFE_KEY,
    ...[...ABILITIES, ...BASE_ABILITIES, ...COMBAT_VALUES, ...PROFILE_FIELDS].map((field) => field.key),
    ...PROFILE_KEYS,
    ...Object.entries(choiceWords(record))
      .filter(([key, word]) => word != null || !isNonEmptyScalar(record[key]))
      .map(([key]) => key),
  ]);
  for (const table of [WEAPONS, TALENTS, ITEMS, CONNECTIONS]) {
    if (!hasTable(record, table)) continue;
    for (const key of Object.keys(record)) {
      if (key.startsWith(`${table.family}_`) && Array.isArray(record[key])) read.add(key);
    }
  }
  const rest = Object.fromEntries(Object.entries(record).filter(([key]) => !read.has(key)));
  return parseCharasheetCharacter({ ...rest, pc_name: '' });
}

function buildPalette(record: Record<string, unknown>, params: ImportedParam[]): string {
  const has = (label: string) => params.some((param) => param.label === label);
  const lines: string[] = ['2D6 【判定】'];

  const abilityLines = ABILITIES.filter((ability) => has(ability.label)).map(
    (ability) => `2D6+{${ability.label}} 【${ability.label}判定】`
  );
  if (abilityLines.length > 0) lines.push('◆能力値', ...abilityLines);

  const combatLines = ROLLED_COMBAT_VALUES.filter(has).map((label) => `2D6+{${label}} 【${label}判定】`);
  if (combatLines.length > 0) lines.push('◆戦闘', ...combatLines);

  const hits = asArray(record['arms_hit']);
  const weaponLines: string[] = [];
  asArray(record['arms_name']).forEach((rawName, index) => {
    const name = paletteWords(asString(rawName));
    const hit = toFiniteNumber(hits[index], Number.NaN);
    if (name === '' || !Number.isFinite(hit)) return;
    weaponLines.push(`2D6${hit < 0 ? hit : `+${hit}`} 【${name}】`);
  });
  if (weaponLines.length > 0) lines.push('◆武器', ...weaponLines);

  return lines.join('\n');
}

/**
 * Builds the imported model from a `kmgkr` archive sheet, or null for any other sheet.
 *
 * The life becomes a resource; the abilities rolled with, their base values and the combat values
 * as the sheet totals them become parameters, each under a name of its own; the weapons, talents,
 * belongings, connections and the profile become sections, the choices of the creation page in its
 * words; whatever else the sheet holds is read by the general reading under its own keys; and the
 * palette offers a 2D6 roll for each ability and each combat value rolled with, and a hit roll for
 * each weapon whose hit value the sheet holds.
 */
export function buildKmgkrCharasheetCharacter(parsed: unknown): ImportedCharacter | null {
  if (!isKmgkrCharasheetCharacter(parsed)) return null;
  const record = parsed as Record<string, unknown>;

  const character = charasheetCharacterOf(record, 'Kamigakari');
  const leftovers = readLeftovers(record);

  const params = paramsOf(record, [...ABILITIES, ...BASE_ABILITIES, ...COMBAT_VALUES]);
  character.statuses = [...buildStatuses(record), ...(leftovers?.statuses ?? [])];
  character.params = params;

  const weapons = weaponWords(record);
  character.sections = [
    tableSection(weapons, WEAPONS),
    tableSection(record, TALENTS),
    tableSection(record, ITEMS),
    tableSection(record, CONNECTIONS),
    buildProfileSection(record),
    ...(leftovers?.sections ?? []),
  ].filter((section): section is ImportedSection => section != null);

  character.commands = buildPalette(record, params);

  return character;
}
