import { buildTurnIndicator } from '@axe/ui/turn/turn-indicator';
import { describe, expect, it } from 'vitest';

describe('buildTurnIndicator', () => {
  it('shows nothing before a fight has begun', () => {
    expect(buildTurnIndicator('idle', 0, '')).toBeNull();
  });

  it('names the state rather than a character at the start and end of a round', () => {
    expect(buildTurnIndicator('roundStart', 3, '')).toEqual({
      round: 3,
      statusKey: 'feature.turnOrder.beforeRound',
      name: '',
      sideName: '',
      bySide: false,
    });
    expect(buildTurnIndicator('roundEnd', 3, '')).toEqual({
      round: 3,
      statusKey: 'feature.turnOrder.afterRound',
      name: '',
      sideName: '',
      bySide: false,
    });
  });

  it('names the character whose turn it is', () => {
    expect(buildTurnIndicator('acting', 2, 'エクィテス')).toEqual({
      round: 2,
      statusKey: null,
      name: 'エクィテス',
      sideName: '',
      bySide: false,
    });
  });

  it('falls back to the state when the acting character cannot be found', () => {
    expect(buildTurnIndicator('acting', 2, '')).toEqual({
      round: 2,
      statusKey: 'feature.turnOrder.noTurn',
      name: '',
      sideName: '',
      bySide: false,
    });
  });

  it('names the side whose phase it is alongside the character', () => {
    expect(buildTurnIndicator('acting', 2, 'エクィテス', '味方')).toEqual({
      round: 2,
      statusKey: null,
      name: 'エクィテス',
      sideName: '味方',
      bySide: true,
    });
  });

  it("reads a side with nobody up yet as that side's turn rather than nobody's", () => {
    expect(buildTurnIndicator('acting', 2, '', '味方')).toEqual({
      round: 2,
      statusKey: null,
      name: '',
      sideName: '味方',
      bySide: true,
    });
  });

  it('carries the side through the start and end of a round', () => {
    expect(buildTurnIndicator('roundStart', 1, '', '味方')?.sideName).toBe('味方');
  });

  it('names nobody up whom this reader cannot see, showing the side where there is one', () => {
    expect(buildTurnIndicator('acting', 2, '闇の魔物', '', true)).toEqual({
      round: 2,
      statusKey: 'feature.turnOrder.unseenTurn',
      name: '',
      sideName: '',
      bySide: false,
    });
    expect(buildTurnIndicator('acting', 2, '闇の魔物', '敵', true)).toEqual({
      round: 2,
      statusKey: null,
      name: '',
      sideName: '敵',
      bySide: true,
    });
  });

  it('says the round is taken side by side through the phases that name no side, where it is told so', () => {
    expect(buildTurnIndicator('roundStart', 1, '', '', false, true)?.bySide).toBe(true);
    expect(buildTurnIndicator('roundEnd', 1, '', '', false, true)?.bySide).toBe(true);
    expect(buildTurnIndicator('acting', 1, 'エクィテス', '', false, false)?.bySide).toBe(false);
  });
});
