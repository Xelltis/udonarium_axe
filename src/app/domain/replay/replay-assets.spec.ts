import type { GameObject } from '@axe/core/sync/game-object';
import type { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { collectReplayAssetIds } from '@axe/domain/replay/replay-assets';
import { PUBLIC_VISIBILITY, type ReplayEvent, ReplayEventKind } from '@axe/domain/replay/replay-event';
import { type ReplayObjectSnapshot, replayObjectSnapshotsOf } from '@axe/domain/replay/replay-keyframe';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';

function event(overrides: Partial<ReplayEvent>): ReplayEvent {
  return {
    seq: 1,
    at: 1000,
    t: 1000,
    kind: ReplayEventKind.ObjectCreate,
    actorId: 'alice',
    detail: {},
    visibility: PUBLIC_VISIBILITY,
    ...overrides,
  };
}

describe('collectReplayAssetIds()', () => {
  it('finds the pictures and sounds on the board and in what changed', () => {
    const found = collectReplayAssetIds(
      [{ identifier: 'c1', aliasName: 'character', syncData: { attributes: { imageIdentifier: 'face' } } }],
      [
        event({
          patch: { identifier: 'j', aliasName: 'jukebox', before: {}, after: { audioIdentifier: 'bgm' } },
        }),
      ]
    );

    expect([...found.images]).toEqual(['face']);
    expect([...found.audios]).toEqual(['bgm']);
  });

  it('finds a picture named by a part that arrived with a piece', () => {
    const found = collectReplayAssetIds(
      [],
      [
        event({
          patch: { identifier: 'c2', aliasName: 'character', before: {}, after: {} },
          parts: [{ identifier: 'c2-face', aliasName: 'data', before: {}, after: { imageIdentifier: 'portrait' } }],
        }),
      ]
    );

    expect([...found.images]).toEqual(['portrait']);
  });

  it('adds the sound a sound effect played', () => {
    const found = collectReplayAssetIds(
      [],
      [event({ kind: ReplayEventKind.MediaSoundEffect, detail: { identifier: 'se' } })]
    );

    expect([...found.audios]).toEqual(['se']);
  });

  describe('the pictures real pieces keep in their sheets', () => {
    const made: GameObject[] = [];

    afterEach(() => {
      for (const object of made.splice(0)) ObjectStore.instance.remove(object);
    });

    /** A piece with every part of it, as a board holds them. */
    function withParts(root: ObjectNode): GameObject[] {
      made.push(root);
      return [root, ...root.children.flatMap((child) => withParts(child as ObjectNode))];
    }

    function board(): ReplayObjectSnapshot[] {
      return replayObjectSnapshotsOf([
        ...withParts(GameCharacter.create('hero', 1, 'portrait')),
        ...withParts(Card.create('ace', 'front-1', 'back-1')),
        ...withParts(FloorPicture.create('rug', 'rug-pic', 2, 2)),
      ]);
    }

    it('finds a figure, the faces of a card and a picture laid on the floor', () => {
      expect([...collectReplayAssetIds(board(), []).images]).toEqual(
        expect.arrayContaining(['portrait', 'front-1', 'back-1', 'rug-pic'])
      );
    });

    it('finds the picture a piece is given afterwards, and one that arrives with a piece', () => {
      const snapshots = board();
      const picture = snapshots.find(
        (one) => one.aliasName === 'data' && (one.syncData['value'] as unknown) === 'rug-pic'
      )!;
      const swapped = event({
        kind: ReplayEventKind.ObjectValue,
        patch: { identifier: picture.identifier, aliasName: 'data', before: {}, after: { value: 'map-pic' } },
      });
      const arrived = event({
        patch: { identifier: 'r2', aliasName: 'floor-picture', before: {}, after: {} },
        parts: [
          {
            identifier: 'r2-pic',
            aliasName: 'data',
            before: {},
            after: { value: 'cave-pic', 'attributes.name': 'imageIdentifier', 'attributes.type': 'image' },
          },
        ],
      });

      expect([...collectReplayAssetIds(snapshots, [swapped, arrived]).images]).toEqual(
        expect.arrayContaining(['map-pic', 'cave-pic'])
      );
    });

    it('takes no value of an element that is no picture for one', () => {
      const note = { identifier: 'n', aliasName: 'data', syncData: { value: 'words', attributes: { type: 'note' } } };

      expect([...collectReplayAssetIds([note], []).images]).toEqual([]);
    });
  });

  it('adds the sound a background sound started or stopped', () => {
    const found = collectReplayAssetIds(
      [],
      [event({ kind: ReplayEventKind.MediaBackgroundSound, targetId: 'rain', detail: { isPlaying: true } })]
    );

    expect([...found.audios]).toEqual(['rain']);
  });
});
