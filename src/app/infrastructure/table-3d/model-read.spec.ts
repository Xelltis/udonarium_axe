import { materialIndexIn } from '@axe/infrastructure/table-3d/model-read';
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
