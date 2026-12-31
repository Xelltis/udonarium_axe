import { type ReplayBoardPiece, type ReplayBoardScene, ReplayPieceShape } from '@axe/domain/replay/replay-board-view';

/** A board as a file to be shown holds it: its pieces by where they stand among all those of the file. */
interface PackedScene extends Omit<ReplayBoardScene, 'pieces' | 'floorPictures' | 'named'> {
  readonly pieces: readonly number[];
  readonly floorPictures: readonly number[];
}

/** Every board a replay to be shown draws, each by how many events had gone before it. */
export interface WatchBoards {
  /** Each piece as it stood somewhere, written once however many boards it stood so on. */
  readonly pieces: readonly ReplayBoardPiece[];
  readonly scenes: readonly (readonly [number, PackedScene | null])[];
}

/**
 * A piece with nothing left of it but what is drawn. What the board reads of a piece holds more than its viewer sees: a
 * figure whose name is hidden still has it, and so has a card whose picture stands for it. Everything a piece says is
 * emptied here unless its kind is drawn with it, so that what is added to a piece later is not handed out unawares.
 */
export function drawnOnly(piece: ReplayBoardPiece): ReplayBoardPiece {
  const isFigure = piece.shape === ReplayPieceShape.Figure;
  const isCard = piece.shape === ReplayPieceShape.Card;
  const isNote = piece.shape === ReplayPieceShape.Note;
  const isDie = piece.shape === ReplayPieceShape.Die;
  const isNamed = (isFigure && piece.showsName) || (isCard && piece.imageIdentifier === '');
  const isTold = !piece.isConcealed;
  return {
    identifier: piece.identifier,
    aliasName: piece.aliasName,
    x: piece.x,
    y: piece.y,
    z: piece.z,
    size: piece.size,
    rotate: piece.rotate,
    name: isNamed ? piece.name : '',
    imageIdentifier: isTold ? piece.imageIdentifier : '',
    shape: piece.shape,
    width: piece.width,
    height: piece.height,
    showsName: piece.showsName,
    isConcealed: piece.isConcealed,
    color: piece.color,
    title: isNote && isTold ? piece.title : '',
    text: (isNote || isCard || isDie) && isTold ? piece.text : '',
    formatted: piece.formatted,
    words: piece.words,
    count: piece.count,
    openCells: piece.openCells,
    tile: piece.tile,
    ...(piece.floorOf ? { floorOf: piece.floorOf } : {}),
    elevation: piece.elevation,
    view: piece.view,
    door: piece.door,
    sideImageIdentifier: isTold ? piece.sideImageIdentifier : '',
    opacity: piece.opacity,
    pictureEffects: piece.pictureEffects,
  };
}

/** Packs boards for a file, keeping of each no more than is drawn and none of whom the table may name. */
export function packBoards(scenes: ReadonlyMap<number, ReplayBoardScene | null>): WatchBoards {
  const pieces: ReplayBoardPiece[] = [];
  const places = new Map<string, number>();
  const placeOf = (piece: ReplayBoardPiece): number => {
    const drawn = drawnOnly(piece);
    const key = JSON.stringify(drawn);
    let place = places.get(key);
    if (place === undefined) {
      place = pieces.push(drawn) - 1;
      places.set(key, place);
    }
    return place;
  };
  const packed = [...scenes]
    .sort(([a], [b]) => a - b)
    .map(([applied, scene]): readonly [number, PackedScene | null] => {
      if (!scene) return [applied, null];
      const { named: _, ...rest } = scene;
      return [applied, { ...rest, pieces: rest.pieces.map(placeOf), floorPictures: rest.floorPictures.map(placeOf) }];
    });
  return { pieces, scenes: packed };
}

/** The boards a file holds, by how many events had gone before each. */
export function unpackBoards({ pieces, scenes }: WatchBoards): Map<number, ReplayBoardScene | null> {
  const standing = (places: readonly number[]) => places.flatMap((place) => pieces[place] ?? []);
  return new Map(
    scenes.map(([applied, scene]) => [
      applied,
      scene && {
        ...scene,
        pieces: standing(scene.pieces),
        floorPictures: standing(scene.floorPictures),
        named: new Set<string>(),
      },
    ])
  );
}
