import type { CellPoint } from '@axe/domain/tabletop/fog/cell-grid';
import { type WallGap, type WallLook, wallLookOf } from '@axe/domain/tabletop/wall-look';
import { hidesWhatIsBehind, LOW_WALL_CELLS } from '@axe/domain/tabletop/world/near-walls';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import { runsStraight, type WallArm, type WallJoinCell } from '@axe/domain/tabletop/world/wall-joins';
import { openedBy, openShareOf, type PartOpening } from '@axe/infrastructure/table-3d/door-opening';
import { Matrix4, type Object3D, Vector3 } from 'three/webgpu';

const RADIANS = Math.PI / 180;

/**
 * Which part of a joined wall's kit a mesh is: the hub that stands in the middle of every cell, or a
 * half of a stretch of wall, made from the middle of a cell out to its east side, or a whole door or
 * arch, made round the middle of the gap it fills.
 */
export interface KitPart {
  readonly hub?: boolean;
  /**
   * The look it is drawn for, empty for the plain wall; left out for the one arm of a kit that has no
   * looks, which every stretch of it wears.
   */
  readonly look?: WallLook | WallGap | '';
  /** A second look it is drawn for as well, as the arch over the front of a shop is whether that is open or shut. */
  readonly also?: WallLook;
  /** For an arch, how many cells of open floor it was made over. */
  readonly cells?: number;
  /**
   * Which of the stretches of wall it is drawn for, where the kit has more than one picture of one
   * look: each stretch is numbered, by where it stands, from nought to one less than the kit's `bays`.
   */
  readonly of?: readonly number[];
  /**
   * How it stands in a wall of another height than its kit was made: as far from the foot of the wall as it was made, or
   * as far from its top, or filling what those two leave, from one share of its height as made to another. One that
   * says nothing is stretched with the wall.
   */
  readonly holds?: 'foot' | 'top' | 'more' | readonly [from: number, to: number];
  /**
   * For one that holds to nothing and is laid again and again under those that hold to the top, how tall it was made,
   * in cells.
   */
  readonly step?: number;
  /**
   * Which side of a wall it is drawn on, by whether that looks into a room or out of doors, or, where the wall has a room
   * on either side, `inner` in place of `in` for a kit that has parts for that; and on which hand of the arm it was made.
   */
  readonly side?: 'in' | 'inner' | 'out';
  readonly hand?: 'l' | 'r';
  /** For a hub drawn only where the wall does not run straight on, as the post at a corner is. */
  readonly at?: 'corner';
  /**
   * For one drawn only where what its cell wears goes on past the side it runs to, or only where that ends there, as
   * the haunch of an arch does.
   */
  readonly run?: 'on' | 'end';
  /**
   * Whether it is drawn only in a wall that reaches further down than its kit was made to, as past the edge of a floor
   * on posts.
   */
  readonly reaching?: boolean;
}

/** What a kit is placed from: its parts, where each stands as made, and how many stretches its pictures are dealt over. */
export interface WallKit {
  readonly bays?: number;
  /** How tall it was made, in cells, for a kit with parts that hold to the foot or to the top of its walls. */
  readonly tall?: number;
  /**
   * How many cells apart its posts stand in a straight run of wall of a look, for looks that slide past where a post
   * would be: the hubs between are left out there. In every cell for any other.
   */
  readonly posts?: Readonly<Partial<Record<WallLook, number>>>;
  readonly parts?: readonly {
    readonly within: Matrix4;
    readonly kit?: KitPart;
    readonly opening?: PartOpening;
  }[];
}

/**
 * Which part of a joined wall's kit a mesh is, as its node, or the nearest one it hangs from that says, says in its
 * extras: `{ "part": "hub" }`, `{ "part": "arm" }` for a stretch whatever it wears, or `{ "look": "grate" }` with the
 * cells an arch is made over as `cells` and the stretches a picture is for as `of`, and `holds` in either for how it
 * stands in a wall of another height.
 */
export function kitPartOf(object: Object3D): KitPart {
  for (let node: Object3D | null = object; node; node = node.parent) {
    const said = node.userData as Readonly<Record<'part' | 'look' | 'also' | 'cells' | 'of', unknown>>;
    const drawn = drawnWhereOf(node.userData);
    if (said.part === 'hub') return { hub: true, ...drawn };
    if (said.part === 'arm') return drawn;
    if (typeof said.look !== 'string') continue;
    const also = wallLookOf(said.also);
    return {
      look: said.look as KitPart['look'],
      ...(also ? { also } : {}),
      ...(Number.isInteger(said.cells) ? { cells: said.cells as number } : {}),
      ...(Array.isArray(said.of) ? { of: said.of as number[] } : {}),
      ...drawn,
    };
  }
  return {};
}

/** What a part says of how it stands and of where alone it is drawn. */
function drawnWhereOf(said: Readonly<Record<string, unknown>>): Partial<KitPart> {
  const holds = holdsOf(said['holds']);
  const { step, side, hand, at, run } = said;
  return {
    ...(holds ? { holds } : {}),
    ...(typeof step === 'number' && step > 0 ? { step } : {}),
    ...(side === 'in' || side === 'inner' || side === 'out' ? { side } : {}),
    ...(hand === 'l' || hand === 'r' ? { hand } : {}),
    ...(at === 'corner' ? { at } : {}),
    ...(run === 'on' || run === 'end' ? { run } : {}),
    ...(said['reaching'] === true ? { reaching: true } : {}),
  };
}

/**
 * How far apart a kit says its posts stand, in the extras of its scene as `{ "posts": { "panel": 2 } }`; nothing for
 * one that does not.
 */
export function postsOf(said: unknown): WallKit['posts'] {
  if (typeof said !== 'object' || said === null) return undefined;
  const told = Object.entries(said).filter(([look, apart]) => wallLookOf(look) && Number.isInteger(apart) && apart > 1);
  return told.length > 0 ? (Object.fromEntries(told) as WallKit['posts']) : undefined;
}

/** How a part says it holds to the height of its wall, or nothing for one that is stretched with it. */
function holdsOf(said: unknown): KitPart['holds'] {
  if (said === 'foot' || said === 'top' || said === 'more') return said;
  if (!Array.isArray(said)) return undefined;
  const [from, to] = said as unknown[];
  return typeof from === 'number' && typeof to === 'number' && from >= 0 && to > from ? [from, to] : undefined;
}

/**
 * A wall lower than this share of the height its kit was made to is drawn all of it stretched, there being nothing left
 * between its foot and its top.
 */
const LEAST_HELD = 0.85;

/**
 * How a part of a kit made a unit tall is brought to a wall so tall: how far it is stretched upright and how far over the
 * foot of the wall it is lifted, in table pixels. One laid again and again stands as often as it is, and nowhere in a
 * wall no taller than its kit was made.
 */
function uprightsOf(kit: WallKit, part: KitPart | undefined, height: number, cell: number): Matrix4[] {
  const made = (kit.tall ?? 0) * cell;
  const holds = part?.holds;
  const isPressed = made <= 0 || height < made * LEAST_HELD;
  if (part?.reaching && height < made + cell * REACHES_FROM) return [];
  if (holds === 'more') {
    const room = height - made;
    if (isPressed || room <= 1e-6) return [];
    const step = (part?.step ?? kit.tall!) * cell;
    const times = Math.max(1, Math.round(room / step));
    const tall = (made * room) / (times * step);
    return Array.from({ length: times }, (_, at) =>
      new Matrix4().makeTranslation(0, (room * at) / times, 0).scale(new Vector3(1, tall, 1))
    );
  }
  return [uprightOf(holds, isPressed, made, height)];
}

/** How much further down than it was made to a wall has to reach for the parts of its kit made for that, in cells. */
const REACHES_FROM = 0.2;

function uprightOf(holds: KitPart['holds'], isPressed: boolean, made: number, height: number): Matrix4 {
  if (!holds || isPressed || holds === 'more') return new Matrix4().makeScale(1, height, 1);
  if (holds === 'foot') return new Matrix4().makeScale(1, made, 1);
  if (holds === 'top') return new Matrix4().makeTranslation(0, height - made, 0).scale(new Vector3(1, made, 1));
  const [from, to] = holds;
  const [foot, top] = [made * from, height - made * (1 - to)];
  const stretch = (top - foot) / (to - from);
  return new Matrix4().makeTranslation(0, foot - stretch * from, 0).scale(new Vector3(1, stretch, 1));
}

/**
 * Whether a model's scene is a joined wall's kit of many parts, as it says by how many stretches of wall
 * its pictures are dealt out over. Such a kit's walls, piers and arches stand side by side, some in the
 * way of the light and some not, and all of them are lit by the lamps alone: drawn as light as the floor
 * at their foot, as anything else not in the way of the light is, its piers would stand out white.
 */
export function isWallKit(scene: Object3D): boolean {
  const said = scene.userData as { fit?: unknown; bays?: unknown };
  return said.fit === 'joined' && said.bays !== undefined;
}

/** Whether a kit has a part of its own for a look. */
function hasLook(kit: WallKit, look: KitPart['look']): boolean {
  return kit.parts?.some(({ kit: part }) => part?.look === look || (!!look && part?.also === look)) === true;
}

/**
 * One copy of a part of a joined wall's kit: where it stands, where it goes to as the wall is drawn low
 * for what is behind it to be seen, null for one that stays, and the middles of the cells it stands
 * over, in table pixels, by which whether it is drawn low is told.
 */
export interface WallStand {
  readonly tall: Matrix4;
  readonly low: Matrix4 | null;
  readonly over: readonly CellPoint[];
  /** Whether it stands under the floor, out of sight, until the wall is drawn low. */
  readonly onlyLow?: boolean;
  /**
   * Whether it is a door, or the pier a door hangs on, which goes low only as the door does: told by the
   * middles of the door's cells, among the doors drawn low (see `LowWalls.doors`).
   */
  readonly door?: boolean;
}

/** Where a joined wall's parts stand, as {@link wallStandsOf} has them, standing at their full height. */
export function joinedPlacementsOf(model: TableWorldModel, kit: WallKit): Matrix4[][] {
  return wallStandsOf(model, kit).map((stands) => stands.filter((stand) => !stand.onlyLow).map((stand) => stand.tall));
}

/**
 * Where a joined wall stands on every cell of a block: its hub in the middle of each cell, and its arm
 * from there out to each side the cell reaches out to, as far as that side and turned to it, all
 * brought to the block's height, stretched to it or holding to its foot or its top, or to that of the wall beside it
 * for an arm that stands as that one does. A block that reaches out to nothing runs along its longer side, as
 * a tile does, from one end of each cell to the other.
 *
 * A kit with looks draws each stretch of wall as the look it wears, and stone standing alone as a part of
 * its own where it has one, in place of its hub, as a pier that broke off is. One with doors or arches of
 * its own draws them whole over the gaps left for them, from the middle of one wall to the middle of the
 * next, so that its walls reach out to none. Drawn low, such a wall sinks into the floor until only its
 * top shows, and an arch sinks away whole, the wall on either side reaching out to it as it does to
 * wall. A door stands as it is, with its frame and the piers at either end of it, as it is there to be
 * found and opened, and sinks with them as the wall does only among the doors drawn low.
 */
export function wallStandsOf(model: TableWorldModel, kit: WallKit): WallStand[][] {
  const gap = model.gap;
  if (gap && hasLook(kit, gap.look)) return gapStandsOf(model, kit, gap);
  const box = model.boxPx!;
  const cell = Math.max(1, box.cellPx ?? box.widthPx);
  const height = Math.max(1e-6, model.heightPx);
  const base = model.foot.z + model.altitudePx;
  const cells = model.joins ?? runningCellsOf(model, cell);
  const sunk = hidesWhatIsBehind(height / cell) ? height - cell * LOW_WALL_CELLS : 0;
  const loweredBy = (tall: Matrix4, by: number) => new Matrix4().makeTranslation(0, -by, 0).multiply(tall);
  return (kit.parts ?? []).map(({ within, kit: part }) => {
    const stands: WallStand[] = [];
    for (const { x, y, arms, look, along, wears: own } of cells) {
      const middle = new Matrix4().makeTranslation(x, base, y);
      const alone = look !== undefined && hasLook(kit, look);
      if (alone ? part?.look === look : part?.hub) {
        if (!alone && (part?.at === 'corner' ? runsStraight(arms) : !hasPost(kit, arms, along))) continue;
        const doors = hasLook(kit, 'door') ? arms.filter((arm) => arm.gap === 'door') : [];
        for (const upright of uprightsOf(kit, part, height, cell)) {
          const tall = middle
            .clone()
            .multiply(upright)
            .multiply(new Matrix4().makeScale(cell, 1, cell))
            .multiply(within);
          const low = sunk > 0 ? loweredBy(tall, sunk) : null;
          if (doors.length < 1) stands.push({ tall, low, over: [{ x, y }] });
          else stands.push({ tall, low, over: doors.map((arm) => beyond(arm, x, y)), door: true });
        }
        continue;
      }
      for (const arm of arms) {
        const spanned = arm.gap !== undefined && hasLook(kit, arm.gap);
        const onlyLow = spanned && arm.gap === 'arch';
        if ((spanned && !(onlyLow && sunk > 0)) || !wears(kit, part, arm, own, x, y)) continue;
        if (part?.side && !isOnSide(kit, part, arm)) continue;
        if (part?.run && (part.run === 'on') !== (arm.isOn === true)) continue;
        const turn = arm.deg * RADIANS;
        const foot = arm.stands ? new Matrix4().makeTranslation(x, arm.stands.basePx, y) : middle.clone();
        foot.multiply(new Matrix4().makeRotationY(-turn));
        for (const upright of uprightsOf(kit, part, arm.stands?.heightPx ?? height, cell)) {
          const tall = foot
            .clone()
            .multiply(upright)
            .multiply(new Matrix4().makeScale(arm.lengthPx * 2, 1, cell))
            .multiply(within);
          stands.push({
            tall: onlyLow ? loweredBy(tall, height + 1) : tall,
            low: sunk > 0 ? loweredBy(tall, sunk) : null,
            over: [{ x, y }, beyond(arm, x, y)],
            ...(onlyLow ? { onlyLow } : {}),
          });
        }
      }
    }
    return stands;
  });
}

/** Whether a post stands in the middle of a cell: in all but those a run of wall slides on through between two of its posts. */
function hasPost(kit: WallKit, arms: readonly WallArm[], along: number | undefined): boolean {
  const apart = arms[0]?.look && kit.posts?.[arms[0].look];
  return !apart || along === undefined || along % apart === 0;
}

/**
 * Whether a part made for one side of a wall is drawn along an arm: on the hand it was made on, where that looks where
 * it says.
 */
function isOnSide(kit: WallKit, { side, hand = 'r' }: KitPart, { indoors = [false, false] }: WallArm): boolean {
  if (!indoors[hand === 'l' ? 0 : 1]) return side === 'out';
  const isInner = indoors[0] && indoors[1] && kit.parts?.some((part) => part.kit?.side === 'inner');
  return side === (isInner ? 'inner' : 'in');
}

/** The middle of the cell a cell reaches out to with an arm, in table pixels. */
function beyond(arm: WallArm, x: number, y: number): CellPoint {
  const turn = arm.deg * RADIANS;
  const reach = arm.lengthPx * 2;
  return { x: x + Math.cos(turn) * reach, y: y + Math.sin(turn) * reach };
}

/** Whether a half stretch of wall reaching out from the middle of a cell is drawn with a part of its kit. */
function wears(
  kit: WallKit,
  part: KitPart | undefined,
  arm: WallArm,
  own: WallLook | '' | undefined,
  x: number,
  y: number
): boolean {
  if (part?.look === undefined) return true;
  const worn = own ?? arm.look;
  const look = worn && hasLook(kit, worn) ? worn : '';
  if (part.look !== look && (!look || part.also !== look)) return false;
  return !part.of || part.of.includes(stretchNumber(arm, x, y) % Math.max(1, kit.bays ?? 1));
}

/** A number for the stretch of wall a cell reaches out with, the same from either end of it: told by its middle. */
function stretchNumber(arm: WallArm, x: number, y: number): number {
  const turn = arm.deg * RADIANS;
  const at = Math.round(x + Math.cos(turn) * arm.lengthPx);
  const down = Math.round(y + Math.sin(turn) * arm.lengthPx);
  const mixed = Math.imul(Math.imul(at, 374761393) ^ Math.imul(down, 668265263), 1274126177);
  return ((mixed ^ (mixed >>> 15)) >>> 0) % 65536;
}

/**
 * Where a door or an arch of a kit stands over the gap it fills: round the middle of its block, as the
 * wall on either side runs, as large as it was made in cells, and as tall as its walls. Of the arches,
 * the one made over as many cells is drawn, or the widest the kit has, stretched to the gap, as the
 * doorway, made over one, is. The parts of the door that open are as far open as it is.
 */
function gapStandsOf(model: TableWorldModel, kit: WallKit, gap: NonNullable<TableWorldModel['gap']>): WallStand[][] {
  const box = model.boxPx!;
  const cell = Math.max(1, box.cellPx ?? box.widthPx);
  const top = model.foot.z + model.altitudePx + Math.max(1e-6, model.heightPx);
  const base = model.foot.z;
  const parts = kit.parts ?? [];
  const widths = parts.flatMap(({ kit: part }) => (part?.look === gap.look && part.cells ? [part.cells] : []));
  const made = widths.includes(gap.cells) ? gap.cells : Math.max(0, ...widths) || 1;
  const stretch = (gap.cells + 1) / (made + 1);
  const placed = new Matrix4()
    .makeTranslation(model.foot.x, base, model.foot.y)
    .multiply(new Matrix4().makeRotationY(-gap.deg * RADIANS));
  const standing = (tall: number) => new Matrix4().makeScale(cell * stretch, tall, cell);
  const height = top - base;
  const turn = gap.deg * RADIANS;
  const over = Array.from({ length: gap.cells }, (_, index) => {
    const along = (index - (gap.cells - 1) / 2) * cell;
    return { x: model.foot.x + Math.cos(turn) * along, y: model.foot.y + Math.sin(turn) * along };
  });
  const share = openShareOf(model);
  return parts.map(({ within, opening, kit: part }) => {
    if (part?.look !== gap.look || (part.cells ?? made) !== made) return [];
    const hung = (tall: number) => {
      const opened = opening ? openedBy(standing(tall), opening, share) : new Matrix4();
      return placed.clone().multiply(opened).multiply(standing(tall)).multiply(within);
    };
    const tall = hung(height);
    if (!hidesWhatIsBehind(height / cell)) return [{ tall, low: null, over }];
    if (gap.look === 'door') {
      const low = new Matrix4().makeTranslation(0, cell * LOW_WALL_CELLS - height, 0).multiply(tall);
      return [{ tall, low, over, door: true }];
    }
    return [{ tall, low: new Matrix4().makeTranslation(0, -height - 1, 0).multiply(tall), over }];
  });
}

/**
 * The cells of a block that reaches out to no wall beside it, each running from end to end along the
 * block's longer side, as it is turned, or for a block as deep as it is wide, the way its model is
 * turned.
 */
function runningCellsOf(model: TableWorldModel, cell: number): WallJoinCell[] {
  const box = model.boxPx!;
  const across = Math.max(1, Math.round(box.widthPx / cell));
  const deep = Math.max(1, Math.round(box.depthPx / cell));
  const turn = model.rotateDeg * RADIANS;
  const along =
    model.rotateDeg + (box.depthPx > box.widthPx ? 90 : box.depthPx < box.widthPx ? 0 : model.model.turnDeg);
  const arms = [
    { deg: along, lengthPx: cell / 2 },
    { deg: along + 180, lengthPx: cell / 2 },
  ];
  const cells: WallJoinCell[] = [];
  for (let i = 0; i < across; i++) {
    for (let j = 0; j < deep; j++) {
      const dx = -box.widthPx / 2 + (box.widthPx / across) * (i + 0.5);
      const dy = -box.depthPx / 2 + (box.depthPx / deep) * (j + 0.5);
      cells.push({
        x: model.foot.x + dx * Math.cos(turn) - dy * Math.sin(turn),
        y: model.foot.y + dx * Math.sin(turn) + dy * Math.cos(turn),
        arms,
      });
    }
  }
  return cells;
}
