import { GameObject } from '@axe/core/sync/game-object';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { BuffPalette, ChatPalette } from '@axe/domain/chat/chat-palette';
import { DataElement } from '@axe/domain/data/data-element';
import { limitSubjectOf, limitSubjectOfKind, makingOfKind } from '@axe/domain/peer/limit-subject';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { FogMemory } from '@axe/domain/tabletop/fog/fog-memory';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { GameTableScratchMask } from '@axe/domain/tabletop/game-table-scratch-mask';
import { GroundChunk, GroundField } from '@axe/domain/tabletop/ground/ground-field';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { MoveBlockMap } from '@axe/domain/tabletop/move/move-block-map';
import { RangeArea } from '@axe/domain/tabletop/range';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TableBackgroundLayer } from '@axe/domain/tabletop/table-background-layer';
import { TableMoveCost } from '@axe/domain/tabletop/table-move-cost';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { EngagementZone } from '@axe/domain/tabletop/zone/engagement-zone';

describe('what an object is to the limits a room puts on its players', () => {
  const made: GameObject[] = [];

  function make<T extends GameObject>(object: T): T {
    object.initialize();
    made.push(object);
    return object;
  }

  function piece(
    identifier: string,
    fields: Partial<Pick<GameCharacter, 'ridingOn' | 'rideSeat'>> = {}
  ): GameCharacter {
    const character = make(new GameCharacter(identifier));
    character.location.name = 'table';
    Object.assign(character, fields);
    return character;
  }

  afterEach(() => {
    for (const object of made.splice(0).reverse()) object.destroy();
  });

  it('is a piece for a character, answering as the character', () => {
    const character = piece('limit-piece');

    expect(limitSubjectOf(character)).toEqual({ kind: 'piece', piece: character });
  });

  it('is the body for a part of one, and the part itself where the body is gone or off the table', () => {
    const body = piece('limit-body');
    const part = piece('limit-part', { ridingOn: 'limit-body', rideSeat: 'part' });
    const stray = piece('limit-stray', { ridingOn: 'limit-nobody', rideSeat: 'part' });
    const rider = piece('limit-rider', { ridingOn: 'limit-body', rideSeat: '' });

    expect(limitSubjectOf(part)).toEqual({ kind: 'piece', piece: body });
    expect(limitSubjectOf(stray)).toEqual({ kind: 'piece', piece: stray });
    expect(limitSubjectOf(rider)).toEqual({ kind: 'piece', piece: rider });

    body.location.name = 'graveyard';
    expect(limitSubjectOf(part)).toEqual({ kind: 'piece', piece: part });
  });

  it('is the piece a light or a range follows, a light laid on its own is the board, and a range on its own nothing', () => {
    const character = piece('limit-followed');
    const following = make(new LightSource('limit-light-following'));
    following.followingCharacterIdentifier = character.identifier;
    const laid = make(new LightSource('limit-light-laid'));
    const lost = make(new LightSource('limit-light-lost'));
    lost.followingCharacterIdentifier = 'limit-gone';
    const aiming = make(new RangeArea('limit-range-aiming'));
    aiming.followingCharacterIdentifier = character.identifier;
    const lying = make(new RangeArea('limit-range-lying'));

    expect(limitSubjectOf(following)).toEqual({ kind: 'piece', piece: character });
    expect(limitSubjectOf(laid)).toEqual({ kind: 'board' });
    expect(limitSubjectOf(lost)).toEqual({ kind: 'board' });
    expect(limitSubjectOf(aiming)).toEqual({ kind: 'piece', piece: character });
    expect(limitSubjectOf(lying)).toEqual({ kind: 'other' });
  });

  it('is the board for every kind the board is made of', () => {
    const kinds: GameObject[] = [
      new GameTable('limit-table'),
      new TableBackgroundLayer('limit-layer'),
      new Terrain('limit-terrain'),
      new GameTableMask('limit-mask'),
      new GameTableScratchMask('limit-scratch'),
      new GroundField('limit-ground'),
      new GroundChunk('limit-chunk'),
      new TableTrigger('limit-trigger'),
      new TableMoveCost('limit-cost'),
      new MoveBlockMap('limit-blocks'),
      new TableAmbience('limit-ambience'),
      new FloorPicture('limit-floor-picture'),
    ].map((object) => make(object));

    expect(kinds.filter((object) => limitSubjectOf(object).kind !== 'board').map((object) => object.aliasName)).toEqual(
      []
    );
  });

  it('is nothing for what the game plays or the room writes on the board, and for every other thing', () => {
    const terrain = make(new Terrain('limit-switched'));
    const press = make(new BoardSwitch('limit-switch'));
    terrain.appendChild(press);
    const others: unknown[] = [
      press,
      make(new FogMemory('limit-fog')),
      make(new EngagementZone('limit-zone')),
      make(new Card('limit-card')),
      make(new TextNote('limit-note')),
      make(new WhiteBoard('limit-white-board')),
      null,
      undefined,
      'limit-piece',
    ];

    expect(others.filter((object) => limitSubjectOf(object).kind !== 'other')).toEqual([]);
  });

  it('is what a sheet is the sheet of for what the sheet holds, however deep', () => {
    const character = piece('limit-sheeted');
    const terrain = make(new Terrain('limit-sheeted-terrain'));
    const section = make(DataElement.create('detail', '', {}, 'limit-section'));
    const value = make(DataElement.create('HP', 10, {}, 'limit-value'));
    section.appendChild(value);
    character.appendChild(section);
    const terrainValue = make(DataElement.create('note', '', {}, 'limit-terrain-value'));
    terrain.appendChild(terrainValue);
    const loose = make(DataElement.create('loose', '', {}, 'limit-loose'));

    expect(limitSubjectOf(value)).toEqual({ kind: 'piece', piece: character });
    expect(limitSubjectOf(terrainValue)).toEqual({ kind: 'board' });
    expect(limitSubjectOf(loose)).toEqual({ kind: 'other' });
  });

  it('is the piece that keeps a palette for the palette, the chat palette and the remote controller’s alike', () => {
    const character = piece('limit-paletted');
    const chatPalette = make(new ChatPalette('limit-chat-palette'));
    const controller = make(new BuffPalette('limit-controller'));
    character.appendChild(chatPalette);
    character.appendChild(controller);
    const loose = make(new ChatPalette('limit-loose-palette'));

    expect(limitSubjectOf(chatPalette)).toEqual({ kind: 'piece', piece: character });
    expect(limitSubjectOf(controller)).toEqual({ kind: 'piece', piece: character });
    expect(limitSubjectOf(loose)).toEqual({ kind: 'other' });
  });

  it('is the board by the name a kind is synced under for every kind the board is made of and a light, and nothing for any other', () => {
    const board = [
      GameTable,
      TableBackgroundLayer,
      Terrain,
      GameTableMask,
      GameTableScratchMask,
      GroundField,
      GroundChunk,
      TableTrigger,
      TableMoveCost,
      MoveBlockMap,
      TableAmbience,
      FloorPicture,
      LightSource,
    ].map((kind) => kind.aliasName);
    const others = [GameCharacter, RangeArea, Card, TextNote, WhiteBoard, BoardSwitch, FogMemory, EngagementZone].map(
      (kind) => kind.aliasName
    );

    expect(board.filter((alias) => limitSubjectOfKind(alias).kind !== 'board')).toEqual([]);
    expect([...others, 'room', ''].filter((alias) => limitSubjectOfKind(alias).kind !== 'other')).toEqual([]);
  });

  it('makes a character of one’s own, a range, or a thing of every other kind laid on the table, and nothing of the rest', () => {
    const things = [Card, TextNote, WhiteBoard, Terrain, GameTableMask, TableAmbience, FloorPicture, LightSource];

    expect(makingOfKind(GameCharacter.aliasName)).toBe('own-character');
    expect(makingOfKind(RangeArea.aliasName)).toBe('range');
    expect(things.filter((kind) => makingOfKind(kind.aliasName) !== 'thing').map((kind) => kind.aliasName)).toEqual([]);
    expect(
      [GameTable.aliasName, BoardSwitch.aliasName, FogMemory.aliasName, 'room', 'chat-tab', '', 'no-such-kind'].map(
        makingOfKind
      )
    ).toEqual([null, null, null, null, null, null, null]);
  });

  it('looks pieces up through what it is given to find them by', () => {
    const body = new GameCharacter('limit-elsewhere-body');
    body.location.name = 'table';
    const part = piece('limit-elsewhere-part', { ridingOn: 'limit-elsewhere-body', rideSeat: 'part' });

    expect(limitSubjectOf(part, (identifier) => (identifier === body.identifier ? body : null))).toEqual({
      kind: 'piece',
      piece: body,
    });
  });
});
