import {
  clampSwitchConsume,
  clampSwitchNumber,
  MAX_SWITCH_CONSUME,
  MAX_SWITCH_REQUIREMENTS,
  passesSwitchCompare,
  readSwitchCompare,
  readSwitchRequirements,
  readSwitchTest,
  requirementAsksSomething,
  SWITCH_NUMBER_LIMIT,
  writeSwitchRequirements,
  writeSwitchTest,
} from '@axe/domain/tabletop/board-switch/switch-requirement';

describe('what a switch asks for', () => {
  it('weighs a number held against the number set, each way', () => {
    const cases: [Parameters<typeof passesSwitchCompare>[1], boolean, boolean, boolean][] = [
      ['eq', false, true, false],
      ['ne', true, false, true],
      ['ge', false, true, true],
      ['le', true, true, false],
      ['gt', false, false, true],
      ['lt', true, false, false],
    ];

    for (const [compare, below, equal, above] of cases) {
      expect(
        [passesSwitchCompare(2, compare, 3), passesSwitchCompare(3, compare, 3), passesSwitchCompare(4, compare, 3)],
        compare
      ).toEqual([below, equal, above]);
    }
  });

  it('reads a way of weighing it does not know as at least', () => {
    expect(readSwitchCompare('approximately')).toBe('ge');
    expect(readSwitchCompare(undefined)).toBe('ge');
    expect(readSwitchCompare('lt')).toBe('lt');
  });

  it('reads numbers as whole numbers within the limit, and empty text or nonsense as nought', () => {
    expect(clampSwitchNumber('')).toBe(0);
    expect(clampSwitchNumber('  ')).toBe(0);
    expect(clampSwitchNumber('abc')).toBe(0);
    expect(clampSwitchNumber(' 12 ')).toBe(12);
    expect(clampSwitchNumber(-2.6)).toBe(-3);
    expect(clampSwitchNumber(10_000_000)).toBe(SWITCH_NUMBER_LIMIT);
    expect(clampSwitchNumber(-10_000_000)).toBe(-SWITCH_NUMBER_LIMIT);
  });

  it('uses up none to the most of a value with a press', () => {
    expect(clampSwitchConsume(-1)).toBe(0);
    expect(clampSwitchConsume('')).toBe(0);
    expect(clampSwitchConsume(2)).toBe(2);
    expect(clampSwitchConsume(5000)).toBe(MAX_SWITCH_CONSUME);
  });

  it('brings back the tests it wrote, and keeps one of a kind it does not know as it came', () => {
    const tests = [
      { kind: 'roll' as const, formula: 'CC<=50', secret: true, extra: {} },
      { kind: 'flag' as const, name: 'レバー', compare: 'ge' as const, value: 3, extra: {} },
      { kind: 'sheet' as const, name: 'HP', compare: 'lt' as const, value: 5, extra: { note: 'kept' } },
    ];
    for (const test of tests) expect(readSwitchTest(writeSwitchTest(test))).toEqual(test);

    const unknown = { kind: 'moon', phase: 'full' };
    expect(writeSwitchTest(readSwitchTest(unknown)!)).toEqual(unknown);
    expect(readSwitchTest(null)).toBeNull();
    expect(readSwitchTest({ phase: 'full' })).toBeNull();
  });

  it('brings back what it asks for, up to the most, keeping a requirement it does not know', () => {
    const written = [
      { kind: 'sheet' as const, name: '鍵', compare: 'ge' as const, value: 1, consume: 1, extra: {} },
      { kind: 'flag' as const, name: '門番', compare: 'eq' as const, value: 0, extra: {} },
    ];
    expect(readSwitchRequirements(writeSwitchRequirements(written))).toEqual(written);

    const stored = [{ kind: 'password', word: 'mellon' }, 'junk', null, ...written];
    const read = readSwitchRequirements(stored);
    expect(read[0]).toEqual({ kind: 'unknown', raw: { kind: 'password', word: 'mellon' } });
    expect(read).toHaveLength(3);

    const many = Array.from({ length: MAX_SWITCH_REQUIREMENTS + 3 }, () => written[1]);
    expect(readSwitchRequirements(many)).toHaveLength(MAX_SWITCH_REQUIREMENTS);
    expect(readSwitchRequirements('not a list')).toEqual([]);
  });

  it('counts a requirement that names nothing as asking nothing, and one it cannot read as asking something', () => {
    expect(requirementAsksSomething({ kind: 'flag', name: '  ', compare: 'ge', value: 1, extra: {} })).toBe(false);
    expect(requirementAsksSomething({ kind: 'flag', name: 'レバー', compare: 'ge', value: 1, extra: {} })).toBe(true);
    expect(requirementAsksSomething({ kind: 'unknown', raw: { kind: 'password' } })).toBe(true);
  });
});
