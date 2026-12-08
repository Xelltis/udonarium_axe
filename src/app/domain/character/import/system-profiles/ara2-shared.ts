import {
  asString,
  ImportedCharacter,
  ImportedField,
  ImportedParam,
  ImportedStatus,
  isNonEmptyScalar,
  paletteWords,
  scalarField,
} from '@axe/domain/character/import/imported-character';

/**
 * The seven abilities of that system, in the order the sheets of both services list them. Each
 * becomes a base value named `<ability>基本値` and the value rolled with, named after the ability.
 */
export const ARA2_ABILITIES: readonly string[] = ['筋力', '器用', '敏捷', '知力', '感知', '精神', '幸運'];

/**
 * The checks the sheets work out besides those of the abilities, in their order. Each becomes a
 * dice count named `<check>ダイス` and a fixed value named after the check.
 */
export const ARA2_SPECIAL_CHECKS: readonly string[] = [
  'トラップ探知',
  'トラップ解除',
  '危険感知',
  'エネミー識別',
  'アイテム鑑定',
  '魔術判定',
  '呪歌判定',
  '錬金術判定',
];

/**
 * The names the combat values a sheet totals go under on the piece. Both services use the same
 * names, so the palette reads a piece from either.
 */
export const ARA2_COMBAT = {
  hitDice: '命中ダイス',
  hit: '命中',
  attackDice: '攻撃ダイス',
  attack: '攻撃力',
  dodgeDice: '回避ダイス',
  dodge: '回避',
  physicalDefence: '物理防御力',
  magicalDefence: '魔法防御力',
  initiative: '行動値',
  movement: '移動力',
} as const;

/**
 * The columns of an equipment row, in the order the sheets list them, under the name of the total
 * each adds to followed by `修正`, so that none takes the name of a total the palette reads.
 */
export const ARA2_EQUIPMENT_COLUMNS: readonly string[] = [
  ARA2_COMBAT.hit,
  ARA2_COMBAT.attack,
  ARA2_COMBAT.dodge,
  ARA2_COMBAT.physicalDefence,
  ARA2_COMBAT.magicalDefence,
  ARA2_COMBAT.initiative,
  ARA2_COMBAT.movement,
].map((label) => `${label}修正`);

/** A hand that can hold a weapon. */
export type Ara2Hand = '右手' | '左手';

/** The hands, in the order the sheets list them. */
export const ARA2_HANDS: readonly Ara2Hand[] = ['右手', '左手'];

/** The name of a hand's own hit total on the piece. */
export function ara2HandHitLabel(hand: Ara2Hand): string {
  return `${hand}${ARA2_COMBAT.hit}`;
}

/** The name of a hand's own attack total on the piece. */
export function ara2HandAttackLabel(hand: Ara2Hand): string {
  return `${hand}${ARA2_COMBAT.attack}`;
}

/** The name of the dice count of a check whose fixed value goes under `check`. */
export function ara2CheckDiceLabel(check: string): string {
  return `${check}ダイス`;
}

/** The name of the check an ability is rolled with, where a sheet works one out of its own. */
export function ara2AbilityCheckLabel(ability: string): string {
  return `${ability}判定`;
}

/** What a hand holds as the sheet names it, for the palette's weapon lines. */
export interface Ara2Weapon {
  hand: Ara2Hand;
  name: string;
}

/**
 * Whether the name of an equipment slot names something: not blank, and not only the dashes the
 * sheets of that system write for an empty one (`―`, `ー`, `-`).
 */
export function isAra2NamedSlot(name: string): boolean {
  const trimmed = name.trim();
  return trimmed !== '' && !/^[―ー-]+$/.test(trimmed);
}

/** The fields for the labelled values that hold something, in the order given. */
export function ara2Fields(entries: readonly (readonly [string, unknown])[]): ImportedField[] {
  return entries
    .map(([label, raw]) => scalarField(label, raw))
    .filter((field): field is ImportedField => field != null);
}

/**
 * The resources out of the labelled values: a number becomes a resource at its full value, and
 * anything else that holds something stays a parameter as written rather than turning into a number
 * the sheet does not hold.
 */
export function ara2Resources(entries: readonly (readonly [string, unknown])[]): {
  statuses: ImportedStatus[];
  params: ImportedParam[];
} {
  const statuses: ImportedStatus[] = [];
  const params: ImportedParam[] = [];
  for (const [label, raw] of entries) {
    if (!isNonEmptyScalar(raw)) continue;
    const value = Number(raw);
    if (Number.isFinite(value)) statuses.push({ label, value, max: value });
    else params.push({ label, value: asString(raw) });
  }
  return { statuses, params };
}

/** How many times each name stands on the piece, as the resources, parameters, sections, groups and fields make it up. */
function nameCounts(character: ImportedCharacter): Map<string, number> {
  const counts = new Map<string, number>();
  const count = (name: string) => counts.set(name.trim(), (counts.get(name.trim()) ?? 0) + 1);
  character.statuses.forEach((status) => count(status.label));
  character.params.forEach((param) => count(param.label));
  for (const section of character.sections) {
    count(section.label);
    for (const group of section.groups) {
      count(group.label);
      group.fields.forEach((field) => count(field.label));
    }
  }
  return counts;
}

/**
 * The chat palette of that system for a piece built from either service.
 *
 * It rolls two dice plus each ability, or the dice and the fixed value of the ability's own check
 * where the sheet works one out; each special check, the hit, the damage and the dodge with the dice
 * and the totals the sheet holds; and the hit and the damage of what each hand holds with that hand's
 * own totals. Every value is read by name from the piece, and a line is written only where each name
 * it reads stands on the piece exactly once, so that every line the palette offers fills in.
 * `abilities` and `checks` name them as the piece does, in the order wanted.
 */
export function buildAra2Palette(
  character: ImportedCharacter,
  abilities: readonly string[],
  checks: readonly string[],
  weapons: readonly Ara2Weapon[]
): string {
  const counts = nameCounts(character);
  const once = (...names: string[]) => names.every((name) => counts.get(name) === 1);
  const roll = (dice: string, value: string) => `{${dice}}d6+{${value}}`;

  const abilityLines: string[] = [];
  for (const ability of abilities) {
    const check = ara2AbilityCheckLabel(ability);
    if (once(ara2CheckDiceLabel(check), check))
      abilityLines.push(`${roll(ara2CheckDiceLabel(check), check)} 【${check}】`);
    else if (once(ability)) abilityLines.push(`2d6+{${ability}} 【${check}】`);
  }

  const checkLines = checks
    .filter((check) => once(ara2CheckDiceLabel(check), check))
    .map((check) => `${roll(ara2CheckDiceLabel(check), check)} 【${check}】`);

  const combatLines: string[] = [];
  if (once(ARA2_COMBAT.hitDice, ARA2_COMBAT.hit))
    combatLines.push(`${roll(ARA2_COMBAT.hitDice, ARA2_COMBAT.hit)} 【命中判定】`);
  if (once(ARA2_COMBAT.attackDice, ARA2_COMBAT.attack))
    combatLines.push(`${roll(ARA2_COMBAT.attackDice, ARA2_COMBAT.attack)} 【ダメージ】`);
  if (once(ARA2_COMBAT.dodgeDice, ARA2_COMBAT.dodge))
    combatLines.push(`${roll(ARA2_COMBAT.dodgeDice, ARA2_COMBAT.dodge)} 【回避判定】`);

  const weaponLines: string[] = [];
  for (const weapon of weapons) {
    const name = paletteWords(weapon.name);
    if (!isAra2NamedSlot(name)) continue;
    const hit = ara2HandHitLabel(weapon.hand);
    const attack = ara2HandAttackLabel(weapon.hand);
    if (once(ARA2_COMBAT.hitDice, hit)) weaponLines.push(`${roll(ARA2_COMBAT.hitDice, hit)} 【${name} 命中判定】`);
    if (once(ARA2_COMBAT.attackDice, attack))
      weaponLines.push(`${roll(ARA2_COMBAT.attackDice, attack)} 【${name} ダメージ】`);
  }

  const lines: string[] = ['2d6 【判定】'];
  if (abilityLines.length > 0) lines.push('◆能力値', ...abilityLines);
  if (checkLines.length > 0) lines.push('◆特殊な判定', ...checkLines);
  if (combatLines.length > 0) lines.push('◆戦闘', ...combatLines);
  if (weaponLines.length > 0) lines.push('◆武器', ...weaponLines);
  return lines.join('\n');
}
