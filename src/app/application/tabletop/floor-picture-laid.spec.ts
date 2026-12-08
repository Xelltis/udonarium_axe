import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ImageService } from '@axe/application/storage/image.service';
import { PictureSizeService } from '@axe/application/storage/picture-size.service';
import { Table3dService } from '@axe/application/tabletop/table-3d.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FloorPicture, MAX_FLOOR_PICTURES } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { moveToTopmost } from '@axe/domain/tabletop/tabletop-object-util';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('the pictures a table lays on its floor', () => {
  let table: GameTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor().role = PeerRole.GameMaster;
    table = new GameTable();
    table.width = 40;
    table.height = 40;
    table.gridSize = 50;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    vi.spyOn(TestBed.inject(ImageService), 'getEmptyOr').mockImplementation(
      (identifier) => ({ url: identifier ? `blob:${String(identifier)}` : '' }) as never
    );
    const sizes = TestBed.inject(PictureSizeService);
    vi.spyOn(sizes, 'sizeOf').mockReturnValue(null);
    vi.spyOn(sizes, 'maskOf').mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  /** Pictures named in the order they lie in, from the back, each over the one before. */
  function lay(count: number): FloorPicture[] {
    return Array.from({ length: count }, (_, index) => {
      const name = `p${String(index).padStart(3, '0')}`;
      const picture = FloorPicture.create(name, name, 1, 1, name);
      picture.location = { name: 'table', x: (index % 30) * 50, y: Math.floor(index / 30) * 50 };
      picture.zindex = index;
      table.appendChild(picture);
      return picture;
    });
  }

  /** What each way of reaching the pictures of the table in view comes to, by name. */
  function reached(): { listed: string[]; drawn: string[]; pressed: string[] } {
    const byName = (identifier: string) => ObjectStore.instance.get<FloorPicture>(identifier)!.name;
    return {
      listed: TestBed.inject(TabletopService)
        .floorPictures.map((picture) => picture.name)
        .sort(),
      drawn: TestBed.inject(Table3dService)
        .world()
        .floorPictures.map((picture) => byName(picture.id))
        .sort(),
      pressed: TestBed.inject(TablePickService)
        .floorPictureTargets()
        .map((target) => byName(target.id))
        .sort(),
    };
  }

  function named(from: number, to: number): string[] {
    return Array.from({ length: to - from }, (_, index) => `p${String(from + index).padStart(3, '0')}`);
  }

  it('draws and takes hold of every picture of a table holding no more than it may', () => {
    lay(MAX_FLOOR_PICTURES);

    const every = named(0, MAX_FLOOR_PICTURES);
    expect(reached()).toEqual({ listed: every, drawn: every, pressed: every });
  });

  it('draws and takes hold of the same pictures, those in front, where more came to lie on a table than it may hold', () => {
    lay(MAX_FLOOR_PICTURES + 2);

    const front = named(2, MAX_FLOOR_PICTURES + 2);
    expect(reached()).toEqual({ listed: front, drawn: front, pressed: front });
  });

  it('lays one from behind once it is brought to the front, and leaves out the one behind the rest then', async () => {
    const [back] = lay(MAX_FLOOR_PICTURES + 1);
    expect(reached().drawn).not.toContain('p000');

    moveToTopmost(back);
    await new Promise((resolve) => setTimeout(resolve));

    const front = ['p000', ...named(2, MAX_FLOOR_PICTURES + 1)].sort();
    expect(reached()).toEqual({ listed: front, drawn: front, pressed: front });
  });

  it('is followed by what reads it in a computed and nothing else, as one from behind comes forward', async () => {
    const [back] = lay(MAX_FLOOR_PICTURES + 1);
    const tabletop = TestBed.inject(TabletopService);
    const listed = TestBed.runInInjectionContext(() =>
      computed(() => tabletop.floorPictures.map((picture) => picture.name))
    );
    expect(listed()).not.toContain('p000');

    moveToTopmost(back);
    await new Promise((resolve) => setTimeout(resolve));

    expect(listed()).toContain('p000');
    expect(listed()).not.toContain('p001');
  });
});
