import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { PickHit } from '@axe/domain/tabletop/pick/pick-index';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { BlockFaceService } from '@axe/features/tabletop/board-switch/block-face.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('BlockFaceService', () => {
  const flat = signal(false);
  let hit: Partial<PickHit> | null;
  let faintHit: Partial<PickHit> | null;
  let pickAt: ReturnType<typeof vi.fn>;
  let faintAt: ReturnType<typeof vi.fn>;
  let faces: BlockFaceService;
  let wall: Terrain;

  beforeEach(() => {
    flat.set(false);
    hit = null;
    faintHit = null;
    pickAt = vi.fn(() => hit);
    faintAt = vi.fn(() => faintHit);
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        {
          provide: TRANSLATE_FN,
          useValue: (key: string, params?: Record<string, unknown>) =>
            params ? `${key} ${JSON.stringify(params)}` : key,
        },
      ],
    });
    TestBed.overrideProvider(TablePickService, { useValue: { pickAt, faintAt } });
    TestBed.overrideProvider(TabletopService, {
      useValue: { mode2d: flat, currentTable: { gridSize: 50, gridType: GridType.SQUARE } },
    });
    faces = TestBed.inject(BlockFaceService);
    wall = Terrain.create('壁', 2, 1, 2, '', '');
    wall.location = { name: 'table', x: 100, y: 100 } as never;
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    TestBed.resetTestingModule();
  });

  it('names the face of the block a press lands on, picking that block alone', () => {
    hit = { face: 2 };

    expect(faces.faceAt(wall, 300, 200)).toBe('s');
    const [x, y, accepts] = pickAt.mock.calls[0];
    expect([x, y]).toEqual([300, 200]);
    expect(accepts({ id: wall.identifier })).toBe(true);
    expect(accepts({ id: 'another' })).toBe(false);
  });

  it('names the face of a block drawn faint a press lands on, where it lands on none on the table', () => {
    faintHit = { face: 2 };

    expect(faces.faceAt(wall, 300, 200)).toBe('s');
    const [x, y, accepts] = faintAt.mock.calls[0];
    expect([x, y]).toEqual([300, 200]);
    expect(accepts({ id: wall.identifier })).toBe(true);
    expect(accepts({ id: 'another' })).toBe(false);
  });

  it('lands on the whole block where the press misses it, and everywhere in the flat view', () => {
    expect(faces.faceAt(wall, 300, 200)).toBe('');

    hit = { face: 'top' };
    flat.set(true);
    expect(faces.faceAt(wall, 300, 200)).toBe('');
    expect(pickAt).toHaveBeenCalledTimes(1);
  });

  it('calls a face by the compass it faces, and gives a name with its face where it is one', () => {
    expect(faces.labelOf('n')).toBe('feature.boardSwitch.face.n');
    expect(faces.labelOf('')).toBe('');
    expect(faces.withFace('レバー', '')).toBe('レバー');
    expect(faces.withFace('レバー', 'top')).toBe(
      'feature.boardSwitch.onFace {"label":"レバー","face":"feature.boardSwitch.face.top"}'
    );
  });
});
