import {
  asString,
  ImportedCharacter,
  ImportedField,
  ImportedGroup,
  ImportedParam,
  ImportedSection,
  isNonEmptyScalar,
  profileSectionOf,
  scalarField,
  toFiniteNumber,
} from '@axe/domain/character/import/imported-character';
import {
  ARA2_ABILITIES,
  ARA2_COMBAT,
  ARA2_EQUIPMENT_COLUMNS,
  ARA2_SPECIAL_CHECKS,
  ara2AbilityCheckLabel,
  ara2CheckDiceLabel,
  ara2Fields,
  ara2HandAttackLabel,
  ara2HandHitLabel,
  ara2Resources,
  buildAra2Palette,
  isAra2NamedSlot,
} from '@axe/domain/character/import/system-profiles/ara2-shared';
import { isYtsheetCharacter, ytsheetCharacterOf } from '@axe/domain/character/import/ytsheet-character-parser';

interface SheetSymbol {
  symbol: string;
  label: string;
}

// The symbols the abilities are written under, in the order of `ARA2_ABILITIES`: `stt<symbol>Base`
// holds the base value, `stt<symbol>Total` the value rolled with, and `roll<symbol>Dice` and
// `roll<symbol>` the dice and the fixed value of the ability's check. A symbol the sheet uses that is
// not listed here keeps its own name on the piece.
const ABILITY_SYMBOLS: readonly string[] = ['Str', 'Dex', 'Agi', 'Int', 'Sen', 'Mnd', 'Luk'];

// The symbols of the special checks in `roll<symbol>Dice` and `roll<symbol>`, in the order of
// `ARA2_SPECIAL_CHECKS`. A symbol the sheet uses that is not listed here keeps its own name followed
// by `判定`.
const CHECK_SYMBOLS: readonly string[] = [
  'TrapDetect',
  'TrapRelease',
  'DangerDetect',
  'EnemyLore',
  'Appraisal',
  'Magic',
  'Song',
  'Alchemy',
];

// The slots of `armament<slot>Name` and the rest of the slot's row. A slot not listed keeps its own name.
const SLOT_LABELS: Record<string, string> = { HandR: '右手', HandL: '左手' };

// The columns of an equipment row by the end of their keys. The seven after the kind take the order
// of `ARA2_EQUIPMENT_COLUMNS`. A column not listed keeps the end of its key as its name.
const ARMAMENT_COLUMNS: readonly (readonly [string, string])[] = [
  ['Type', '種別'],
  ...['Acc', 'Atk', 'Eva', 'Def', 'MDef', 'Ini', 'Move'].map(
    (suffix, index) => [suffix, ARA2_EQUIPMENT_COLUMNS[index]] as const
  ),
  ['Range', '射程'],
  ['Weight', '重量'],
  ['Price', '価格'],
  ['Note', '効果・備考'],
];

const SKILL_COLUMNS: readonly (readonly [string, string])[] = [
  ['Lv', 'SL'],
  ['Timing', 'タイミング'],
  ['Roll', '判定'],
  ['Target', '対象'],
  ['Range', '射程'],
  ['Cost', 'コスト'],
  ['Reqd', '使用条件'],
  ['Category', '分類'],
  ['Note', '効果'],
  ['Type', '取得元'],
];

// The words the sheet's own page shows for the codes in `skill<n>Type`. Any other value is a class
// name and is shown as written.
const SKILL_SOURCE_WORDS: Record<string, string> = {
  general: '一般',
  race: '種族',
  style: '流派',
  faith: '天恵',
  geis: '誓約',
  add: '他スキル',
  another: '異才',
};

const GEIS_COLUMNS: readonly (readonly [string, string])[] = [
  ['Cost', '成長点'],
  ['Note', '恩恵・束縛など'],
];

const CONNECTION_COLUMNS: readonly (readonly [string, string])[] = [
  ['Relation', '関係'],
  ['Note', '備考'],
];

const PROFILE_FIELDS: { key: string; label: string }[] = [
  { key: 'classMain', label: 'メインクラス' },
  { key: 'classSupport', label: 'サポートクラス' },
  { key: 'classTitle', label: '称号クラス' },
  { key: 'guildName', label: '所属ギルド' },
  { key: 'age', label: '年齢' },
  { key: 'gender', label: '性別' },
  { key: 'playerName', label: 'PL' },
  { key: 'moneyTotal', label: '所持金' },
  { key: 'freeNote', label: '容姿・経歴・その他メモ' },
];

/**
 * Whether the pasted json is a player character of that system from the sheet service: its
 * `sheetURL` lies under `/ar2e/`, and it has no `type`, which only the enemy and guild sheets of
 * that system carry.
 */
export function isYtsheetAr2eCharacter(parsed: unknown): boolean {
  if (!isYtsheetCharacter(parsed)) return false;
  const record = parsed as Record<string, unknown>;
  return asString(record['sheetURL']).includes('/ar2e/') && !isNonEmptyScalar(record['type']);
}

/** The abilities the sheet writes, the listed ones first in their order and any other after them. */
function abilitiesOf(record: Record<string, unknown>): SheetSymbol[] {
  const symbols = new Set<string>(ABILITY_SYMBOLS);
  for (const key of Object.keys(record)) {
    const match = /^stt([A-Z][A-Za-z]*)(Base|Total)$/.exec(key);
    if (match) symbols.add(match[1]);
  }
  return [...symbols].map((symbol) => {
    const index = ABILITY_SYMBOLS.indexOf(symbol);
    return { symbol, label: index >= 0 ? ARA2_ABILITIES[index] : symbol };
  });
}

/** The special checks the sheet writes, that is every `roll` other than an ability's, the listed ones first. */
function specialChecksOf(record: Record<string, unknown>, abilities: SheetSymbol[]): SheetSymbol[] {
  const abilitySymbols = new Set(abilities.map((ability) => ability.symbol));
  const symbols = new Set<string>(CHECK_SYMBOLS);
  for (const key of Object.keys(record)) {
    if (!/^roll[A-Z]/.test(key) || key.endsWith('Add')) continue;
    const symbol = key.endsWith('Dice') ? key.slice('roll'.length, -'Dice'.length) : key.slice('roll'.length);
    if (symbol !== '' && !abilitySymbols.has(symbol)) symbols.add(symbol);
  }
  return [...symbols].map((symbol) => {
    const index = CHECK_SYMBOLS.indexOf(symbol);
    return { symbol, label: index >= 0 ? ARA2_SPECIAL_CHECKS[index] : `${symbol}判定` };
  });
}

function buildParams(record: Record<string, unknown>, abilities: SheetSymbol[]): ImportedParam[] {
  const entries: [string, unknown][] = abilities.flatMap(({ symbol, label }) => [
    [`${label}基本値`, record[`stt${symbol}Base`]],
    [label, record[`stt${symbol}Total`]],
  ]);
  entries.push(['フェイト使用上限', record['fateLimit']], ['レベル', record['level']]);
  return entries.filter(([, raw]) => isNonEmptyScalar(raw)).map(([label, raw]) => ({ label, value: asString(raw) }));
}

function buildCheckSection(
  record: Record<string, unknown>,
  abilities: SheetSymbol[],
  checks: SheetSymbol[]
): ImportedSection | null {
  const checkFields = (symbol: string, label: string) =>
    [
      [ara2CheckDiceLabel(label), record[`roll${symbol}Dice`]],
      [label, record[`roll${symbol}`]],
    ] as const;
  const groups: ImportedGroup[] = [
    {
      label: '能力値判定',
      fields: ara2Fields(abilities.flatMap(({ symbol, label }) => checkFields(symbol, ara2AbilityCheckLabel(label)))),
    },
    { label: '特殊な判定', fields: ara2Fields(checks.flatMap(({ symbol, label }) => checkFields(symbol, label))) },
  ].filter((group) => group.fields.length > 0);
  return groups.length > 0 ? { label: '判定', groups } : null;
}

function buildCombatSection(record: Record<string, unknown>): ImportedSection | null {
  const fields = ara2Fields([
    [ARA2_COMBAT.hitDice, record['battleDiceAcc']],
    [ARA2_COMBAT.hit, record['battleTotalAcc']],
    [ARA2_COMBAT.attackDice, record['battleDiceAtk']],
    [ARA2_COMBAT.attack, record['battleTotalAtk']],
    [ARA2_COMBAT.dodgeDice, record['battleDiceEva']],
    [ARA2_COMBAT.dodge, record['battleTotalEva']],
    [ARA2_COMBAT.physicalDefence, record['battleTotalDef']],
    [ARA2_COMBAT.magicalDefence, record['battleTotalMDef']],
    [ARA2_COMBAT.initiative, record['battleTotalIni']],
    [ARA2_COMBAT.movement, record['battleTotalMove']],
    [ara2HandHitLabel('右手'), record['battleTotalAccR']],
    [ara2HandAttackLabel('右手'), record['battleTotalAtkR']],
    [ara2HandHitLabel('左手'), record['battleTotalAccL']],
    [ara2HandAttackLabel('左手'), record['battleTotalAtkL']],
  ]);
  return fields.length > 0 ? { label: '戦闘', groups: [{ label: '基本', fields }] } : null;
}

/**
 * The fields of one row: the listed columns in their order, then any other the row holds under the
 * end of its key. `cells` maps the end of each key of the row to its value.
 */
function rowFields(
  cells: Map<string, unknown>,
  columns: readonly (readonly [string, string])[],
  valueOf: (suffix: string, raw: unknown) => unknown = (_suffix, raw) => raw
): ImportedField[] {
  const listed = new Set(columns.map(([suffix]) => suffix));
  return ara2Fields([
    ...columns.map(([suffix, label]) => [label, valueOf(suffix, cells.get(suffix))] as const),
    ...[...cells.entries()].filter(([suffix]) => !listed.has(suffix)),
  ]);
}

/**
 * The cells of the numbered rows of a family, such as `skill1Name` and `skill1Timing`, by row number
 * and then by the end of the key. Only the rows up to the count the sheet gives under the first of
 * `countKeys` that holds something are taken, or every row when it gives none that reads as a number.
 */
function numberedRows(
  record: Record<string, unknown>,
  family: string,
  countKeys: readonly string[]
): Map<number, Map<string, unknown>> {
  const rows = new Map<number, Map<string, unknown>>();
  const pattern = new RegExp(`^${family}(\\d+)([A-Z][A-Za-z0-9]*)$`);
  for (const key of Object.keys(record)) {
    const match = pattern.exec(key);
    if (!match) continue;
    const raw = record[key];
    const row = Number(match[1]);
    const cells = rows.get(row) ?? new Map<string, unknown>();
    cells.set(match[2], raw);
    rows.set(row, cells);
  }
  const countKey = countKeys.find((key) => isNonEmptyScalar(record[key]));
  const count =
    countKey == null ? Number.POSITIVE_INFINITY : toFiniteNumber(record[countKey], Number.POSITIVE_INFINITY);
  return new Map([...rows].filter(([row]) => row >= 1 && row <= count).sort(([a], [b]) => a - b));
}

/** A group per numbered row with a name, in the sheet's order; null when no row has one. */
function numberedSection(
  label: string,
  rows: Map<number, Map<string, unknown>>,
  columns: readonly (readonly [string, string])[],
  valueOf?: (suffix: string, raw: unknown) => unknown
): ImportedSection | null {
  const groups: ImportedGroup[] = [];
  for (const cells of rows.values()) {
    const name = asString(cells.get('Name')).trim();
    if (name === '') continue;
    const rest = new Map([...cells].filter(([suffix]) => suffix !== 'Name'));
    groups.push({ label: name, fields: rowFields(rest, columns, valueOf) });
  }
  return groups.length > 0 ? { label, groups } : null;
}

function buildSkillSection(record: Record<string, unknown>): ImportedSection | null {
  const mainClass = asString(record['classMainLv1']).trim();
  return numberedSection(
    'スキル',
    numberedRows(record, 'skill', ['skillNum', 'skillsNum']),
    SKILL_COLUMNS,
    (suffix, raw) => {
      if (suffix !== 'Type') return raw;
      const word = asString(raw).trim();
      if (word === 'power') return mainClass === '' ? 'パワー' : `パワー（${mainClass}）`;
      return SKILL_SOURCE_WORDS[word] ?? raw;
    }
  );
}

function buildEquipmentSection(record: Record<string, unknown>): ImportedSection | null {
  const slots = new Set<string>(Object.keys(SLOT_LABELS));
  for (const key of Object.keys(record)) {
    const match = /^armament([A-Z][A-Za-z]*)Name$/.exec(key);
    if (match) slots.add(match[1]);
  }
  const longestFirst = [...slots].sort((a, b) => b.length - a.length);
  const cellsBySlot = new Map<string, Map<string, unknown>>();
  for (const key of Object.keys(record)) {
    if (!key.startsWith('armament')) continue;
    const rest = key.slice('armament'.length);
    const slot = longestFirst.find(
      (candidate) => rest.startsWith(candidate) && /^[A-Z]/.test(rest.slice(candidate.length))
    );
    if (slot == null) continue;
    const cells = cellsBySlot.get(slot) ?? new Map<string, unknown>();
    cells.set(rest.slice(slot.length), record[key]);
    cellsBySlot.set(slot, cells);
  }

  const groups: ImportedGroup[] = [];
  for (const slot of slots) {
    const cells = cellsBySlot.get(slot) ?? new Map<string, unknown>();
    const name = asString(cells.get('Name')).trim();
    if (!isAra2NamedSlot(name)) continue;
    const rest = new Map([...cells].filter(([suffix]) => suffix !== 'Name'));
    groups.push({
      label: SLOT_LABELS[slot] ?? slot,
      fields: [...ara2Fields([['名称', name]]), ...rowFields(rest, ARMAMENT_COLUMNS)],
    });
  }
  return groups.length > 0 ? { label: '装備', groups } : null;
}

function buildBelongingsSection(record: Record<string, unknown>): ImportedSection | null {
  const fields = ara2Fields([['携行品・所持品', record['items']]]);
  return fields.length > 0 ? { label: '所持品', groups: [{ label: '基本', fields }] } : null;
}

function buildProfileSection(record: Record<string, unknown>): ImportedSection | null {
  const raceKey = asString(record['race']).trim() === 'free' ? 'raceFree' : 'race';
  const race = scalarField('種族', record[raceKey]);
  return profileSectionOf(record, PROFILE_FIELDS, race ? [race] : []);
}

/**
 * Builds the imported model from a player character of that system at the sheet service, or null
 * for anything else.
 *
 * The name, the colour and the notes come as the general reading takes them. The HP, the MP and the
 * fate become resources; each ability's base value and the value rolled with, the limit on fate and
 * the level become parameters; the checks, the combat totals, the equipment, the skills, the geis,
 * the connections, the belongings and the profile become sections, each value as the sheet holds it;
 * and the palette rolls the abilities, the special checks, the hit, the damage, the dodge and what
 * each hand holds, with the dice and the totals the sheet works out.
 */
export function buildYtsheetAr2eCharacter(parsed: unknown): ImportedCharacter | null {
  if (!isYtsheetAr2eCharacter(parsed)) return null;
  const record = parsed as Record<string, unknown>;

  const character = ytsheetCharacterOf(record);
  character.dicebot = 'Arianrhod';

  const abilities = abilitiesOf(record);
  const checks = specialChecksOf(record, abilities);
  const resources = ara2Resources([
    ['HP', record['hpTotal']],
    ['MP', record['mpTotal']],
    ['フェイト', record['fateTotal']],
  ]);
  character.statuses = resources.statuses;
  character.params = [...buildParams(record, abilities), ...resources.params];
  character.sections = [
    buildCombatSection(record),
    buildCheckSection(record, abilities, checks),
    buildEquipmentSection(record),
    buildSkillSection(record),
    numberedSection('誓約', numberedRows(record, 'geis', ['geisNum', 'geisesNum']), GEIS_COLUMNS),
    numberedSection(
      'コネクション',
      numberedRows(record, 'connection', ['connectionNum', 'connectionsNum']),
      CONNECTION_COLUMNS
    ),
    buildBelongingsSection(record),
    buildProfileSection(record),
  ].filter((section): section is ImportedSection => section != null);

  character.commands = buildAra2Palette(
    character,
    abilities.map((ability) => ability.label),
    checks.map((check) => check.label),
    [
      { hand: '右手', name: asString(record['armamentHandRName']) },
      { hand: '左手', name: asString(record['armamentHandLName']) },
    ]
  );

  return character;
}
