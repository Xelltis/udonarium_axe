import { inNpcBarScope, readNpcBarScope } from '@axe/domain/character/npc-bar-scope';

describe('npc bar scope', () => {
  it('reads a kept scope, and anything else as all', () => {
    expect(readNpcBarScope('table')).toBe('table');
    expect(readNpcBarScope('away')).toBe('away');
    expect(readNpcBarScope('all')).toBe('all');
    expect(readNpcBarScope(null)).toBe('all');
    expect(readNpcBarScope('')).toBe('all');
    expect(readNpcBarScope('graveyard')).toBe('all');
  });

  it('lists a piece on the table under the table alone, and one kept elsewhere under away alone', () => {
    expect(inNpcBarScope('table', 'table')).toBe(true);
    expect(inNpcBarScope('away', 'table')).toBe(false);
    expect(inNpcBarScope('table', 'common')).toBe(false);
    expect(inNpcBarScope('away', 'common')).toBe(true);
    expect(inNpcBarScope('away', 'peer-1')).toBe(true);
  });

  it('lists a piece in the graveyard under no scope, all of them included', () => {
    expect(inNpcBarScope('all', 'graveyard')).toBe(false);
    expect(inNpcBarScope('away', 'graveyard')).toBe(false);
    expect(inNpcBarScope('table', 'graveyard')).toBe(false);
  });

  it('lists every piece under all', () => {
    expect(inNpcBarScope('all', 'table')).toBe(true);
    expect(inNpcBarScope('all', 'common')).toBe(true);
  });
});
