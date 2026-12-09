import { type PanelCopyStand, panelPress } from '@axe/domain/ui/panel-press';

const floating = (order: number, more: Partial<PanelCopyStand> = {}): PanelCopyStand => ({
  away: false,
  frontTab: true,
  folded: false,
  docked: false,
  stowed: false,
  order,
  ...more,
});

const docked = (more: Partial<PanelCopyStand> = {}): PanelCopyStand => floating(0, { docked: true, ...more });

describe('panelPress', () => {
  it('opens one where none stands', () => {
    expect(panelPress([], 0)).toEqual({ kind: 'open' });
  });

  it('closes the one floating in front of every other panel', () => {
    expect(panelPress([floating(7)], 7)).toEqual({ kind: 'close', copy: 0 });
  });

  it('brings forward one standing behind another panel', () => {
    expect(panelPress([floating(5)], 7)).toEqual({ kind: 'forward', copy: 0 });
  });

  it('brings forward one folded to its bar, or behind another tab of its frame, though it stands in front', () => {
    expect(panelPress([floating(7, { folded: true })], 7)).toEqual({ kind: 'forward', copy: 0 });
    expect(panelPress([floating(7, { frontTab: false })], 7)).toEqual({ kind: 'forward', copy: 0 });
  });

  it('closes one docked in a column that is out, and brings forward one docked in a column put away', () => {
    expect(panelPress([docked()], 9)).toEqual({ kind: 'close', copy: 0 });
    expect(panelPress([docked({ stowed: true })], 9)).toEqual({ kind: 'forward', copy: 0 });
  });

  describe('with several copies standing', () => {
    it('closes the copy in front, the one floating before one docked', () => {
      expect(panelPress([docked(), floating(3), floating(8)], 8)).toEqual({ kind: 'close', copy: 2 });
    });

    it('brings forward the copy nearest the front where none is in front, a floating one before one docked', () => {
      expect(panelPress([floating(2), docked({ stowed: true }), floating(4)], 9)).toEqual({
        kind: 'forward',
        copy: 2,
      });
      expect(panelPress([docked({ stowed: true }), docked({ folded: true })], 9)).toEqual({
        kind: 'forward',
        copy: 0,
      });
    });

    it('leaves a copy in a window of its own to the copies on the table', () => {
      expect(panelPress([floating(1, { away: true }), floating(4)], 9)).toEqual({ kind: 'forward', copy: 1 });
    });
  });

  it('brings forward the window of its own a copy stands in, rather than opening another on the table', () => {
    expect(panelPress([floating(0, { away: true })], 9)).toEqual({ kind: 'focusAway', copy: 0 });
  });
});
