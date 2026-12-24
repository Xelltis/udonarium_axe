import { readFileSync } from 'node:fs';

import type { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card, CardState } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { shownImageIdentifier } from '@axe/domain/character/shown-image';
import { Coin } from '@axe/domain/coin/coin';
import { DataElement } from '@axe/domain/data/data-element';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { isReplayBoardSourceAlias, replayBoardKinds } from '@axe/domain/replay/replay-board-kinds';
import {
  buildReplayBoardScene,
  collectBoardAssetIds,
  replayCharactersNamedTo,
} from '@axe/domain/replay/replay-board-view';
import { ReplayDetailLevel, type ReplayViewer } from '@axe/domain/replay/replay-event';
import { interpretObjectChange, isRecordableDraft } from '@axe/domain/replay/replay-interpreter';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { replayPartiesIn } from '@axe/domain/replay/replay-visibility';
import { FloorPicture, laidFloorPicturesOf, MAX_FLOOR_PICTURES } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { stealthOpacityOf } from '@axe/domain/tabletop/stealth-sight';
import type { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { DoorStyle, Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { VisionType } from '@axe/domain/tabletop/vision-types';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

function table(identifier: string, overrides: Record<string, unknown> = {}): ReplayObjectSnapshot {
  return {
    identifier,
    aliasName: 'game-table',
    syncData: {
      attributes: { width: 30, height: 20, gridSize: 40, imageIdentifier: `top-${identifier}`, ...overrides },
    },
  };
}

function selecter(viewTableIdentifier: string): ReplayObjectSnapshot {
  return { identifier: 'TableSelecter', aliasName: 'TableSelecter', syncData: { attributes: { viewTableIdentifier } } };
}

function piece(identifier: string, aliasName: string, attributes: Record<string, unknown> = {}): ReplayObjectSnapshot {
  return {
    identifier,
    aliasName,
    syncData: { attributes: { location: { name: 'table', x: 100, y: 200 }, posZ: 0, ...attributes } },
  };
}

function data(identifier: string, parent: string, name: string, value: unknown): ReplayObjectSnapshot {
  return { identifier, aliasName: 'data', syncData: { value, parentIdentifier: parent, attributes: { name } } };
}

describe('buildReplayBoardScene()', () => {
  it('returns the size and the picture of the table in use', () => {
    const scene = buildReplayBoardScene([table('t1'), table('t2'), selecter('t2')])!;

    expect(scene).toMatchObject({ width: 30, height: 20, gridSize: 40, imageIdentifier: 'top-t2' });
  });

  it('falls back to the first table when none is', () => {
    expect(buildReplayBoardScene([table('t1'), table('t2')])?.imageIdentifier).toBe('top-t1');
  });

  it('builds no board without a table', () => {
    expect(buildReplayBoardScene([piece('c1', 'character')])).toBeNull();
  });

  it('returns the pieces on the table, each with where it stands', () => {
    const scene = buildReplayBoardScene([
      table('t1'),
      piece('c1', 'character', { location: { name: 'table', x: 120, y: 80 }, posZ: 5, rotate: 90 }),
      data('d1', 'c1', 'common', ''),
      data('d2', 'd1', 'name', '盗賊'),
      data('d3', 'd1', 'size', 2),
      data('d4', 'c1', 'image', ''),
      data('d5', 'd4', 'imageIdentifier', 'img-1'),
    ])!;

    expect(scene.pieces).toEqual([
      {
        identifier: 'c1',
        aliasName: 'character',
        x: 120,
        y: 80,
        z: 5,
        size: 2,
        rotate: 90,
        name: '盗賊',
        imageIdentifier: 'img-1',
        shape: 'figure',
        width: 2,
        height: 2,
        showsName: true,
        isConcealed: false,
        color: '',
        title: '',
        text: '',
        formatted: false,
        words: null,
        count: 0,
        openCells: [],
        tile: null,
        elevation: 0,
        view: 3,
        door: null,
        sideImageIdentifier: '',
        opacity: 1,
        pictureEffects: '',
      },
    ]);
  });

  it('leaves a piece that is put away off the board', () => {
    const scene = buildReplayBoardScene([
      table('t1'),
      piece('c1', 'character', { location: { name: 'stand', x: 0, y: 0 } }),
      piece('c2', 'character'),
    ])!;

    expect(scene.pieces.map((one) => one.identifier)).toEqual(['c2']);
  });

  it('leaves off anything shared that is not a piece', () => {
    const scene = buildReplayBoardScene([table('t1'), piece('m1', 'chat'), piece('c1', 'card')])!;
    expect(scene.pieces.map((one) => one.identifier)).toEqual(['c1']);
  });

  it('stacks them by height and then by depth', () => {
    const scene = buildReplayBoardScene([
      table('t1'),
      piece('a', 'character', { location: { name: 'table', x: 0, y: 300 }, posZ: 0 }),
      piece('b', 'character', { location: { name: 'table', x: 0, y: 100 }, posZ: 0 }),
      piece('c', 'character', { location: { name: 'table', x: 0, y: 0 }, posZ: 9 }),
    ])!;

    expect(scene.pieces.map((one) => one.identifier)).toEqual(['b', 'a', 'c']);
  });

  it('reads a piece with no size as one cell', () => {
    const scene = buildReplayBoardScene([table('t1'), piece('c1', 'character')])!;
    expect(scene.pieces[0].size).toBe(1);
  });

  it('falls back to the defaults for a value it cannot read', () => {
    const scene = buildReplayBoardScene([
      table('t1', { width: 'ひろい', height: null, gridSize: 0 }),
      piece('c1', 'character', { location: { name: 'table', x: 'よこ', y: 10 } }),
    ])!;

    expect(scene).toMatchObject({ width: 20, height: 20, gridSize: 1 });
    expect(scene.pieces[0].x).toBe(0);
  });
});

describe('which table a piece is on', () => {
  it('leaves the terrain of another table off the one in view', () => {
    const wall = {
      ...piece('w1', 'terrain'),
      syncData: { ...piece('w1', 'terrain').syncData, parentIdentifier: 't1' },
    };
    const scene = buildReplayBoardScene([table('t1'), table('t2'), selecter('t2'), wall, piece('c1', 'character')])!;

    expect(scene.pieces.map((one) => one.identifier)).toEqual(['c1']);
  });
});

describe('what the game master has put out of sight', () => {
  it.each(['terrain', 'table-mask', 'light-source'])(
    'draws no %s kept under the place a table keeps such things',
    (kind) => {
      const kept = {
        ...piece('k1', kind),
        syncData: { ...piece('k1', kind).syncData, parentIdentifier: 'stash-of-t1' },
      };
      const hung = { ...piece('h1', kind), syncData: { ...piece('h1', kind).syncData, parentIdentifier: 't1' } };

      const scene = buildReplayBoardScene([table('t1'), selecter('t1'), kept, hung])!;

      expect(scene.pieces.map((one) => one.identifier)).toEqual(['h1']);
    }
  );

  it('draws a light saved before lights belonged to a table, which hangs under nothing', () => {
    const scene = buildReplayBoardScene([table('t1'), selecter('t1'), piece('l1', 'light-source')])!;

    expect(scene.pieces.map((one) => one.identifier)).toEqual(['l1']);
  });
});

describe('the dark', () => {
  const dark = [table('t1', { darknessEnabled: true, darknessLevel: 1 }), selecter('t1'), piece('c1', 'character')];

  it('hides a figure a guest could not see in the dark', () => {
    expect(buildReplayBoardScene(dark, { userId: '', role: PeerRole.Guest })!.pieces).toEqual([]);
  });

  it('shows it to the game master', () => {
    expect(buildReplayBoardScene(dark, { userId: 'gm', role: PeerRole.GameMaster })!.pieces).toHaveLength(1);
  });

  it('shows every figure where the table is not dark', () => {
    expect(
      buildReplayBoardScene([table('t1'), piece('c1', 'character')], { userId: '', role: PeerRole.Guest })!.pieces
    ).toHaveLength(1);
  });
});

describe('collectBoardAssetIds()', () => {
  it('returns the pictures of the table and the pieces together', () => {
    const scene = buildReplayBoardScene([
      table('t1', { backgroundImageIdentifier: 'bg-1' }),
      piece('c1', 'character'),
      data('d4', 'c1', 'image', ''),
      data('d5', 'd4', 'imageIdentifier', 'img-1'),
    ]);

    expect(collectBoardAssetIds(scene)).toEqual(['top-t1', 'bg-1', 'img-1', '']);
  });

  it('returns nothing without a board', () => {
    expect(collectBoardAssetIds(null)).toEqual([]);
  });
});

describe('built from real pieces', () => {
  const mine: GameObject[] = [];

  afterEach(() => {
    for (const object of mine.splice(0)) ObjectStore.instance.remove(object);
  });

  function keep<T extends GameObject>(object: T): T {
    mine.push(object);
    return object;
  }

  /** Only what this test made is copied, so it does not mix with another watching the same table. */
  function snapshotStore(root: GameObject): ReplayObjectSnapshot[] {
    const wanted = new Set(mine.map((object) => object.identifier));
    const visited = new Set<string>();
    const descend = (identifier: string): void => {
      if (visited.has(identifier)) return;
      visited.add(identifier);
      for (const object of ObjectStore.instance.getObjects()) {
        const parent = String((object.toContext().syncData as Record<string, unknown>)['parentIdentifier'] ?? '');
        if (parent !== identifier) continue;
        wanted.add(object.identifier);
        descend(object.identifier);
      }
    };
    for (const identifier of [root.identifier, ...wanted]) descend(identifier);

    return ObjectStore.instance
      .getObjects()
      .filter((object) => wanted.has(object.identifier))
      .map((object) => {
        const context = object.toContext();
        return {
          identifier: context.identifier,
          aliasName: context.aliasName,
          syncData: context.syncData as Record<string, unknown>,
        };
      });
  }

  it('reads the name, the picture and the size off a real character', () => {
    const table = keep(new GameTable('board-view-table'));
    table.width = 12;
    table.height = 8;
    table.gridSize = 50;
    ObjectStore.instance.add(table, false);

    const character = keep(GameCharacter.create('盗賊', 2, 'img-1'));
    character.location.x = 150;
    character.location.y = 100;

    const scene = buildReplayBoardScene(snapshotStore(character))!;
    const piece = scene.pieces.find((one) => one.identifier === character.identifier)!;

    expect(scene).toMatchObject({ width: 12, height: 8, gridSize: 50 });
    expect(piece).toMatchObject({ name: '盗賊', imageIdentifier: 'img-1', size: 2, x: 150, y: 100 });
  });

  describe('each kind of piece', () => {
    function onTable<T extends GameObject & { location: { name: string; x: number; y: number } }>(object: T): T {
      object.location.name = 'table';
      object.location.x = 50;
      object.location.y = 50;
      return keep(object);
    }

    function pieceOf(root: GameObject) {
      return buildReplayBoardScene(snapshotStore(root), guest)!.pieces.find(
        (one) => one.identifier === root.identifier
      )!;
    }

    /** A block, a cover or a light hung under the table, as the table holds one it draws. */
    function hungOnTable<T extends TabletopObject>(object: T): T {
      table.appendChild(object);
      return onTable(object);
    }

    const guest = { userId: 'guest', role: PeerRole.Guest };
    let table: GameTable;

    beforeEach(() => {
      table = keep(new GameTable('board-view-shapes'));
      ObjectStore.instance.add(table, false);
    });

    it('shows the back of a card lying face down, and its front once turned up', () => {
      const card = onTable(Card.create('ace', 'front-1', 'back-1'));
      card.state = CardState.BACK;
      expect(pieceOf(card)).toMatchObject({ shape: 'card', imageIdentifier: 'back-1', width: 2, height: 0 });

      card.state = CardState.FRONT;
      expect(pieceOf(card).imageIdentifier).toBe('front-1');
    });

    it('shows the top card of a pile, and how many it holds', () => {
      const pile = onTable(CardStack.create('deck'));
      pile.putOnTop(keep(Card.create('two', 'front-2', 'back-2')));
      pile.putOnTop(keep(Card.create('one', 'front-1', 'back-1')));

      expect(pieceOf(pile)).toMatchObject({ shape: 'card', imageIdentifier: 'front-1', count: 2 });
    });

    it('shows the face a die was rolled to, by its picture and its number', () => {
      const die = onTable(DiceSymbol.create('d6', DiceType.D6, 1));
      die.imageDataElement!.getFirstElementByName('4')!.value = 'face-4';
      die.face = '4';

      expect(pieceOf(die)).toMatchObject({ shape: 'die', imageIdentifier: 'face-4', text: '4', isConcealed: false });
    });

    it('keeps the face of a die rolled in secret from anyone but its owner', () => {
      const die = onTable(DiceSymbol.create('d6', DiceType.D6, 1));
      die.imageDataElement!.getFirstElementByName('4')!.value = 'face-4';
      die.face = '4';
      die.owner = 'alice';

      expect(pieceOf(die)).toMatchObject({ imageIdentifier: '', text: '', isConcealed: true });
    });

    it('shows the side a coin landed on', () => {
      const coin = onTable(Coin.create('coin'));
      coin.imageDataElement!.getFirstElementByName('back')!.value = 'coin-back';
      coin.face = 'back';

      expect(pieceOf(coin)).toMatchObject({ shape: 'coin', imageIdentifier: 'coin-back' });
    });

    it('covers as much of the table as a terrain spreads over', () => {
      const terrain = hungOnTable(Terrain.create('wall', 3, 2, 1, 'wall-img', 'floor-img'));

      expect(pieceOf(terrain)).toMatchObject({ shape: 'terrain', width: 3, height: 2, imageIdentifier: 'floor-img' });
    });

    it('fills a mask with its colour and leaves its scratched cells open', () => {
      const mask = hungOnTable(GameTableMask.create('fog', 4, 3, 100));
      mask.paintColor('#223344');
      mask.scratchedGrids = '0:0,1:2';

      expect(pieceOf(mask)).toMatchObject({ shape: 'mask', width: 4, height: 3, color: '#223344' });
      expect(pieceOf(mask).openCells).toEqual(['0:0', '1:2']);
    });

    it('reads the title and the text of a note', () => {
      const note = onTable(TextNote.create('memo', 'the door is locked', 16, 3, 2));

      expect(pieceOf(note)).toMatchObject({ shape: 'note', title: 'memo', text: 'the door is locked', width: 3 });
    });

    it('reads whether a note is drawn with formatting, as typed for one that never said', () => {
      const note = onTable(TextNote.create('memo', '# door', 16, 3, 2));
      expect(pieceOf(note).formatted).toBe(false);

      note.isFormatted = true;
      expect(pieceOf(note)).toMatchObject({ shape: 'note', text: '# door', formatted: true });
    });

    it('reads a dungeon wall: its picture laid a cell to a tile, how tall it stands, which faces show', () => {
      const wall = hungOnTable(Terrain.create('wall', 4, 1, 3, 'bricks', 'cobbles'));
      wall.isTiledTexture = true;
      wall.mode = TerrainViewState.ALL;

      expect(pieceOf(wall)).toMatchObject({
        imageIdentifier: 'cobbles',
        tile: { wide: 1, high: 1 },
        elevation: 3,
        view: 3,
        door: null,
      });
    });

    it('reads how many cells a tile of a dungeon wall spans, a wall saved before it could say reading one', () => {
      const wall = hungOnTable(Terrain.create('wall', 4, 1, 3, 'bricks', 'cobbles'));
      wall.isTiledTexture = true;
      wall.tileCellsWide = 2;
      wall.tileCellsHigh = 3;
      const plain = hungOnTable(Terrain.create('plain', 1, 1, 1, 'bricks', 'cobbles'));
      plain.isTiledTexture = true;
      (plain as unknown as { tileCellsWide: string }).tileCellsWide = '';

      expect(pieceOf(wall).tile).toEqual({ wide: 2, high: 3 });
      expect(pieceOf(plain).tile).toEqual({ wide: 1, high: 1 });
    });

    it('reads a door, how it opens and whether it stands open', () => {
      const door = hungOnTable(Terrain.create('door', 1, 0.2, 3, 'door', 'door'));
      door.doorStyle = DoorStyle.SWING;
      door.isDoorOpen = true;

      expect(pieceOf(door).door).toEqual({ style: 'swing', open: true, mirrored: false });
    });

    it('reads a light, its picture and its colour', () => {
      const light = hungOnTable(LightSource.create('torch'));
      light.imageDataElement!.getFirstElementByName('imageIdentifier')!.value = 'torch-img';
      light.lightColor = '#ffaa33';

      expect(pieceOf(light)).toMatchObject({ shape: 'light', imageIdentifier: 'torch-img', color: '#ffaa33' });
    });

    it('leaves a real piece in stealth, and a real part of it, off the board a guest sees', () => {
      const body = onTable(GameCharacter.create('boss', 1, 'img-boss'));
      body.owner = 'gm-user';
      body.stealth = '1';
      const arm = onTable(GameCharacter.create('arm', 1, 'img-arm'));
      arm.ridingOn = body.identifier;
      arm.rideSeat = 'part';
      const drawn = () => buildReplayBoardScene(snapshotStore(body), guest)!.pieces.map((one) => one.identifier);

      expect(drawn()).toEqual([]);
      body.stealth = '';
      expect(drawn().sort()).toEqual([arm.identifier, body.identifier].sort());
    });

    it('draws a real piece on a bench of the table in view alone, and for nobody on one only the master sees', () => {
      const waits = onTable(GameCharacter.create('guard', 1, 'img-guard'));
      const drawnOn = (held: GameTable, name = 'table') => {
        const bench = keep(WhiteBoard.create('bench', 6, 1, 0.2));
        bench.place = 'bench';
        held.appendChild(bench);
        waits.location = { name, x: 50, y: 50, bench: bench.identifier };
        return buildReplayBoardScene(snapshotStore(waits), guest)!.pieces.map((one) => one.identifier);
      };
      const another = keep(new GameTable('board-view-another'));
      ObjectStore.instance.add(another, false);

      expect(drawnOn(table)).toEqual([waits.identifier]);
      expect(drawnOn(another)).toEqual([]);
      expect(drawnOn(table, 'concealed')).toEqual([]);
    });

    it('draws a real piece on a bench another table holds where the bench is set on every table', () => {
      const waits = onTable(GameCharacter.create('guard', 1, 'img-guard'));
      const another = keep(new GameTable('board-view-every'));
      ObjectStore.instance.add(another, false);
      const bench = keep(WhiteBoard.create('bench', 6, 1, 0.2));
      bench.place = 'bench';
      another.appendChild(bench);
      waits.location = { name: 'table', x: 50, y: 50, bench: bench.identifier };
      const drawn = () => buildReplayBoardScene(snapshotStore(waits), guest)!.pieces.map((one) => one.identifier);

      expect(drawn()).toEqual([]);
      bench.standsOnEveryTable = true;
      expect(drawn()).toEqual([waits.identifier]);
    });

    it('leaves a real block of glass off the board a guest sees, and draws it for the game master', () => {
      const wall = hungOnTable(Terrain.create('wall', 1, 1, 1, 'bricks', 'cobbles'));
      const drawnFor = (viewer: ReplayViewer) =>
        buildReplayBoardScene(snapshotStore(wall), viewer)!.pieces.map((one) => one.identifier);
      expect(drawnFor(guest)).toEqual([wall.identifier]);

      wall.clearFaceImages();
      expect(wall.hasFaceImage).toBe(false);
      expect(drawnFor(guest)).toEqual([]);
      expect(drawnFor({ userId: 'gm', role: PeerRole.GameMaster })).toEqual([wall.identifier]);
    });

    it('leaves a piece kept to the game master off the board a guest sees', () => {
      const character = onTable(GameCharacter.create('boss', 1, 'img-boss'));
      character.disclosureMode = 'gm';

      const snapshots = snapshotStore(character);
      expect(buildReplayBoardScene(snapshots, guest)!.pieces).toEqual([]);
      expect(buildReplayBoardScene(snapshots, { userId: 'gm', role: PeerRole.GameMaster })!.pieces).toHaveLength(1);
    });
  });

  it('draws a real figure by the very picture the table shows it by', () => {
    ObjectStore.instance.add(keep(new GameTable('board-view-icon')), false);
    const character = keep(GameCharacter.create('盗賊', 1, 'img-1'));
    character.imageDataElement!.appendChild(keep(DataElement.create('imageIdentifier', 'img-2')));
    character.imageDataElement!.appendChild(keep(DataElement.create('imageIdentifier', 'img-3')));
    expect(character.showPicture(1)).toBe(true);

    const shown = shownImageIdentifier(character.imageDataElement, character.detailDataElement);
    const scene = buildReplayBoardScene(snapshotStore(character))!;

    expect(shown).toBe('img-2');
    expect(scene.pieces.find((one) => one.identifier === character.identifier)?.imageIdentifier).toBe(shown);
  });

  it('stops the sight of a real piece at a real wall in the dark, as the table does', () => {
    const table = keep(new GameTable('board-view-dark'));
    table.width = 20;
    table.height = 10;
    table.gridSize = 50;
    table.darknessEnabled = true;
    table.darknessLevel = 1;
    ObjectStore.instance.add(table, false);
    const wall = keep(Terrain.create('wall', 1, 10, 3, 'bricks', 'cobbles'));
    table.appendChild(wall);
    wall.location.name = 'table';
    wall.location.x = 500;
    wall.location.y = 0;
    const scout = keep(GameCharacter.create('scout', 1, ''));
    scout.owner = 'alice';
    scout.visionType = VisionType.DARKVISION;
    scout.visionRange = 20;
    scout.location.x = 100;
    scout.location.y = 250;
    const monster = keep(GameCharacter.create('monster', 1, ''));
    monster.owner = 'gm-user';
    monster.location.x = 800;
    monster.location.y = 250;
    const board = [...snapshotStore(table), cursor('alice', PeerRole.Player), cursor('gm-user', PeerRole.GameMaster)];

    const alice = drawnFor(board, { userId: 'alice', role: PeerRole.Player });
    expect(alice).toContain(scout.identifier);
    expect(alice).not.toContain(monster.identifier);
    expect(drawnFor(board, THE_GM)).toContain(monster.identifier);
  });

  it('lays the very pictures the table lays, choosing them before any is left off the floor', () => {
    const table = keep(new GameTable('board-view-many'));
    table.gridSize = 50;
    ObjectStore.instance.add(table, false);
    const pictures = Array.from({ length: MAX_FLOOR_PICTURES + 2 }, (_, at) => {
      const picture = keep(
        FloorPicture.create(`rug ${at}`, `rug-img-${at}`, 1, 1, `rug-${String(at).padStart(2, '0')}`)
      );
      picture.zindex = at;
      table.appendChild(picture);
      return picture;
    });
    for (const front of pictures.slice(-2)) front.location.name = 'graveyard';

    const laidByTheTable = laidFloorPicturesOf(table.floorPictures)
      .filter((picture) => picture.location.name === 'table')
      .map((picture) => picture.identifier);
    const laidByTheReplay = buildReplayBoardScene(snapshotStore(table))!.floorPictures.map((one) => one.identifier);

    expect(laidByTheTable).toHaveLength(MAX_FLOOR_PICTURES - 2);
    expect(laidByTheReplay.sort()).toEqual([...laidByTheTable].sort());
  });

  it('leaves a real character that is put away off the board', () => {
    ObjectStore.instance.add(keep(new GameTable('board-view-empty')), false);
    const character = keep(GameCharacter.create('盗賊', 1, 'img-1'));
    character.setLocation('stand');

    const scene = buildReplayBoardScene(snapshotStore(character))!;
    expect(scene.pieces.some((one) => one.identifier === character.identifier)).toBe(false);
  });

  it('lays real pictures on the floor apart from the pieces, back to front, as large, turned and opaque as each says', () => {
    const table = keep(new GameTable('board-view-floor'));
    table.gridSize = 50;
    ObjectStore.instance.add(table, false);
    const rug = keep(FloorPicture.create('rug', 'rug-img', 3, 2));
    rug.location.x = 100;
    rug.location.y = 50;
    rug.rotate = 30;
    rug.zindex = 2;
    rug.opacityPercent = 40;
    const map = keep(FloorPicture.create('map', 'map-img', 20, 20));
    map.zindex = 1;
    table.appendChild(rug);
    table.appendChild(map);

    const scene = buildReplayBoardScene(snapshotStore(table))!;

    expect(scene.pieces).toEqual([]);
    expect(scene.floorPictures.map((one) => one.identifier)).toEqual([map.identifier, rug.identifier]);
    expect(scene.floorPictures[1]).toMatchObject({
      shape: 'floor-picture',
      imageIdentifier: 'rug-img',
      x: 100,
      y: 50,
      width: rug.width,
      height: rug.height,
      rotate: 30,
      opacity: rug.opacity,
    });
    expect(rug.opacity).toBeCloseTo(0.4, 5);
    expect(collectBoardAssetIds(scene)).toEqual(expect.arrayContaining(['rug-img', 'map-img']));
  });
});

describe('the pictures laid on the floor', () => {
  const rug = (identifier: string, attributes: Record<string, unknown> = {}): ReplayObjectSnapshot[] => [
    under(piece(identifier, 'floor-picture', attributes), 't1'),
    data(`${identifier}-common`, identifier, 'common', ''),
    data(`${identifier}-width`, `${identifier}-common`, 'width', 6),
    data(`${identifier}-height`, `${identifier}-common`, 'height', 2),
    data(`${identifier}-img`, identifier, 'image', ''),
    data(`${identifier}-pic`, `${identifier}-img`, 'imageIdentifier', `${identifier}-pic`),
  ];

  it('draws one that reaches ground the party sees for a guest, and not one wholly under the fog', () => {
    const board = (x: number) => [
      table('t1', { fogEnabled: true, fogMode: 'hard', width: 20, height: 20 }),
      selecter('t1'),
      cursor('alice', PeerRole.Player),
      piece('scout', 'character', {
        owner: 'alice',
        visionRange: 2,
        location: { name: 'table', x: 40, y: 40, surface: 'floor' },
      }),
      ...rug('rug', { location: { name: 'table', x, y: 0 } }),
    ];

    expect(drawnFor(board(80), A_GUEST)).toContain('rug');
    expect(drawnFor(board(600), A_GUEST)).not.toContain('rug');
    expect(drawnFor(board(600), THE_GM)).toContain('rug');
  });

  it('lays for a seat only what the table lays, choosing before the fog keeps any of them from it', () => {
    const near = (at: number) => rug(`r${String(at).padStart(2, '0')}`, { location: { name: 'table', x: 40, y: 40 } });
    const far = (at: number) =>
      rug(`r${String(at).padStart(2, '0')}`, { zindex: 1, location: { name: 'table', x: 600, y: 600 } });
    const board = [
      table('t1', { fogEnabled: true, fogMode: 'hard', width: 20, height: 20 }),
      selecter('t1'),
      cursor('alice', PeerRole.Player),
      piece('scout', 'character', {
        owner: 'alice',
        visionRange: 2,
        location: { name: 'table', x: 40, y: 40, surface: 'floor' },
      }),
      ...Array.from({ length: MAX_FLOOR_PICTURES }, (_, at) => near(at)).flat(),
      ...far(MAX_FLOOR_PICTURES).flat(),
      ...far(MAX_FLOOR_PICTURES + 1),
    ];
    const laid = (viewer: ReplayViewer) =>
      buildReplayBoardScene(board, viewer)!.floorPictures.map((one) => one.identifier);

    expect(laid(THE_GM)).toHaveLength(MAX_FLOOR_PICTURES);
    expect(laid(THE_GM)).not.toContain('r00');
    expect(laid(A_GUEST)).toEqual(laid(THE_GM).filter((identifier) => identifier < `r${MAX_FLOOR_PICTURES}`));
    expect(laid(A_GUEST)).not.toContain('r00');
  });

  it('lays no more than a table lays, those in front kept, and draws none of them that shows nothing', () => {
    const many = Array.from({ length: 66 }, (_, at) => rug(`r${String(at).padStart(2, '0')}`)).flat();
    const unseen = [...rug('clear', { zindex: 1 }), resource('clear-opacity', 'clear-common', 'opacity', 0)];

    const laid = buildReplayBoardScene([table('t1'), selecter('t1'), ...many, ...unseen])!.floorPictures;

    expect(laid).toHaveLength(63);
    expect(laid[0].identifier).toBe('r03');
    expect(laid.map((one) => one.identifier)).not.toContain('clear');
  });
});

function cursor(userId: string, role: string): ReplayObjectSnapshot {
  return { identifier: `cursor-${userId}`, aliasName: 'PeerCursor', syncData: { userId, role } };
}

function under(snapshot: ReplayObjectSnapshot, parentIdentifier: string): ReplayObjectSnapshot {
  return { ...snapshot, syncData: { ...snapshot.syncData, parentIdentifier } };
}

function ordered(snapshot: ReplayObjectSnapshot, majorIndex: number): ReplayObjectSnapshot {
  return { ...snapshot, syncData: { ...snapshot.syncData, majorIndex } };
}

function resource(identifier: string, parent: string, name: string, currentValue: unknown): ReplayObjectSnapshot {
  return {
    identifier,
    aliasName: 'data',
    syncData: { value: 9, parentIdentifier: parent, attributes: { name, type: 'numberResource', currentValue } },
  };
}

/** What the board draws for a seat: the pieces standing on it, and the pictures laid on its floor. */
function drawnFor(board: readonly ReplayObjectSnapshot[], viewer: ReplayViewer): string[] {
  const scene = buildReplayBoardScene(board, viewer)!;
  return [...scene.pieces, ...scene.floorPictures].map((one) => one.identifier);
}

const A_GUEST: ReplayViewer = { userId: '', role: PeerRole.Guest };
const THE_GM: ReplayViewer = { userId: 'gm-user', role: PeerRole.GameMaster };

describe('what the board keeps from whoever the video is for', () => {
  /** A table in view with the game master and two players in the room. */
  const room = (overrides: Record<string, unknown> = {}) => [
    table('t1', overrides),
    selecter('t1'),
    cursor('gm-user', PeerRole.GameMaster),
    cursor('alice', PeerRole.Player),
    cursor('bob', PeerRole.Player),
  ];

  /** A piece `k` of a kind out on the table, shown to anyone, with what else it needs to be: a block its picture. */
  const shown = (kind: string, attributes: Record<string, unknown> = {}): ReplayObjectSnapshot[] => {
    const placed = piece('k', kind, attributes);
    switch (kind) {
      case 'terrain':
        return [under(placed, 't1'), data('k-img', 'k', 'image', ''), data('k-wall', 'k-img', 'wall', 'bricks')];
      case 'table-mask':
      case 'light-source':
        return [under(placed, 't1')];
      case 'floor-picture':
        return [under(placed, 't1'), data('k-img', 'k', 'image', ''), data('k-pic', 'k-img', 'imageIdentifier', 'rug')];
      default:
        return [placed];
    }
  };

  /** A way the table keeps a piece of a kind from a guest: the board with `k` kept so, and the same board without. */
  interface Kept {
    readonly kept: readonly ReplayObjectSnapshot[];
    readonly shown: readonly ReplayObjectSnapshot[];
  }

  const putAway = (kind: string): Kept => ({
    kept: [...room(), ...shown(kind, { location: { name: 'graveyard', x: 100, y: 200 } })],
    shown: [...room(), ...shown(kind)],
  });
  const putOutOfSight = (kind: string): Kept => ({
    kept: [...room(), ...shown(kind, { location: { name: 'concealed', x: 100, y: 200 } })],
    shown: [...room(), ...shown(kind)],
  });
  const keptToTheMaster = (kind: string): Kept => ({
    kept: [...room(), ...shown(kind, { disclosureMode: 'gm' })],
    shown: [...room(), ...shown(kind)],
  });
  const keptInTheStash = (kind: string): Kept => ({
    kept: [...room(), ...shown(kind).map((one) => (one.identifier === 'k' ? under(one, 'stash-of-t1') : one))],
    shown: [...room(), ...shown(kind)],
  });
  const underTheFog = (kind: string, attributes: Record<string, unknown> = {}): Kept => ({
    kept: [...room({ fogEnabled: true, fogMode: 'hard' }), ...shown(kind, attributes)],
    shown: [...room(), ...shown(kind, attributes)],
  });
  const following = (place: string): Kept => ({
    kept: [
      ...room(),
      ...shown('light-source', { followingCharacterIdentifier: 'c1' }),
      piece('c1', 'character', { location: { name: place, x: 100, y: 200 } }),
    ],
    shown: [...room(), ...shown('light-source', { followingCharacterIdentifier: 'c1' }), piece('c1', 'character')],
  });

  /** Every way the table keeps each kind the board draws from a guest. A kind the board draws must be here. */
  const KEPT_FROM_A_GUEST: Readonly<Record<string, Readonly<Record<string, Kept>>>> = {
    character: {
      'put away': putAway('character'),
      'put out of sight': putOutOfSight('character'),
      'kept to the game master': keptToTheMaster('character'),
      'in stealth': {
        kept: [...room(), ...shown('character', { owner: 'gm-user', stealth: '1' })],
        shown: [...room(), ...shown('character', { owner: 'gm-user' })],
      },
      'a part of a body in stealth': {
        kept: [
          ...room(),
          ...shown('character', { ridingOn: 'body', rideSeat: 'part' }),
          piece('body', 'character', { owner: 'gm-user', stealth: '1' }),
        ],
        shown: [
          ...room(),
          ...shown('character', { ridingOn: 'body', rideSeat: 'part' }),
          piece('body', 'character', { owner: 'gm-user' }),
        ],
      },
      'in the dark': {
        kept: [...room({ darknessEnabled: true, darknessLevel: 1 }), ...shown('character')],
        shown: [...room(), ...shown('character')],
      },
      'under the fog': underTheFog('character', { owner: 'gm-user' }),
    },
    card: {
      'put away': putAway('card'),
      'put out of sight': putOutOfSight('card'),
      'kept to the game master': keptToTheMaster('card'),
      'held in a pile on the table': {
        kept: [
          ...room(),
          piece('deck', 'card-stack'),
          {
            identifier: 'root',
            aliasName: 'data',
            syncData: { parentIdentifier: 'deck', attributes: { name: 'cardRoot' } },
          },
          under(piece('k', 'card'), 'root'),
        ],
        shown: [...room(), piece('k', 'card')],
      },
      'under the fog': underTheFog('card'),
    },
    'card-stack': {
      'put away': putAway('card-stack'),
      'put out of sight': putOutOfSight('card-stack'),
      'under the fog': underTheFog('card-stack'),
    },
    terrain: {
      'put out of sight': putOutOfSight('terrain'),
      'kept where its table keeps what is out of sight': keptInTheStash('terrain'),
      'of glass': {
        kept: [...room(), ...shown('terrain').filter((one) => one.identifier !== 'k-wall')],
        shown: [...room(), ...shown('terrain')],
      },
      'under the fog': underTheFog('terrain'),
    },
    'table-mask': {
      'put out of sight': putOutOfSight('table-mask'),
      'kept where its table keeps what is out of sight': keptInTheStash('table-mask'),
    },
    'text-note': {
      'put away': putAway('text-note'),
      'put out of sight': putOutOfSight('text-note'),
      'kept to the game master': keptToTheMaster('text-note'),
      'under the fog': underTheFog('text-note'),
    },
    'dice-symbol': {
      'put away': putAway('dice-symbol'),
      'put out of sight': putOutOfSight('dice-symbol'),
      'kept to the game master': keptToTheMaster('dice-symbol'),
      'under the fog': underTheFog('dice-symbol'),
    },
    coin: {
      'put away': putAway('coin'),
      'put out of sight': putOutOfSight('coin'),
      'under the fog': underTheFog('coin'),
    },
    'light-source': {
      'put out of sight': putOutOfSight('light-source'),
      'kept where its table keeps what is out of sight': keptInTheStash('light-source'),
      'following a piece put away': following('graveyard'),
      'following a piece put out of sight': following('concealed'),
      'under the fog': underTheFog('light-source'),
    },
    'floor-picture': {
      'put out of sight': putOutOfSight('floor-picture'),
      'kept where its table keeps what is out of sight': keptInTheStash('floor-picture'),
      'under the fog': underTheFog('floor-picture'),
    },
  };

  /** The ways that take a piece off the board for everyone, the game master too, as it is not out on the table in view. */
  const OFF_THE_BOARD_FOR_ALL: ReadonlySet<string> = new Set([
    'put away',
    'put out of sight',
    'kept where its table keeps what is out of sight',
    'held in a pile on the table',
    'following a piece put away',
    'following a piece put out of sight',
  ]);

  it('says how the table keeps each kind the board draws', () => {
    expect(Object.keys(KEPT_FROM_A_GUEST).sort()).toEqual([...replayBoardKinds()].sort());
  });

  const ways = Object.entries(KEPT_FROM_A_GUEST).flatMap(([kind, kept]) =>
    Object.entries(kept).map(([reason, boards]) => [kind, reason, boards] as const)
  );

  it.each(ways)('leaves a %s %s off the board a guest sees', (_kind, _reason, boards) => {
    expect(drawnFor(boards.shown, A_GUEST)).toContain('k');
    expect(drawnFor(boards.kept, A_GUEST)).not.toContain('k');
  });

  const keptBySeat = ways.filter(([, reason]) => !OFF_THE_BOARD_FOR_ALL.has(reason));

  it.each(keptBySeat)('draws a %s %s for the game master, as ever', (_kind, _reason, boards) => {
    expect(drawnFor(boards.kept, THE_GM)).toContain('k');
  });

  const keptCharacters = ways.filter(([kind]) => kind === 'character');

  it.each(keptCharacters)(
    'does not name a %s %s to a guest, unless it is off the table and kept by nothing else',
    (_kind, reason, boards) => {
      const named = buildReplayBoardScene(boards.kept, A_GUEST)!.named;
      expect(named.has('k')).toBe(reason === 'put away');
      expect(buildReplayBoardScene(boards.shown, A_GUEST)!.named.has('k')).toBe(true);
      expect(buildReplayBoardScene(boards.kept, THE_GM)!.named.has('k')).toBe(true);
    }
  );
});

describe('what the board stands under a table', () => {
  const board = (kind: string, parentIdentifier: string) => [
    table('t1'),
    selecter('t1'),
    cursor('gm-user', PeerRole.GameMaster),
    parentIdentifier ? under(piece('k', kind), parentIdentifier) : piece('k', kind),
  ];

  it.each(['terrain', 'table-mask'])('draws a %s only hanging under the table in view, as the table does', (kind) => {
    expect(drawnFor(board(kind, 't1'), THE_GM)).toContain('k');
    expect(drawnFor(board(kind, ''), THE_GM)).not.toContain('k');
  });

  it('draws a light source held under no table, as the table shines one', () => {
    expect(drawnFor(board('light-source', ''), THE_GM)).toContain('k');
  });
});

describe('the characters a seat may be told of by name', () => {
  const board = (attributes: Record<string, unknown>) => [
    table('t1'),
    selecter('t1'),
    cursor('gm-user', PeerRole.GameMaster),
    cursor('alice', PeerRole.Player),
    piece('k', 'character', attributes),
  ];

  it('names one in the graveyard or a tab of its own to anyone, as the table lists it', () => {
    for (const place of ['graveyard', 'inventory', 'useless']) {
      expect(buildReplayBoardScene(board({ location: { name: place, x: 0, y: 0 } }), A_GUEST)!.named.has('k')).toBe(
        true
      );
    }
  });

  it('names one off the table that is kept to the game master to nobody else', () => {
    const kept = board({ location: { name: 'graveyard', x: 0, y: 0 }, disclosureMode: 'gm' });

    expect(buildReplayBoardScene(kept, A_GUEST)!.named.has('k')).toBe(false);
    expect(buildReplayBoardScene(kept, { userId: 'alice', role: PeerRole.Player })!.named.has('k')).toBe(false);
  });

  it('names one on another table to nobody but the game master', () => {
    const elsewhere = [...board({}), table('t2')].map((one) => (one.identifier === 'k' ? under(one, 't2') : one));

    expect(buildReplayBoardScene(elsewhere, A_GUEST)!.named.has('k')).toBe(false);
    expect(buildReplayBoardScene(elsewhere, THE_GM)!.named.has('k')).toBe(true);
  });

  it('is read without a table as off the table', () => {
    const away = board({ location: { name: 'graveyard', x: 0, y: 0 } }).filter((one) => one.aliasName !== 'game-table');

    expect(replayCharactersNamedTo(away, A_GUEST).has('k')).toBe(true);
  });
});

describe('a light in the dark', () => {
  const lamp = (x: number) =>
    under(
      piece('lamp', 'light-source', { location: { name: 'table', x, y: 400 }, lightEnabled: true, lightDimRadius: 2 }),
      't1'
    );
  const dark = (x: number) => [
    table('t1', { darknessEnabled: true, darknessLevel: 1 }),
    selecter('t1'),
    cursor('alice', PeerRole.Player),
    piece('scout', 'character', { owner: 'alice', location: { name: 'table', x: 40, y: 400 } }),
    under(
      piece('wall', 'terrain', { location: { name: 'table', x: 400, y: 0 }, hasWall: true, blocksSight: true }),
      't1'
    ),
    data('wall-common', 'wall', 'common', ''),
    data('wall-depth', 'wall-common', 'depth', 20),
    data('wall-height', 'wall-common', 'height', 5),
    data('wall-img', 'wall', 'image', ''),
    data('wall-bricks', 'wall-img', 'wall', 'bricks'),
    lamp(x),
  ];
  const alice = { userId: 'alice', role: PeerRole.Player };
  const lampOf = (board: readonly ReplayObjectSnapshot[], viewer: ReplayViewer) =>
    buildReplayBoardScene(board, viewer)!.pieces.find((one) => one.identifier === 'lamp');

  it('glows for a seat that sees it, and for the game master wherever it is', () => {
    expect(lampOf(dark(200), alice)?.isConcealed).toBe(false);
    expect(lampOf(dark(800), THE_GM)?.isConcealed).toBe(false);
  });

  it('casts no glow for a seat that does not see it', () => {
    expect(lampOf(dark(800), alice)?.isConcealed).toBe(true);
  });
});

describe('the fog over the board', () => {
  const foggy = [
    table('t1', { fogEnabled: true, fogMode: 'hard', fogColor: '#8899aa', width: 4, height: 2 }),
    selecter('t1'),
    cursor('gm-user', PeerRole.GameMaster),
    cursor('alice', PeerRole.Player),
  ];

  it('lies over every cell nobody has walked to, for anyone but the game master', () => {
    const fog = buildReplayBoardScene(foggy, A_GUEST)!.fog!;

    expect(fog.color).toBe('#8899aa');
    expect(fog.shapes).toHaveLength(2);
    expect(fog.shapes[0]).toEqual([
      { x: 0, y: 0 },
      { x: 160, y: 0 },
      { x: 160, y: 40 },
      { x: 0, y: 40 },
    ]);
    expect(buildReplayBoardScene(foggy, THE_GM)!.fog).toBeNull();
  });

  it('is not worked out for a pass that only counts the pictures', () => {
    expect(buildReplayBoardScene(foggy, A_GUEST, { withOverlay: false })!.fog).toBeNull();
  });
});

describe('a piece in stealth', () => {
  const board = [
    table('t1'),
    selecter('t1'),
    cursor('gm-user', PeerRole.GameMaster),
    cursor('alice', PeerRole.Player),
    cursor('bob', PeerRole.Player),
    piece('monster', 'character', { owner: 'gm-user', stealth: '1' }),
    piece('scout', 'character', { owner: 'alice', stealth: '1' }),
    piece('ally', 'character', { owner: 'gm-user', stealth: '1', partyIdentifier: 'p1' }),
    piece('knight', 'character', { owner: 'bob', partyIdentifier: 'p1' }),
  ];

  it('is drawn for the game master', () => {
    expect(drawnFor(board, THE_GM)).toEqual(expect.arrayContaining(['monster', 'scout', 'ally']));
  });

  it('is drawn for its owner and its party, and for no other player', () => {
    expect(drawnFor(board, { userId: 'alice', role: PeerRole.Player })).toEqual(['scout', 'knight']);
    expect(drawnFor(board, { userId: 'bob', role: PeerRole.Player })).toEqual(['ally', 'knight']);
  });

  it("is drawn for a guest where a player in the room owns it, and never where it is the game master's", () => {
    expect(drawnFor(board, A_GUEST)).toEqual(['scout', 'knight']);
  });

  it('is drawn for no guest where nobody in the room is known to be a player', () => {
    const alone = board.filter((one) => one.aliasName !== 'PeerCursor');

    expect(drawnFor(alone, A_GUEST)).toEqual(['knight']);
  });

  it('is drawn as faint as the table draws it for whoever is shown it, and one out of stealth wholly', () => {
    const opacityOf = (viewer: ReplayViewer) =>
      Object.fromEntries(
        (buildReplayBoardScene(board, viewer)?.pieces ?? []).map((one) => [one.identifier, one.opacity])
      );

    expect(opacityOf({ userId: 'alice', role: PeerRole.Player })).toEqual({
      scout: stealthOpacityOf({ stealth: '1' }),
      knight: 1,
    });
    expect(opacityOf(THE_GM)['monster']).toBe(0.5);
  });

  it('draws a part as faint as its body, as whether it is shown at all is judged of its body', () => {
    const parts = [
      ...board,
      piece('monster-arm', 'character', { owner: 'gm-user', ridingOn: 'monster', rideSeat: 'part' }),
      piece('knight-arm', 'character', { owner: 'bob', stealth: '1', ridingOn: 'knight', rideSeat: 'part' }),
    ];
    const opacityOf = (identifier: string) =>
      buildReplayBoardScene(parts, THE_GM)?.pieces.find((one) => one.identifier === identifier)?.opacity;

    expect(opacityOf('monster-arm')).toBe(0.5);
    expect(opacityOf('knight-arm')).toBe(1);
  });
});

describe('the picture a figure shows', () => {
  const figure = (icon: unknown) => [
    table('t1'),
    piece('c1', 'character'),
    data('img', 'c1', 'image', ''),
    ordered(data('img-0', 'img', 'imageIdentifier', 'pic-a'), 0),
    ordered(data('img-2', 'img', 'imageIdentifier', 'pic-c'), 2),
    ordered(data('img-1', 'img', 'imageIdentifier', 'pic-b'), 1),
    data('detail', 'c1', 'detail', ''),
    data('group', 'detail', 'ステータス', ''),
    ...(icon === undefined ? [] : [resource('icon', 'group', 'ICON', icon)]),
  ];

  it('is the one the ICON on its sheet picks, counted in the order its pictures are kept', () => {
    expect(buildReplayBoardScene(figure(1))!.pieces[0].imageIdentifier).toBe('pic-b');
    expect(buildReplayBoardScene(figure(2))!.pieces[0].imageIdentifier).toBe('pic-c');
  });

  it('is held to the last picture, and is none for an ICON below the first', () => {
    expect(buildReplayBoardScene(figure(9))!.pieces[0].imageIdentifier).toBe('pic-c');
    expect(buildReplayBoardScene(figure(-1))!.pieces[0].imageIdentifier).toBe('');
  });

  it('is its first picture where the sheet has no ICON', () => {
    expect(buildReplayBoardScene(figure(undefined))!.pieces[0].imageIdentifier).toBe('pic-a');
  });

  it('is among the pictures the board asks for', () => {
    expect(collectBoardAssetIds(buildReplayBoardScene(figure(1)))).toContain('pic-b');
  });
});

describe('a card lying face down', () => {
  const card = (state: number) => [
    table('t1'),
    piece('k', 'card', { state }),
    data('k-common', 'k', 'common', ''),
    data('k-name', 'k-common', 'name', 'ace of spades'),
    data('k-text', 'k-common', 'text', 'trump'),
    data('k-image', 'k', 'image', ''),
    data('k-front', 'k-image', 'front', 'front-1'),
  ];

  it('shows nothing of its front: no picture, no name and no words', () => {
    expect(buildReplayBoardScene(card(1), A_GUEST)!.pieces[0]).toMatchObject({
      imageIdentifier: '',
      name: '',
      text: '',
    });
  });

  it('shows its front, its name and its words once turned up', () => {
    expect(buildReplayBoardScene(card(0), A_GUEST)!.pieces[0]).toMatchObject({
      imageIdentifier: 'front-1',
      name: 'ace of spades',
      text: 'trump',
    });
  });

  it('shows the words on its back, which are no secret, as the table writes them over the side it shows', () => {
    const back = {
      identifier: 'k-backtext',
      aliasName: 'data',
      syncData: {
        value: '# 罠',
        parentIdentifier: 'k-common',
        attributes: { name: 'backtext', 'cs-text-format': 'formatted' },
      },
    };
    const looks = [data('k-size', 'k-common', 'fontsize', '30'), data('k-color', 'k-common', 'fontcolor', '#ff0000')];

    expect(buildReplayBoardScene([...card(1), back, ...looks], A_GUEST)!.pieces[0]).toMatchObject({
      name: '',
      text: '# 罠',
      formatted: true,
      words: { px: 39, color: '#ff0000' },
    });
    expect(buildReplayBoardScene([...card(0), back], A_GUEST)!.pieces[0]).toMatchObject({
      text: 'trump',
      formatted: false,
      words: { px: 27, color: '#16171c' },
    });
  });

  it('leaves a pile its own name, whichever way its top card lies', () => {
    const pile = [
      table('t1'),
      piece('deck', 'card-stack'),
      data('deck-common', 'deck', 'common', ''),
      data('deck-name', 'deck-common', 'name', 'trumps'),
      {
        identifier: 'root',
        aliasName: 'data',
        syncData: { parentIdentifier: 'deck', attributes: { name: 'cardRoot' } },
      },
      under(piece('k', 'card', { state: 1 }), 'root'),
      data('k-common', 'k', 'common', ''),
      data('k-name', 'k-common', 'name', 'ace of spades'),
    ];

    expect(buildReplayBoardScene(pile, A_GUEST)!.pieces[0]).toMatchObject({ identifier: 'deck', name: 'trumps' });
  });
});

describe('building without working the darkness out', () => {
  it('works no sight out when it is turned off', () => {
    // Working it out even for a pass that only counts the pictures would work the sight out once per scene before the export starts.
    const snapshots = [table('t1', { darknessEnabled: true, darknessLevel: 0.9 }), selecter('t1')];
    const viewer = { userId: 'alice', role: PeerRole.Player };

    expect(buildReplayBoardScene(snapshots, viewer)?.overlay).not.toBeNull();
    expect(buildReplayBoardScene(snapshots, viewer, { withOverlay: false })?.overlay).toBeNull();
  });
});

describe('the kinds a recorded board is rebuilt from', () => {
  /** What the board is drawn and seen by, whose kinds it names. */
  const READERS = [
    'src/app/domain/replay/replay-board-view.ts',
    'src/app/domain/replay/replay-vision-scene.ts',
    'src/app/domain/replay/replay-picture-look.ts',
  ];
  /** Kinds the board reads whose changes come as events of their own, which carry their patches. */
  const KEPT_AS_EVENTS_OF_THEIR_OWN: ReadonlySet<string> = new Set(['PeerCursor', 'TableSelecter']);

  const named = READERS.flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/const \w+_ALIAS = '([^']+)'/g)].map((match) => match[1])
  );
  const seatedBy = ['character', 'party', 'data', 'game-table', 'PeerCursor'].filter((aliasName) => {
    const read = replayPartiesIn([
      { identifier: 'x', aliasName, syncData: { attributes: { owner: 'u', partyIdentifier: 'p', players: 'u' } } },
    ]);
    return read.members.length + read.parties.length > 0;
  });

  it.each([...new Set([...named, ...seatedBy, ...replayBoardKinds()])])(
    'keeps every change to %s, by the board alone or as an event of its own',
    (aliasName) => {
      expect(isReplayBoardSourceAlias(aliasName) || KEPT_AS_EVENTS_OF_THEIR_OWN.has(aliasName)).toBe(true);
    }
  );

  it('keeps the role of a cursor and the table in view as events of their own, with their patches', () => {
    const role = interpretObjectChange({
      aliasName: 'PeerCursor',
      identifier: 'c',
      before: { attributes: { role: 'pl' } },
      after: { attributes: { role: 'gm' } },
    });
    const table = interpretObjectChange({
      aliasName: 'TableSelecter',
      identifier: 's',
      before: { attributes: { viewTableIdentifier: 't1' } },
      after: { attributes: { viewTableIdentifier: 't2' } },
    });

    expect(isRecordableDraft(role!, ReplayDetailLevel.Notable) && role!.patch !== undefined).toBe(true);
    expect(isRecordableDraft(table!, ReplayDetailLevel.Notable) && table!.patch !== undefined).toBe(true);
  });
});
