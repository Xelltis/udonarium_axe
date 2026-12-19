import {
  MAX_TRIGGER_CONDITIONS,
  newTriggerCondition,
  readTriggerConditions,
  TriggerCondition,
  triggerConditionsMet,
  TriggerConditionWeighing,
  writeTriggerConditions,
} from '@axe/domain/tabletop/trigger-conditions';

describe('trigger conditions', () => {
  const condition = (change: Partial<TriggerCondition>): TriggerCondition => ({
    ...newTriggerCondition(),
    ...change,
  });
  const weighing = (change: Partial<TriggerConditionWeighing> = {}): TriggerConditionWeighing => ({
    sheet: (name) => (name === 'MP' ? 12 : null),
    carries: (name) => name === '飛行',
    moveMode: 'walk',
    flag: (name) => (name === '鍵' ? 2 : 0),
    ...change,
  });

  it('starts a new condition as the piece not flying', () => {
    expect(newTriggerCondition()).toMatchObject({ kind: 'moveMode', mode: 'fly', not: true });
  });

  it('goes off where there are no conditions', () => {
    expect(triggerConditionsMet([], weighing())).toBe(true);
  });

  it('keeps a piece that is flying out of ground that asks it not to be', () => {
    const notFlying = condition({ kind: 'moveMode', mode: 'fly', not: true });

    expect(triggerConditionsMet([notFlying], weighing({ moveMode: 'fly' }))).toBe(false);
    expect(triggerConditionsMet([notFlying], weighing({ moveMode: 'walk' }))).toBe(true);
  });

  it('weighs a value on the sheet, a value the sheet does not hold not holding', () => {
    const plentyOfMp = condition({ kind: 'sheet', name: 'MP', compare: 'ge', value: 10, not: true });

    expect(triggerConditionsMet([plentyOfMp], weighing())).toBe(false);
    expect(triggerConditionsMet([plentyOfMp], weighing({ sheet: () => 3 }))).toBe(true);
    expect(triggerConditionsMet([plentyOfMp], weighing({ sheet: () => null }))).toBe(true);
    expect(triggerConditionsMet([{ ...plentyOfMp, not: false }], weighing({ sheet: () => null }))).toBe(false);
  });

  it('weighs whether the piece carries a state or a buff of a name', () => {
    const carriesFlight = condition({ kind: 'buff', name: '飛行', not: false });

    expect(triggerConditionsMet([carriesFlight], weighing())).toBe(true);
    expect(triggerConditionsMet([{ ...carriesFlight, name: '毒' }], weighing())).toBe(false);
  });

  it('weighs a flag of the room', () => {
    const keyed = condition({ kind: 'flag', name: '鍵', compare: 'ge', value: 1, not: false });

    expect(triggerConditionsMet([keyed], weighing())).toBe(true);
    expect(triggerConditionsMet([{ ...keyed, value: 3 }], weighing())).toBe(false);
  });

  it('asks every condition to hold', () => {
    const walking = condition({ kind: 'moveMode', mode: 'walk', not: false });
    const keyed = condition({ kind: 'flag', name: '鍵', compare: 'ge', value: 5, not: false });

    expect(triggerConditionsMet([walking], weighing())).toBe(true);
    expect(triggerConditionsMet([walking, keyed], weighing())).toBe(false);
  });

  it('passes over a condition naming nothing, as one asking nothing', () => {
    const unnamed = condition({ kind: 'sheet', name: '  ', compare: 'ge', value: 99, not: false });

    expect(triggerConditionsMet([unnamed], weighing())).toBe(true);
  });

  it('keeps the ground from going off where a condition weighs what this version cannot read, turned round or not', () => {
    expect(triggerConditionsMet([condition({ kind: 'luck', not: false })], weighing())).toBe(false);
    expect(triggerConditionsMet([condition({ kind: 'luck', name: 'x', not: true })], weighing())).toBe(false);
  });

  it('reads back what it wrote, and hands on what a newer version wrote', () => {
    const written = [
      condition({ kind: 'sheet', name: 'MP', compare: 'lt', value: 5, not: true }),
      { ...condition({ kind: 'buff', name: '飛行', not: false }), extra: { glow: 'red' } },
    ];

    expect(readTriggerConditions(writeTriggerConditions(written))).toEqual(written);
  });

  it('reads no more conditions than the most, nothing that is not a list, and the written forms of no as no', () => {
    expect(readTriggerConditions([{}, {}, {}, {}, {}, {}])).toHaveLength(MAX_TRIGGER_CONDITIONS);
    expect(readTriggerConditions('sheet')).toEqual([]);
    expect(readTriggerConditions([{ kind: 'sheet', not: 'false' }])[0].not).toBe(false);
    expect(readTriggerConditions([{ kind: 'sheet', not: true }])[0].not).toBe(true);
  });
});
