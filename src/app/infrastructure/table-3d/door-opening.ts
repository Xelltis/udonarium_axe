import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import { Matrix4, type Object3D, Vector3 } from 'three/webgpu';

const RADIANS = Math.PI / 180;

/**
 * One thing a part of a door does as the door opens: turning about an axis through a point and moving off, within a
 * share of the time the door takes, as the wheel of a hatch is turned before the hatch is let go of.
 */
export interface OpeningStep {
  /** The point the axis runs through and the axis, measured in the model as it was made. */
  readonly at: Vector3;
  readonly axis: Vector3;
  readonly deg: number;
  /** How far it goes, measured the same way. */
  readonly shift: Vector3;
  /** When it sets off and when it is there, from 0 as the door begins to open to 1 as it stands open. */
  readonly from: number;
  readonly to: number;
}

/** All that a part does as its door opens, one thing upon another, what is nearest the part itself first. */
export type PartOpening = readonly OpeningStep[];

/**
 * What a mesh of a door does as the door opens, as its node, or the nearest one it hangs from that says, says in its
 * extras: `{ "opens": [{ "at", "axis", "deg", "shift", "from", "to" }] }`, each but what it does left out where it is
 * nothing out of the common; or `{ "hinge": [x, y, z], "swing": degrees }` for a leaf that swings about an upright hinge.
 * Null for a mesh that stays where it is.
 */
export function partOpeningOf(object: Object3D): PartOpening | null {
  for (let node: Object3D | null = object; node; node = node.parent) {
    const said = node.userData as { opens?: unknown; hinge?: unknown; swing?: unknown };
    if (Array.isArray(said.opens)) {
      const steps = said.opens.flatMap((step) => stepOf(step) ?? []);
      if (steps.length > 0) return steps;
    }
    const hinge = vectorOf(said.hinge);
    if (hinge && isNumber(said.swing)) return [{ ...STILL, at: hinge, deg: said.swing }];
  }
  return null;
}

const STILL: OpeningStep = {
  at: new Vector3(),
  axis: new Vector3(0, 1, 0),
  deg: 0,
  shift: new Vector3(),
  from: 0,
  to: 1,
};

function stepOf(said: unknown): OpeningStep | null {
  if (typeof said !== 'object' || said === null) return null;
  const { at, axis, deg, shift, from, to } = said as Record<string, unknown>;
  const step: OpeningStep = {
    at: vectorOf(at) ?? STILL.at,
    axis: vectorOf(axis)?.normalize() ?? STILL.axis,
    deg: isNumber(deg) ? deg : 0,
    shift: vectorOf(shift) ?? STILL.shift,
    from: isNumber(from) ? Math.min(1, Math.max(0, from)) : 0,
    to: isNumber(to) ? Math.min(1, Math.max(0, to)) : 1,
  };
  const isMoving = step.deg !== 0 || step.shift.lengthSq() > 0;
  return isMoving && step.axis.lengthSq() > 0 && step.to > step.from ? step : null;
}

function vectorOf(said: unknown): Vector3 | null {
  return Array.isArray(said) && said.length === 3 && said.every(isNumber)
    ? new Vector3(said[0] as number, said[1] as number, said[2] as number)
    : null;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** The same opening measured from the foot of the model rather than as it was made. */
export function openingFrom(opening: PartOpening, fromFoot: Matrix4): PartOpening {
  return opening.map((step) => ({ ...step, at: step.at.clone().applyMatrix4(fromFoot) }));
}

/** How far a door has opened as it is drawn, from 0 shut to 1 standing open. */
export function openShareOf({ door }: Pick<TableWorldModel, 'door'>): number {
  return door ? (door.share ?? Number(door.open)) : 0;
}

/**
 * Where the opening of its door takes a part, so far through it, about where the scaling of its model puts what it turns
 * on, so that it turns unstretched.
 */
export function openedBy(scaling: Matrix4, opening: PartOpening, share: number): Matrix4 {
  const moved = new Matrix4();
  for (const { at, axis, deg, shift, from, to } of opening) {
    const through = eased((share - from) / (to - from));
    if (through <= 0) continue;
    const middle = at.clone().applyMatrix4(scaling);
    const gone = shift
      .clone()
      .transformDirection(scaling)
      .setLength(lengthScaled(shift, scaling) * through);
    const step = new Matrix4()
      .makeTranslation(middle.x + gone.x, middle.y + gone.y, middle.z + gone.z)
      .multiply(new Matrix4().makeRotationAxis(axis, deg * RADIANS * through))
      .multiply(new Matrix4().makeTranslation(-middle.x, -middle.y, -middle.z));
    moved.premultiply(step);
  }
  return moved;
}

/** How long a way within a model is once the model is scaled. */
function lengthScaled(way: Vector3, scaling: Matrix4): number {
  const [from, to] = [new Vector3(), way.clone()].map((point) => point.applyMatrix4(scaling));
  return to.sub(from).length();
}

/** Sets off and comes to rest gently. */
function eased(through: number): number {
  const at = Math.min(1, Math.max(0, through));
  return at * at * (3 - 2 * at);
}

/** How long a door takes to open or to shut where its model does not say, in milliseconds. */
export const DOOR_OPENS_MS = 450;

/** A door on its way open or shut, or standing as it was left. */
interface MovingDoor {
  isOpen: boolean;
  share: number;
  /** Where it stands once it is open, for what is drawn of it while it shuts. */
  opened: NonNullable<TableWorldModel['door']>;
}

/**
 * How far the doors drawn as models have opened, as each goes open and shut a little at a time. A door first seen stands
 * as it is, and one worked while nothing may move by itself is at once where it goes.
 */
export class DoorsMoving {
  private readonly doors = new Map<string, MovingDoor>();
  private lastMs: number | null = null;

  /** Takes in the models drawn now, setting off the doors among them that were worked since. */
  set(models: readonly TableWorldModel[]): void {
    const seen = new Set<string>();
    for (const { owner, door } of models) {
      if (!door) continue;
      seen.add(owner);
      const known = this.doors.get(owner);
      if (!known) {
        this.doors.set(owner, { isOpen: door.open, share: Number(door.open), opened: door });
        continue;
      }
      known.isOpen = door.open;
      if (door.open) known.opened = door;
    }
    for (const owner of this.doors.keys()) if (!seen.has(owner)) this.doors.delete(owner);
  }

  /** Whether a door is on its way. */
  isMoving(owner: string): boolean {
    const door = this.doors.get(owner);
    return !!door && door.share !== Number(door.isOpen);
  }

  /**
   * Moves the doors on to a moment, in milliseconds, each in the time `takesMs` says it takes; answers whose moved. All
   * are at once where they go where nothing is to move by itself.
   */
  advance(timeMs: number, moving: boolean, takesMs: (owner: string) => number): ReadonlySet<string> {
    const passed = Math.max(0, timeMs - (this.lastMs ?? timeMs));
    const moved = new Set<string>();
    for (const [owner, door] of this.doors) {
      const to = Number(door.isOpen);
      if (door.share === to) continue;
      const step = moving ? passed / Math.max(1, takesMs(owner)) : 1;
      door.share = to > door.share ? Math.min(to, door.share + step) : Math.max(to, door.share - step);
      moved.add(owner);
    }
    this.lastMs = moved.size > 0 ? timeMs : null;
    return moved;
  }

  /** A model as it is drawn now: a door on its way as far open as it is, any other as it is. */
  drawn(model: TableWorldModel): TableWorldModel {
    if (!model.door || !this.isMoving(model.owner)) return model;
    const { share, opened } = this.doors.get(model.owner)!;
    return { ...model, door: { ...opened, open: true, share } };
  }
}
