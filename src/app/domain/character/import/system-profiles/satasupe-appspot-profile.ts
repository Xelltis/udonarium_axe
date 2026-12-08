import { toHalfWidth } from '@axe/core/util/string-util';
import { parseAppspotCharacter } from '@axe/domain/character/import/appspot-character-parser';
import {
  asString,
  createEmptyImportedCharacter,
  ImportedCharacter,
  ImportedField,
  ImportedParam,
  ImportedSection,
  isNonEmptyScalar,
  scalarField,
} from '@axe/domain/character/import/imported-character';

interface PathLabel {
  path: string;
  label: string;
}

const PARAMS: PathLabel[] = [
  { path: 'base.abl.crime.value', label: '犯罪' },
  { path: 'base.abl.life.value', label: '生活' },
  { path: 'base.abl.love.value', label: '恋愛' },
  { path: 'base.abl.culture.value', label: '教養' },
  { path: 'base.abl.combat.value', label: '戦闘' },
  { path: 'base.gift.body.value', label: '肉体' },
  { path: 'base.gift.mind.value', label: '精神' },
  { path: 'base.power.initiative', label: '反応力' },
  { path: 'base.power.attack', label: '攻撃力' },
  { path: 'base.power.destroy', label: '破壊力' },
  { path: 'base.power.total.value', label: '戦闘力' },
  { path: 'base.emotion', label: '性業値' },
  { path: 'outfitstotal.limit', label: '装備限界' },
];

/** The abilities rolled with, as many dice as each holds; the rest of the parameters are not rolled. */
const ROLLED_PARAMS = ['犯罪', '生活', '恋愛', '教養', '戦闘', '肉体', '精神'];

/**
 * For the first three the sheet keeps how many boxes are marked off, which is what has gone rather
 * than what is left, and holds no maximum to take them from, so they stay counts of marks.
 */
const CONDITION_FIELDS: PathLabel[] = [
  { path: 'cond.body.value', label: '肉体点の印の数' },
  { path: 'cond.mental.value', label: '精神点の印の数' },
  { path: 'cond.wallet.value', label: 'サイフの印の数' },
  { path: 'cond.trauma.value', label: 'トラウマ' },
  { path: 'cond.addiction.value', label: '中毒' },
  { path: 'cond.prisoner.value', label: 'トリコ' },
  { path: 'cond.san.value', label: 'SAN' },
  { path: 'cond.cthulhu.value', label: 'クトゥルフ神話知識' },
];

const HOME_FIELDS: PathLabel[] = [
  { path: 'home.place', label: '場所' },
  { path: 'home.comfortable', label: '快適度' },
  { path: 'home.security', label: 'セキュリティ' },
];

/**
 * The headings the general reading gives what this profile leaves to it, in place of the ones
 * generated from the warehouse's form, some of which land on the wrong field.
 */
const LEFTOVER_LABELS: Record<string, string> = {
  'base.nameKana': 'カナ',
  'base.player': 'プレイヤー',
  'base.homeland': '故郷',
  'base.sex': '性別',
  'base.age': '年齢',
  'base.style': '外見',
  'base.team': 'チーム',
  'base.surface': '表の顔',
  'base.alliance': '盟約',
  'base.hierarchy': '階級',
  'base.likes': '好きなもの',
  'base.dislikes': '嫌いなもの',
  'base.favorites': '好みのタイプ',
  'base.movie': '好きな映画',
  'base.langueges': '言語',
  'base.memo': 'メモ',
  'base.abl': '環境値',
  'base.gift': '天分値',
  'base.power': '戦闘値',
  'outfitstotal.maintenance': '維持合計',
};

/** The tables of the sheet, what each is called, and the columns whose meaning is known. */
const TABLES: Record<string, { label: string; columns: Record<string, string> }> = {
  weapons: { label: '武器', columns: { notes: '特殊機能', place: '保管' } },
  outfits: { label: '一般装備', columns: { place: '保管' } },
  vehicles: { label: '乗物', columns: {} },
  karma: { label: 'カルマ', columns: {} },
  learned: { label: '趣味', columns: { id: '趣味', judge: '判定値' } },
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function resolveRoot(record: Record<string, unknown>): Record<string, unknown> {
  if (asRecord(record['base']) != null) return record;
  return asRecord(record['data']) ?? record;
}

function valueAt(root: Record<string, unknown>, path: string): unknown {
  let here: unknown = root;
  for (const step of path.split('.')) {
    const record = asRecord(here);
    if (!record) return undefined;
    here = record[step];
  }
  return here;
}

function without(record: Record<string, unknown>, steps: readonly string[]): Record<string, unknown> {
  const [head, ...rest] = steps;
  if (!(head in record)) return record;
  if (rest.length === 0) {
    const { [head]: _removed, ...others } = record;
    return others;
  }
  const child = asRecord(record[head]);
  return child ? { ...record, [head]: without(child, rest) } : record;
}

function renamed(record: Record<string, unknown>, names: Record<string, string>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [names[key] ?? key, value]));
}

/**
 * The value with a number in it written in half-width digits, as the sheet holds some numbers in
 * full-width ones and some with spaces around them. Anything else is kept as it is written.
 */
function sheetValue(raw: string | number): string {
  const text = asString(raw);
  const half = toHalfWidth(text).trim();
  return half !== '' && Number.isFinite(Number(half)) ? half : text;
}

function fieldsAt(root: Record<string, unknown>, fields: readonly PathLabel[]): ImportedField[] {
  return fields
    .map((field) => {
      const raw = valueAt(root, field.path);
      return isNonEmptyScalar(raw) ? scalarField(field.label, sheetValue(raw)) : null;
    })
    .filter((field): field is ImportedField => field != null);
}

function sectionOf(label: string, fields: ImportedField[]): ImportedSection | null {
  return fields.length > 0 ? { label, groups: [{ label: '基本', fields }] } : null;
}

/**
 * Everything this profile does not read itself, handed to the general reading so that none of it is
 * lost: the profile fields under the headings above, the tables under their names, and whatever
 * else the sheet holds under its own keys.
 */
function readLeftovers(root: Record<string, unknown>): ImportedCharacter | null {
  const read = [...PARAMS, ...CONDITION_FIELDS, ...HOME_FIELDS].map((field) => field.path.split('.'));
  const rest = [['base', 'name'], ...read].reduce(without, root);
  const tables = Object.entries(rest).map(([key, value]): [string, unknown] => {
    const table = TABLES[key];
    if (!table || !Array.isArray(value)) return [key, value];
    const rows = value.map((row) => {
      const record = asRecord(row);
      return record ? renamed(record, table.columns) : row;
    });
    return [table.label, rows];
  });
  const leftover: Record<string, unknown> = Object.fromEntries(tables);
  leftover['base'] = { ...asRecord(leftover['base']), name: '' };
  return parseAppspotCharacter(leftover, LEFTOVER_LABELS);
}

function buildPalette(params: ImportedParam[]): string {
  const has = (label: string) => params.some((param) => param.label === label);
  const lines = ROLLED_PARAMS.filter(has).map((label) => `{${label}}R>=5 【${label}判定】`);
  if (has('性業値')) lines.push('SR{性業値} 【性業値判定】');
  return lines.length > 0 ? ['◆能力値', ...lines].join('\n') : '';
}

/**
 * Whether the pasted json is a warehouse character of that system: one whose `base.gift` and
 * `cond.wallet` are both objects, bare or wrapped in `data`.
 *
 * The warehouse answers an address with whatever sheet its key names, whatever system the address
 * names, so the slug alone does not tell.
 */
export function isSatasupeAppspotCharacter(parsed: unknown): boolean {
  const record = asRecord(parsed);
  if (!record) return false;
  const root = resolveRoot(record);
  return asRecord(valueAt(root, 'base.gift')) != null && asRecord(valueAt(root, 'cond.wallet')) != null;
}

/**
 * Builds the imported model from a `satasupe` warehouse character, or null for data of another
 * shape.
 *
 * The environment, talent and combat values, the karma value and the equipment limit become
 * parameters; the marks against body, mind and wallet with the other conditions, and the hideout,
 * become sections; and the palette offers a roll of as many dice as each environment and talent
 * value, with the karma roll. The profile fields, the weapons, equipment, vehicles, karma and
 * hobbies, and anything else the sheet holds are read by the general reading under their names.
 */
export function buildSatasupeAppspotCharacter(parsed: unknown): ImportedCharacter | null {
  if (!isSatasupeAppspotCharacter(parsed)) return null;
  const root = resolveRoot(asRecord(parsed)!);

  const character = createEmptyImportedCharacter('appspot');
  character.name = asString(valueAt(root, 'base.name')).trim();
  character.dicebot = 'Satasupe';

  const params: ImportedParam[] = [];
  for (const param of PARAMS) {
    const raw = valueAt(root, param.path);
    if (isNonEmptyScalar(raw)) params.push({ label: param.label, value: sheetValue(raw) });
  }

  const leftovers = readLeftovers(root);
  character.params = [...params, ...(leftovers?.params ?? [])];
  character.statuses = leftovers?.statuses ?? [];
  character.sections = [
    sectionOf('状態', fieldsAt(root, CONDITION_FIELDS)),
    sectionOf('アジト', fieldsAt(root, HOME_FIELDS)),
    ...(leftovers?.sections ?? []),
  ].filter((section): section is ImportedSection => section != null);

  character.commands = buildPalette(params);

  return character;
}
