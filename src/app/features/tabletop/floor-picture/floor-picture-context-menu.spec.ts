import { ContextMenuAction, ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import {
  buildFloorPictureContextMenu,
  buildLockedFloorPictureMenu,
  FloorPictureMenuHands,
} from '@axe/features/tabletop/floor-picture/floor-picture-context-menu';

const t = (key: string) => key;

function names(actions: readonly ContextMenuAction[]): string[] {
  return actions.map((action) => (action === ContextMenuSeparator ? '---' : action.name));
}

function choose(actions: readonly ContextMenuAction[], name: string): void {
  const found = actions.find((action) => action !== ContextMenuSeparator && action.name === name);
  if (!found?.action) throw new Error(`no entry ${name}`);
  found.action();
}

describe('the menu of a picture laid on the floor', () => {
  let picture: FloorPicture;
  let hands: FloorPictureMenuHands & Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
    picture = FloorPicture.create('map', 'map', 4, 4);
    hands = {
      edit: vi.fn(),
      changePicture: vi.fn(),
      setLocked: vi.fn(),
      bringToFront: vi.fn(),
      sendToBack: vi.fn(),
      copy: vi.fn(),
      conceal: vi.fn(),
    };
  });

  afterEach(() => {
    picture.destroy();
    vi.restoreAllMocks();
  });

  it('offers editing, its picture, its lock, its order, copying, deleting, putting out of sight and making things', () => {
    const menu = buildFloorPictureContextMenu(picture, hands, { overlap: [], create: [] }, t);

    expect(names(menu.actions)).toEqual([
      'feature.floorPicture.menu.edit',
      'feature.floorPicture.menu.changePicture',
      'feature.tabletop.contextMenu.moveToTopmost',
      'feature.tabletop.contextMenu.moveToBottommost',
      '---',
      'feature.tabletop.contextMenu.lock',
      'feature.tabletop.contextMenu.copy',
      'feature.tabletop.contextMenu.delete',
      'feature.boardSwitch.menu.conceal',
      '---',
      'feature.tabletop.contextMenu.createObject',
    ]);
  });

  it('leaves putting it out of sight to the seat that may, and puts what lies over it first', () => {
    const overlap: ContextMenuAction = { name: 'overlap', action: () => undefined };

    const menu = buildFloorPictureContextMenu(
      picture,
      { ...hands, conceal: null },
      { overlap: [overlap], create: [] },
      t
    );

    expect(names(menu.actions)).not.toContain('feature.boardSwitch.menu.conceal');
    expect(names(menu.actions).slice(0, 2)).toEqual(['overlap', '---']);
  });

  it('does what each entry says through the hands given', () => {
    const menu = buildFloorPictureContextMenu(picture, hands, { overlap: [], create: [] }, t);

    choose(menu.actions, 'feature.floorPicture.menu.edit');
    choose(menu.actions, 'feature.floorPicture.menu.changePicture');
    choose(menu.actions, 'feature.tabletop.contextMenu.lock');
    choose(menu.actions, 'feature.tabletop.contextMenu.moveToTopmost');
    choose(menu.actions, 'feature.tabletop.contextMenu.moveToBottommost');
    choose(menu.actions, 'feature.tabletop.contextMenu.copy');
    choose(menu.actions, 'feature.boardSwitch.menu.conceal');

    for (const hand of ['edit', 'changePicture', 'bringToFront', 'sendToBack', 'copy', 'conceal']) {
      expect(hands[hand], hand).toHaveBeenCalledOnce();
    }
    expect(hands.setLocked).toHaveBeenCalledWith(true);
  });

  it('deletes it from the table', () => {
    const menu = buildFloorPictureContextMenu(picture, hands, { overlap: [], create: [] }, t);

    choose(menu.actions, 'feature.tabletop.contextMenu.delete');

    expect(ObjectStore.instance.get(picture.identifier)).toBeFalsy();
  });

  it('shows the same entries in the groups of the rotating menu', () => {
    const menu = buildFloorPictureContextMenu(picture, hands, { overlap: [], create: [] }, t);
    const listed = names(menu.actions).filter((name) => name !== '---');

    expect(menu.radialGroups.flatMap((group) => names(group.actions)).sort()).toEqual([...listed].sort());
  });

  it('offers the entries for its switches with its own, before locking it', () => {
    const press: ContextMenuAction = { name: 'press', action: () => undefined };
    const menu = buildFloorPictureContextMenu(picture, hands, { overlap: [], create: [], switches: [press] }, t);

    const offered = names(menu.actions);
    expect(offered.slice(offered.indexOf('press'), offered.indexOf('press') + 2)).toEqual([
      'press',
      'feature.tabletop.contextMenu.lock',
    ]);
  });
});

describe('the entries the table’s menu adds for the locked pictures at a point', () => {
  beforeEach(() => vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined));
  afterEach(() => vi.restoreAllMocks());

  it('names each as a picture laid on the floor, holding the ways to let it go and to open its sheet', () => {
    const unlock = vi.fn();
    const edit = vi.fn();

    const [entry] = buildLockedFloorPictureMenu([{ name: ' 地図 ', unlock, edit }], t);
    entry.subActions![0].action!();
    entry.subActions![1].action!();

    expect(entry.name).toBe('feature.tabletop.contextMenu.aliasFloorPicture: 地図');
    expect(names(entry.subActions!)).toEqual(['feature.tabletop.contextMenu.unlock', 'feature.floorPicture.menu.edit']);
    expect([unlock, edit].map((hand) => hand.mock.calls.length)).toEqual([1, 1]);
    expect(SoundEffect.play).toHaveBeenCalledWith(PresetSound.unlock);
  });

  it('names one with no name by its kind alone, and adds nothing where there is none', () => {
    expect(buildLockedFloorPictureMenu([{ name: '', unlock: () => undefined, edit: () => undefined }], t)[0].name).toBe(
      'feature.tabletop.contextMenu.aliasFloorPicture'
    );
    expect(buildLockedFloorPictureMenu([], t)).toEqual([]);
  });
});
