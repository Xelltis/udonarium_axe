import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { BOARD_SCENE_FIELDS, scenePartsOf } from '@axe/domain/scene/board-scene-parts';
import {
  markForScenes,
  piecesByKey,
  piecesOfScene,
  sceneCastOf,
  scenePlaceOf,
  writeSceneCast,
} from '@axe/domain/scene/scene-cast';

describe('sceneCastOf()', () => {
  it('reads back what is written, the defaults left out of it', () => {
    const members = [
      { key: 'a', place: { x: 3, y: 4.5, z: 0, altitude: 0, rotate: 0, surface: 'floor' } },
      { key: 'b', place: { x: 1, y: 0, z: 2, altitude: 3, rotate: 90, surface: 'north-wall' } },
      { key: 'c', place: null },
    ];
    const written = writeSceneCast(members);

    expect(written).toBe(
      '[{"k":"a","x":3,"y":4.5},{"k":"b","x":1,"y":0,"z":2,"h":3,"r":90,"s":"north-wall"},{"k":"c"}]'
    );
    expect(sceneCastOf(written)).toEqual(members);
  });

  it('tells a scene nobody is in from one that leaves the pieces alone', () => {
    expect(sceneCastOf('[]')).toEqual([]);
    for (const value of ['', '  ', undefined, null, '{', '{"k":"a"}', 'true']) expect(sceneCastOf(value)).toBeNull();
  });

  it('passes over what names no piece and a piece named again, and stands one without a place anywhere', () => {
    expect(sceneCastOf('[{"x":1,"y":2},7,null,{"k":"a","x":"1","y":2},{"k":"a","x":5,"y":5}]')).toEqual([
      { key: 'a', place: null },
    ]);
  });
});

describe('scenePlaceOf()', () => {
  it('counts where a piece stands in cells, so it holds on a table whose cells change size', () => {
    const place = scenePlaceOf(
      { location: { name: 'table', x: 150, y: 210, surface: 'wall-board' }, posZ: 30, altitude: 2, rotate: 45 },
      60
    );

    expect(place).toEqual({ x: 2.5, y: 3.5, z: 0.5, altitude: 2, rotate: 45, surface: 'wall-board' });
  });
});

describe('markForScenes()', () => {
  afterEach(() => {
    for (const piece of ObjectStore.instance.getObjects<GameCharacter>(GameCharacter)) piece.destroy();
    ObjectStore.instance.clearDeleteHistory();
  });

  function piece(key = ''): GameCharacter {
    const made = new GameCharacter();
    made.initialize();
    made.sceneKey = key;
    return made;
  }

  it('gives a mark to a piece without one and leaves the one a piece has', () => {
    const [marked, bare] = [piece('old-mark'), piece()];

    const keys = markForScenes([marked, bare], [marked, bare]);

    expect(keys[0]).toBe('old-mark');
    expect(keys[1]).toMatch(/^[0-9a-f]{8}$/);
    expect(bare.sceneKey).toBe(keys[1]);
  });

  it('gives the second of two pieces with one mark its own, as a version knowing nothing of marks copies it', () => {
    const [first, second] = [piece('mark'), piece('mark')];

    const keys = markForScenes([first, second], [first, second]);

    expect(keys[0]).toBe('mark');
    expect(keys[1]).not.toBe('mark');
    expect(piecesByKey([first, second]).get('mark')).toBe(first);
  });

  it('finds the pieces of a scene in the order it names them, passing over one no longer there', () => {
    const [mira, kai] = [piece('mira'), piece('kai')];
    const scene = {
      castMembers: writeSceneCast([
        { key: 'kai', place: null },
        { key: 'gone', place: null },
        { key: 'mira', place: null },
      ]),
    };

    expect(piecesOfScene(scene, [mira, kai])).toEqual([kai, mira]);
    expect(piecesOfScene({ castMembers: '' }, [mira, kai])).toBeNull();
  });
});

describe('the characters in a scene as a part of it', () => {
  it('is a part once the scene has anybody or nobody in it, and none while it says nothing', () => {
    const fields = Object.fromEntries(BOARD_SCENE_FIELDS.map((field) => [field, ''])) as unknown as BoardScene;

    expect(scenePartsOf(fields)).not.toContain('cast');
    expect(scenePartsOf({ ...fields, castKeeps: 'true' } as BoardScene)).not.toContain('cast');
    expect(scenePartsOf({ ...fields, castMembers: '[]' } as BoardScene)).toContain('cast');
  });
});
