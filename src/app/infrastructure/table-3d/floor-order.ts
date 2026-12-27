/**
 * How far ahead of the board the things lying on the floor are drawn, where they lie in its plane and
 * would otherwise flicker against it and against each other: the board itself not at all, then the
 * pictures a table lays over its board and the pictures laid on its floor, then the faces of the
 * blocks, so a block made as high as nothing is drawn over the floor it stands on, then the faces of
 * a block with no thickness, a sheet stood against the face of another or laid on its top, then the
 * grid, a picture held upright against a face and what is laid over a face, a sheet's among them, then
 * the canvases laid on the floor, as
 * where a piece may move, which show over all of those, and last the lines drawn over the table, a
 * ruler laid on the floor among them, which show over everything they lie on.
 *
 * A pull ahead is told in the depth's own steps, and in steps of how steeply the face is seen. The
 * pictures over the board are laid on the board's own shape and need no more than one step; the
 * faces of the blocks are other shapes, told apart from the floor by the slant as well. Only a face
 * lying level in the floor's plane or on another level face is, as a sheet's flat face and the top
 * of a block sunk to the floor do; every other face of a block is pulled by the steps alone, as
 * {@link withoutSlant} gives its pull. A picture laid on the floor lies on the board's own shape where
 * the board has more than one piece to it, and on a shape of its own over a flat square board, which
 * {@link PICTURES_OVER_BOARD} pulls.
 */
export const LAYERS_OVER_BOARD = { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -1 } as const;

/**
 * A picture laid on the floor over a shape of its own rather than the board's: a step and half the
 * slant ahead of the board, so it does not flicker against a board it does not share its corners
 * with however steeply it is seen, and still a step and half the slant behind the faces of the blocks
 * lying level on the floor, which are pulled by the whole slant and two steps; see {@link LAYERS_OVER_BOARD}.
 */
export const PICTURES_OVER_BOARD = { polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -1 } as const;

/** How far ahead of what lies behind it in the same plane a material is drawn; see {@link LAYERS_OVER_BOARD}. */
export interface FloorPull {
  readonly polygonOffset: true;
  readonly polygonOffsetFactor: number;
  readonly polygonOffsetUnits: number;
}

/**
 * A pull ahead told in the depth's steps alone, for a face of a block lying neither in the floor's
 * plane nor on another level face. The faces lying in its own plane, as a sheet stood against a wall,
 * are pulled the same way, so the steps alone keep them in order; pulled by the slant as well, a face
 * seen more steeply than another it meets at an edge would be drawn over it there, though behind it.
 */
export function withoutSlant(pull: FloorPull): FloorPull {
  return { ...pull, polygonOffsetFactor: 0 };
}

/** The faces of the blocks, drawn ahead of the board and what is laid over it; see {@link LAYERS_OVER_BOARD}. */
export const FACES_OVER_FLOOR = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 } as const;

/**
 * The faces of a block with no thickness one way, drawn ahead of the face of another block they lie
 * against, which the hair they stand off it does not tell apart from far off; see {@link LAYERS_OVER_BOARD}.
 */
export const SHEETS_OVER_FACES = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 } as const;

/** The grid, and a picture laid over a face, drawn ahead of the faces of the blocks and of the sheets; see {@link LAYERS_OVER_BOARD}. */
export const LAID_OVER_FACES = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 } as const;

/**
 * A picture standing up a set way rather than turned to the eye, as a note or a white board stood
 * against the side of a block, drawn ahead of the side it stands in the plane of and of a sheet's; as
 * upright as the sides are, it is pulled by the steps alone, as they are. See {@link LAYERS_OVER_BOARD}.
 */
export const HELD_OVER_FACES = withoutSlant(LAID_OVER_FACES);

/** The canvases laid on the floor, drawn ahead of all the rest of it; see {@link LAYERS_OVER_BOARD}. */
export const CANVASES_OVER_ALL = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8 } as const;

/**
 * The lines drawn over the table, the guides of a ruler or a range and the edges of a solid, drawn
 * ahead of everything on the floor, the canvases too, so a line laid in the floor's plane is not lost
 * under what it lies on; see {@link LAYERS_OVER_BOARD}.
 */
export const LINES_OVER_ALL = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -12 } as const;
