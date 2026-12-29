import { type ReplayBoardPiece, type ReplayBoardScene, ReplayPieceShape } from '@axe/domain/replay/replay-board-view';
import { drawnOnly, packBoards, unpackBoards } from '@axe/domain/replay/watch/watch-boards';

function piece(more: Partial<ReplayBoardPiece> = {}): ReplayBoardPiece {
  return {
    identifier: 'piece',
    aliasName: 'character',
    x: 0,
    y: 0,
    z: 0,
    size: 1,
    rotate: 0,
    name: 'NAME',
    imageIdentifier: 'picture',
    shape: ReplayPieceShape.Figure,
    width: 1,
    height: 1,
    showsName: true,
    isConcealed: false,
    color: '',
    title: 'TITLE',
    text: 'TEXT',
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
    ...more,
  };
}

function scene(pieces: ReplayBoardPiece[], more: Partial<ReplayBoardScene> = {}): ReplayBoardScene {
  return {
    width: 20,
    height: 15,
    gridSize: 50,
    gridType: 0,
    gridShow: true,
    gridColor: '#000000',
    imageIdentifier: 'floor',
    backgroundImageIdentifier: '',
    pieces,
    floorPictures: [],
    overlay: null,
    fog: null,
    named: new Set(['somebody kept from its viewers']),
    ...more,
  } as ReplayBoardScene;
}

describe('what a file to be shown keeps of a board', () => {
  it('names a figure only where its name is drawn, and says nothing of it that is not', () => {
    expect(drawnOnly(piece())).toMatchObject({ name: 'NAME', title: '', text: '' });
    expect(drawnOnly(piece({ showsName: false }))).toMatchObject({ name: '', title: '', text: '' });
  });

  it('keeps the words of a note, the face of a die and the name of a card that is drawn by it', () => {
    expect(drawnOnly(piece({ shape: ReplayPieceShape.Note }))).toMatchObject({
      name: '',
      title: 'TITLE',
      text: 'TEXT',
    });
    expect(drawnOnly(piece({ shape: ReplayPieceShape.Die }))).toMatchObject({ name: '', title: '', text: 'TEXT' });
    expect(drawnOnly(piece({ shape: ReplayPieceShape.Card }))).toMatchObject({ name: '', text: 'TEXT' });
    expect(drawnOnly(piece({ shape: ReplayPieceShape.Card, imageIdentifier: '' })).name).toBe('NAME');
  });

  it('leaves nothing to be read of what is concealed', () => {
    for (const shape of Object.values(ReplayPieceShape)) {
      const told = drawnOnly(piece({ shape, isConcealed: true, showsName: false, sideImageIdentifier: 'side' }));
      expect(told).toMatchObject({ title: '', text: '', imageIdentifier: '', sideImageIdentifier: '' });
    }
  });

  it('keeps no field it was not told of', () => {
    const told = drawnOnly({ ...piece(), secret: 'SECRET' } as ReplayBoardPiece);
    expect(JSON.stringify(told)).not.toContain('SECRET');
  });
});

describe('packing boards', () => {
  it('gives back the boards it was given, by when each stands, less whom the table may name', () => {
    const still = piece({ identifier: 'still', title: '', text: '' });
    const walks = piece({ identifier: 'walks', title: '', text: '' });
    const picture = piece({ identifier: 'laid', shape: ReplayPieceShape.FloorPicture, name: '', title: '', text: '' });
    const before = scene([still, walks], { floorPictures: [picture] });
    const after = scene([still, { ...walks, x: 100 }], { floorPictures: [picture] });
    const packed = packBoards(
      new Map([
        [7, after],
        [2, before],
        [0, null],
      ])
    );

    const boards = unpackBoards(JSON.parse(JSON.stringify(packed)));
    expect([...boards.keys()]).toEqual([0, 2, 7]);
    expect(boards.get(0)).toBeNull();
    expect(boards.get(2)).toEqual({ ...before, named: new Set() });
    expect(boards.get(7)).toEqual({ ...after, named: new Set() });
    expect(JSON.stringify(packed)).not.toContain('somebody kept from its viewers');
  });

  it('writes a piece that stands still once however many boards it stands on', () => {
    const boards = Array.from({ length: 50 }, (_, at) => [at, scene([piece()])] as const);
    expect(packBoards(new Map(boards)).pieces).toHaveLength(1);
  });

  it('draws the rest of a board that names a piece the file does not hold', () => {
    const packed = packBoards(new Map([[0, scene([piece({ title: '', text: '' })])]]));
    const [, board] = packed.scenes[0];
    const boards = unpackBoards({ ...packed, scenes: [[0, { ...board!, pieces: [0, 99] }]] });
    expect(boards.get(0)?.pieces).toHaveLength(1);
  });
});
