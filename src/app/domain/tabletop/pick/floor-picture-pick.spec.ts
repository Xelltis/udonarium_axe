import { TableRay } from '@axe/domain/tabletop/camera/table-camera';
import { AMBIENCE_PICK_LAYER, ambiencePickTarget } from '@axe/domain/tabletop/pick/ambience-pick';
import {
  FLOOR_PICTURE_PICK_LAYER,
  floorPictureCorners,
  floorPicturePickOrder,
  floorPicturePickTarget,
  floorPicturePlaceAt,
} from '@axe/domain/tabletop/pick/floor-picture-pick';
import { pickFirst, pickTarget } from '@axe/domain/tabletop/pick/pick-index';

/** A line of sight straight down onto a point of the board. */
function down(x: number, y: number): TableRay {
  return { origin: { x, y, z: 1000 }, direction: { x: 0, y: 0, z: -1 } };
}

const box = { x: 100, y: 100, width: 200, height: 100 };

describe('a picture laid on the floor as it is picked', () => {
  it('lies flat on the floor inside its outline, picked on its own layer', () => {
    const target = floorPicturePickTarget('picture', box, 0, -2);

    expect(target.layer).toBe(FLOOR_PICTURE_PICK_LAYER);
    expect(pickTarget(target, down(150, 120))?.point.z).toBeCloseTo(0, 6);
    expect(pickTarget(target, down(90, 120))).toBeNull();
  });

  it('is read across from its left edge and down from its top edge, turned as it lies', () => {
    expect(floorPicturePlaceAt(box, 0, 150, 125)).toEqual({ u: 0.25, v: 0.25 });
    const turned = floorPicturePlaceAt(box, 90, 200, 50);
    expect(turned.u).toBeCloseTo(0, 6);
    expect(turned.v).toBeCloseTo(0.5, 6);
    expect(floorPictureCorners(box, 0)[0]).toEqual({ x: 100, y: 100 });
  });

  it('lets a press through where its picture is clear, read as the picture is', () => {
    const target = floorPicturePickTarget('picture', box, 0, -2, { solidAt: (u) => u > 0.5 });

    expect(pickTarget(target, down(150, 150))).toBeNull();
    expect(pickTarget(target, down(250, 150))).not.toBeNull();
  });

  it('follows the raised ground under it, inside its outline as it is turned alone', () => {
    const ground = { heightAt: (x: number) => (x < 200 ? 0 : 40), low: -1, high: 41 };
    const target = floorPicturePickTarget('picture', box, 45, -2, { ground });

    expect(pickTarget(target, down(180, 150))?.point.z).toBeCloseTo(0, 3);
    expect(pickTarget(target, down(230, 150))?.point.z).toBeCloseTo(40, 3);
    expect(pickTarget(target, down(110, 60)), 'inside the box it is squared up in, outside the picture').toBeNull();
  });

  it('lies behind a look laid over the ground, the later of two pictures in front', () => {
    const under = floorPicturePickTarget('under', box, 0, floorPicturePickOrder(0));
    const over = floorPicturePickTarget('over', box, 0, floorPicturePickOrder(1));
    const look = ambiencePickTarget('look', 100, 100, 200, 100);

    expect(pickFirst([under, over], down(150, 150))?.target.id).toBe('over');
    expect(pickFirst([over, look], down(150, 150))?.target.layer).toBe(AMBIENCE_PICK_LAYER);
  });
});
