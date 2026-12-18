import { OPPOSITE_SIDE, type Side, SIDE_STEPS, SIDES_FAR_FIRST } from '@axe/domain/tabletop/cell-steps';
import {
  cellAt,
  DungeonCell,
  type DungeonLayout,
  type DungeonPoint,
  type DungeonRoom,
  plainWallOf,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';

/** The cells of a room along one side of it, those nearest the middle of the side first. */
function alongSide(room: DungeonRoom, side: Side): DungeonPoint[] {
  const across = side === 'n' || side === 's';
  const length = across ? room.w : room.h;
  const middle = (length - 1) / 2;
  return Array.from({ length }, (_, at) => at)
    .sort((one, other) => Math.abs(one - middle) - Math.abs(other - middle) || one - other)
    .map((at) =>
      across
        ? { x: room.x + at, y: side === 'n' ? room.y : room.y + room.h - 1 }
        : { x: side === 'w' ? room.x : room.x + room.w - 1, y: room.y + at }
    );
}

/**
 * Where in a room a stair stands with its back to a wall, and the side its steps are climbed from: before
 * a stretch of wall that is whole behind it and to either side of it, no way through and nothing seen
 * through. Nothing in a room with no such wall.
 */
function spotByWall(layout: DungeonLayout, room: DungeonRoom): { at: DungeonPoint; from: Side } | null {
  const whole = plainWallOf(layout);
  for (const side of SIDES_FAR_FIRST) {
    const { dx, dy } = SIDE_STEPS[side];
    const at = alongSide(room, side).find(
      ({ x, y }) =>
        cellAt(layout, x, y) === DungeonCell.Room &&
        [-1, 0, 1].every((off) => whole(x + dx + off * Math.abs(dy), y + dy + off * Math.abs(dx)))
    );
    if (at) return { at, from: OPPOSITE_SIDE[side] };
  }
  return null;
}

/**
 * Stands the stairs of a place against the walls of the rooms they are in, where the steps up have
 * something to climb to and the well of the steps down is out of the way of the middle of the room, and
 * says which side each is climbed from. A stair in a room with no wall for it, and the mouth of a tunnel,
 * stays where it was.
 */
export function standStairsByWalls(layout: DungeonLayout): void {
  const first = layout.rooms[0];
  if (!first || layout.mouth) return;
  const { entrance, exit } = layout;
  const onlyStair = exit.x === entrance.x && exit.y === entrance.y;
  const last = layout.rooms.find(
    (room) => exit.x >= room.x && exit.y >= room.y && exit.x < room.x + room.w && exit.y < room.y + room.h
  );
  const up = spotByWall(layout, first);
  const down = onlyStair || !last ? null : spotByWall(layout, last);
  if (up) layout.entrance = up.at;
  if (onlyStair) layout.exit = { ...layout.entrance };
  if (down) layout.exit = down.at;
  layout.stairsFrom = { ...(up ? { up: up.from } : {}), ...(down ? { down: down.from } : {}) };
}
