import {
  emptyTriggerRules,
  encodeTriggerRules,
  MAX_TRIGGER_RESULTS,
  newTriggerResult,
  parseTriggerRules,
  triggerReduceFormula,
  TriggerResult,
  triggerResultFor,
  TriggerResultWeighing,
} from '@axe/domain/tabletop/trigger-rules';

describe('trigger rules', () => {
  const result = (change: Partial<TriggerResult>): TriggerResult => ({ ...newTriggerResult(), ...change });

  describe('as they are stored', () => {
    it('reads nothing stored, as ground painted before stored, as weighing nothing', () => {
      expect(parseTriggerRules('')).toEqual(emptyTriggerRules());
      expect(parseTriggerRules('   ')).toEqual(emptyTriggerRules());
    });

    it('reads what does not parse, or is not a record, as weighing nothing', () => {
      expect(parseTriggerRules('{results')).toEqual(emptyTriggerRules());
      expect(parseTriggerRules('[1, 2]')).toEqual(emptyTriggerRules());
    });

    it('writes ground that weighs nothing as nothing at all', () => {
      expect(encodeTriggerRules(emptyTriggerRules())).toBe('');
    });

    it('reads back what it wrote', () => {
      const rules = {
        conditions: [],
        unmetSay: '',
        reduce: '',
        results: [
          result({
            subject: 'percent',
            compare: 'lt',
            value: 25,
            say: '{コマ}は息が荒い',
            cutIn: '瀕死',
            sound: '鼓動',
          }),
          result({ subject: 'sheet', name: 'MP', compare: 'ge', value: 10 }),
        ],
        extra: {},
      };

      expect(parseTriggerRules(encodeTriggerRules(rules))).toEqual(rules);
    });

    it('reads back the conditions and the line said where one keeps the ground from going off', () => {
      const rules = {
        ...emptyTriggerRules(),
        conditions: [
          { kind: 'moveMode', name: '', compare: 'ge' as const, value: 0, mode: 'fly', not: true, extra: {} },
        ],
        unmetSay: '{コマ}は罠を越えた',
      };

      expect(parseTriggerRules(encodeTriggerRules(rules))).toEqual(rules);
    });

    it('reads back what is taken off damage', () => {
      const rules = { ...emptyTriggerRules(), reduce: '防護点' };

      expect(parseTriggerRules(encodeTriggerRules(rules))).toEqual(rules);
    });

    it('hands on what a newer version wrote, on the rules and on each result', () => {
      const written = JSON.stringify({
        results: [{ subject: 'left', compare: 'le', value: 0, glow: 'red' }],
        conditionsOfTomorrow: [1],
      });

      const read = parseTriggerRules(written);

      expect(read.extra).toEqual({ conditionsOfTomorrow: [1] });
      expect(read.results[0].extra).toEqual({ glow: 'red' });
      expect(JSON.parse(encodeTriggerRules(read))).toMatchObject({
        conditionsOfTomorrow: [1],
        results: [{ glow: 'red' }],
      });
    });

    it('reads no more results than the most, and a result with no subject as weighing what is left', () => {
      const many = JSON.stringify({ results: [{}, {}, {}, {}, {}] });

      const read = parseTriggerRules(many);

      expect(read.results).toHaveLength(MAX_TRIGGER_RESULTS);
      expect(read.results[0].subject).toBe('left');
    });
  });

  describe('triggerResultFor', () => {
    const weighing = (change: Partial<TriggerResultWeighing> = {}): TriggerResultWeighing => ({
      left: 5,
      most: 20,
      sheet: () => null,
      ...change,
    });

    it('answers the first result from the top that passes', () => {
      const fallen = result({ compare: 'le', value: 0, say: 'fallen' });
      const hurt = result({ compare: 'le', value: 10, say: 'hurt' });

      expect(triggerResultFor([fallen, hurt], weighing({ left: -1 }))).toBe(fallen);
      expect(triggerResultFor([fallen, hurt], weighing({ left: 5 }))).toBe(hurt);
      expect(triggerResultFor([fallen, hurt], weighing({ left: 15 }))).toBeNull();
    });

    it('weighs what is left as a percentage of its full', () => {
      const low = result({ subject: 'percent', compare: 'le', value: 25 });

      expect(triggerResultFor([low], weighing({ left: 5, most: 20 }))).toBe(low);
      expect(triggerResultFor([low], weighing({ left: 6, most: 20 }))).toBeNull();
    });

    it('passes nothing that weighs what is left where nothing was changed, or a percentage of no full', () => {
      const left = result({ compare: 'le', value: 0 });
      const percent = result({ subject: 'percent', compare: 'le', value: 100 });

      expect(triggerResultFor([left], weighing({ left: null }))).toBeNull();
      expect(triggerResultFor([percent], weighing({ most: null }))).toBeNull();
      expect(triggerResultFor([percent], weighing({ most: 0 }))).toBeNull();
    });

    it('weighs a value on the sheet by its name, and passes nothing the sheet does not hold', () => {
      const rich = result({ subject: 'sheet', name: 'MP', compare: 'ge', value: 10 });
      const sheet = (name: string) => (name === 'MP' ? 12 : null);

      expect(triggerResultFor([rich], weighing({ sheet }))).toBe(rich);
      expect(triggerResultFor([{ ...rich, name: '気力' }], weighing({ sheet }))).toBeNull();
      expect(triggerResultFor([{ ...rich, name: '' }], weighing({ sheet }))).toBeNull();
    });

    it('passes nothing that weighs what this version cannot read', () => {
      expect(triggerResultFor([result({ subject: 'luck', compare: 'ge', value: 0 })], weighing())).toBeNull();
    });
  });

  describe('triggerReduceFormula', () => {
    it('reads a number as it is, and a bare name as the value on the sheet under it', () => {
      expect(triggerReduceFormula(' 4 ')).toBe('4');
      expect(triggerReduceFormula('防護点')).toBe('{防護点}');
    });

    it('leaves a formula that names its values in braces as it is, and nothing as nothing', () => {
      expect(triggerReduceFormula('{防護点}+1')).toBe('{防護点}+1');
      expect(triggerReduceFormula('  ')).toBe('');
    });
  });
});
