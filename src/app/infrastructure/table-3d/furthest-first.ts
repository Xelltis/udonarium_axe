import { type Mesh, type Object3D, Vector3 } from 'three/webgpu';

/** The name an object keeps, among its own data, from what height to what height it stands. */
const STANDS = 'standsPx';

/** From what height of the scene to what height something stands. */
export interface Stand {
  readonly from: number;
  readonly to: number;
}

/** One thing about to be drawn, as three lists it; what is null is only so while three keeps the entry unused. */
export interface Listed {
  readonly groupOrder: number | null;
  readonly renderOrder: number | null;
  /** How far off the middle of its shape is, by the depth it is drawn at. */
  readonly z: number | null;
  readonly id: number | null;
  readonly object: Object3D | null;
}

/** Has something told from what stands about it as standing from one height to another, or by its middle alone with null. */
export function standOn(object: Object3D, stand: Stand | null): void {
  object.userData[STANDS] = stand;
}

function standOf({ object }: Listed): Stand | null {
  return (object?.userData[STANDS] as Stand | null | undefined) ?? null;
}

const middles = [new Vector3(), new Vector3()];

function middleOf({ object }: Listed, into: Vector3): Vector3 {
  if (!object) return into.set(0, 0, 0);
  const sphere = (object as Partial<Mesh>).geometry?.boundingSphere;
  return sphere
    ? into.copy(sphere.center).applyMatrix4(object.matrixWorld)
    : into.setFromMatrixPosition(object.matrixWorld);
}

/**
 * The order what is see-through is drawn in, among what comes at one place in the order: the furthest off
 * the way the eye looks first, `looks` being read afresh each time. What stands ({@link standOn}) is told
 * from the rest at a height the two of them share, or at the nearest they come to one: by their middles, a
 * note taller than the half clear wall it stands behind, or hung higher, would count as the nearer of the
 * two to an eye looking down on both, and change colour as the eye was turned. Two things neither of which
 * stands are told apart as three tells them.
 */
export function furthestFirst(looks: Vector3): (a: Listed, b: Listed) => number {
  const nearer = (a: Listed, b: Listed) => {
    const [standOfA, standOfB] = [standOf(a), standOf(b)];
    if (!standOfA && !standOfB) return inTurn(b.z, a.z);
    const [atA, atB] = [middleOf(a, middles[0]), middleOf(b, middles[1])];
    const one = standOfA ?? { from: atA.y, to: atA.y };
    const other = standOfB ?? { from: atB.y, to: atB.y };
    const shared = Math.max(one.from, other.from);
    atA.y = Math.min(shared, one.to);
    atB.y = Math.min(shared, other.to);
    return atB.dot(looks) - atA.dot(looks);
  };
  return (a, b) =>
    inTurn(a.groupOrder, b.groupOrder) || inTurn(a.renderOrder, b.renderOrder) || nearer(a, b) || inTurn(a.id, b.id);
}

function inTurn(a: number | null, b: number | null): number {
  return (a ?? 0) - (b ?? 0);
}
