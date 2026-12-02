import { TestBed } from '@angular/core/testing';
import { CutInLayer } from '@axe/domain/media/cut-in-layer';
import { writeLetterDetail } from '@axe/domain/media/cut-in-letter-detail';
import { LETTER_FIELD_NAMES, letterSpecOf } from '@axe/domain/media/cut-in-letter-motion';
import { CutInScene } from '@axe/domain/media/cut-in-scene';
import { restoreScene, snapshotScene } from '@axe/domain/media/cut-in-scene-snapshot';
import { cutInScenesOf } from '@axe/domain/replay/replay-cut-in-scene';
import {
  decodeReplayKeyframe,
  encodeReplayKeyframe,
  replayObjectSnapshotsOf,
} from '@axe/domain/replay/replay-keyframe';

type LetterField = (typeof LETTER_FIELD_NAMES)[number];

/** A value for every field a layer's letters are read from, none of them what a new layer holds. */
const SET: Record<LetterField, string | number> = {
  letterMotion: 'custom',
  letterStaggerMs: 85,
  letterDurationMs: 610,
  letterDetail: writeLetterDetail('', {
    order: 'center',
    dir: 'left',
    dist: 300,
    tilt: 12,
    tiltMode: 'uniform',
    exit: 'back',
    exitMs: 420,
    fromX: 4,
    fromY: 2,
    fromScale: 0.5,
    fromRotate: 720,
    fromOpacity: 30,
    fromBlur: 9,
    curve: 'inOutCubic',
  }),
};

/**
 * The settings of a layer's letters are copied out of the layer in more than one place: the undo of
 * the scene editor writes each field down and puts it back, and a replay video reads each field out
 * of a recording. A field missed in any of them is a setting Ctrl+Z does not bring back, or one the
 * video does not show; these fail on such a field.
 */
describe('the settings of a layer’s letters', () => {
  beforeEach(() => TestBed.configureTestingModule({}));

  function sceneWithLettersSet(): { scene: CutInScene; layer: CutInLayer } {
    const scene = new CutInScene();
    scene.initialize();
    scene.cutInIdentifier = 'cut-1';
    const layer = new CutInLayer();
    layer.initialize();
    layer.kind = 'text';
    layer.text = 'ACCESS 許可';
    for (const field of LETTER_FIELD_NAMES) (layer as unknown as Record<LetterField, unknown>)[field] = SET[field];
    scene.appendChild(layer);
    return { scene, layer };
  }

  function freshLayer(): CutInLayer {
    const layer = new CutInLayer();
    layer.initialize();
    return layer;
  }

  it('are each set here to something a new layer does not hold, so a field lost on the way shows', () => {
    const { layer } = sceneWithLettersSet();
    const fresh = freshLayer();

    for (const field of LETTER_FIELD_NAMES) {
      expect(fresh[field], field).not.toEqual(SET[field]);
      const lacking = sceneWithLettersSet().layer;
      (lacking as unknown as Record<LetterField, unknown>)[field] = fresh[field];
      expect(letterSpecOf(lacking), field).not.toEqual(letterSpecOf(layer));
    }
  });

  it('come back with an undo, whether the layer was changed since or deleted', () => {
    const { scene, layer } = sceneWithLettersSet();
    const wanted = letterSpecOf(layer);
    const snapshot = snapshotScene(scene);
    const fresh = freshLayer();

    for (const field of LETTER_FIELD_NAMES) (layer as unknown as Record<LetterField, unknown>)[field] = fresh[field];
    restoreScene(scene, snapshot);
    expect(letterSpecOf(scene.layers[0])).toEqual(wanted);

    layer.destroy();
    restoreScene(scene, snapshot);
    expect(letterSpecOf(scene.layers[0])).toEqual(wanted);
  });

  it('reach a replay video, read out of a recording', () => {
    const { scene, layer } = sceneWithLettersSet();

    const recorded = decodeReplayKeyframe(encodeReplayKeyframe(replayObjectSnapshotsOf([scene, layer])));
    const read = cutInScenesOf(recorded).get('cut-1')?.layers[0];

    expect(read).toBeDefined();
    expect(letterSpecOf(read!)).toEqual(letterSpecOf(layer));
  });

  it('are written down by an undo along with every other field a layer has', () => {
    const { scene } = sceneWithLettersSet();
    const synced = Object.entries(Object.getOwnPropertyDescriptors(CutInLayer.prototype))
      .filter(([, descriptor]) => descriptor.get && descriptor.set)
      .map(([name]) => name);

    const written = Object.keys(snapshotScene(scene).layers[0]);

    expect(synced).toEqual(expect.arrayContaining([...LETTER_FIELD_NAMES]));
    expect(written).toEqual(expect.arrayContaining(synced));
  });
});
