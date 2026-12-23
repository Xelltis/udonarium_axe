import { readRulesKey, type RulesKey, writeRulesKey } from '@axe/domain/adventure/rules-key';
import { describe, expect, it } from 'vitest';

describe('what a piece is by the rules', () => {
  it('reads back what it wrote, a monster, an adventurer and a character of somebody’s own alike', () => {
    const keys: RulesKey[] = [
      { edition: '5.2.1', monster: 'goblin-warrior' },
      { edition: '5.1', role: 'fighter', level: 5 },
      { edition: '5.2.1', role: 'wizard', level: 20, seed: 'k2x9' },
      { edition: '5.1', own: true },
      { edition: '5.1', monster: 'half-red-dragon-veteran', variant: 'fire' },
      { edition: '5.2.1', role: 'fighter', level: 1, pack: { weapons: [{ of: 'dagger', count: 2 }] } },
      {
        edition: '5.1',
        role: 'rogue',
        level: 3,
        seed: 'k2x9',
        picks: { skills: 'stealth' },
        pack: {
          weapons: [
            { of: 'shortsword', count: 1, metal: 'silvered' },
            { of: 'dagger', count: 2 },
          ],
          ammo: { arrow: 20 },
          silvered: { arrow: 10 },
          shield: true,
        },
      },
      { edition: '5.1', role: 'monk', level: 3, seed: 'k2x9', pack: { weapons: [] } },
    ];
    for (const key of keys) expect(readRulesKey(writeRulesKey(key))).toEqual(key);
    expect(keys.map(writeRulesKey)).toEqual([
      '5.2.1/goblin-warrior',
      '5.1/@fighter/5',
      '5.2.1/@wizard/20/k2x9',
      '5.1/@own',
      '5.1/half-red-dragon-veteran/fire',
      '5.2.1/@fighter/1/+dagger*2',
      '5.1/@rogue/3/k2x9/skills=stealth/+shortsword~silvered,dagger*2,arrow*20,~arrow*10,shield',
      '5.1/@monk/3/k2x9/+',
    ]);
  });

  it('takes a piece with nothing written on it, or with something it does not know, for one of none', () => {
    const strange = [
      '',
      undefined,
      null,
      0,
      'goblin',
      '4/goblin',
      '5.1/',
      '5.1/a/',
      '5.1/a/b/c',
      '5.1/@knight/1',
      '5.1/@fighter',
    ];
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
      '5.1/@fighter/3/k2x9k2x9',
      '5.1/@fighter/3/k2/more',
      '5.1/@fighter/3/k2/a=b/more',
      '5.1/@own/+dagger',
      '5.1/goblin/+dagger',
      '5.1/@fighter/3/+spoon',
      '5.1/@fighter/3/+dagger*0',
      '5.1/@fighter/3/+dagger*1*2',
      '5.1/@fighter/3/+dagger~gold',
      '5.1/@fighter/3/+dagger~silvered~adamantine',
      '5.1/@fighter/3/+arrow~silvered',
      '5.1/@fighter/3/+~dagger',
      '5.1/@fighter/3/+dagger/k2',
    ]) {
      expect(readRulesKey(raw), `${raw}`).toBeNull();
    }
  });
});
