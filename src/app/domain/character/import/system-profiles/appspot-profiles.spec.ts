import { parseAppspotCharacterForSystem } from '@axe/domain/character/import/system-profiles/appspot-profiles';
import { loadSheetLayouts } from '@axe/domain/character/import/system-profiles/sheet-layouts';

describe('parseAppspotCharacterForSystem', () => {
  beforeAll(() => loadSheetLayouts());

  const dx3 = {
    base: { name: '六条' },
    baseAbility: { body: { total: '5' } },
    subAbility: { hp: { total: '31' } },
  };

  it('hands one system to its own profile', () => {
    const result = parseAppspotCharacterForSystem(dx3, 'dx3')!;
    expect(result.dicebot).toBe('DoubleCross');
    expect(result.params).toContainEqual({ label: '肉体', value: '5' });
  });

  it('hands another to its own', () => {
    const result = parseAppspotCharacterForSystem(
      { base: { name: 'かり' }, ninpou: [{ name: '接近戦攻撃', targetSkill: '掘削術' }] },
      'shinobigami'
    )!;
    expect(result.dicebot).toBe('ShinobiGami');
    expect(result.sections.some((section) => section.label === '忍法')).toBe(true);
  });

  it('hands a third to its own', () => {
    const result = parseAppspotCharacterForSystem(
      { base: { name: '深夜' }, ability: [{ name: '基本攻撃', targetSkill: '殴打' }] },
      'insane'
    )!;
    expect(result.dicebot).toBe('Insane');
    expect(result.sections.some((section) => section.label === 'アビリティ')).toBe(true);
  });

  it('reads a system with no profile by its numbers and the words of its page', () => {
    const result = parseAppspotCharacterForSystem(
      {
        base: { name: '架空', sex: '女', gift: { body: { value: '4' } } },
        weapons: [{ name: 'ナイフ', damage: '2' }],
      },
      'satasupe'
    )!;
    expect(result.dicebot).toBe('Satasupe');
    expect(result.params).toContainEqual({ label: '肉体', value: '4' });
    expect(result.commands).toContain('{肉体}R>=5 【肉体判定】');
    const labels = result.sections.flatMap((section) =>
      section.groups.flatMap((group) => group.fields.map(({ label }) => label))
    );
    expect(labels).toContain('性別');
    expect(labels.some((label) => /^[a-z]/.test(label))).toBe(false);
  });

  it('counts what is left and its most as one resource', () => {
    const result = parseAppspotCharacterForSystem(
      {
        base: { name: '神子', hp: { max: '20', current: '14', vitality: '3' } },
        ability: { brave: { eval: 'A', dice: '4' } },
      },
      'amadeus'
    )!;
    expect(result.statuses).toEqual([
      { label: '生命力', value: 14, max: 20 },
      { label: '活力', value: 3, max: 3, rises: true },
    ]);
    expect(result.commands).toContain('R{武勇} 【武勇判定】');
  });

  it('keeps the general reading of a sheet that is not of the system its address names', () => {
    const result = parseAppspotCharacterForSystem(dx3, 'dracurouge')!;
    expect(result.dicebot).toBe('Dracurouge');
    expect(result.params.some((param) => param.label === 'body')).toBe(true);
  });

  it('keeps words somebody wrote where the page has no heading for them', () => {
    const result = parseAppspotCharacterForSystem(
      { base: { name: '相棒', sex: '男' }, skills: { s1: { name: '尾行' } }, display: '0' },
      '2s'
    )!;
    const rest = result.sections.find((section) => section.label === '見出しのない項目')!;
    expect(rest.groups[0].fields).toEqual([{ label: 'skills.s1.name', value: '尾行', kind: 'text' }]);
  });

  it('reads pasted text with no system through the general path and names no dice bot', () => {
    const result = parseAppspotCharacterForSystem(dx3)!;
    expect(result.dicebot).toBe('');
  });

  it('returns nothing for anything but a warehouse character', () => {
    expect(parseAppspotCharacterForSystem({ foo: 'bar' }, 'dx3')).toBeNull();
  });
});
