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
} from '@axe/domain/character/import/imported-character';
import {
  ARA2_ABILITIES,
  ARA2_COMBAT,
  ARA2_EQUIPMENT_COLUMNS,
  ARA2_SPECIAL_CHECKS,
  ara2CheckDiceLabel,
  ara2Fields,
  ara2HandAttackLabel,
  ara2HandHitLabel,
  ara2Resources,
  buildAra2Palette,
  isAra2NamedSlot,
} from '@axe/domain/character/import/system-profiles/ara2-shared';
import {
  buildParallelSection,
  buildPrefixedSection,
  charasheetCharacterOf,
  isCharasheetGame,
} from '@axe/domain/character/import/system-profiles/charasheet-shared';

// The ability table holds one row per kind of value, each with a column per ability in the order of
// `ARA2_ABILITIES`: `NK` the base values, `NP` the values rolled with (its eighth and ninth columns
// the HP and the MP) and `NB` a row read as each ability's bonus.
const BASE_ROW = 'NK';
const VALUE_ROW = 'NP';
const BONUS_ROW = 'NB';

// The dice counts of the special checks, in the order of `ARA2_SPECIAL_CHECKS`. Their fixed values
// are `THG1` to `THG8` in the same order.
const SPECIAL_CHECK_DICE = [
  'dice_wanatanti',
  'dice_wanakaijo',
  'dice_kanti',
  'dice_sikibetu',
  'dice_kantei',
  'dice_majutu',
  'dice_juka',
  'dice_renkin',
];

// The equipment slots by the prefix of their keys. `B<prefix><n>` holds a row's values in the order
// of `ARA2_EQUIPMENT_COLUMNS`, as `BSUM<n>` holds the totals.
const EQUIPMENT_SLOTS: { prefix: string; label: string }[] = [
  { prefix: 'IR', label: '右手' },
  { prefix: 'IL', label: '左手' },
  { prefix: 'IH', label: '頭部' },
  { prefix: 'IB', label: '胴部' },
  { prefix: 'IS', label: '補助防具' },
  { prefix: 'IA', label: '装身具' },
];

const SKILL_COLUMNS: { suffix: string; label: string }[] = [
  { suffix: 'lv', label: 'SL' },
  { suffix: 'timing', label: 'タイミング' },
  { suffix: 'hantei', label: '判定' },
  { suffix: 'taisho', label: '対象' },
  { suffix: 'range', label: '射程' },
  { suffix: 'cost', label: 'コスト' },
  { suffix: 'page', label: '制限' },
  { suffix: 'memo', label: '効果' },
  { suffix: 'shozoku', label: '取得元' },
];

const ITEM_COLUMNS: { suffix: string; label: string }[] = [
  { suffix: 'weight', label: '重量' },
  { suffix: 'price', label: '価格' },
  { suffix: 'memo', label: 'メモ' },
];

const PROFILE_FIELDS: { key: string; label: string }[] = [
  { key: 'main_class', label: 'メインクラス' },
  { key: 'support_class', label: 'サポートクラス' },
  { key: 'age', label: '年齢' },
  { key: 'sex', label: '性別' },
  { key: 'money', label: '所持金' },
  { key: 'pc_making_memo', label: '容姿・経歴・その他メモ' },
];

/** Whether the pasted json is an archive sheet under the `ara2` system token. */
export function isAra2CharasheetCharacter(parsed: unknown): boolean {
  return isCharasheetGame(parsed, 'ara2');
}

function buildParams(record: Record<string, unknown>): ImportedParam[] {
  const entries: [string, unknown][] = ARA2_ABILITIES.flatMap((ability, index) => [
    [`${ability}基本値`, record[`${BASE_ROW}${index + 1}`]],
    [ability, record[`${VALUE_ROW}${index + 1}`]],
    [`${ability}B`, record[`${BONUS_ROW}${index + 1}`]],
  ]);
  entries.push(['レベル', record['V_level']]);
  return entries.filter(([, raw]) => isNonEmptyScalar(raw)).map(([label, raw]) => ({ label, value: asString(raw) }));
}

function buildCheckSection(record: Record<string, unknown>): ImportedSection | null {
  const fields = ara2Fields(
    ARA2_SPECIAL_CHECKS.flatMap((check, index) => [
      [ara2CheckDiceLabel(check), record[SPECIAL_CHECK_DICE[index]]] as const,
      [check, record[`THG${index + 1}`]] as const,
    ])
  );
  return fields.length > 0 ? { label: '判定', groups: [{ label: '特殊な判定', fields }] } : null;
}

function buildCombatSection(record: Record<string, unknown>): ImportedSection | null {
  const fields = ara2Fields([
    [ARA2_COMBAT.hitDice, record['dice_meichu']],
    [ARA2_COMBAT.hit, record['BSUM1T']],
    [ARA2_COMBAT.attackDice, record['dice_attack']],
    [ARA2_COMBAT.attack, record['BSUM2T']],
    [ARA2_COMBAT.dodgeDice, record['dice_kaihi']],
    [ARA2_COMBAT.dodge, record['BSUM3']],
    [ARA2_COMBAT.physicalDefence, record['BSUM4']],
    [ARA2_COMBAT.magicalDefence, record['BSUM5']],
    [ARA2_COMBAT.initiative, record['BSUM6']],
    [ARA2_COMBAT.movement, record['BSUM7']],
    [ara2HandHitLabel('右手'), record['BSUM1R']],
    [ara2HandAttackLabel('右手'), record['BSUM2R']],
    [ara2HandHitLabel('左手'), record['BSUM1L']],
    [ara2HandAttackLabel('左手'), record['BSUM2L']],
  ]);
  return fields.length > 0 ? { label: '戦闘', groups: [{ label: '基本', fields }] } : null;
}

function buildEquipmentSection(record: Record<string, unknown>): ImportedSection | null {
  const groups: ImportedGroup[] = [];
  for (const slot of EQUIPMENT_SLOTS) {
    const name = asString(record[`${slot.prefix}_name`]).trim();
    if (!isAra2NamedSlot(name)) continue;
    const fields = ara2Fields([
      ['名称', name],
      ['種別', record[`${slot.prefix}_type`]],
      ...ARA2_EQUIPMENT_COLUMNS.map((label, index) => [label, record[`B${slot.prefix}${index + 1}`]] as const),
      ['射程', record[`${slot.prefix}_shatei`]],
      ['重量', record[`${slot.prefix}_weight`]],
      ['価格', record[`${slot.prefix}_price`]],
      ['クラス制限', record[`${slot.prefix}_only_cls`]],
      ['効果・備考', record[`${slot.prefix}_memo`]],
    ]);
    groups.push({ label: slot.label, fields });
  }
  return groups.length > 0 ? { label: '装備', groups } : null;
}

/** A skill the sheet holds in single keys rather than in a row of the table, or null when it has no name. */
function singleSkillGroup(record: Record<string, unknown>, prefix: string, levelKey?: string): ImportedGroup | null {
  const name = asString(record[`${prefix}_name`]).trim();
  if (name === '') return null;
  const fields: ImportedField[] = ara2Fields(
    SKILL_COLUMNS.map((column) => [
      column.label,
      column.suffix === 'lv' && levelKey ? record[levelKey] : record[`${prefix}_${column.suffix}`],
    ])
  );
  return { label: name, fields };
}

function buildSkillSection(record: Record<string, unknown>): ImportedSection | null {
  const groups: ImportedGroup[] = [
    singleSkillGroup(record, 'shuzoku_skill'),
    singleSkillGroup(record, 'm_cls_skill', 'V_mcls_skill_lv'),
  ].filter((group): group is ImportedGroup => group != null);
  groups.push(...(buildPrefixedSection('スキル', 'skill', SKILL_COLUMNS, record)?.groups ?? []));
  return groups.length > 0 ? { label: 'スキル', groups } : null;
}

function buildProfileSection(record: Record<string, unknown>): ImportedSection | null {
  const race = scalarField('種族', record['shuzoku']) ?? scalarField('種族', record['manual_shuzoku']);
  return profileSectionOf(record, PROFILE_FIELDS, race ? [race] : []);
}

/**
 * Builds the imported model from an `ara2` archive sheet, or null for any other sheet.
 *
 * The HP, the MP and the fate become resources; each ability's base value, the value rolled with
 * and its bonus, and the level become parameters; the special checks, the combat totals, the
 * equipment, the skills, the general skills, the connections, the belongings and the profile become
 * sections, each value as the sheet holds it; and the palette rolls the abilities, the special checks,
 * the hit, the damage, the dodge and what each hand holds.
 */
export function buildAra2CharasheetCharacter(parsed: unknown): ImportedCharacter | null {
  if (!isAra2CharasheetCharacter(parsed)) return null;
  const record = parsed as Record<string, unknown>;

  const character = charasheetCharacterOf(record, 'Arianrhod');

  const resources = ara2Resources([
    ['HP', record[`${VALUE_ROW}8`]],
    ['MP', record[`${VALUE_ROW}9`]],
    ['フェイト', record['V_fate']],
  ]);
  character.statuses = resources.statuses;
  character.params = [...buildParams(record), ...resources.params];
  character.sections = [
    buildCombatSection(record),
    buildCheckSection(record),
    buildEquipmentSection(record),
    buildSkillSection(record),
    buildPrefixedSection('一般スキル', 'ippanskill', SKILL_COLUMNS, record),
    buildParallelSection('コネクション', 'cone_name', [{ key: 'cone_kankei', label: '関係' }], record),
    buildPrefixedSection('所持品', 'item', ITEM_COLUMNS, record),
    buildProfileSection(record),
  ].filter((section): section is ImportedSection => section != null);

  character.commands = buildAra2Palette(character, ARA2_ABILITIES, ARA2_SPECIAL_CHECKS, [
    { hand: '右手', name: asString(record['IR_name']) },
    { hand: '左手', name: asString(record['IL_name']) },
  ]);

  return character;
}
