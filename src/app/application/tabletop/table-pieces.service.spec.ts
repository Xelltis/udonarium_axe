import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EffectReactionService } from '@axe/application/effect/effect-reaction.service';
import { ImageService } from '@axe/application/storage/image.service';
import { PictureSizeService } from '@axe/application/storage/picture-size.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { GroundService } from '@axe/application/tabletop/ground.service';
import { ModelFitService } from '@axe/application/tabletop/model-fit.service';
import { PieceMotionsService } from '@axe/application/tabletop/piece-motions.service';
import { PiecePicturesService } from '@axe/application/tabletop/piece-pictures.service';
import { POINTED_PIECE_COLOUR, PointedPieceService } from '@axe/application/tabletop/pointed-piece.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TransientPlacementService } from '@axe/application/tabletop/transient-placement.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { BUNDLED_LIGHT_MODELS } from '@axe/core/storage/bundled-models';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { newStatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { plantStatusAilment } from '@axe/domain/character/status-ailment-plant';
import { Coin } from '@axe/domain/coin/coin';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import type { EffectJolt } from '@axe/domain/effect/effect-reaction';
import { LIGHT_SKIN_ASSET_URLS } from '@axe/domain/media/light-skins';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { RangeArea } from '@axe/domain/tabletop/range';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { FAINT_OPACITY, FAINT_PLATE_COLOURS } from '@axe/domain/tabletop/world/faint-parts';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('TablePiecesService', () => {
  let pieces: TablePiecesService;
  const gridSize = 50;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: PictureSizeService, useValue: { version: signal(0), sizeOf: () => ({ width: 100, height: 120 }) } },
      ],
    });
    const table = new GameTable();
    table.width = 20;
    table.height = 20;
    table.gridSize = gridSize;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const face = { isEmpty: false, url: 'blob:face' } as unknown as ImageFile;
    vi.spyOn(TestBed.inject(ImageService), 'getEmptyOr').mockReturnValue(face);
    pieces = TestBed.inject(TablePiecesService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function dieAt(x: number, y: number): DiceSymbol {
    const die = DiceSymbol.create('D6', DiceType.D6, 1);
    die.location = { name: 'table', x, y };
    return die;
  }

  it('draws a die on the floor with its frame and the picture of its face', () => {
    const die = dieAt(100, 200);

    const drawn = pieces.sprites();

    expect(drawn.map((sprite) => sprite.id)).toEqual([`${die.identifier}#frame`, `${die.identifier}#picture`]);
    expect(drawn[0].centre).toEqual({ x: 100 + gridSize / 2, y: 200 + gridSize / 2, z: 1 });
    expect(drawn[1].look).toEqual({ kind: 'picture', url: 'blob:face' });
  });

  it('lifts a die on the floor onto the raised ground under its middle', () => {
    TestBed.inject(GroundService).dab({ kind: 'raise', x: 2.5, y: 4.5, radius: 3, strength: 1 });
    const die = dieAt(100, 200);

    const [frame] = pieces.sprites().filter((sprite) => sprite.owner === die.identifier);

    expect(frame.centre.z).toBeCloseTo(1 + gridSize, 6);
  });

  it('lifts a die standing on a block by as far as the block is lifted, keeping it on the block’s top', () => {
    const ground = TestBed.inject(GroundService);
    ground.dab({ kind: 'raise', x: 2.5, y: 4.5, radius: 3, strength: 1 });
    const block = Terrain.create('block', 1, 1, 1, '', '');
    block.location = { name: 'table', x: 100, y: 200 };
    TableSelecter.instance.viewTable!.appendChild(block);
    const die = dieAt(100, 200);
    die.posZ = gridSize;

    const [frame] = pieces.sprites().filter((sprite) => sprite.owner === die.identifier);

    expect(frame.centre.z).toBeCloseTo(1 + gridSize + ground.lowestPxIn(100, 200, gridSize, gridSize), 6);
  });

  it('keeps a die on a block that reaches over many cells, wherever on the block it stands', () => {
    const ground = TestBed.inject(GroundService);
    ground.dab({ kind: 'raise', x: 4, y: 6, radius: 4, strength: 1 });
    const block = Terrain.create('block', 4, 4, 1, '', '');
    block.location = { name: 'table', x: 100, y: 200 };
    TableSelecter.instance.viewTable!.appendChild(block);
    const lift = ground.lowestPxIn(100, 200, 4 * gridSize, 4 * gridSize);
    const heights = [100, 230].map((x) => {
      const die = dieAt(x, 330);
      die.posZ = gridSize;
      return pieces.sprites().find((sprite) => sprite.owner === die.identifier)!.centre.z;
    });

    expect(lift).toBeGreaterThan(0);
    for (const height of heights) expect(height).toBeCloseTo(1 + gridSize + lift, 6);
  });

  it('keeps a die on a block too vast to lay out cell by cell, anywhere on the block', () => {
    const ground = TestBed.inject(GroundService);
    ground.dab({ kind: 'raise', x: 10, y: 10, radius: 3, strength: 1 });
    const vast = Terrain.create('vast', 20, 20, 1, '', '');
    vast.location = { name: 'table', x: 0, y: 0 };
    TableSelecter.instance.viewTable!.appendChild(vast);
    const die = dieAt(480, 480);
    die.posZ = gridSize;

    const centre = pieces.sprites().find((sprite) => sprite.owner === die.identifier)!.centre;

    expect(centre.z).toBeCloseTo(1 + gridSize + ground.lowestPxIn(0, 0, 20 * gridSize, 20 * gridSize), 6);
  });

  it('stands a piece on the floor where its place is, lifted onto the ground under it, and where it is being moved to', () => {
    const ground = TestBed.inject(GroundService);
    ground.dab({ kind: 'raise', x: 2.5, y: 4.5, radius: 3, strength: 1 });
    const die = dieAt(100, 200);
    die.posZ = 7;

    expect(pieces.footOf(die)).toEqual({ surface: 'floor', x: 100, y: 200, height: 7 + gridSize });
    TestBed.inject(TransientPlacementService).place(die.identifier, { surface: 'floor', x: 600, y: 700, z: 0 });
    expect(pieces.footOf(die)).toEqual({ surface: 'floor', x: 600, y: 700, height: 0 });
  });

  it('stands a piece on frozen water on the ice, and one on open water on the floor under it', async () => {
    const pond = TableAmbience.create('池', 'water', 2, 2);
    pond.location = { name: 'table', x: 100, y: 200 };
    pond.surfaceHeight = 0.5;
    pond.iceCover = 1;
    TableSelecter.instance.viewTable!.appendChild(pond);
    await Promise.resolve();
    await Promise.resolve();
    const die = dieAt(100, 200);

    expect(pieces.footOf(die)).toEqual({ surface: 'floor', x: 100, y: 200, height: gridSize / 2 });
    pond.iceCover = 0;
    await Promise.resolve();
    expect(pieces.footOf(die)).toEqual({ surface: 'floor', x: 100, y: 200, height: 0 });
  });

  it('draws a part of another piece as its body alone, takes it away with the body, and draws it as itself left alone', async () => {
    const dragon = GameCharacter.create('ドラゴン', 3, '');
    dragon.location = { name: 'table', x: 100, y: 200 };
    const head = GameCharacter.create('頭', 1, '');
    head.location = { name: 'table', x: 100, y: 200 };
    head.ridingOn = dragon.identifier;
    head.rideSeat = 'part';
    for (const piece of [dragon, head]) {
      TestBed.inject(PiecePicturesService).show(piece.identifier, { url: 'blob:pedestal', widthPx: 50, heightPx: 50 });
    }
    const owners = () => new Set(pieces.sprites().map((sprite) => sprite.owner));

    try {
      expect(owners().has(dragon.identifier)).toBe(true);
      expect(owners().has(head.identifier)).toBe(false);

      dragon.setLocation('graveyard');
      await Promise.resolve();
      expect(head.location.name).toBe('graveyard');
      expect(owners().has(head.identifier)).toBe(false);

      head.setLocation('table');
      await Promise.resolve();
      expect(owners().has(head.identifier)).toBe(true);
    } finally {
      head.destroy();
      dragon.destroy();
    }
  });

  it('draws a character’s picture with the effects laid on it, and again as they change', async () => {
    const hero = GameCharacter.create('勇者', 1, '');
    hero.location = { name: 'table', x: 100, y: 200 };
    TestBed.inject(PiecePicturesService).show(hero.identifier, { url: 'blob:pedestal', widthPx: 50, heightPx: 50 });
    const pictureOf = () => pieces.sprites().find((sprite) => sprite.id === `${hero.identifier}#picture`);

    try {
      expect(pictureOf()?.pictureEffects).toBeUndefined();

      hero.pictureEffects = 'motion:pulse color:sepia';
      await Promise.resolve();
      expect(pictureOf()?.pictureEffects).toEqual({ code: 'color:sepia motion:pulse', lying: false });

      hero.pictureEffects = '';
      await Promise.resolve();
      expect(pictureOf()?.pictureEffects).toBeUndefined();
    } finally {
      hero.destroy();
    }
  });

  it('draws the piece a press would take up with its edge glowing, over the edge of its own, and stops once it is not', async () => {
    const hero = GameCharacter.create('勇者', 1, '');
    hero.location = { name: 'table', x: 100, y: 200 };
    hero.pictureEffects = 'color:sepia glow:red';
    const other = GameCharacter.create('戦士', 1, '');
    other.location = { name: 'table', x: 200, y: 200 };
    for (const one of [hero, other]) {
      TestBed.inject(PiecePicturesService).show(one.identifier, { url: 'blob:pedestal', widthPx: 50, heightPx: 50 });
    }
    const codeOf = (one: GameCharacter) =>
      pieces.sprites().find((sprite) => sprite.id === `${one.identifier}#picture`)?.pictureEffects?.code;
    const pointed = TestBed.inject(PointedPieceService);

    try {
      await Promise.resolve();
      expect([codeOf(hero), codeOf(other)]).toEqual(['color:sepia glow:red', undefined]);

      const modelPointedOut = (one: GameCharacter) => pieces['modelSources'].pointedOut?.(one);
      expect([modelPointedOut(hero), modelPointedOut(other)]).toEqual([false, false]);

      pointed.point(hero);
      expect([codeOf(hero), codeOf(other)]).toEqual([`color:sepia glow:${POINTED_PIECE_COLOUR}`, undefined]);
      expect([modelPointedOut(hero), modelPointedOut(other)]).toEqual([true, false]);

      pointed.point(other);
      expect([codeOf(hero), codeOf(other)]).toEqual(['color:sepia glow:red', `glow:${POINTED_PIECE_COLOUR}`]);

      pointed.point(null);
      expect([codeOf(hero), codeOf(other)]).toEqual(['color:sepia glow:red', undefined]);
    } finally {
      pointed.point(null);
      hero.destroy();
      other.destroy();
    }
  });

  it('draws a part left on the table alone with the effects of its body, again as they change', async () => {
    const dragon = GameCharacter.create('ドラゴン', 3, '');
    dragon.location = { name: 'graveyard', x: 0, y: 0 };
    const head = GameCharacter.create('頭', 1, '');
    head.location = { name: 'table', x: 100, y: 200 };
    head.ridingOn = dragon.identifier;
    head.rideSeat = 'part';
    TestBed.inject(PiecePicturesService).show(head.identifier, { url: 'blob:pedestal', widthPx: 50, heightPx: 50 });
    const pictureOf = () => pieces.sprites().find((sprite) => sprite.id === `${head.identifier}#picture`);

    try {
      dragon.pictureEffects = 'color:mono';
      await Promise.resolve();
      expect(pictureOf()?.pictureEffects?.code).toBe('color:mono');

      dragon.pictureEffects = 'color:sepia';
      await Promise.resolve();
      expect(pictureOf()?.pictureEffects?.code).toBe('color:sepia');
    } finally {
      head.destroy();
      dragon.destroy();
    }
  });

  it('draws a character’s picture with the looks of the states it wears while the room asks, again as they come and go', async () => {
    const hero = GameCharacter.create('勇者', 1, '');
    hero.location = { name: 'table', x: 100, y: 200 };
    hero.pictureEffects = 'color:sepia';
    TestBed.inject(PiecePicturesService).show(hero.identifier, { url: 'blob:pedestal', widthPx: 50, heightPx: 50 });
    const sleep = { ...newStatusAilment('睡眠'), look: 'color:dark motion:sway' };
    StatusAilmentCatalog.instance.ailments = [sleep];
    const codeOf = () =>
      pieces.sprites().find((sprite) => sprite.id === `${hero.identifier}#picture`)?.pictureEffects?.code;

    try {
      plantStatusAilment(hero, sleep);
      await Promise.resolve();
      expect(codeOf()).toBe('color:sepia');

      StatusAilmentCatalog.instance.showsLooksOnPictures = true;
      await vi.waitFor(() => expect(codeOf()).toBe('color:sepia motion:sway'));

      hero.buffs.delete('睡眠');
      await vi.waitFor(() => expect(codeOf()).toBe('color:sepia'));
    } finally {
      StatusAilmentCatalog.instance.showsLooksOnPictures = false;
      StatusAilmentCatalog.instance.ailments = [];
      hero.destroy();
    }
  });

  it('draws a die this seat is moving where it is being moved to', () => {
    const die = dieAt(100, 200);
    pieces.sprites();

    TestBed.inject(TransientPlacementService).place(die.identifier, { surface: 'floor', x: 300, y: 400, z: 0 });

    expect(pieces.sprites()[0].centre).toEqual({ x: 300 + gridSize / 2, y: 400 + gridSize / 2, z: 1 });
  });

  it('draws a piece let go of where its object was put, though no change of the object has come yet', () => {
    const die = dieAt(100, 200);
    pieces.sprites();
    const transient = TestBed.inject(TransientPlacementService);
    transient.place(die.identifier, { surface: 'floor', x: 300, y: 400, z: 0 });
    pieces.sprites();

    die.location.x = 300;
    die.location.y = 400;
    transient.release(die.identifier);

    expect(pieces.sprites()[0].centre).toEqual({ x: 300 + gridSize / 2, y: 400 + gridSize / 2, z: 1 });
  });

  it('draws again only the piece this seat moves, keeping the parts of the rest as they were', () => {
    const moved = dieAt(100, 200);
    const still = dieAt(300, 200);
    const stillParts = () => pieces.sprites().filter((sprite) => sprite.owner === still.identifier);
    const before = stillParts();

    TestBed.inject(TransientPlacementService).place(moved.identifier, { surface: 'floor', x: 500, y: 400, z: 0 });

    expect(pieces.sprites().find((sprite) => sprite.owner === moved.identifier)?.centre).toEqual({
      x: 500 + gridSize / 2,
      y: 400 + gridSize / 2,
      z: 1,
    });
    expect(stillParts()).toHaveLength(2);
    stillParts().forEach((part, index) => expect(part).toBe(before[index]));
  });

  it('draws again only the piece that changes, keeping the parts of the rest as they were', () => {
    const changed = dieAt(100, 200);
    const still = dieAt(300, 200);
    const stillParts = () => pieces.sprites().filter((sprite) => sprite.owner === still.identifier);
    const before = stillParts();

    changed.isUsed = true;
    TestBed.inject(ObjectChangeService).notifyChanged(changed.identifier);

    expect(pieces.sprites().filter((sprite) => sprite.owner === changed.identifier)[0].brightness).toBe(0.45);
    expect(stillParts()).toHaveLength(2);
    stillParts().forEach((part, index) => expect(part).toBe(before[index]));
  });

  it('draws no piece again as the table changes otherwise than in its shape, as when something on it moves', () => {
    const die = dieAt(100, 200);
    const parts = () => pieces.sprites().filter((sprite) => sprite.owner === die.identifier);
    const before = parts();

    TestBed.inject(ObjectChangeService).notifyChanged(TableSelecter.instance.viewTable!.identifier);

    parts().forEach((part, index) => expect(part).toBe(before[index]));
    TableSelecter.instance.viewTable!.gridSize = gridSize * 2;
    TestBed.inject(ObjectChangeService).notifyChanged(TableSelecter.instance.viewTable!.identifier);
    expect(parts()[0].widthPx).toBe(gridSize * 2);
  });

  it('draws a character again for a change to the block it stands on, and not for one to a block elsewhere', () => {
    const character = GameCharacter.create('騎士', 1, '');
    character.location = { name: 'table', x: 100, y: 200 };
    TestBed.inject(PiecePicturesService).show(character.identifier, {
      url: 'blob:pedestal',
      widthPx: 50,
      heightPx: 50,
    });
    const under = Terrain.create('under', 1, 1, 1, '', '');
    under.location = { name: 'table', x: 100, y: 200 };
    const elsewhere = Terrain.create('elsewhere', 1, 1, 1, '', '');
    elsewhere.location = { name: 'table', x: 600, y: 600 };
    TableSelecter.instance.viewTable!.appendChild(under);
    TableSelecter.instance.viewTable!.appendChild(elsewhere);
    const change = TestBed.inject(ObjectChangeService);
    const parts = () => pieces.sprites().filter((sprite) => sprite.owner === character.identifier);
    const before = parts();

    change.notifyChanged(elsewhere.identifier);
    parts().forEach((part, index) => expect(part).toBe(before[index]));

    change.notifyChanged(under.identifier);
    expect(parts()[0]).not.toBe(before[0]);
  });

  it('draws a character again as its own picture comes, and not as the other files come', () => {
    vi.mocked(TestBed.inject(ImageService).getEmptyOr).mockRestore();
    const storage = TestBed.inject(ImageStorage);
    const files = TestBed.inject(ObjectChangeService).fileVersion;
    const character = GameCharacter.create('騎士', 1, 'blob:knight');
    character.location = { name: 'table', x: 100, y: 200 };
    TestBed.inject(PiecePicturesService).show(character.identifier, {
      url: 'blob:pedestal',
      widthPx: 50,
      heightPx: 50,
    });
    const parts = () => pieces.sprites().filter((sprite) => sprite.owner === character.identifier);
    const pictured = () =>
      parts().some((sprite) => sprite.look.kind === 'picture' && sprite.look.url === 'blob:knight');

    try {
      const before = parts();
      expect(before.length).toBeGreaterThan(0);
      expect(pictured()).toBe(false);

      storage.add('blob:elsewhere');
      files.update((version) => version + 1);
      parts().forEach((part, index) => expect(part).toBe(before[index]));

      storage.add('blob:knight');
      files.update((version) => version + 1);
      expect(pictured()).toBe(true);
    } finally {
      storage.delete('blob:elsewhere');
      storage.delete('blob:knight');
    }
  });

  it('draws a character no more for a block whose box is no box, as one typed endlessly wide', () => {
    const character = GameCharacter.create('騎士', 1, '');
    character.location = { name: 'table', x: 100, y: 200 };
    TestBed.inject(PiecePicturesService).show(character.identifier, {
      url: 'blob:pedestal',
      widthPx: 50,
      heightPx: 50,
    });
    const endless = Terrain.create('endless', 1, 1, 1, '', '');
    endless.location = { name: 'table', x: 0, y: 0 };
    endless.width = Number.POSITIVE_INFINITY;
    TableSelecter.instance.viewTable!.appendChild(endless);
    const parts = () => pieces.sprites().filter((sprite) => sprite.owner === character.identifier);
    const before = parts();

    TestBed.inject(ObjectChangeService).notifyChanged(endless.identifier);

    expect(before.length).toBeGreaterThan(0);
    expect(parts()).toHaveLength(before.length);
    parts().forEach((part, index) => expect(part).toBe(before[index]));
  });

  it('leans a character this seat drags as the ground leans where it is drawn, not where it was let go of', () => {
    const character = GameCharacter.create('騎士', 1, '');
    character.location = { name: 'table', x: 100, y: 200 };
    TestBed.inject(PiecePicturesService).show(character.identifier, {
      url: 'blob:pedestal',
      widthPx: 50,
      heightPx: 50,
    });
    const slope = Terrain.create('slope', 2, 2, 1, '', '');
    slope.location = { name: 'table', x: 500, y: 500 };
    slope.isSlope = true;
    TableSelecter.instance.viewTable!.appendChild(slope);
    const transient = TestBed.inject(TransientPlacementService);
    const facing = () => pieces.sprites().find((sprite) => sprite.owner === character.identifier)!.facing;

    transient.place(character.identifier, { surface: 'floor', x: 300, y: 200, z: 0 });
    const onFlat = facing();
    transient.place(character.identifier, { surface: 'floor', x: 520, y: 520, z: 25 });

    expect(facing()).not.toEqual(onFlat);
  });

  it('draws a piece on the board it stands on once the board comes, and on the floor once it goes', async () => {
    vi.spyOn(TestBed.inject(ImageService), 'getEmptyOr').mockReturnValue(ImageFile.Empty);
    const light = LightSource.create('L');
    light.location = { name: 'table', x: 10, y: 10, surface: 'late-board' };
    TestBed.inject(PiecePicturesService).show(light.identifier, { url: 'blob:bulb', widthPx: 36, heightPx: 36 });
    const centre = () => pieces.sprites().find((sprite) => sprite.owner === light.identifier)!.centre;
    const onFloor = centre();

    const board = WhiteBoard.create('board', 4, 2, 1, 'late-board');
    board.location = { name: 'table', x: 400, y: 600 };
    TableSelecter.instance.viewTable!.appendChild(board);
    await Promise.resolve();
    expect(centre()).not.toEqual(onFloor);

    ObjectStore.instance.remove(board);
    await Promise.resolve();
    expect(centre()).toEqual(onFloor);
  });

  it('draws no piece again as this seat’s cursor changes, but follows who this seat is', () => {
    PeerCursor.createMyCursor();
    const change = TestBed.inject(ObjectChangeService);
    const die = dieAt(100, 200);
    const parts = () => pieces.sprites().filter((sprite) => sprite.owner === die.identifier);
    const before = parts();

    PeerCursor.myCursor.name = 'moving about';
    change.notifyChanged(PeerCursor.myCursor.identifier);

    parts().forEach((part, index) => expect(part).toBe(before[index]));
    die.owner = 'somebody-else';
    change.notifyChanged(die.identifier);
    expect(parts()[1].brightness).toBe(0);
  });

  it('draws no coin again while another piece plays a move', () => {
    const coin = Coin.create('coin');
    coin.location = { name: 'table', x: 100, y: 200 };
    const die = dieAt(300, 200);
    const playing = signal(new Map<string, never>());
    vi.spyOn(TestBed.inject(PieceMotionsService), 'posesNow').mockImplementation(() => playing());
    const [before] = pieces.coins();

    const pose = { across: 10, down: 0, out: 0, scale: 1, turnDeg: 0, flipDeg: 0, shown: 1 };
    playing.set(new Map([[die.identifier, { pose } as never]]));

    expect(pieces.coins()[0]).toBe(before);
  });

  it('carries the pieces standing on a white board this seat moves along with it', () => {
    const board = WhiteBoard.create('board', 4, 2, 1);
    board.location = { name: 'table', x: 100, y: 200 };
    TableSelecter.instance.viewTable!.appendChild(board);
    const die = dieAt(0, 0);
    die.location = { name: 'table', x: 10, y: 10, surface: board.identifier };
    const centre = () => pieces.sprites().find((sprite) => sprite.id === `${die.identifier}#frame`)!.centre;
    const before = centre();

    TestBed.inject(TransientPlacementService).place(board.identifier, { surface: 'floor', x: 400, y: 600, z: 0 });

    expect(centre().x - before.x).toBeCloseTo(300);
    expect(centre().y - before.y).toBeCloseTo(400);
  });

  it('leaves out a die the fog hides from this seat', () => {
    dieAt(100, 200);
    vi.spyOn(TestBed.inject(VisionService), 'isPieceHiddenByFog').mockReturnValue(true);

    expect(pieces.sprites()).toEqual([]);
  });

  describe('what this seat is shown', () => {
    afterEach(() => {
      PeerCursor.myCursor = null!;
    });

    it('shows a block of glass only to a seat that sees what is hidden, one with a picture or a model held here to every seat, and none the fog lies over whole', () => {
      PeerCursor.createMyCursor().role = PeerRole.Player;
      const glass = Terrain.create('ガラス', 1, 1, 1, '', '');
      const pictured = Terrain.create('壁', 1, 1, 1, 'wall.png', 'floor.png');
      const modelled = Terrain.create('木', 1, 1, 1, '', '');
      modelled.modelIdentifier = 'tree';
      const held = vi.spyOn(TestBed.inject(ModelStorage), 'get').mockReturnValue(null as never);

      expect(pieces.isBlockShown(glass)).toBe(false);
      expect(pieces.isBlockShown(pictured)).toBe(true);
      expect(pieces.isBlockShown(modelled)).toBe(false);

      held.mockReturnValue({ isReady: true, url: 'blob:tree' } as never);
      expect(pieces.isBlockShown(modelled)).toBe(true);

      PeerCursor.myCursor.role = PeerRole.GameMaster;
      expect(pieces.isBlockShown(glass)).toBe(true);

      vi.spyOn(TestBed.inject(VisionService), 'isTerrainHiddenByFog').mockReturnValue(true);
      expect([glass, pictured, modelled].some((block) => pieces.isBlockShown(block))).toBe(false);
    });

    it('takes in what it draws for this seat and nothing it leaves out, kind by kind', () => {
      const shownDie = dieAt(100, 200);
      const foggedDie = dieAt(300, 200);
      const card = Card.create('card', 'front', 'back');
      card.location = { name: 'table', x: 500, y: 200 };
      const note = TextNote.create('メモ', '', 16);
      note.location = { name: 'table', x: 600, y: 200 };
      const fogged = new Set<string>([foggedDie.identifier, card.identifier]);
      vi.spyOn(TestBed.inject(VisionService), 'isPieceHiddenByFog').mockImplementation((piece) =>
        fogged.has(piece.identifier)
      );

      expect([shownDie, foggedDie, card, note].map((thing) => pieces.isShown(thing))).toEqual([
        true,
        false,
        false,
        true,
      ]);
      const drawn = new Set(pieces.sprites().map((sprite) => sprite.owner));
      expect([drawn.has(shownDie.identifier), drawn.has(foggedDie.identifier)]).toEqual([true, false]);
    });

    it('shows a picture laid on the floor but where the fog lies over the whole of it, as it is turned', () => {
      const picture = FloorPicture.create('地図', 'map', 4, 2);
      picture.location = { name: 'table', x: 100, y: 150 };
      picture.rotate = 30;
      const asked = vi.spyOn(TestBed.inject(VisionService), 'isFloorBoxHiddenByFog').mockReturnValue(false);

      expect(pieces.isShown(picture)).toBe(true);
      expect(asked).toHaveBeenCalledWith({ x: 100, y: 150, width: 200, height: 100 }, 30);

      asked.mockReturnValue(true);
      expect(pieces.isShown(picture)).toBe(false);
      picture.destroy();
    });
  });

  it('draws a die it may not read the face of as a black picture', () => {
    const die = dieAt(100, 200);
    die.owner = 'somebody-else';

    expect(pieces.sprites()[1].brightness).toBe(0);
  });

  it('blacks a die out the moment it is kept back, and dims one marked as spent, as the die says so', () => {
    const die = dieAt(100, 200);
    const change = TestBed.inject(ObjectChangeService);
    const brightness = () => pieces.sprites().map((sprite) => sprite.brightness);
    expect(brightness()).toEqual([1, 1]);

    die.owner = 'somebody-else';
    change.notifyChanged(die.identifier);
    expect(brightness()[1]).toBe(0);

    die.owner = '';
    die.isUsed = true;
    change.notifyChanged(die.identifier);
    expect(brightness()).toEqual([0.45, 0.45]);

    die.isUsed = false;
    change.notifyChanged(die.identifier);
    expect(brightness()).toEqual([1, 1]);
  });

  it('draws a die standing on a board no longer on the table on the floor', () => {
    const die = dieAt(100, 200);
    die.location = { name: 'table', x: 100, y: 200, surface: 'a-board-that-went-away' };

    expect(pieces.sprites()[0].centre).toEqual({ x: 100 + gridSize / 2, y: 200 + gridSize / 2, z: 1 });
    expect(pieces.footOf(die).surface).toBe('floor');
  });

  it('draws a die standing on a wall the table does not draw on the floor', () => {
    const die = dieAt(100, 200);
    die.location = { name: 'table', x: 100, y: 200, surface: 'north-wall' };

    expect(pieces.sprites()[0].centre).toEqual({ x: 100 + gridSize / 2, y: 200 + gridSize / 2, z: 1 });
  });

  it('lays a coin on the floor with the side it landed on turned out', () => {
    const coin = Coin.create('coin');
    coin.location = { name: 'table', x: 100, y: 200 };
    coin.face = 'back';

    expect(pieces.coins()).toMatchObject([
      { id: coin.identifier, x: 100 + gridSize / 2, y: 200 + gridSize / 2, outer: { side: 'back' }, backUp: true },
    ]);
  });

  it('lays a card on the floor with the picture of the face it shows', () => {
    const card = Card.create('card', 'front-picture', 'back-picture');
    card.location = { name: 'table', x: 100, y: 200 };

    expect(pieces.sprites()).toMatchObject([{ id: `${card.identifier}#face`, owner: card.identifier, kind: 'card' }]);
  });

  it('lays a card from the picture the page takes of its face, where it carries words', () => {
    const card = Card.create('card', 'front-picture', 'back-picture');
    card.location = { name: 'table', x: 100, y: 200 };

    TestBed.inject(PiecePicturesService).show(card.identifier, { url: 'blob:face', widthPx: 100, heightPx: 150 });

    expect(pieces.sprites()).toMatchObject([
      {
        id: `${card.identifier}#face`,
        look: { url: 'blob:face' },
        widthPx: gridSize * card.size,
        heightPx: gridSize * card.size * 1.5,
      },
    ]);
  });

  it('reads a card at the middle of its picture as tall as it is drawn, and a stack at its top card', () => {
    const card = Card.create('card', 'front-picture', 'back-picture');
    card.location = { name: 'table', x: 100, y: 200 };
    TestBed.inject(PiecePicturesService).show(card.identifier, { url: 'blob:face', widthPx: 100, heightPx: 150 });
    const stack = CardStack.create('stack');
    stack.location = { name: 'table', x: 400, y: 200 };
    for (let i = 0; i < 3; i++) stack.putOnTop(Card.create(`card-${i}`, 'front-picture', 'back-picture'));

    const face = pieces.sprites().find((sprite) => sprite.id === `${card.identifier}#face`)!;
    const top = pieces.sprites().find((sprite) => sprite.id === `${stack.identifier}#top`)!;
    expect(face.centre.y).toBeCloseTo(200 + (gridSize * card.size * 1.5) / 2);
    expect(pieces.lyingMiddleOf(card)).toEqual(face.centre);
    expect(pieces.lyingMiddleOf(stack)).toEqual(top.centre);
    expect(pieces.lyingMiddleOf(TextNote.create('title', 'text'))).toBeNull();
  });

  it('reads no middle for a character, which is read where it stands, though it lies drawn on the table', () => {
    const character = GameCharacter.create('騎士', 1, '');
    character.location = { name: 'table', x: 100, y: 200 };
    TestBed.inject(PiecePicturesService).show(character.identifier, {
      url: 'blob:pedestal',
      widthPx: 50,
      heightPx: 50,
    });

    expect(pieces.sprites().some((sprite) => sprite.owner === character.identifier && sprite.order !== undefined)).toBe(
      true
    );
    expect(pieces.lyingMiddleOf(character)).toBeNull();
  });

  it('stands a stack of cards on the floor as thick as its cards', () => {
    const stack = CardStack.create('stack');
    stack.location = { name: 'table', x: 100, y: 200 };
    for (let i = 0; i < 3; i++) stack.putOnTop(Card.create(`card-${i}`, 'front-picture', 'back-picture'));

    expect(pieces.sprites().map((sprite) => sprite.id)).toEqual([
      `${stack.identifier}#layer-0`,
      `${stack.identifier}#layer-1`,
      `${stack.identifier}#plate`,
      `${stack.identifier}#top`,
    ]);
  });

  it('draws a note from the picture the page takes of its panel, once there is one', () => {
    const note = TextNote.create('title', 'text');
    note.location = { name: 'table', x: 100, y: 200 };
    expect(pieces.sprites()).toEqual([]);

    TestBed.inject(PiecePicturesService).show(note.identifier, { url: 'blob:panel', widthPx: 100, heightPx: 50 });

    expect(pieces.sprites()).toMatchObject([{ id: `${note.identifier}#panel`, look: { url: 'blob:panel' } }]);
  });

  it('stands a light as its own picture, held in its cell keeping its shape', () => {
    const light = LightSource.create('L');
    light.location = { name: 'table', x: 100, y: 200 };

    expect(pieces.sprites()).toMatchObject([
      {
        id: `${light.identifier}#mark`,
        look: { url: 'blob:face' },
        widthPx: 100 * (gridSize / 120),
        heightPx: gridSize,
      },
    ]);
  });

  it('stands a light with no picture of its own as the picture the page takes of its mark', () => {
    vi.spyOn(TestBed.inject(ImageService), 'getEmptyOr').mockReturnValue(ImageFile.Empty);
    const light = LightSource.create('L');
    light.location = { name: 'table', x: 100, y: 200 };
    TestBed.inject(PiecePicturesService).show(light.identifier, { url: 'blob:bulb', widthPx: 36, heightPx: 36 });

    expect(pieces.sprites()).toMatchObject([{ look: { url: 'blob:bulb' }, widthPx: 36, heightPx: 36 }]);
  });

  describe('with a light wearing the picture of a torch', () => {
    const TORCH = BUNDLED_LIGHT_MODELS.light_torch;

    function torch(): LightSource {
      const light = LightSource.create('L');
      light.location = { name: 'table', x: 100, y: 200 };
      vi.spyOn(light, 'imageFile', 'get').mockReturnValue({
        isEmpty: false,
        identifier: LIGHT_SKIN_ASSET_URLS.light_torch,
        url: LIGHT_SKIN_ASSET_URLS.light_torch,
      } as never);
      return light;
    }

    function holdModel(): void {
      vi.spyOn(TestBed.inject(ModelStorage), 'get').mockImplementation((identifier) =>
        identifier === TORCH ? ({ isReady: true, url: 'blob:torch' } as never) : null
      );
    }

    it('asks for the model made after the picture, and draws the picture until it comes', () => {
      const light = torch();

      expect(pieces.missingModels()).toEqual([TORCH]);
      expect(pieces.models()).toEqual([]);
      expect(pieces.sprites()).toMatchObject([{ owner: light.identifier }]);
      expect(pieces.sprites()[0].hidden).toBeUndefined();
    });

    it('draws the model in place of the picture once it is held, on the middle of its cell', () => {
      holdModel();
      const light = torch();

      expect(pieces.missingModels()).toEqual([]);
      expect(pieces.models()).toMatchObject([
        { owner: light.identifier, url: 'blob:torch', foot: { x: 100 + gridSize / 2, y: 200 + gridSize / 2 } },
      ]);
      expect(pieces.sprites()).toMatchObject([{ owner: light.identifier, hidden: true }]);
    });

    describe('hung on a wall', () => {
      /** A torch on its board held up in the cell east of a wall, shining away from it. */
      function sconce(altitude = 1): LightSource {
        const light = LightSource.create('L');
        light.location = { name: 'table', x: 2 * gridSize, y: 2 * gridSize };
        light.altitude = altitude;
        light.lightAngle = 200;
        light.lightDirection = 0;
        const picture = LIGHT_SKIN_ASSET_URLS.light_sconce;
        vi.spyOn(light, 'imageFile', 'get').mockReturnValue({
          isEmpty: false,
          identifier: picture,
          url: picture,
        } as never);
        return light;
      }

      function wall(): Terrain {
        const terrain = Terrain.create('wall', 1, 1, 2, '', '');
        terrain.location = { name: 'table', x: gridSize, y: 2 * gridSize };
        terrain.modelIdentifier = 'kit';
        TableSelecter.instance.viewTable!.appendChild(terrain);
        return terrain;
      }

      beforeEach(() => {
        vi.spyOn(TestBed.inject(ModelStorage), 'get').mockImplementation(
          (identifier) => ({ isReady: true, url: `blob:${identifier}` }) as never
        );
      });

      const BACK = 0.172;
      const footX = () => pieces.models().find((model) => model.kind === 'light-source')!.foot.x / gridSize;

      it('has its back against the wall behind it, at the edge of the cell or where a thinner wall is drawn', () => {
        const half = vi.spyOn(TestBed.inject(ModelFitService), 'wallHalfOf').mockReturnValue(null);
        wall();
        sconce();
        expect(footX()).toBeCloseTo(2 + BACK, 1);

        half.mockReturnValue(0.2);
        TestBed.inject(ObjectChangeService).fileVersion.update((version) => version + 1);
        const thin = sconce();
        expect(pieces.models().find((model) => model.owner === thin.identifier)!.foot.x / gridSize).toBeCloseTo(
          1.7 + BACK,
          5
        );
        expect(pieces.sprites().find((sprite) => sprite.owner === thin.identifier)!.centre.x / gridSize).toBeCloseTo(
          1.7 + BACK,
          5
        );
      });

      it('stands in the middle of its cell with no wall behind it', () => {
        sconce();
        expect(footX()).toBeCloseTo(2.5, 5);
      });

      it('stands there held up over the top of the wall', () => {
        wall();
        sconce(2);
        expect(footX()).toBeCloseTo(2.5, 5);
      });

      it('stands there where it shines all round, away from no wall', () => {
        wall();
        sconce().lightAngle = 360;
        expect(footX()).toBeCloseTo(2.5, 5);
      });
    });

    it('keeps the picture on a table looked at from straight above, and asks for no model', () => {
      holdModel();
      TableSelecter.instance.viewTable!.mode2d = true;
      torch();

      expect(pieces.missingModels()).toEqual([]);
      expect(pieces.models()).toEqual([]);
      expect(pieces.sprites()[0].hidden).toBeUndefined();
    });
  });

  it('lays a map mask flat over its place from the picture the page takes of it', () => {
    const mask = GameTableMask.create('mask', 3, 2, 50);
    mask.location = { name: 'table', x: 100, y: 200 };
    TableSelecter.instance.viewTable!.appendChild(mask);

    TestBed.inject(PiecePicturesService).show(mask.identifier, { url: 'blob:mask', widthPx: 150, heightPx: 100 });

    expect(pieces.sprites()).toMatchObject([{ id: `${mask.identifier}#picture`, centre: { x: 175, y: 250 } }]);
  });

  it('lays a range’s cells round its place from the picture the page takes of them', () => {
    const range = RangeArea.create('range', 1, 3, 0.5);
    range.location = { name: 'table', x: 100, y: 200 };

    TestBed.inject(PiecePicturesService).show(range.identifier, {
      url: 'blob:cells',
      widthPx: 300,
      heightPx: 200,
      offsetX: -150,
      offsetY: -100,
    });

    expect(pieces.sprites()).toMatchObject([{ id: `${range.identifier}#picture`, centre: { x: 100, y: 200 } }]);
  });

  it('lays a range on the floor over the raised ground, flat while it is moved onto a block, and over the ground again when moved off one', () => {
    TestBed.inject(GroundService).dab({ kind: 'raise', x: 2.5, y: 4.5, radius: 3, strength: 1 });
    const range = RangeArea.create('range', 1, 3, 0.5);
    range.location = { name: 'table', x: 100, y: 200 };
    TestBed.inject(PiecePicturesService).show(range.identifier, {
      url: 'blob:cells',
      widthPx: 300,
      heightPx: 200,
      offsetX: -150,
      offsetY: -100,
    });
    const transient = TestBed.inject(TransientPlacementService);
    const drapes = () => pieces.sprites().find((sprite) => sprite.owner === range.identifier)?.drapes;

    expect(drapes()).toBeDefined();

    transient.place(range.identifier, { surface: 'floor', x: 100, y: 200, z: gridSize });
    expect(drapes()).toBeUndefined();

    transient.release(range.identifier);
    range.posZ = gridSize;
    expect(drapes()).toBeUndefined();

    transient.place(range.identifier, { surface: 'floor', x: 100, y: 200, z: 0 });
    expect(drapes()).toBeDefined();
  });

  it('stands a white board where its face is, from the picture the page takes of what it wears, with its back in its own colour', () => {
    const board = WhiteBoard.create('board', 4, 2, 1);
    board.opacity = 0.6;
    board.color = '#336699';
    board.location = { name: 'table', x: 100, y: 200 };
    TableSelecter.instance.viewTable!.appendChild(board);

    TestBed.inject(PiecePicturesService).show(board.identifier, { url: 'blob:board', widthPx: 200, heightPx: 100 });

    expect(pieces.sprites()).toMatchObject([
      { id: `${board.identifier}#face`, widthPx: 200, heightPx: 100, look: { kind: 'picture', url: 'blob:board' } },
      { id: `${board.identifier}#back`, widthPx: 200, heightPx: 100, look: { kind: 'colour', colour: '#336699' } },
    ]);
    expect(pieces.sprites()[1].opacity).toBe(0.6);
  });

  it('turns a piece about the middle of its first sprite lying on its face, on the face it is drawn on', () => {
    const die = dieAt(100, 200);

    expect(pieces.turnAboutOf(die)).toEqual({ surface: 'floor', x: 125, y: 225, height: 1 });
  });

  it('moves the parts of a piece a move moves, about the middle of where it stands', () => {
    const die = dieAt(100, 200);
    const pose = { across: 10, down: 0, out: 0, scale: 2, turnDeg: 90, flipDeg: 0, shown: 1 };
    vi.spyOn(TestBed.inject(PieceMotionsService), 'posesNow').mockReturnValue(
      new Map([[die.identifier, { pose, parts: ['picture'] }]])
    );

    const [frame, picture] = pieces.sprites();

    expect(frame.centre).toEqual({ x: 125, y: 225, z: 1 });
    expect(frame.widthPx).toBe(gridSize);
    expect(picture.centre.x).toBeCloseTo(135, 6);
    expect(picture.centre.y).toBeCloseTo(225, 6);
    expect(picture.widthPx).toBe(gridSize * 2);
    expect(picture.facing).not.toBe('eye');
    if (picture.facing === 'eye') return;
    expect(picture.facing.across.x).toBeCloseTo(0, 6);
    expect(picture.facing.across.y).toBeCloseTo(1, 6);
  });

  it('draws a piece an effect strikes off where it stands for a moment, and where it stands once it is not', () => {
    const die = dieAt(100, 200);
    const jolts = signal<ReadonlyMap<string, EffectJolt>>(new Map([[die.identifier, { x: 6, y: -4, z: 0 }]]));
    Object.defineProperty(TestBed.inject(EffectReactionService), 'jolts', { value: jolts });

    expect(pieces.sprites()[0].centre).toEqual({ x: 131, y: 221, z: 1 });

    jolts.set(new Map());
    expect(pieces.sprites()[0].centre).toEqual({ x: 125, y: 225, z: 1 });
  });

  it('turns a flipping coin over from the side it starts on, whichever it is to land on', () => {
    const coin = Coin.create('coin');
    coin.location = { name: 'table', x: 100, y: 200 };
    coin.face = 'back';
    const pose = { across: 0, down: 0, out: 90, scale: 1.18, turnDeg: 0, flipDeg: 720, shown: 1 };
    vi.spyOn(TestBed.inject(PieceMotionsService), 'posesNow').mockReturnValue(
      new Map([[coin.identifier, { pose, backUp: false }]])
    );

    expect(pieces.coins()).toMatchObject([{ id: coin.identifier, backUp: false, motion: pose }]);
  });

  it('turns a character’s picture with the piece on a table seen from above that shows facing by turning it', () => {
    const table = TableSelecter.instance.viewTable!;
    table.mode2d = true;
    const hero = GameCharacter.create('hero', 1, 'hero.png');
    hero.location = { name: 'table', x: 100, y: 200 };
    hero.rotate = 90;
    vi.spyOn(TestBed.inject(PiecePicturesService), 'pictureOf').mockReturnValue({
      url: 'blob:pedestal',
      widthPx: gridSize,
      heightPx: gridSize,
    });
    const picture = () => pieces.sprites().find((sprite) => sprite.id === `${hero.identifier}#picture`)!;
    expect(picture().turn).toBeUndefined();

    table.facingMark = 'turn';
    TestBed.inject(ObjectChangeService).notifyChanged(table.identifier);

    expect(picture()).toMatchObject({ facing: 'eye', turn: { deg: 90 } });
  });

  describe('a character drawn as a 3D model', () => {
    function knightAt(x: number, y: number): GameCharacter {
      const knight = GameCharacter.create('騎士', 1, '');
      knight.location = { name: 'table', x, y };
      knight.modelIdentifier = 'knight-model';
      knight.modelScale = '2';
      return knight;
    }

    it('draws a character whose model is not held here as its picture', () => {
      const knight = knightAt(100, 200);

      expect(pieces.models()).toEqual([]);
      expect(pieces.sprites().filter((sprite) => sprite.owner === knight.identifier && sprite.hidden)).toEqual([]);
    });

    it('stands the model at the middle of the footprint once its bytes are held, and leaves its picture undrawn but its pedestal drawn', () => {
      vi.spyOn(TestBed.inject(ModelStorage), 'get').mockReturnValue({ isReady: true, url: 'blob:knight' } as never);
      vi.spyOn(TestBed.inject(PiecePicturesService), 'pictureOf').mockReturnValue({
        url: 'blob:pedestal',
        widthPx: gridSize,
        heightPx: gridSize,
      } as never);
      const knight = knightAt(100, 200);

      expect(pieces.models()).toEqual([
        expect.objectContaining({
          owner: knight.identifier,
          url: 'blob:knight',
          foot: { x: 100 + gridSize / 2, y: 200 + gridSize / 2, z: 0 },
          footprintPx: gridSize,
          walking: false,
          model: expect.objectContaining({ identifier: 'knight-model', scale: 2 }),
        }),
      ]);
      const sprites = pieces.sprites().filter((sprite) => sprite.owner === knight.identifier);
      expect(sprites.filter((sprite) => sprite.hidden).length).toBeGreaterThan(0);
      expect(sprites.filter((sprite) => !sprite.hidden).map((sprite) => sprite.id)).toEqual([
        `${knight.identifier}#pedestal`,
      ]);
    });

    it('fits the model inside the size asked for its picture, tipped over and lifted as the picture is', () => {
      vi.spyOn(TestBed.inject(ModelStorage), 'get').mockReturnValue({ isReady: true, url: 'blob:knight' } as never);
      const knight = knightAt(100, 200);
      knight.specifyKomaImageFlag = true;
      knight.komaImageHeight = 250;
      knight.roll = 90;
      knight.altitude = 1;

      expect(pieces.models()[0]).toMatchObject({
        footprintPx: 125,
        heightPx: 250,
        rollDeg: 90,
        pivotPx: gridSize / 2,
        altitudePx: gridSize,
      });
    });

    it('walks while this seat moves it', () => {
      const knight = knightAt(100, 200);
      vi.spyOn(TestBed.inject(ModelStorage), 'get').mockReturnValue({ isReady: true, url: 'blob:knight' } as never);

      TestBed.inject(TransientPlacementService).place(knight.identifier, { surface: 'floor', x: 150, y: 200, z: 0 });

      expect(pieces.models()[0]).toMatchObject({ walking: true, foot: { x: 150 + gridSize / 2 } });
    });

    it('shows the effects laid on its picture on its model, and again as they change', async () => {
      vi.spyOn(TestBed.inject(ModelStorage), 'get').mockReturnValue({ isReady: true, url: 'blob:knight' } as never);
      const knight = knightAt(100, 200);
      expect(pieces.models()[0]).not.toHaveProperty('pictureEffects');

      knight.pictureEffects = 'motion:pulse color:sepia';
      await Promise.resolve();
      expect(pieces.models()[0].pictureEffects).toBe('color:sepia motion:pulse');

      knight.pictureEffects = '';
      await Promise.resolve();
      expect(pieces.models()[0]).not.toHaveProperty('pictureEffects');
    });
  });

  describe('what the master put out of sight', () => {
    let concealment: ConcealmentService;

    beforeEach(() => {
      PeerCursor.createMyCursor().role = PeerRole.GameMaster;
      concealment = TestBed.inject(ConcealmentService);
    });

    afterEach(() => {
      PeerCursor.myCursor = null!;
    });

    it('is drawn faint for the master where it stood, throwing no shadow, and not with what stands on the table', () => {
      const die = dieAt(100, 200);
      const coin = Coin.create('coin');
      coin.location = { name: 'table', x: 300, y: 200 };
      concealment.conceal(die);
      concealment.conceal(coin);

      const faint = pieces.faintSprites();

      expect(pieces.sprites()).toEqual([]);
      expect(pieces.coins()).toEqual([]);
      expect(faint.map((sprite) => sprite.id)).toEqual([`${die.identifier}#frame`, `${die.identifier}#picture`]);
      expect(faint[0].centre).toEqual({ x: 100 + gridSize / 2, y: 200 + gridSize / 2, z: 1 });
      expect(faint.every((sprite) => sprite.opacity === FAINT_OPACITY && sprite.throwsNoShadow)).toBe(true);
      expect(pieces.faintCoins()).toMatchObject([{ id: coin.identifier, faint: true }]);
    });

    it('is drawn as a plate of one colour as big as it, where the page takes the picture of its kind', async () => {
      vi.mocked(TestBed.inject(ImageService).getEmptyOr).mockReturnValue(ImageFile.Empty);
      const table = TableSelecter.instance.viewTable!;
      const note = TextNote.create('メモ', '', 16, 2, 1);
      note.location = { name: 'table', x: 100, y: 200 };
      const mask = GameTableMask.create('霧', 3, 2, 100);
      mask.location = { name: 'table', x: 300, y: 200 };
      const light = LightSource.create('L');
      light.location = { name: 'table', x: 500, y: 200 };
      const board = WhiteBoard.create('板', 4, 2, 1);
      board.location = { name: 'table', x: 100, y: 500 };
      const range = RangeArea.create('射程', 1, 2, 0.5);
      range.type = 'CIRCLE';
      range.location = { name: 'table', x: 600, y: 600 };
      for (const stashed of [mask, light, board]) table.appendChild(stashed);
      for (const thing of [note, mask, light, board, range]) concealment.conceal(thing);
      await Promise.resolve();

      const plates = new Map(
        pieces
          .faintSprites()
          .filter((sprite) => sprite.look.kind === 'colour' && !sprite.id.endsWith('#back'))
          .map((sprite) => [sprite.owner, sprite])
      );

      expect(plates.get(note.identifier)).toMatchObject({ look: { colour: FAINT_PLATE_COLOURS.note }, widthPx: 100 });
      expect(plates.get(mask.identifier)).toMatchObject({ widthPx: 150, heightPx: 100 });
      expect(plates.get(light.identifier)).toMatchObject({ widthPx: gridSize, heightPx: gridSize });
      expect(plates.get(board.identifier)).toMatchObject({ widthPx: 200, heightPx: 100 });
      expect(plates.get(range.identifier)).toMatchObject({ look: { colour: FAINT_PLATE_COLOURS.range } });
      expect([...plates.values()].every((plate) => plate.opacity === FAINT_OPACITY)).toBe(true);
    });

    it('is drawn faint standing on a plate as big as it, as there is no pedestal on the page to take', () => {
      const character = GameCharacter.create('騎士', 2, '');
      character.location = { name: 'table', x: 100, y: 200 };
      concealment.conceal(character);

      const drawn = pieces.faintSprites().filter((sprite) => sprite.owner === character.identifier);

      expect(drawn.map((sprite) => sprite.id)).toEqual([
        `${character.identifier}#pedestal`,
        `${character.identifier}#picture`,
      ]);
      expect(drawn[0]).toMatchObject({
        look: { kind: 'colour', colour: FAINT_PLATE_COLOURS.pedestal },
        widthPx: 2 * gridSize,
        heightPx: 2 * gridSize,
      });
      expect(drawn[1].look).toEqual({ kind: 'picture', url: 'blob:face' });
      expect(drawn.every((sprite) => sprite.opacity === FAINT_OPACITY && sprite.throwsNoShadow)).toBe(true);
    });

    it('is drawn faint for a player only where it is theirs', () => {
      const own = dieAt(100, 200);
      own.owner = 'player';
      const others = dieAt(300, 200);
      concealment.conceal(own);
      concealment.conceal(others);
      PeerCursor.myCursor.role = PeerRole.Player;
      PeerCursor.myCursor.userId = 'player';

      expect(pieces.faintSprites().map((sprite) => sprite.owner)).toEqual([own.identifier, own.identifier]);
    });
  });
});
