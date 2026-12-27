import { toHalfWidth } from '@axe/core/util/string-util';
import {
  asString,
  type ImportedField,
  type ImportedSection,
  paletteWords,
  toFiniteNumber,
} from '@axe/domain/character/import/imported-character';
import { Column } from '@axe/domain/character/import/system-profiles/charasheet-shared';
import { DataElement } from '@axe/domain/data/data-element';

export const WEAPON_COLUMNS: Column[] = [
  { key: 'arms_hit', label: '成功率' },
  { key: 'arms_damage', label: 'ダメージ' },
  { key: 'arms_range', label: '射程' },
  { key: 'arms_attack_count', label: '攻撃回数' },
  { key: 'arms_last_shot', label: '装弾数' },
  { key: 'arms_vitality', label: '耐久力' },
  { key: 'arms_sonota', label: 'その他' },
];

export const ITEM_COLUMNS: Column[] = [
  { key: 'item_tanka', label: '単価' },
  { key: 'item_num', label: '個数' },
  { key: 'item_price', label: '価格' },
  { key: 'item_memo', label: 'メモ' },
];

const SKILL_SECTION = '技能';

/** A skill of an investigator, as its sheet has it, the first of its name in its category. */
export interface CocSkill {
  readonly category: string;
  readonly name: string;
  readonly value: number;
}

/** The skills of an investigator as they are read off a sheet, row by row. */
export class CocSkills {
  private readonly skills: CocSkill[] = [];

  get all(): readonly CocSkill[] {
    return this.skills;
  }

  /**
   * Takes a row in: its name with the field it is a skill in after it, `運転(自動車)`, and its total, or
   * where it has none what it starts at, a half rounded down as the rules round. A row without a name or a
   * number is passed over, and one named as another of its category is numbered, `科学_2`.
   */
  add(category: string, name: unknown, field: unknown, total: unknown, base: unknown): void {
    const named = skillNameOf(asString(name), asString(field));
    const value = Math.floor(toFiniteNumber(total, toFiniteNumber(base, NaN)));
    if (named === '' || !Number.isFinite(value)) return;
    this.skills.push({ category, name: this.firstFree(category, named), value });
  }

  /** The section the skills are laid out in, a group for each category; null without any. */
  section(): ImportedSection | null {
    if (this.skills.length === 0) return null;
    const groups = new Map<string, ImportedField[]>();
    for (const { category, name, value } of this.skills) {
      groups.set(category, [...(groups.get(category) ?? []), { label: name, value, kind: 'number' }]);
    }
    return { label: SKILL_SECTION, groups: [...groups].map(([label, fields]) => ({ label, fields })) };
  }

  /** The palette lines the skills are rolled with, each by a command such as `CC<=`. */
  paletteLines(command: string): string[] {
    return this.skills.map(({ category, name }) => {
      const reference = DataElement.joinReferencePath([SKILL_SECTION, category, name]);
      return `${command}{${reference}} 【${paletteWords(name)}】`;
    });
  }

  private firstFree(category: string, name: string): string {
    const taken = new Set(this.skills.filter((skill) => skill.category === category).map((skill) => skill.name));
    let free = name;
    for (let count = 2; taken.has(free); count++) free = `${name}_${count}`;
    return free;
  }
}

/**
 * A skill's name with the field it is a skill in after it, unless the name tells it already. The sheets mark a
 * field with a `*` where it is to be filled in. A name is written so that a palette can refer to it: in half
 * width, on one line, without the braces a reference is written in or the `^` that asks for a maximum.
 */
function skillNameOf(name: string, field: string): string {
  const written = (text: string) =>
    paletteWords(toHalfWidth(text)).replace(/｛/g, '(').replace(/｝/g, ')').replace(/\^+$/, '');
  const named = written(name);
  const within = written(field).replace(/^\*+/, '').trim();
  return named === '' || within === '' || named.includes(within) ? named : `${named}(${within})`;
}

/**
 * The palette line a damage bonus is rolled with, or none for a bonus of nothing or in words. One of a
 * number alone, as a slight build has, throws no dice and is worked out instead.
 */
export function damageBonusLines(record: Record<string, unknown>): string[] {
  const bonus = toHalfWidth(asString(record['dmg_bonus'])).replace(/\s/g, '').replace(/^\+/, '');
  if (/^[-+]?\d+$/.test(bonus)) return Number(bonus) === 0 ? [] : ['◆戦闘', `C(${bonus}) 【ダメージボーナス】`];
  return /^[-+*\dd]+$/i.test(bonus) && /d\d/i.test(bonus) ? ['◆戦闘', `${bonus} 【ダメージボーナス】`] : [];
}
