import { TestBed } from '@angular/core/testing';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { ContextMenuAction, ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import { PieceContextMenuService, PieceMenuModel } from '@axe/application/ui/piece-context-menu.service';
import { SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { FloorPictureMenuService } from '@axe/features/tabletop/floor-picture/floor-picture-menu.service';
import { FloorPicturePickerService } from '@axe/features/tabletop/floor-picture/floor-picture-picker.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('FloorPictureMenuService', () => {
  let menus: FloorPictureMenuService;
  let table: GameTable;
  let picture: FloorPicture;
  let opened: PieceMenuModel | null;
  const openSheet = vi.fn();
  let picked: { identifier: string; name: string; size: null } | null;
  const askedAbout: unknown[] = [];

  function seatAs(role: PeerRole): void {
    PeerCursor.myCursor = { userId: 'me', role, isGameMaster: role === PeerRole.GameMaster } as PeerCursor;
  }

  function names(actions: readonly ContextMenuAction[]): string[] {
    return actions.filter((action) => action !== ContextMenuSeparator).map((action) => action.name);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(ObjectPanelService, { useValue: { openFloorPictureSheet: openSheet } });
    TestBed.overrideProvider(FloorPicturePickerService, {
      useValue: {
        pick: (about?: unknown) => {
          askedAbout.push(about);
          return Promise.resolve(picked);
        },
      },
    });
    askedAbout.length = 0;
    vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
    menus = TestBed.inject(FloorPictureMenuService);
    opened = null;
    picked = { identifier: 'other', name: 'other', size: null };
    const pieceMenus = TestBed.inject(PieceContextMenuService);
    vi.spyOn(pieceMenus, 'openForSelection').mockReturnValue(false);
    vi.spyOn(pieceMenus, 'openPieceMenu').mockImplementation((_at, menu) => (opened = menu));
    vi.spyOn(TestBed.inject(PointerDeviceService), 'isAllowedToOpenContextMenu', 'get').mockReturnValue(true);
    table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    picture = FloorPicture.create('地図', 'map', 4, 4);
    table.appendChild(picture);
    seatAs(PeerRole.Player);
  });

  afterEach(() => {
    table.destroy();
    PeerCursor.myCursor = null!;
    openSheet.mockClear();
    vi.restoreAllMocks();
  });

  it('opens the menu of a picture this seat may take hold of, and none of a locked one or for a guest', () => {
    menus.open(picture);
    expect(opened).not.toBeNull();

    opened = null;
    picture.isLock = true;
    menus.open(picture);
    expect(opened).toBeNull();

    picture.isLock = false;
    seatAs(PeerRole.Guest);
    menus.open(picture);
    expect(opened).toBeNull();
  });

  it('offers putting it out of sight to the master', () => {
    seatAs(PeerRole.GameMaster);
    menus.open(picture);
    expect(names(opened!.actions)).toContain('伏せる（スイッチで見せる）');
  });

  it('offers a player no putting it out of sight', () => {
    menus.open(picture);
    expect(names(opened!.actions)).not.toContain('伏せる（スイッチで見せる）');
  });

  it('offers the locked pictures under a point to a seat that may change them, unlocking one or opening it', () => {
    picture.isLock = true;
    vi.spyOn(TestBed.inject(TablePickService), 'lockedFloorPicturesAt').mockReturnValue([picture]);

    const [entry] = menus.lockedMenuAt(10, 20);
    entry.subActions![1].action!();
    entry.subActions![0].action!();

    expect(openSheet).toHaveBeenCalledWith(picture);
    expect(picture.isLock).toBe(false);
  });

  it('lays the picture asked for in place of its own, unless the seat or the picture is gone meanwhile', async () => {
    await menus.changePicture(picture);
    expect(picture.imageIdentifier).toBe('other');
    expect(askedAbout).toEqual([picture]);

    picked = { identifier: 'third', name: 'third', size: null };
    seatAs(PeerRole.Guest);
    await menus.changePicture(picture);
    expect(picture.imageIdentifier).toBe('other');

    seatAs(PeerRole.Player);
    picked = null;
    await menus.changePicture(picture);
    expect(picture.imageIdentifier).toBe('other');
  });

  it('opens no sheet for a guest', () => {
    seatAs(PeerRole.Guest);
    menus.openSheet(picture);
    expect(openSheet).not.toHaveBeenCalled();
  });
});
