import { readRulesKey, type RulesKey, writeRulesKey } from '@axe/domain/adventure/rules-key';
import { describe, expect, it } from 'vitest';

describe('what a piece is by the rules', () => {
  it('reads back what it wrote, a monster, an adventurer and a character of somebody’s own alike', () => {
    const keys: RulesKey[] = [
      { edition: '5.2.1', monster: 'goblin-warrior' },
      { edition: '5.1', role: 'fighter', level: 5 },
      { edition: '5.2.1', role: 'wizard', level: 20, seed: 'k2x9' },
      { edition: '5.1', own: true },
    ];
    for (const key of keys) expect(readRulesKey(writeRulesKey(key))).toEqual(key);
    expect(keys.map(writeRulesKey)).toEqual([
      '5.2.1/goblin-warrior',
      '5.1/@fighter/5',
      '5.2.1/@wizard/20/k2x9',
      '5.1/@own',
    ]);
  });

  it('takes a piece with nothing written on it, or with something it does not know, for one of none', () => {
    const strange = ['', undefined, null, 0, 'goblin', '4/goblin', '5.1/', '5.1/a/b', '5.1/@knight/1', '5.1/@fighter'];
    for (const raw of [
      ...strange,
      '5.1/@own/3',
      '4/@own',
      '5.1/@fighter/',
      '5.1/@fighter/0',
      '5.1/@fighter/21',
      '5.1/@fighter/1.5',
      '5.1/@fighter/3/',
      '5.1/@fighter/3/K2',
      '5.1/@fighter/3/a-b',
      '5.1/@fighter/3/k2/more',
    ]) {
      expect(readRulesKey(raw), `${raw}`).toBeNull();
    }
  });
});
