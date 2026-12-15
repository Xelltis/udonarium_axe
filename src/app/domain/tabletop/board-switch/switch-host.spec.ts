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
  hostStandsOn,
  switchHostMiddleOf,
  switchHostNameOf,
  switchHostRect,
  switchHostSaidNameOf,
} from '@axe/domain/tabletop/board-switch/switch-host';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';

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

  it('measures a thing that is so many cells across and deep from its corner', () => {
    const mask = GameTableMask.create('霧', 3, 2, 100);
    mask.location = { name: 'table', x: 100, y: 50 };

    expect(switchHostRect(mask, square)).toEqual({ col: 2, row: 1, width: 3, height: 2 });
  });

  it('measures a piece by its size, and a thing with no size by the cell it stands on', () => {
    const piece = GameCharacter.create('オーガ', 2, '');
    piece.location = { name: 'table', x: 150, y: 200 };

    expect(switchHostRect(piece, square)).toEqual({ col: 3, row: 4, width: 2, height: 2 });
    expect(switchHostRect({ location: { x: 260, y: 310 } }, square)).toEqual({ col: 5, row: 6, width: 1, height: 1 });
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

  it('measures nothing for a thing off the edge of the table', () => {
    expect(switchHostRect({ location: { x: -500, y: -500 } }, square)).toBeNull();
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
