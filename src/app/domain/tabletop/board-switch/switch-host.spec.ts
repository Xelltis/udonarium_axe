import { TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card, CardState } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { DisclosureMode } from '@axe/domain/disclosure/disclosure';
import { EffectField } from '@axe/domain/effect/effect-field';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import {
  canCarrySwitch,
  concealedMarkMiddleOf,
  hostStandsOn,
  middleCellOf,
  switchHostCells,
  switchHostMiddleOf,
  switchHostNameOf,
  switchHostSaidNameOf,
} from '@axe/domain/tabletop/board-switch/switch-host';
import { cellCenterOf, CellGrid, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { RangeArea } from '@axe/domain/tabletop/range';
import { TableRuler } from '@axe/domain/tabletop/table-ruler';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

describe('what a switch may hang under', () => {
  beforeEach(() => TestBed.configureTestingModule({}));

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  const square = cellGridOf(10, 10, 50, GridType.SQUARE);

  it('takes anything laid on the table, and nothing that is not', () => {
    const table = new GameTable();
    table.initialize();
    const laid = [
      Terrain.create('壁', 1, 1, 1, '', ''),
      new TableTrigger(),
      GameCharacter.create('ゴブリン', 1, ''),
      TextNote.create('メモ', ''),
      GameTableMask.create('霧', 2, 2, 100),
    ];

    for (const thing of laid) expect(canCarrySwitch(thing), thing.aliasName).toBe(true);
    expect(canCarrySwitch(table)).toBe(false);
    expect(canCarrySwitch(new BoardSwitch())).toBe(false);
    expect(canCarrySwitch(null)).toBe(false);
  });

  const at = (grid: CellGrid, ...cells: [number, number][]) => cells.map(([col, row]) => cellIndexOf(grid, col, row));

  it('stands a thing that is so many cells across and deep over them from its corner', () => {
    const mask = GameTableMask.create('霧', 3, 2, 100);
    mask.location = { name: 'table', x: 100, y: 50 };

    expect([...switchHostCells(mask, square)]).toEqual(at(square, [2, 1], [3, 1], [4, 1], [2, 2], [3, 2], [4, 2]));
    expect([...switchHostCells({ location: { x: 100, y: 100 }, width: 3, height: 1, rotate: 90 }, square)]).toEqual(
      at(square, [3, 1], [3, 2], [3, 3])
    );
  });

  it('stands a piece over its size, and a thing with no size over the cell it stands on', () => {
    const piece = GameCharacter.create('オーガ', 2, '');
    piece.location = { name: 'table', x: 150, y: 200 };

    expect([...switchHostCells(piece, square)]).toEqual(at(square, [3, 4], [4, 4], [3, 5], [4, 5]));
    expect([...switchHostCells({ location: { x: 260, y: 310 } }, square)]).toEqual(at(square, [5, 6]));
  });

  it('stands a block over the cells it is seen over, set down off the lines or turned', () => {
    const block = Terrain.create('宝箱', 2, 2, 2, '', '');
    block.location = { name: 'table', x: 99, y: 149 };
    const bridge = Terrain.create('橋', 3, 1, 4, '', '');
    bridge.location = { name: 'table', x: 100, y: 100 };
    bridge.rotate = 90;

    expect([...switchHostCells(block, square)]).toEqual(at(square, [2, 3], [3, 3], [2, 4], [3, 4]));
    expect([...switchHostCells(bridge, square)]).toEqual(at(square, [3, 1], [3, 2], [3, 3]));
  });

  it('stands painted ground over the cells it was painted on', () => {
    const ground = new TableTrigger();
    ground.col = 4;
    ground.row = 2;
    ground.width = 2;
    ground.height = 1;

    expect([...switchHostCells(ground, square)]).toEqual(at(square, [4, 2], [5, 2]));
  });

  it('stands a thing too small to take in the middle of a cell over the cell its middle is on', () => {
    const mask = GameTableMask.create('霧', 0.4, 0.4, 100);
    mask.location = { name: 'table', x: 145, y: 145 };

    expect([...switchHostCells(mask, square)]).toEqual(at(square, [3, 3]));
  });

  it('stands a block on a board of hexes over every hex whose middle it covers', () => {
    const hexes = cellGridOf(10, 10, 50, GridType.HEX_VERTICAL);
    const middle = cellCenterOf(hexes, cellIndexOf(hexes, 4, 4));
    const block = Terrain.create('柱', 1, 1, 1, '', '');
    block.location = { name: 'table', x: middle.x - 25, y: middle.y - 25 };
    const hall = Terrain.create('広間', 3, 3, 1, '', '');
    hall.location = { name: 'table', x: middle.x - 75, y: middle.y - 75 };

    expect([...switchHostCells(block, hexes)]).toEqual(at(hexes, [4, 4]));
    expect(switchHostCells(hall, hexes).size).toBeGreaterThan(4);
    expect(switchHostCells(hall, hexes).has(cellIndexOf(hexes, 4, 4))).toBe(true);
  });

  it('finds the middle of a thing over the cells it covers, as far up as it is raised', () => {
    const mask = GameTableMask.create('霧', 3, 2, 100);
    mask.location = { name: 'table', x: 100, y: 50 };
    mask.posZ = 25;
    const piece = GameCharacter.create('オーガ', 2, '');
    piece.location = { name: 'table', x: 150, y: 200 };

    expect(switchHostMiddleOf(mask, 50)).toEqual({ x: 175, y: 100, z: 25 });
    expect(switchHostMiddleOf(piece, 50)).toEqual({ x: 200, y: 250, z: 0 });
  });

  it('hangs the mark of a thing put out of sight at the middle of a ruler, where a range stands, and at the middle of the rest', () => {
    const ruler = TableRuler.create('物差し', { from: { x: 100, y: 100, z: 0 }, to: { x: 300, y: 200, z: 40 } });
    const range = RangeArea.create('射程', 1, 3, 0.5);
    range.location = { name: 'table', x: 250, y: 150 };
    range.altitude = 2;
    const mask = GameTableMask.create('霧', 3, 2, 100);
    mask.location = { name: 'table', x: 100, y: 50 };

    expect(concealedMarkMiddleOf(ruler, 50)).toEqual({ x: 200, y: 150, z: 20 });
    expect(concealedMarkMiddleOf(range, 50)).toEqual({ x: 250, y: 150, z: 100 });
    expect(concealedMarkMiddleOf(mask, 50)).toEqual(switchHostMiddleOf(mask, 50));
  });

  it('stands a thing off the edge of the table over no cell', () => {
    expect(switchHostCells({ location: { x: -500, y: -500 } }, square).size).toBe(0);
  });

  it('gathers round the cell in the middle of some, the later of the two middle ones of an even run', () => {
    expect(middleCellOf(square, new Set(at(square, [2, 3], [3, 3], [2, 4], [3, 4])))).toBe(cellIndexOf(square, 3, 4));
    expect(middleCellOf(square, new Set(at(square, [3, 1], [3, 2], [3, 3])))).toBe(cellIndexOf(square, 3, 2));
    expect(middleCellOf(square, new Set())).toBe(-1);
  });

  it('stands a thing on the table it hangs under, and one nothing holds on whichever table is looked at', () => {
    const table = new GameTable();
    table.initialize();
    const other = new GameTable();
    other.initialize();
    const block = Terrain.create('壁', 1, 1, 1, '', '');
    table.appendChild(block);
    const piece = GameCharacter.create('ゴブリン', 1, '');
    piece.location = { name: 'table', x: 0, y: 0 };

    expect(hostStandsOn(block, table)).toBe(true);
    expect(hostStandsOn(block, other)).toBe(false);
    expect(hostStandsOn(piece, table)).toBe(true);
    expect(hostStandsOn(piece, other)).toBe(true);

    piece.setLocation('graveyard');
    expect(hostStandsOn(piece, table)).toBe(false);
  });

  it('stands a board on its own table, and on every table once it is set to stand on every table', () => {
    const table = new GameTable();
    table.initialize();
    const other = new GameTable();
    other.initialize();
    const board = WhiteBoard.create('掲示板', 4, 3, 1);
    table.appendChild(board);

    expect(hostStandsOn(board, table)).toBe(true);
    expect(hostStandsOn(board, other)).toBe(false);

    board.standsOnEveryTable = true;
    expect(hostStandsOn(board, other)).toBe(true);
  });

  it('stands no card held in a stack on the table, since the stack is what lies there', () => {
    const table = new GameTable();
    table.initialize();
    const stack = CardStack.create('山札');
    stack.location = { name: 'table', x: 0, y: 0 };
    const held = Card.create('A', '', '');
    held.location = { name: 'table', x: 0, y: 0 };
    stack.putOnTop(held);
    const laid = Card.create('B', '', '');
    laid.location = { name: 'table', x: 0, y: 0 };

    expect(hostStandsOn(stack, table)).toBe(true);
    expect(hostStandsOn(held, table)).toBe(false);
    expect(hostStandsOn(laid, table)).toBe(true);
  });

  it('names a note by its title and an effect left standing by its preset, for the master', () => {
    const note = TextNote.create('立て札', '北へ');
    const preset = new EffectPreset();
    preset.name = '毒の沼';
    preset.initialize();
    const field = new EffectField();
    field.initialize();
    field.presetIdentifier = preset.identifier;

    expect(switchHostNameOf(note)).toBe('立て札');
    expect(switchHostNameOf(field)).toBe('毒の沼');
    expect(switchHostNameOf(GameCharacter.create('村人', 1, ''))).toBe('村人');
    expect(switchHostNameOf(new GameTable())).toBe('');
  });

  it('keeps back from a line said as it the name kept from any seat', () => {
    const hidden = GameCharacter.create('黒幕', 1, '');
    hidden.hideName = true;
    const held = DiceSymbol.create('運命', DiceType.D6, 1);
    held.owner = 'someone';
    const faceDown = Card.create('切り札', '', '');
    faceDown.state = CardState.BACK;
    const faceUp = Card.create('道しるべ', '', '');
    faceUp.state = CardState.FRONT;
    const kept = TextNote.create('密書', '');
    kept.disclosureMode = DisclosureMode.GameMaster;
    const preset = new EffectPreset();
    preset.name = '罠';
    preset.gmOnly = true;
    preset.initialize();
    const trap = new EffectField();
    trap.initialize();
    trap.presetIdentifier = preset.identifier;

    expect([hidden, held, faceDown, kept, trap].map(switchHostSaidNameOf)).toEqual(Array(5).fill('？？？'));
    expect(switchHostSaidNameOf(faceUp)).toBe('道しるべ');
    expect(switchHostSaidNameOf(TextNote.create('立て札', ''))).toBe('立て札');
    expect(switchHostSaidNameOf(Terrain.create('レバー', 1, 1, 1, '', ''))).toBe('レバー');
  });
});
