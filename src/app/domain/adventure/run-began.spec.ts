import { LAST_FLOOR } from '@axe/domain/adventure/adventure-zone';
import { readRunBegan, type RunBegan } from '@axe/domain/adventure/run-began';
import { MOST_LEVEL } from '@axe/domain/rules5e/adventurers';

describe('run-began', () => {
  it('reads where an adventure was begun and with whom', () => {
    const began: RunBegan = {
      zone: 'cathedral',
      floor: 2,
      heroes: [
        { role: 'fighter', level: 3, name: 'ガルド' },
        { role: 'wizard', level: 2 },
        { role: 'cleric', level: 2, seed: 'k2x9', picks: { order: 'thaumaturge' } },
      ],
      own: ['a', 'b'],
    };
    expect(readRunBegan(JSON.stringify(began))).toEqual(began);
  });

  it('begins at the top with nobody for an adventure that has nothing written of it', () => {
    const nothing = { zone: 'cathedral', floor: 1, heroes: [], own: [] };
    expect(['', undefined, '[]', '{"own":"a"}'].map(readRunBegan)).toEqual([nothing, nothing, nothing, nothing]);
  });

  it('leaves out those of no known role, and keeps what it reads within what there is', () => {
    const raw = {
      zone: 'moon',
      floor: 99,
      heroes: [
        { role: 'jester', level: 1 },
        { role: 'rogue', level: 70, name: '', seed: 'K/2', picks: { order: '1/2' } },
      ],
    };
    const { zone, floor, heroes } = readRunBegan(JSON.stringify(raw));
    expect([zone, floor]).toEqual(['cathedral', LAST_FLOOR]);
    expect(heroes).toEqual([{ role: 'rogue', level: MOST_LEVEL }]);
  });
});
