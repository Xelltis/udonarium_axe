import {
  NO_PANEL_PLACES,
  readPanelPlaces,
  samePanelPlace,
  withPanelPlace,
  writePanelPlaces,
} from '@axe/domain/ui/panel-places';

describe('the places of the room’s panels kept in this browser', () => {
  const INVENTORY = { left: 120, top: 80, width: 640, height: 480 };

  it('reads back what was written', () => {
    const kept = withPanelPlace(NO_PANEL_PLACES, 'inventory', INVENTORY);

    expect(readPanelPlaces(writePanelPlaces(kept))).toEqual({ inventory: INVENTORY });
  });

  it('rounds a place to the whole px as it is put in, over the one kept before', () => {
    const once = withPanelPlace(NO_PANEL_PLACES, 'inventory', INVENTORY);

    expect(withPanelPlace(once, 'inventory', { left: 10.4, top: 20.6, width: 300.2, height: 200.5 })).toEqual({
      inventory: { left: 10, top: 21, width: 300, height: 201 },
    });
  });

  it('reads nothing, a broken value and a list as no place', () => {
    expect(readPanelPlaces(null)).toEqual({});
    expect(readPanelPlaces('{broken')).toEqual({});
    expect(readPanelPlaces('[1,2]')).toEqual({});
  });

  it('leaves out a place for a name no panel goes by, one not four numbers, and one too small to draw', () => {
    const raw = JSON.stringify({
      inventory: INVENTORY,
      nothing: INVENTORY,
      jukebox: { left: 1, top: 2, width: '300', height: 200 },
      roomSettings: { left: 1, top: 2, width: 10, height: 200 },
      chatWindow: { left: 1, top: 2, width: 300, height: null },
    });

    expect(readPanelPlaces(raw)).toEqual({ inventory: INVENTORY });
  });

  it('reads a place kept by the name a panel went by before another took it in as that one’s, unless it has one of its own', () => {
    const elsewhere = { ...INVENTORY, left: 300 };

    expect(readPanelPlaces(JSON.stringify({ chohan: INVENTORY }))).toEqual({ minigames: INVENTORY });
    expect(readPanelPlaces(JSON.stringify({ chohan: INVENTORY, minigames: elsewhere }))).toEqual({
      minigames: elsewhere,
    });
    expect(readPanelPlaces(JSON.stringify({ minigames: elsewhere, chohan: INVENTORY }))).toEqual({
      minigames: elsewhere,
    });
  });

  it('keeps the place of a panel no arrangement holds, as any other of the room', () => {
    const raw = JSON.stringify({ characterImport: INVENTORY, panelLayouts: INVENTORY });

    expect(readPanelPlaces(raw)).toEqual({ characterImport: INVENTORY, panelLayouts: INVENTORY });
  });

  it('tells a place from another by its whole px', () => {
    expect(samePanelPlace(INVENTORY, { ...INVENTORY, left: 120.3 })).toBe(true);
    expect(samePanelPlace(INVENTORY, { ...INVENTORY, height: 470 })).toBe(false);
  });
});
