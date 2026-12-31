import { shortcutProbesOf } from '@axe/domain/ui/keyboard-shortcuts';
import {
  type MapEditorKeyContext,
  mapEditorKeyDown,
  mapEditorKeyUp,
} from '@axe/features/map-editor/editor/map-editor-shortcut';

const TOOL_KEYS = new Set(['V', 'B', 'E']);

function context(overrides: Partial<MapEditorKeyContext> = {}): MapEditorKeyContext {
  return {
    typing: false,
    chord: false,
    shift: false,
    alt: false,
    hasSelection: false,
    toolKeys: TOOL_KEYS,
    ...overrides,
  };
}

describe('mapEditorKeyDown()', () => {
  it('drags the view while the space bar is held', () => {
    expect(mapEditorKeyDown(' ', 'Space', context())).toEqual({ command: 'panStart', preventDefault: true });
  });

  it('does nothing while something is being typed', () => {
    expect(mapEditorKeyDown(' ', 'Space', context({ typing: true }))).toBeNull();
    expect(mapEditorKeyDown('b', 'KeyB', context({ typing: true }))).toBeNull();
  });

  it('takes a step back', () => {
    expect(mapEditorKeyDown('z', 'KeyZ', context({ chord: true }))).toEqual({
      command: 'undo',
      preventDefault: true,
    });
  });

  it('takes it forward again from either shortcut', () => {
    const redo = { command: 'redo', preventDefault: true };

    expect(mapEditorKeyDown('y', 'KeyY', context({ chord: true }))).toEqual(redo);
    expect(mapEditorKeyDown('z', 'KeyZ', context({ chord: true, shift: true }))).toEqual(redo);
  });

  it('reads an upper-case letter the same way', () => {
    expect(mapEditorKeyDown('Z', 'KeyZ', context({ chord: true }))).toEqual({
      command: 'undo',
      preventDefault: true,
    });
  });

  it('deletes what is selected', () => {
    const remove = { command: 'deleteSelection', preventDefault: true };

    expect(mapEditorKeyDown('Delete', 'Delete', context({ hasSelection: true }))).toEqual(remove);
    expect(mapEditorKeyDown('Backspace', 'Backspace', context({ hasSelection: true }))).toEqual(remove);
  });

  it('leaves the key to the browser with nothing selected', () => {
    // Taking it anyway would swallow the key that walks back through the history.
    expect(mapEditorKeyDown('Backspace', 'Backspace', context())).toBeNull();
  });

  it('throws the draft away', () => {
    expect(mapEditorKeyDown('Escape', 'Escape', context())).toEqual({
      command: 'cancelDraft',
      preventDefault: false,
    });
  });

  it('finishes it', () => {
    expect(mapEditorKeyDown('Enter', 'Enter', context())).toEqual({
      command: 'commitDraft',
      preventDefault: false,
    });
  });

  it('picks a tool by its letter', () => {
    expect(mapEditorKeyDown('b', 'KeyB', context())).toEqual({
      command: 'pickTool',
      shortcut: 'B',
      preventDefault: true,
    });
  });

  it('picks none for a letter no tool has', () => {
    expect(mapEditorKeyDown('x', 'KeyX', context())).toBeNull();
  });

  it('changes how the map is seen with Q, unless something is being typed', () => {
    expect(mapEditorKeyDown('q', 'KeyQ', context())?.command).toBe('changeView');
    expect(mapEditorKeyDown('q', 'KeyQ', context({ typing: true }))).toBeNull();
    expect(mapEditorKeyDown('q', 'KeyQ', context({ chord: true }))).toBeNull();
  });

  it('turns, moves, copies and groups the things picked, and turns one held to be set down', () => {
    const picked = context({ hasThings: true, hasSelection: true });

    expect(mapEditorKeyDown(']', 'BracketRight', picked)).toMatchObject({ command: 'turnThings', by: 15 });
    expect(mapEditorKeyDown('[', 'BracketLeft', context({ holdsThing: true }))).toMatchObject({ by: -15 });
    expect(mapEditorKeyDown('ArrowLeft', 'ArrowLeft', picked)).toMatchObject({
      command: 'nudgeThings',
      x: -0.25,
      y: 0,
    });
    expect(mapEditorKeyDown('ArrowDown', 'ArrowDown', { ...picked, shift: true })).toMatchObject({ x: 0, y: 1 });
    expect(mapEditorKeyDown('d', 'KeyD', { ...picked, chord: true })?.command).toBe('copyThings');
    expect(mapEditorKeyDown('g', 'KeyG', { ...picked, chord: true })?.command).toBe('groupThings');
    expect(mapEditorKeyDown('a', 'KeyA', context({ chord: true }))?.command).toBe('pickAllThings');
  });

  it('moves a room picked by a whole cell at an arrow', () => {
    const picked = context({ hasRoom: true, hasSelection: true });
    expect(mapEditorKeyDown('ArrowLeft', 'ArrowLeft', picked)).toMatchObject({ command: 'nudgeRoom', x: -1, y: 0 });
    expect(mapEditorKeyDown('ArrowDown', 'ArrowDown', picked)).toMatchObject({ command: 'nudgeRoom', x: 0, y: 1 });
    expect(mapEditorKeyDown('Delete', 'Delete', picked)?.command).toBe('deleteSelection');
  });

  it('goes over the map with the arrows where nothing of it is picked for them to move', () => {
    expect(mapEditorKeyDown('ArrowLeft', 'ArrowLeft', context())).toMatchObject({ command: 'glide', x: -1, y: 0 });
    expect(mapEditorKeyDown('ArrowUp', 'ArrowUp', context({ shift: true }))).toMatchObject({ command: 'glide', y: -1 });
    expect(mapEditorKeyDown('ArrowUp', 'ArrowUp', context({ hasThings: true }))?.command).toBe('nudgeThings');
    expect(mapEditorKeyDown('ArrowUp', 'ArrowUp', context({ hasRoom: true }))?.command).toBe('nudgeRoom');
    expect(mapEditorKeyDown('ArrowUp', 'ArrowUp', context({ alt: true }))).toBeNull();
    expect(mapEditorKeyDown('ArrowUp', 'ArrowUp', context({ typing: true }))).toBeNull();
  });

  it('goes from storey to storey where there is more than one', () => {
    const storeys = context({ hasStoreys: true });
    expect(mapEditorKeyDown('PageUp', 'PageUp', storeys)).toMatchObject({ command: 'changeStorey', by: 1 });
    expect(mapEditorKeyDown('PageDown', 'PageDown', storeys)).toMatchObject({ command: 'changeStorey', by: -1 });
    expect(mapEditorKeyDown('PageUp', 'PageUp', context())).toBeNull();
  });

  it('leaves the brackets to the page where there is nothing of the map for them', () => {
    expect(mapEditorKeyDown(']', 'BracketRight', context())).toBeNull();
  });

  it('picks none while a modifier is held', () => {
    expect(mapEditorKeyDown('b', 'KeyB', context({ chord: true }))).toBeNull();
    expect(mapEditorKeyDown('b', 'KeyB', context({ alt: true }))).toBeNull();
  });
});

describe('mapEditorKeyUp()', () => {
  it('lets the view go on the space bar', () => {
    expect(mapEditorKeyUp('Space')).toEqual({ command: 'panEnd', preventDefault: false });
  });

  it('stops going over the map as an arrow is let go of', () => {
    expect(mapEditorKeyUp('ArrowUp')?.command).toBe('glideEnd');
  });

  it('returns nothing for any other key', () => {
    expect(mapEditorKeyUp('KeyB')).toBeNull();
  });
});

describe('the map editor’s lines on the list of keys', () => {
  for (const { id, probe } of shortcutProbesOf('mapEditor')) {
    it(`answers ${id} as listed`, () => {
      const pressed = context({ chord: !!probe.ctrl, shift: !!probe.shift, alt: !!probe.alt, ...probe.when });
      expect(mapEditorKeyDown(probe.key ?? '', probe.code ?? '', pressed)?.command).toBe(probe.command);
    });
  }
});
