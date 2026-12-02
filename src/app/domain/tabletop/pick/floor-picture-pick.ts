import type { FloorPictureBox } from '@axe/domain/tabletop/floor-picture';
import { MAX_FLOOR_PICTURES } from '@axe/domain/tabletop/floor-picture';
import type { PickShape } from '@axe/domain/tabletop/pick/pick-geometry';
import type { PickTarget } from '@axe/domain/tabletop/pick/pick-index';

/** The layer the pictures laid on the floor are picked on, as their alias names them. */
export const FLOOR_PICTURE_PICK_LAYER = 'floor-picture';

/**
 * The ground under a picture laid over raised ground: how high it stands at a point of the board, in
 * table pixels, and the lowest and the highest it reaches under the picture.
 */
export interface FloorPictureGround {
  readonly heightAt: (x: number, y: number) => number;
  readonly low: number;
  readonly high: number;
}

/**
 * Which of two things as far off a picture laid on the floor is in front of, by its place among the
 * pictures of its table, from 0 at the back: behind everything else picked on the floor, a look laid
 * over the ground among it, and the later of two pictures in front of the earlier.
 */
export function floorPicturePickOrder(place: number): number {
  return -3 + Math.min(Math.max(place, 0), MAX_FLOOR_PICTURES) / (MAX_FLOOR_PICTURES + 1);
}

/**
 * Where a point of the board lies on a picture laid on the floor, read as the picture is: across it
 * from its left edge and down it from its top edge, each from 0 to 1 inside it, as the picture lies
 * turned about its middle.
 */
export function floorPicturePlaceAt(
  box: FloorPictureBox,
  rotateDeg: number,
  x: number,
  y: number
): { u: number; v: number } {
  const turn = (rotateDeg * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const dx = x - (box.x + box.width / 2);
  const dy = y - (box.y + box.height / 2);
  return {
    u: (dx * cos + dy * sin) / (box.width || 1) + 0.5,
    v: (-dx * sin + dy * cos) / (box.height || 1) + 0.5,
  };
}

/**
 * The corners of a picture laid on the floor, turned about its middle, round from the corner at the top
 * left of the picture as it is read, in table pixels.
 */
export function floorPictureCorners(box: FloorPictureBox, rotateDeg: number): { x: number; y: number }[] {
  const turn = (rotateDeg * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const middleX = box.x + box.width / 2;
  const middleY = box.y + box.height / 2;
  return [
    [-box.width / 2, -box.height / 2],
    [box.width / 2, -box.height / 2],
    [box.width / 2, box.height / 2],
    [-box.width / 2, box.height / 2],
  ].map(([x, y]) => ({ x: middleX + x * cos - y * sin, y: middleY + x * sin + y * cos }));
}

/**
 * A picture laid on the floor as something a press can land on: the picture lying flat on the floor,
 * or over raised ground following the ground under it, and solid only inside its outline and where
 * `solidAt` says its picture is, read across and down the picture from 0 to 1.
 */
export function floorPicturePickTarget(
  id: string,
  box: FloorPictureBox,
  rotateDeg: number,
  order: number,
  options: {
    readonly ground?: FloorPictureGround | null;
    readonly solidAt?: ((u: number, v: number) => boolean) | null;
  } = {}
): PickTarget {
  const solidAt = options.solidAt ?? null;
  const corners = floorPictureCorners(box, rotateDeg);
  const ground = options.ground ?? null;
  if (!ground) {
    const [a, b, c, d] = corners.map((corner) => ({ ...corner, z: 0 }));
    return {
      id,
      layer: FLOOR_PICTURE_PICK_LAYER,
      order,
      surface: 'floor',
      shapes: [{ kind: 'quad', corners: [a, b, c, d] }],
      ...(solidAt ? { opaqueAt: (_shape: number, u: number, v: number) => solidAt(u, v) } : {}),
    };
  }
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const around = { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
  const shape: PickShape = {
    kind: 'draped',
    box: around,
    heightAt: ground.heightAt,
    low: ground.low,
    high: ground.high,
  };
  return {
    id,
    layer: FLOOR_PICTURE_PICK_LAYER,
    order,
    surface: 'floor',
    shapes: [shape],
    opaqueAt: (_shape, u, v) => {
      const place = floorPicturePlaceAt(box, rotateDeg, around.x + u * around.width, around.y + v * around.height);
      const inside = place.u >= 0 && place.u <= 1 && place.v >= 0 && place.v <= 1;
      return inside && (solidAt?.(place.u, place.v) ?? true);
    },
  };
}
