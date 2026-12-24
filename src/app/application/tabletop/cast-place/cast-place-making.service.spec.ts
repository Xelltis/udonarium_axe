import { TestBed } from '@angular/core/testing';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { CastPlaceMakingService } from '@axe/application/tabletop/cast-place/cast-place-making.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('CastPlaceMakingService', () => {
  let making: CastPlaceMakingService;
  let table: GameTable;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: TRANSLATE_FN, useValue: (key: string) => key }],
    });
    table = new GameTable();
    table.width = 20;
    table.height = 15;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    making = TestBed.inject(CastPlaceMakingService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('sets a bench out beside the table in view, as wide as it and off its floor', () => {
    const bench = making.makeBench()!;

    expect(table.whiteBoards).toEqual([bench]);
    expect([bench.place, bench.name, bench.width, bench.height, bench.pitch]).toEqual([
      'bench',
      'feature.castPlace.bench',
      20,
      1,
      0,
    ]);
    expect(bench.location.y).toBeGreaterThanOrEqual(15 * table.gridSize);
  });

  it('lets the map show through the face of a place, which can still be made solid', () => {
    const places = [making.makeBench()!, making.makeStage({ x: 0, y: 0 })!];

    for (const place of places) {
      expect(place.opacity).toBeCloseTo(0.16);
      place.opacity = 1;
      expect(place.opacity).toBe(1);
    }
  });

  it('sets a second bench out clear of the first', () => {
    const first = making.makeBench()!;
    const second = making.makeBench()!;

    expect(second.location.y).toBeGreaterThanOrEqual(first.location.y + first.height * table.gridSize);
  });

  it('sets a bench out clear of one another table set on every table', () => {
    const first = making.makeBench()!;
    const elsewhere = new GameTable();
    elsewhere.initialize();
    first.standsOnEveryTable = true;
    elsewhere.appendChild(first);

    const second = making.makeBench()!;

    expect(second.parent).toBe(table);
    expect(second.location.y).toBeGreaterThanOrEqual(first.location.y + first.height * table.gridSize);
  });

  it('sets a stage out from the cell of the point, the whole of it on the floor', () => {
    const stage = making.makeStage({ x: 19.5 * table.gridSize, y: 2.5 * table.gridSize })!;

    expect([stage.place, stage.width, stage.height]).toEqual(['stage', 6, 3]);
    expect([stage.location.x, stage.location.y]).toEqual([14 * table.gridSize, 2 * table.gridSize]);
  });

  it('clears the last row of a board of hexes, which reaches past its cells across and down', () => {
    const square = making.makeBench()!.location.y;
    table.whiteBoards[0].destroy();
    table.gridType = GridType.HEX_VERTICAL;

    expect(making.makeBench()!.location.y).not.toBe(square);
  });

  it('makes a place deeper with its first row left where it lies, and no deeper than one may be', () => {
    const bench = making.makeBench()!;
    const { x, y } = bench.location;

    making.deepen(bench, 3);
    expect([bench.height, bench.benchRows, bench.location.x, bench.location.y]).toEqual([3, '3', x, y]);

    const stage = making.makeStage({ x: 0, y: 0 })!;
    making.deepen(stage, 99);
    expect([stage.height, stage.benchRows]).toEqual([20, '']);
  });

  it('sets nothing out with no table in view', () => {
    table.destroy();
    TableSelecter.instance.viewTableIdentifier = '';

    expect(making.makeBench()).toBeNull();
    expect(making.makeStage({ x: 0, y: 0 })).toBeNull();
  });
});
