import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import {
  DOOR_OPENS_MS,
  DoorsMoving,
  openedBy,
  openingFrom,
  openShareOf,
  partOpeningOf,
} from '@axe/infrastructure/table-3d/door-opening';
import { Matrix4, Object3D, Vector3 } from 'three/webgpu';

function saying(extras: Record<string, unknown>): Object3D {
  const node = new Object3D();
  node.userData = extras;
  return node;
}

const near = (point: Vector3) => point.toArray().map((value) => Math.round(value * 1000) / 1000 + 0);

describe('what a part of a door does as it opens', () => {
  it('is read off its node, or the nearest it hangs from that says, a plain hinge as a turn about the upright', () => {
    const leaf = saying({ hinge: [-0.4, 0, 0], swing: 90 });
    const mesh = new Object3D();
    leaf.add(mesh);

    expect(partOpeningOf(mesh)).toMatchObject([{ deg: 90, from: 0, to: 1 }]);
    expect(partOpeningOf(mesh)![0].at.toArray()).toEqual([-0.4, 0, 0]);
    expect(partOpeningOf(new Object3D())).toBeNull();
  });

  it('leaves out what moves nothing or cannot be read, and is nothing where nothing is left', () => {
    const steps = [{ deg: 40, axis: [0, 0, 2] }, { shift: [1, 0, 0], from: 0.5, to: 0.5 }, { deg: 0 }, 'open', null];

    const read = partOpeningOf(saying({ opens: steps }))!;
    expect(read).toHaveLength(1);
    expect(read[0].axis.toArray()).toEqual([0, 0, 1]);
    expect(partOpeningOf(saying({ opens: [{ shift: [0, 0, 0] }, { deg: 'far' }] }))).toBeNull();
  });

  it('moves a part off as far as the model is scaled that way, gently at either end', () => {
    const opening = partOpeningOf(saying({ opens: [{ shift: [0.5, 0, 0] }] }))!;
    const scaling = new Matrix4().makeScale(100, 40, 20);
    const gone = (share: number) => near(new Vector3().applyMatrix4(openedBy(scaling, opening, share)))[0];

    expect([gone(0), gone(0.5), gone(1)]).toEqual([0, 25, 50]);
    expect(gone(0.1)).toBeLessThan(5);
  });

  it('does one thing after another, what is nearest the part itself first', () => {
    // A wheel turned about its own middle, then carried round with the leaf it is on.
    const opening = partOpeningOf(
      saying({
        opens: [
          { at: [1, 0, 0], axis: [0, 0, 1], deg: 90, to: 0.5 },
          { at: [0, 0, 0], deg: -90, from: 0.5 },
        ],
      })
    )!;
    const rim = (share: number) => near(new Vector3(2, 0, 0).applyMatrix4(openedBy(new Matrix4(), opening, share)));

    expect(rim(0)).toEqual([2, 0, 0]);
    expect(rim(0.5)).toEqual([1, 1, 0]);
    expect(rim(1)).toEqual([0, 1, 1]);
  });

  it('turns unstretched about where the scaling puts its hinge, measured from the foot of the model', () => {
    const made = partOpeningOf(saying({ hinge: [1, 5, 0], swing: 90 }))!;
    const [fromFoot] = openingFrom(made, new Matrix4().makeTranslation(-2, -5, 0));
    expect(fromFoot.at.toArray()).toEqual([-1, 0, 0]);

    const opened = openedBy(new Matrix4().makeScale(50, 100, 10), [fromFoot], 1);
    expect(near(new Vector3(-50, 0, 0).applyMatrix4(opened))).toEqual([-50, 0, 0]);
    expect(near(new Vector3(0, 0, 0).applyMatrix4(opened))).toEqual([-50, 0, -50]);
  });
});

describe('DoorsMoving', () => {
  const shut = { open: false, shiftX: 0, shiftY: 0, turnDeg: 0, liftPx: 0 };
  const lifted = { ...shut, open: true, liftPx: 80 };
  const model = (owner: string, door?: TableWorldModel['door']) =>
    ({ owner, ...(door ? { door } : {}) }) as TableWorldModel;
  const takes = () => DOOR_OPENS_MS;

  it('stands a door as it is when it is first seen, and leaves alone what is no door', () => {
    const doors = new DoorsMoving();
    const [open, wall] = [model('door', lifted), model('wall')];
    doors.set([open, wall]);

    expect([doors.isMoving('door'), doors.isMoving('wall')]).toEqual([false, false]);
    expect([doors.drawn(open), doors.drawn(wall)]).toEqual([open, wall]);
    expect([openShareOf(open), openShareOf(wall)]).toEqual([1, 0]);
  });

  it('opens a door a little at a time once it is worked, and shuts it the way it opened', () => {
    const doors = new DoorsMoving();
    doors.set([model('door', shut)]);
    doors.set([model('door', lifted)]);

    doors.advance(1000, true, takes);
    expect([...doors.advance(1000 + DOOR_OPENS_MS / 2, true, takes)]).toEqual(['door']);
    expect(openShareOf(doors.drawn(model('door', lifted)))).toBeCloseTo(0.5);

    // Shut while it is halfway, it goes back from there, by where it would have stood open.
    doors.set([model('door', shut)]);
    doors.advance(1020 + DOOR_OPENS_MS / 2, true, takes);
    const on = doors.drawn(model('door', shut));
    expect(on.door).toMatchObject({ open: true, liftPx: 80 });
    expect(openShareOf(on)).toBeLessThan(0.5);
    doors.advance(2000, true, takes);
    expect(doors.isMoving('door')).toBe(false);
    expect(doors.advance(4000, true, takes).size).toBe(0);
  });

  it('is at once where it goes for whoever asks for less motion, and forgets a door that is gone', () => {
    const doors = new DoorsMoving();
    doors.set([model('door', shut)]);
    doors.set([model('door', lifted)]);
    expect(doors.advance(10, false, takes).size).toBe(1);
    expect(doors.isMoving('door')).toBe(false);

    doors.set([]);
    doors.set([model('door', shut)]);
    expect(doors.isMoving('door')).toBe(false);
  });
});
