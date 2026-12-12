import { formatChange, formatPoints } from '@axe/ui/minigame/minigame-points';

describe('minigame points', () => {
  it('writes points with their thousands marked, and a change with its sign', () => {
    expect(formatPoints(1200)).toBe('1,200');
    expect(formatPoints(-3.7)).toBe('-3');
    expect([formatChange(200), formatChange(-50), formatChange(0)]).toEqual(['+200', '−50', '0']);
  });
});
