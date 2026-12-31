import { TestBed } from '@angular/core/testing';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { TableGroundPointService } from '@axe/application/tabletop/table-ground-point.service';
import { TableSurfaceService } from '@axe/application/tabletop/table-surface.service';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { layUpperFloor } from '@axe/testing/upper-storey';

describe('TableGroundPointService', () => {
  let points: TableGroundPointService;
  let storeys: StoreyViewService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: TEST_PROVIDERS });
    const table = new GameTable('table');
    [table.width, table.height, table.gridSize] = [20, 15, 50];
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    layUpperFloor(table, { col: 4, row: 3, width: 6, height: 5 });
    // Looked at aslant: what is as many pixels over the board shows as many pixels further down the page.
    vi.spyOn(TestBed.inject(TableSurfaceService), 'pointOn').mockImplementation(
      (_surface: unknown, x: number, y: number, height = 0) => ({ localX: x, localY: y + height }) as never
    );
    points = TestBed.inject(TableGroundPointService);
    storeys = TestBed.inject(StoreyViewService);
  });

  afterEach(() => vi.restoreAllMocks());

  it('meets the floor of the storey seen there, and the ground beside it or where that storey is not shown', () => {
    expect(points.seenAt(300, 200)).toEqual({ x: 6, y: 6, storey: 2 });
    expect(points.seenAt(800, 200)).toEqual({ x: 16, y: 4, storey: 1 });
    expect(points.at(300, 200)).toEqual({ x: 6, y: 4 });

    storeys.choice.set(1);
    expect(points.seenAt(300, 200)).toEqual({ x: 6, y: 4, storey: 1 });
  });
});
