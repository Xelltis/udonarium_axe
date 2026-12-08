import {
  DEFAULT_PART_LAYER,
  emptyPartMask,
  isPartLost,
  joinedPartFaces,
  keptPartFaces,
  maskCovers,
  paintPartMask,
  partAtPicturePoint,
  partFacesOf,
  partFacesOn,
  partLayerOf,
  partMaskOf,
  writePartFaces,
  writePartLayer,
  writePartMask,
} from '@axe/domain/character/part-look';
import { readPieceGaugeNames, selectPieceGauges } from '@axe/domain/character/piece-gauge';
import { DataElement, DataElementAttribute, DataElementType } from '@axe/domain/data/data-element';
import { describe, expect, it } from 'vitest';

describe('the look of a part over its body', () => {
  it('reads a layer as written, held to what may be drawn, and nothing for one written as none or garbled', () => {
    const layer = { x: 0.25, y: 0.125, width: 0.3333333, order: -2 };
    expect(partLayerOf(writePartLayer(layer))).toEqual({ ...layer, width: 0.3333 });
    expect(partLayerOf('{"x":0.5,"width":99}')).toEqual({ x: 0.5, y: 0.5, width: 4, order: 1 });
    expect(partLayerOf('')).toBeNull();
    expect(partLayerOf('{oops')).toBeNull();
    expect(partLayerOf('3')).toBeNull();
    expect(DEFAULT_PART_LAYER.order).toBeGreaterThan(0);
  });

  it('writes a painted piece of the picture in runs and reads it back, and nothing where nothing is painted', () => {
    const painted = paintPartMask(emptyPartMask(10), 0.5, 0.5, 0.4, true);
    const written = writePartMask(painted);

    expect(written).toMatch(/^10:[0-9a-z.]+$/);
    expect(partMaskOf(written)?.cells).toEqual(painted.cells);
    expect(maskCovers(painted, 0.5, 0.5)).toBe(true);
    expect(maskCovers(painted, 0.05, 0.05)).toBe(false);
    expect(maskCovers(painted, 1.2, 0.5)).toBe(false);
    expect(writePartMask(emptyPartMask(10))).toBe('');
    expect(partMaskOf('')).toBeNull();
    expect(partMaskOf('10:zzzz.1')).toBeNull();
    expect(partMaskOf('10:64')).toBeNull();
  });

  it('wipes paint off where the brush is used to', () => {
    const painted = paintPartMask(emptyPartMask(10), 0.5, 0.5, 1, true);
    const wiped = paintPartMask(painted, 0.5, 0.5, 0.2, false);

    expect(maskCovers(wiped, 0.5, 0.5)).toBe(false);
    expect(maskCovers(wiped, 0.2, 0.5)).toBe(true);
  });

  it('writes the faces of a model a part stands for as runs, and reads them back', () => {
    const faces = new Map([
      [3, new Set([7, 1, 2, 3, 9])],
      [0, new Set([4])],
    ]);
    const written = writePartFaces(faces);

    expect(written).toBe('0:4;3:1-3,7,9');
    expect(partFacesOf(written)).toEqual(new Map([...faces].sort(([a], [b]) => a - b)));
    expect(partFacesOf('')).toEqual(new Map());
    expect(partFacesOf('x:1;2:5-3')).toEqual(new Map([[2, new Set([5])]]));
    expect(partFacesOf('2:-40;3:7-,9')).toEqual(new Map([[3, new Set([9])]]));
    expect(partFacesOf('0:9007199254740992;1:100000000000000000000;2:5')).toEqual(new Map([[2, new Set([5])]]));
    const flood = `0:${Array.from({ length: 50 }, (_, at) => `${at}-199999`).join(',')};1:${'0-199999,'.repeat(50)}0`;
    const read = partFacesOf(flood);
    expect([...read.values()].reduce((count, triangles) => count + triangles.size, 0)).toBeLessThanOrEqual(200_000);
    expect(read.has(1)).toBe(false);
    expect(joinedPartFaces([partFacesOf('0:1-2'), partFacesOf('0:2-3;1:0')])).toEqual(
      new Map([
        [0, new Set([1, 2, 3])],
        [1, new Set([0])],
      ])
    );
  });

  it('keeps a part’s faces model by model, reading those of the model its body is drawn as', () => {
    const dragon = { modelIdentifier: 'dragon-model' };
    const golem = { modelIdentifier: 'golem-model' };
    const part = { partFaces: '' };

    part.partFaces = keptPartFaces(part, new Map([[0, new Set([4, 5])]]), dragon);
    expect(part.partFaces).toBe('dragon-model|0:4-5');
    expect(partFacesOn(part, dragon)).toEqual(new Map([[0, new Set([4, 5])]]));
    expect(partFacesOn(part, golem)).toEqual(new Map());
    expect(partFacesOn(part, { modelIdentifier: '' })).toEqual(new Map());
    expect(partFacesOn({ partFaces: '0:4-5' }, dragon)).toEqual(new Map());

    part.partFaces = keptPartFaces(part, new Map(), golem);
    expect(part.partFaces).toBe('dragon-model|0:4-5');
    part.partFaces = keptPartFaces(part, new Map([[1, new Set([7])]]), golem);
    expect(part.partFaces).toBe('golem-model|1:7 dragon-model|0:4-5');
    expect(partFacesOn(part, golem)).toEqual(new Map([[1, new Set([7])]]));
    expect(partFacesOn(part, dragon)).toEqual(new Map([[0, new Set([4, 5])]]));

    part.partFaces = keptPartFaces(part, new Map(), dragon);
    expect(part.partFaces).toBe('golem-model|1:7');
    expect(keptPartFaces(part, new Map([[0, new Set([1])]]), { modelIdentifier: '' })).toBe('golem-model|1:7');
    for (let model = 0; model < 10; model++) {
      part.partFaces = keptPartFaces(part, new Map([[0, new Set([model])]]), { modelIdentifier: `model-${model}` });
    }
    expect(part.partFaces.split(' ')).toHaveLength(8);
    expect(partFacesOn(part, { modelIdentifier: 'model-9' })).toEqual(new Map([[0, new Set([9])]]));
  });

  it('counts a part lost once its first resource runs out or it is marked down, and whole again once healed', () => {
    const detail = DataElement.create('detail', '', {});
    const hp = DataElement.create('HP', 10, { type: DataElementType.NUMBER_RESOURCE, currentValue: 3 });
    hp.setAttribute(DataElementAttribute.PIECE_GAUGE, 'true');
    detail.appendChild(hp);
    const part = { detailDataElement: detail, downed: '' };

    expect(isPartLost(part)).toBe(false);
    hp.currentValue = 0;
    expect(isPartLost(part)).toBe(true);
    hp.currentValue = 4;
    expect(isPartLost({ ...part, downed: '1' })).toBe(true);
    expect(isPartLost({ detailDataElement: null, downed: '' })).toBe(false);
    detail.destroy();
  });

  it('reads its life from the resources its own sheet marks alone, never from one only the room names a bar', () => {
    const detail = DataElement.create('detail', '', {});
    const mp = DataElement.create('MP', 0, { type: DataElementType.NUMBER_RESOURCE, currentValue: 0 });
    const hp = DataElement.create('HP', 30, { type: DataElementType.NUMBER_RESOURCE, currentValue: 30 });
    detail.appendChild(mp);
    detail.appendChild(hp);
    const part = { detailDataElement: detail, downed: '' };

    expect(selectPieceGauges(detail, readPieceGaugeNames('MP,HP')).map((gauge) => gauge.name)).toEqual(['MP', 'HP']);
    expect(isPartLost(part)).toBe(false);

    hp.setAttribute(DataElementAttribute.PIECE_GAUGE, 'true');
    hp.currentValue = 0;
    expect(isPartLost(part)).toBe(true);
    detail.destroy();
  });

  it('finds the part a point of the body’s picture lands on: laid over, painted, then laid behind', () => {
    const mask = paintPartMask(emptyPartMask(10), 0.5, 0.5, 0.4, true);
    const base = { aspect: 1, bodyAspect: 1, mask: null, lost: false };
    const parts = [
      { ...base, id: 'head', layer: { x: 0.5, y: 0.2, width: 0.2, order: 2 } },
      { ...base, id: 'chest', layer: null, mask },
      { ...base, id: 'tail', layer: { x: 0.9, y: 0.9, width: 0.2, order: -1 } },
      { ...base, id: 'wing', layer: { x: 0.5, y: 0.5, width: 0.2, order: -1 } },
    ];

    expect(partAtPicturePoint(parts, 0.5, 0.2)).toBe('head');
    expect(partAtPicturePoint(parts, 0.5, 0.5)).toBe('chest');
    expect(partAtPicturePoint(parts, 0.9, 0.9)).toBe('tail');
    expect(partAtPicturePoint(parts, 0.05, 0.6)).toBeNull();
    expect(
      partAtPicturePoint(
        parts.map((part) => (part.id === 'head' ? { ...part, lost: true } : part)),
        0.5,
        0.2
      )
    ).toBeNull();
  });

  it('lands on a picture laid only where it is drawn, and on one behind only where the body does not hide it', () => {
    const base = { aspect: 1, bodyAspect: 1, mask: null, lost: false };
    const parts = [
      { ...base, id: 'horn', layer: { x: 0.5, y: 0.2, width: 0.4, order: 1 } },
      { ...base, id: 'tail', layer: { x: 0.8, y: 0.8, width: 0.4, order: 0 } },
    ];
    // The horn is drawn in the left half of its own picture alone, and the body in its left half.
    const opacity = {
      body: (x: number) => x < 0.5,
      part: (id: string, u: number) => (id === 'horn' ? u < 0.5 : true),
    };

    expect(partAtPicturePoint(parts, 0.4, 0.2, opacity)).toBe('horn');
    expect(partAtPicturePoint(parts, 0.6, 0.2, opacity)).toBeNull();
    expect(partAtPicturePoint(parts, 0.9, 0.8, opacity)).toBe('tail');
    expect(partAtPicturePoint(parts, 0.65, 0.8, { ...opacity, body: () => true })).toBeNull();
  });
});
