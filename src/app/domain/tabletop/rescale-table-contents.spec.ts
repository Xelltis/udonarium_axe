import { GameCharacter } from '@axe/domain/character/game-character';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { BoardStash } from '@axe/domain/tabletop/board-switch/concealment';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import {
  clampCellPx,
  MAX_CELL_PX,
  MIN_CELL_PX,
  rescaleTableContents,
} from '@axe/domain/tabletop/rescale-table-contents';
import { Terrain } from '@axe/domain/tabletop/terrain';

describe('moving what is on a table when its cells change size', () => {
  let table: GameTable;
  let terrain: Terrain;
  let onTable: GameCharacter;
  let putAway: GameCharacter;

  beforeEach(() => {
    table = new GameTable();
    table.gridSize = 50;
    table.initialize();
    terrain = Terrain.create('壁', 2, 1, 3, '', '');
    terrain.location = { ...terrain.location, x: 100, y: 150 };
    terrain.posZ = 50;
    table.appendChild(terrain);
    onTable = GameCharacter.create('ゴブリン', 1, '');
    onTable.location = { ...onTable.location, name: 'table', x: 250, y: 50 };
    putAway = GameCharacter.create('控え', 1, '');
    putAway.location = { ...putAway.location, name: 'graveyard', x: 250, y: 50 };
  });

  afterEach(() => {
    for (const object of [terrain, onTable, putAway, table]) object.destroy();
  });

  it('keeps the table’s own pieces and the shared ones on the table to their cells', () => {
    rescaleTableContents(table, 50, 100, [onTable]);

    expect([terrain.location.x, terrain.location.y, terrain.posZ]).toEqual([200, 300, 100]);
    expect([onTable.location.x, onTable.location.y]).toEqual([500, 100]);
  });

  it('keeps a picture laid on the floor to the cells it covers, its size kept in cells', () => {
    const picture = FloorPicture.create('地図', 'map', 4, 2);
    picture.location = { ...picture.location, x: 100, y: 50 };
    table.appendChild(picture);

    rescaleTableContents(table, 50, 100, []);

    expect([picture.location.x, picture.location.y, picture.width, picture.height]).toEqual([200, 100, 4, 2]);
    picture.destroy();
  });

  it('keeps what the table holds out of sight to its cells, so that it comes back where it was put away', () => {
    const stash = new BoardStash();
    stash.initialize();
    table.appendChild(stash);
    const picture = FloorPicture.create('地図', 'map', 4, 2);
    picture.location = { ...picture.location, x: 100, y: 50 };
    stash.appendChild(picture);
    const block = Terrain.create('隠し扉', 1, 1, 2, '', '');
    block.location = { ...block.location, x: 200, y: 0 };
    block.posZ = 25;
    stash.appendChild(block);

    rescaleTableContents(table, 50, 100, []);

    expect([picture.location.x, picture.location.y]).toEqual([200, 100]);
    expect([block.location.x, block.location.y, block.posZ]).toEqual([400, 0, 50]);
    for (const object of [picture, block, stash]) object.destroy();
  });

  it('keeps a shared piece the master put out of sight to its cells, so that it comes back where it was', () => {
    const hidden = GameCharacter.create('伏兵', 1, '');
    hidden.location = { ...hidden.location, name: CONCEALED_LOCATION, x: 150, y: 100 };
    hidden.posZ = 50;

    rescaleTableContents(table, 50, 100, [hidden]);

    expect([hidden.location.x, hidden.location.y, hidden.posZ]).toEqual([300, 200, 100]);
    hidden.destroy();
  });

  it('leaves sizes kept in cells as they were', () => {
    rescaleTableContents(table, 50, 100, []);

    expect([terrain.width, terrain.depth, terrain.height]).toEqual([2, 1, 3]);
  });

  it('leaves a piece that is not out on the table where it is', () => {
    rescaleTableContents(table, 50, 100, [putAway]);

    expect([putAway.location.x, putAway.location.y]).toEqual([250, 50]);
  });

  it('moves a piece listed twice once', () => {
    rescaleTableContents(table, 50, 25, [onTable, onTable]);

    expect([onTable.location.x, onTable.location.y]).toEqual([125, 25]);
  });

  it('does nothing for a size that is not a size', () => {
    rescaleTableContents(table, 0, 100, [onTable]);
    rescaleTableContents(table, 50, Number.NaN, [onTable]);

    expect([onTable.location.x, onTable.location.y]).toEqual([250, 50]);
  });
});

describe('the cell sizes a table may take', () => {
  it('rounds to whole px within the bounds', () => {
    expect(clampCellPx(70.4)).toBe(70);
    expect(clampCellPx(4)).toBe(MIN_CELL_PX);
    expect(clampCellPx(9999)).toBe(MAX_CELL_PX);
    expect(clampCellPx(Number.NaN)).toBe(MIN_CELL_PX);
  });
});
