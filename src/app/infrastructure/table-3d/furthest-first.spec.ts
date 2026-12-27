import { furthestFirst, type Listed, type Stand, standOn } from '@axe/infrastructure/table-3d/furthest-first';
import { BoxGeometry, Mesh, type Object3D, PerspectiveCamera, Vector3 } from 'three/webgpu';

/** An eye north of the things looked at, looking down on them; the scene runs up along its y and south along its z. */
function eyeAt(x: number, y: number, z: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(50, 1, 100, 5000);
  camera.position.set(x, y, z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  return camera;
}

/** Something about to be drawn, its shape about a middle whether by its place or by its shape alone, as three lists it. */
function listed(
  name: string,
  middle: [number, number, number],
  { stand = null as Stand | null, renderOrder = 3, shapeCarriesPlace = false, seenBy = eyeAt(0, 1000, 1000) } = {}
): Listed {
  const geometry = new BoxGeometry(10, 10, 10);
  if (shapeCarriesPlace) geometry.translate(...middle);
  geometry.computeBoundingSphere();
  const object = new Mesh(geometry);
  object.name = name;
  if (!shapeCarriesPlace) object.position.set(...middle);
  object.updateMatrixWorld();
  standOn(object, stand);
  const z = new Vector3(...middle).project(seenBy).z;
  return { groupOrder: 0, renderOrder, z, id: object.id, object: object as Object3D };
}

function inOrder(things: Listed[], eye = eyeAt(0, 1000, 1000)): string[] {
  const looks = eye.getWorldDirection(new Vector3());
  return [...things].sort(furthestFirst(looks)).map(({ object }) => object!.name);
}

describe('the order what is see-through is drawn in', () => {
  it('draws the furthest off the way the eye looks first, by the middle of its shape wherever that is kept', () => {
    for (const shapeCarriesPlace of [false, true]) {
      for (const [z, order] of [
        [1000, ['north', 'south']],
        [-1000, ['south', 'north']],
      ] as const) {
        const eye = eyeAt(0, 1000, z);
        const things = [
          listed('south', [0, 50, 200], { shapeCarriesPlace, seenBy: eye }),
          listed('north', [0, 50, -200], { shapeCarriesPlace, seenBy: eye }),
        ];
        expect(inOrder(things, eye)).toEqual(order);
      }
    }
  });

  const WALL = listed('wall', [0, 100, 25], { stand: { from: 0, to: 200 }, shapeCarriesPlace: true });

  it('draws a wall over a note standing behind it, seen from above, however much taller the note is or higher it hangs', () => {
    for (const stand of [
      { from: 0, to: 400 },
      { from: 150, to: 250 },
    ]) {
      const middle: [number, number, number] = [0, (stand.from + stand.to) / 2, 0];
      expect(inOrder([WALL, listed('note', middle, { stand })])).toEqual(['note', 'wall']);
      expect(inOrder([listed('wall', [0, 100, 25]), listed('note', middle)])).toEqual(['wall', 'note']);
    }
  });

  it('draws the roof over what stands under it, and under what stands on it', () => {
    const roof = listed('roof', [0, 200, 0], { stand: { from: 200, to: 200 }, shapeCarriesPlace: true });
    const under = listed('under', [0, 50, 40], { stand: { from: 0, to: 100 } });
    const on = listed('on', [0, 250, 40], { stand: { from: 200, to: 300 } });
    expect(inOrder([on, roof, under])).toEqual(['under', 'roof', 'on']);
  });

  it('tells what stands from what does not by how far off each is', () => {
    const [behind, before] = [listed('behind', [0, 20, -300]), listed('before', [0, 20, 300])];
    expect(inOrder([before, WALL, behind])).toEqual(['behind', 'wall', 'before']);
  });

  it('keeps to the places things have in the order drawn, and to the order they were made in at one place', () => {
    const [first, second] = [listed('first', [0, 0, 0]), listed('second', [0, 0, 0])];
    const under = listed('under', [0, 0, 500], { renderOrder: 1 });
    expect(inOrder([second, first, under])).toEqual(['under', 'first', 'second']);
  });
});
