import { watersOfTable, withWaters } from '@axe/domain/adventure/table-water';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { Terrain } from '@axe/domain/tabletop/terrain';

describe('watersOfTable', () => {
  const GRID = cellGridOf(8, 6, 50, GridType.SQUARE);
  const made: (GameTable | TableAmbience | Terrain)[] = [];

  afterEach(() => {
    for (const one of made.splice(0)) one.destroy();
  });

  function table(): GameTable {
    const found = new GameTable();
    found.width = 8;
    found.height = 6;
    found.initialize();
    made.push(found);
    return found;
  }

  function lay(on: GameTable, over: Partial<TableAmbience> = {}, kind: 'water' | 'swamp' = 'water'): TableAmbience {
    const area = TableAmbience.create('水', kind, 2, 1);
    area.location = { name: 'table', x: 50, y: 50 };
    Object.assign(area, { surfaceHeight: 2, ...over });
    on.appendChild(area);
    made.push(area);
    return area;
  }

  it('is as many feet deep as the water stands over the ground, in the cells it lies over', () => {
    const on = table();
    lay(on);
    expect(watersOfTable(GRID, on)).toEqual({
      waters: new Map([
        [9, 10],
        [10, 10],
      ]),
    });
  });

  it('is less deep over what stands in it, and none where that is as high', () => {
    const on = table();
    lay(on);
    for (const [col, height] of [
      [1, 1],
      [2, 2],
    ]) {
      const terrain = Terrain.create('石', 1, 1, height, '', '');
      terrain.location = { name: 'table', x: col * 50, y: 50 };
      on.appendChild(terrain);
      made.push(terrain);
    }
    expect(watersOfTable(GRID, on)).toEqual({ waters: new Map([[9, 5]]) });
  });

  it('tells where it runs', () => {
    const on = table();
    lay(on, { flowSpeed: 0.4, flowDirection: 90 });
    expect([...(watersOfTable(GRID, on).running ?? [])]).toEqual([9, 10]);
  });

  it('is ice where that is hard enough to stand on, thin where any water is open in it', () => {
    const on = table();
    lay(on, { iceCover: 1 });
    lay(on, { iceCover: 0.8, location: { name: 'table', x: 250, y: 50 } });
    lay(on, { iceCover: 1, surfaceHeight: 0.1, location: { name: 'table', x: 50, y: 150 } });
    expect(watersOfTable(GRID, on)).toEqual({
      ices: new Map([
        [9, { deep: 10 }],
        [10, { deep: 10 }],
        [13, { deep: 10, thin: true }],
        [14, { deep: 10, thin: true }],
      ]),
    });
  });

  it('is as cold as ice where floes are in it', () => {
    const on = table();
    lay(on, { iceCover: 0.3 });
    const { waters, icy, ices } = watersOfTable(GRID, on);
    expect([[...(waters?.keys() ?? [])], [...(icy ?? [])], ices]).toEqual([[9, 10], [9, 10], undefined]);
  });

  it('makes ground hard to go over of its ice alone, what the ground was before left as it is', () => {
    const on = table();
    lay(on, { iceCover: 1 });
    lay(on, { location: { name: 'table', x: 250, y: 50 } });
    const lies = openGround(8, 6);
    lies.cells[0] = GROUND.solid;
    const { cells, ices, waters } = withWaters(lies, GRID, on);
    expect([cells[0], cells[9], cells[10], cells[13]]).toEqual([GROUND.solid, GROUND.rough, GROUND.rough, 0]);
    expect([lies.cells[9], ices?.size, waters?.size]).toEqual([0, 2, 2]);
    expect(withWaters(lies, GRID, table())).toEqual(lies);
  });

  it('is none where there is no water, or a film of it', () => {
    expect(watersOfTable(GRID, table())).toEqual({});
    const film = table();
    lay(film, { surfaceHeight: 0.1 });
    expect(watersOfTable(GRID, film)).toEqual({});
    const marsh = table();
    lay(marsh, {}, 'swamp');
    expect(watersOfTable(GRID, marsh)).toEqual({});
  });
});
