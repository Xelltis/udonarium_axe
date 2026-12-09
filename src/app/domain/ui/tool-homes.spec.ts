import { dockPlaceAmong, panelDockKey, toolDockKey } from '@axe/domain/ui/dock-memory';
import { DOCK_SIDES } from '@axe/domain/ui/panel-dock';
import { MAX_LAYOUT_TOOL_NAME } from '@axe/domain/ui/panel-layout';
import {
  readToolsSettled,
  TOOL_HOME_DOCKS,
  TOOL_HOME_MEMORY,
  toolHomeOf,
  writeToolsSettled,
} from '@axe/domain/ui/tool-homes';

describe('the edges the tools are docked at as they first come', () => {
  it('stand the toolbars across the top, the time and the room down the right, the shortcuts and the hand across the bottom, and the menu down the left', () => {
    const at = (side: string) =>
      Object.entries(TOOL_HOME_DOCKS)
        .filter(([, home]) => home.side === side)
        .sort(([, a], [, b]) => a.slot - b.slot)
        .map(([name]) => name);

    expect(at('top')).toEqual(['plToolbar', 'gmToolbar']);
    expect(at('right')).toEqual([
      'gameClock',
      'miniPlayer',
      'placeDock',
      'clock',
      'compass',
      'connectionQuality',
      'vote',
    ]);
    expect(at('bottom')).toEqual(['hotbar', 'handRail']);
    expect(at('left')).toEqual(['fab']);
  });

  it('give each tool at an edge a place of its own there, counted from the first', () => {
    for (const side of DOCK_SIDES) {
      const slots = Object.values(TOOL_HOME_DOCKS)
        .filter((home) => home.side === side)
        .map((home) => home.slot)
        .sort((a, b) => a - b);
      expect(slots).toEqual(slots.map((_, place) => place));
    }
  });

  it('answer none for a tool with no home edge, nor for a name an object holds of itself', () => {
    expect(toolHomeOf('compass')).toEqual({ side: 'right', slot: 4 });
    expect(toolHomeOf('renderStats')).toBeNull();
    expect(toolHomeOf('toString')).toBeNull();
  });

  it('place a tool among those docked at its edge by the order of their homes, after any with no home there', () => {
    const docked = [panelDockKey('chatWindow'), toolDockKey('clock')];

    expect(dockPlaceAmong(TOOL_HOME_MEMORY, 'right', 0, docked)).toBe(1);
    expect(dockPlaceAmong(TOOL_HOME_MEMORY, 'right', 4, docked)).toBe(2);
  });
});

describe('the tools a browser has given a first place', () => {
  it('are read as none where nothing is written, or what is written cannot be read as a list', () => {
    expect(readToolsSettled(null)).toEqual(new Set());
    expect(readToolsSettled('')).toEqual(new Set());
    expect(readToolsSettled('{')).toEqual(new Set());
    expect(readToolsSettled('{"compass":true}')).toEqual(new Set());
  });

  it('are read by the names written, leaving out what is not a tool’s name', () => {
    const tooLong = 'x'.repeat(MAX_LAYOUT_TOOL_NAME + 1);

    expect(readToolsSettled(JSON.stringify(['compass', '', 3, null, tooLong, 'clock']))).toEqual(
      new Set(['compass', 'clock'])
    );
  });

  it('are written in the order of their names, and read back as written', () => {
    const written = writeToolsSettled(new Set(['compass', 'clock', 'fab']));

    expect(written).toBe('["clock","compass","fab"]');
    expect(readToolsSettled(written)).toEqual(new Set(['clock', 'compass', 'fab']));
  });
});
