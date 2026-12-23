import { workOffered } from '@axe/application/adventure/camp-words';
import { RulesWords } from '@axe/application/adventure/rules-words';
import type { Work } from '@axe/domain/adventure/downtime';
import type { Making } from '@axe/domain/rules5e/crafting';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

describe('what somebody may give its days to, as it is offered', () => {
  const t = createSyncTranslate('ja');
  const words = new RulesWords(t, rulesNames(), rulesShelf('5.2.1').spellOf);
  const offered = (work: Partial<Work>): string =>
    workOffered(t, words, { kind: 'ask', what: '', days: 1, cost: 0, daily: 0, ...work });
  const made = (making: Making): string =>
    offered({ kind: 'make', what: making.id, days: making.days, cost: making.cost, making });

  it('is told with how many there are made at once, the days it takes and what it costs', () => {
    expect(made({ id: 'ammo/arrow', as: 'arms', count: 20, days: 1, cost: 50 })).toBe('矢×20（1日・0.5gp）');
    expect(made({ id: 'chain-mail', as: 'good', count: 1, days: 8, cost: 3750 })).toBe('鎖帷子（8日・37.5gp）');
  });

  it('is told of magic with how likely it is that there is what it is made of', () => {
    const wand: Making = { id: 'wand-of-web', as: 'item', count: 1, days: 10, cost: 20_000, chance: 25 };
    expect(made(wand)).toMatch(/^.+（10日・200gp・材料があるのは25%）$/);
    expect(made(wand)).not.toContain('wand');
  });

  it('is told by the day where it is paid for so, and by its name alone where it costs nothing', () => {
    expect(offered({ kind: 'learn', what: 'draconic', days: 250, daily: 100 })).toBe('竜語（250日・1日1gp）');
    expect(offered({ kind: 'trade' })).toBe('仕事をする');
  });
});
