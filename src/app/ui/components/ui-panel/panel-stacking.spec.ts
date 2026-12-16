import { panelStandOf, samePanelStand } from '@axe/ui/components/ui-panel/panel-stacking';
import { Z_DOCKED_PANEL, Z_FILLED_PANEL } from '@axe/ui/z-layers';

describe('panelStandOf', () => {
  const docked = () => true;
  const floating = () => false;

  it('stands a floating frame among the panels that float', () => {
    expect(panelStandOf(false, 0, floating)).toEqual({ shelf: 'stacked' });
  });

  it('lifts a frame filling the screen, docked or not, over the toolbars without asking whether it is docked', () => {
    const asked = vi.fn(() => true);
    expect(panelStandOf(true, 0, asked)).toEqual({ shelf: 'filled' });
    expect(asked).not.toHaveBeenCalled();
  });

  it('keeps a docked frame on the layer of docked panels', () => {
    expect(panelStandOf(false, 0, docked)).toEqual({ shelf: 'kept', layer: Z_DOCKED_PANEL, at: Z_DOCKED_PANEL });
  });

  it('keeps a frame opened on a layer of its own there, and never under it while it fills the screen', () => {
    expect(panelStandOf(false, 3, docked)).toEqual({ shelf: 'kept', layer: 3, at: 3 });
    expect(panelStandOf(true, 3, floating)).toEqual({ shelf: 'kept', layer: 3, at: Z_FILLED_PANEL });
    const over = Z_FILLED_PANEL + 10;
    expect(panelStandOf(true, over, floating)).toEqual({ shelf: 'kept', layer: over, at: over });
  });
});

describe('samePanelStand', () => {
  it('tells stands apart by their shelf, and kept ones by their layer and their place on it', () => {
    expect(samePanelStand({ shelf: 'stacked' }, { shelf: 'stacked' })).toBe(true);
    expect(samePanelStand({ shelf: 'stacked' }, { shelf: 'filled' })).toBe(false);
    expect(samePanelStand({ shelf: 'kept', layer: 2, at: 2 }, { shelf: 'kept', layer: 2, at: 2 })).toBe(true);
    expect(samePanelStand({ shelf: 'kept', layer: 2, at: 2 }, { shelf: 'kept', layer: 2, at: 5 })).toBe(false);
    expect(samePanelStand({ shelf: 'kept', layer: 2, at: 2 }, { shelf: 'filled' })).toBe(false);
  });
});
