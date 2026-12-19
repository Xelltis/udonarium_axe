import { PIECE_MODEL_AS_MADE } from '@axe/domain/tabletop/piece-model';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import { materialIndexIn, modelBaseKeyOf, modelReadKeyOf } from '@axe/infrastructure/table-3d/model-read';
import { MeshStandardMaterial } from 'three/webgpu';

describe('materialIndexIn', () => {
  it('numbers a material as the file does, and one the reader made of its own past every material of the file', () => {
    const [first, second, outline, other] = [0, 1, 2, 3].map(() => new MeshStandardMaterial());
    const indexOf = materialIndexIn({
      parser: {
        associations: new Map([
          [first, { materials: 0 }],
          [second, { materials: 2 }],
        ]),
        json: { materials: [{}, {}, {}] },
      },
    } as never);

    expect([indexOf(first), indexOf(second), indexOf(outline), indexOf(other), indexOf(outline)]).toEqual([
      0, 2, 3, 4, 3,
    ]);
  });
});

describe('modelReadKeyOf', () => {
  const knight = (fields: Partial<TableWorldModel> = {}): TableWorldModel => ({
    owner: 'knight',
    kind: 'character',
    url: 'blob:knight',
    model: { identifier: 'knight-model', scale: 1, turnDeg: 0, idle: '', walk: '', ...PIECE_MODEL_AS_MADE },
    foot: { x: 100, y: 200, z: 0 },
    footprintPx: 50,
    heightPx: 100,
    rotateDeg: 0,
    rollDeg: 0,
    pivotPx: 25,
    altitudePx: 0,
    walking: false,
    ...fields,
  });

  it('reads the model of the piece pointed out apart from one with the same effects, which glows otherwise', () => {
    const glowing = knight({ pictureEffects: 'glow:yellow' });
    const pointed = knight({ pictureEffects: 'glow:yellow', pointedOut: true });

    expect(modelReadKeyOf(pointed)).not.toBe(modelReadKeyOf(glowing));
    expect(modelBaseKeyOf(pointed)).toBe(modelBaseKeyOf(glowing));
    expect(modelReadKeyOf(knight({ pointedOut: true }))).toBe(modelReadKeyOf(knight()));
  });
});
