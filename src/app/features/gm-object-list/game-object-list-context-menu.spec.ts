import type { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import {
  buildFloorPictureRowMenu,
  buildObjectRowMenu,
  type FloorPictureRowHands,
  type ObjectRowHands,
} from '@axe/features/gm-object-list/game-object-list-context-menu';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const t = (key: string) => key;

beforeEach(() => {
  vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

/** The menu as the reader reads it: each entry by its name, a separator as `---`. */
function namesOf(actions: readonly ContextMenuAction[]): string[] {
  return actions.map((action) => (action === ContextMenuSeparator ? '---' : action.name));
}

function entry(actions: readonly ContextMenuAction[], name: string): ContextMenuAction {
  const found = actions.find((action) => action.name === name);
  if (!found) throw new Error(`no entry ${name}`);
  return found;
}

describe('the menu of an object’s row in the game master’s list', () => {
  function hands(focus: (() => void) | null = vi.fn()): ObjectRowHands {
    return { focus, openDetail: vi.fn(), moveTo: vi.fn(), setLocked: vi.fn(), remove: vi.fn() };
  }

  const around = {
    surfaces: [{ name: 'surface', action: () => undefined }],
    copy: { name: 'copy', action: () => undefined },
    disclosure: [ContextMenuSeparator, { name: 'disclose', action: () => undefined }],
  };

  it('finds it, opens its sheet, sends it, stands it, locks, copies, discloses and deletes it, in that order', () => {
    expect(namesOf(buildObjectRowMenu(false, hands(), around, t))).toEqual([
      'feature.gmObjectList.menu.focus',
      'feature.gmObjectList.menu.detail',
      '---',
      'feature.gmObjectList.menu.move',
      'surface',
      '---',
      'feature.tabletop.contextMenu.lock',
      'copy',
      '---',
      'disclose',
      '---',
      'feature.gmObjectList.menu.delete',
    ]);
  });

  it('offers no finding for an object off the table', () => {
    expect(namesOf(buildObjectRowMenu(false, hands(null), around, t))).not.toContain('feature.gmObjectList.menu.focus');
  });

  it('does each entry to the object it was built for', () => {
    const done = hands();
    const menu = buildObjectRowMenu(true, done, around, t);

    entry(menu, 'feature.gmObjectList.menu.focus').action?.();
    entry(menu, 'feature.gmObjectList.menu.detail').action?.();
    for (const destination of entry(menu, 'feature.gmObjectList.menu.move').subActions ?? []) destination.action?.();
    entry(menu, 'feature.tabletop.contextMenu.unlock').action?.();
    entry(menu, 'feature.gmObjectList.menu.delete').action?.();

    expect(done.focus).toHaveBeenCalledOnce();
    expect(done.openDetail).toHaveBeenCalledOnce();
    expect(vi.mocked(done.moveTo).mock.calls).toEqual([['table'], ['common'], ['graveyard']]);
    expect(done.setLocked).toHaveBeenCalledWith(false);
    expect(done.remove).toHaveBeenCalledOnce();
  });
});

describe('the menu of a floor picture’s row in the game master’s list', () => {
  function hands(focus: (() => void) | null = vi.fn()): FloorPictureRowHands {
    return { focus, edit: vi.fn(), setLocked: vi.fn(), copy: vi.fn(), remove: vi.fn() };
  }

  it('finds it, opens its sheet, locks, copies and deletes it, and sends it nowhere', () => {
    expect(namesOf(buildFloorPictureRowMenu(false, hands(), t))).toEqual([
      'feature.gmObjectList.menu.focus',
      'feature.floorPicture.menu.edit',
      '---',
      'feature.tabletop.contextMenu.lock',
      'feature.tabletop.contextMenu.copy',
      '---',
      'feature.gmObjectList.menu.delete',
    ]);
    expect(namesOf(buildFloorPictureRowMenu(false, hands(null), t))).not.toContain('feature.gmObjectList.menu.focus');
  });

  it('does each entry to the picture it was built for', () => {
    const done = hands();
    const menu = buildFloorPictureRowMenu(false, done, t);

    for (const action of menu) action.action?.();

    expect(done.focus).toHaveBeenCalledOnce();
    expect(done.edit).toHaveBeenCalledOnce();
    expect(done.setLocked).toHaveBeenCalledWith(true);
    expect(SoundEffect.play).toHaveBeenCalledWith(PresetSound.lock);
    expect(done.copy).toHaveBeenCalledOnce();
    expect(done.remove).toHaveBeenCalledOnce();
  });
});
