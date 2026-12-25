import {
  cellAt,
  DungeonCell,
  type DungeonLayout,
  type DungeonRoom,
  type DungeonRoomRoleValue,
  roomCells,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { type AmbiencePatches, patchesOver } from '@axe/domain/tabletop/field/ambience-patches';
import type { GridType } from '@axe/domain/tabletop/grid-type';
import type { MapAmbience } from '@axe/domain/tabletop/map-blocks';

/** Which rooms of a place an effect is laid in. */
interface DressedRooms {
  /** The parts the rooms play. */
  readonly roles: readonly DungeonRoomRoleValue[];
  /** The kinds of room, of those the place keeps for the part the room plays, one or several. Left out, any. */
  readonly set?: string | readonly string[];
}

/** An effect over patches of the floor of some rooms: mist, moss with its toadstools, frost. */
export interface RoomPatches extends DressedRooms, AmbiencePatches {}

/** An effect in the middle of some rooms, each once: a shaft of light, will-o'-the-wisps over a tomb. */
export interface RoomSpot extends DressedRooms, Pick<AmbiencePatches, 'kind' | 'density' | 'color' | 'most'> {
  /** How far across it is, in cells, where the room has that much floor. */
  readonly size: number;
}

export type RoomDressing = RoomPatches | RoomSpot;

function isSpot(dressing: RoomDressing): dressing is RoomSpot {
  return 'size' in dressing;
}

function roomsOf(layout: DungeonLayout, { roles, set }: DressedRooms): DungeonRoom[] {
  const sets = set === undefined ? null : typeof set === 'string' ? [set] : set;
  return layout.rooms.filter((room) => roles.includes(room.role) && (!sets || sets.includes(room.set ?? '')));
}

/** The square in the middle of a room, as wide as is asked or as the room has floor for. */
function middleOf(layout: DungeonLayout, room: DungeonRoom, size: number): MapAmbience['rect'] | null {
  for (let across = Math.min(size, room.w, room.h); across > 0; across--) {
    const rect = {
      x: room.x + Math.floor((room.w - across) / 2),
      y: room.y + Math.floor((room.h - across) / 2),
      w: across,
      h: across,
    };
    const cells = Array.from({ length: across * across }, (_, at) => [at % across, Math.floor(at / across)] as const);
    if (cells.every(([dx, dy]) => cellAt(layout, rect.x + dx, rect.y + dy) === DungeonCell.Room)) return rect;
  }
  return null;
}

/**
 * The effects laid in the rooms of a place, which are to be looked at and no more. It is worked out from the
 * layout and its seed alone, so that the same place wears the same.
 */
export function dressRooms(
  layout: DungeonLayout,
  dressings: readonly RoomDressing[],
  gridType: GridType
): MapAmbience[] {
  return dressings.flatMap((dressing, at): MapAmbience[] => {
    const rooms = roomsOf(layout, dressing);
    if (isSpot(dressing)) {
      const { kind, density, color, most, size } = dressing;
      return rooms
        .flatMap((room) => middleOf(layout, room, size) ?? [])
        .slice(0, most)
        .map((rect) => ({ rect, kind, density, name: kind, ...(color ? { color } : {}) }));
    }
    const cells = [...new Set(rooms.flatMap((room) => roomCells(layout, room)))].filter(
      (cell) => layout.cells[cell] === DungeonCell.Room
    );
    return patchesOver(dressing, cells, layout, 1, gridType, layout.seed + 5437 + at * 149);
  });
}
