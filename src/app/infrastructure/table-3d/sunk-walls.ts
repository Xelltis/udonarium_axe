import { CopiesMesh, type SpareMeshes } from '@axe/infrastructure/table-3d/copies-mesh';
import { SHADOW_CASTERS_LAYER } from '@axe/infrastructure/table-3d/sprite-layer';
import type { WallStand } from '@axe/infrastructure/table-3d/wall-placement';
import { type InstancedMesh, Matrix4, type Object3D } from 'three/webgpu';

/**
 * What draws the copies of one part of a wall that have sunk into the floor: what is seen of them, and the shadow they
 * still throw.
 */
interface SunkPart {
  readonly shown: InstancedMesh;
  readonly thrown: InstancedMesh | null;
}

/**
 * The parts of joined walls that have sunk some of the way into the floor, drawn apart from those
 * standing: each seen where it has sunk to, while a copy of it standing at its full height, which only
 * the lamps see, throws the shadow it always threw, so that lowering a wall lights nothing behind it.
 * What is seen takes no shadow, as it stands within the shadow of its own copy. What draws a part sunk is
 * made as it first sinks, or before that where it is asked for ({@link ready}).
 */
export class SunkWalls {
  private readonly made: (SunkPart | null)[];
  private readonly counts: { shown: number; thrown: number }[];
  private readonly between = new Matrix4();

  /** Draws in a group what has sunk of some parts, each as many copies as the part may draw, throwing shadows or not. */
  constructor(
    private readonly group: Object3D,
    private readonly parts: readonly InstancedMesh[],
    private readonly throwsShadow: boolean,
    private readonly spares: SpareMeshes
  ) {
    this.made = parts.map(() => null);
    this.counts = parts.map(() => ({ shown: 0, thrown: 0 }));
  }

  /** Takes every part sunk out, to be added again as each has sunk by now. */
  begin(): void {
    for (const count of this.counts) count.shown = count.thrown = 0;
  }

  /**
   * Makes what draws a part sunk before any copy of it sinks: the graphics card takes a moment to be readied for it, in
   * which nothing is drawn, and a part that first sank as the view turned would have the view stand still.
   */
  ready(part: number): void {
    this.made[part] ??= this.make(part);
  }

  /** Draws a copy of a part as far down as it has sunk, from 0 standing to 1 as low as it goes. */
  add(part: number, stand: WallStand, share: number): void {
    const drawn = (this.made[part] ??= this.make(part));
    const count = this.counts[part];
    const { elements } = this.between;
    const low = stand.low ?? stand.tall;
    for (let i = 0; i < 16; i++)
      elements[i] = stand.tall.elements[i] + (low.elements[i] - stand.tall.elements[i]) * share;
    drawn.shown.setMatrixAt(count.shown++, this.between);
    if (drawn.thrown && !stand.onlyLow) drawn.thrown.setMatrixAt(count.thrown++, stand.tall);
  }

  /** Has what was added since {@link begin} drawn. */
  end(): void {
    this.made.forEach((drawn, part) => {
      if (!drawn) return;
      settle(drawn.shown, this.counts[part].shown);
      if (drawn.thrown) settle(drawn.thrown, this.counts[part].thrown);
    });
  }

  dispose(): void {
    for (const drawn of this.made) {
      for (const mesh of drawn ? [drawn.shown, drawn.thrown] : []) {
        if (!mesh) continue;
        this.group.remove(mesh);
        mesh.dispose();
      }
    }
    this.made.fill(null);
  }

  private make(part: number): SunkPart {
    const of = this.parts[part];
    const copy = () => {
      const mesh = new CopiesMesh(of.geometry, of.material, of.instanceMatrix.count, this.spares);
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      return mesh;
    };
    const shown = copy();
    shown.visible = of.visible;
    const thrown = this.throwsShadow && of.castShadow ? copy() : null;
    if (thrown) {
      thrown.castShadow = true;
      thrown.layers.set(SHADOW_CASTERS_LAYER);
    }
    return { shown, thrown };
  }
}

/** Has an instanced mesh draw the first so many of its copies, or nothing with none. */
function settle(mesh: InstancedMesh, count: number): void {
  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;
  if (count > 0) mesh.computeBoundingSphere();
}
