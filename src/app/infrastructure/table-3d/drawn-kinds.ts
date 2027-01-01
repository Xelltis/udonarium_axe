import { materialColor } from 'three/tsl';
import type { BufferGeometry, EventDispatcher, Material, NodeMaterial, Object3D } from 'three/webgpu';

/** What a thing was last looked at with, and the kind it came to. */
interface Seen {
  readonly material: Material;
  readonly version: number;
  readonly geometry: BufferGeometry;
  readonly castShadow: boolean;
  readonly kind: string;
}

type Drawable = Object3D & {
  readonly isMesh?: boolean;
  readonly isSprite?: boolean;
  readonly isPoints?: boolean;
  readonly isLine?: boolean;
  readonly isInstancedMesh?: boolean;
  readonly material?: Material | Material[];
  readonly geometry?: BufferGeometry;
};

/**
 * The kinds of thing a scene draws, by what the graphics card builds to draw each: its material as it
 * stands, what its geometry carries, what it is, one drawn many times at once apart from one alone, and
 * whether it throws a shadow. Kinds marked readied are not handed back again, so the card can be readied
 * for a new kind before the frame that first draws it, rather than building it on that frame and holding
 * the page up meanwhile.
 *
 * The card keeps what it built for a kind only while something drawn as it is about: once the last
 * of them is let go of, or the material they wear is, it lets that go too, and the kind is handed back
 * again for the next thing drawn as it. A piece carried by hand, drawn on its own and put back with
 * the others as it is set down, is such a thing.
 *
 * Every material a scene is drawn with is seen here before the card is, and is seen to be drawn with
 * what it is drawn with now, every time (see {@link lookedAtEveryTime}).
 */
export class DrawnKinds {
  private readonly seen = new WeakMap<Object3D, Seen[]>();
  private readonly readied = new Set<string>();
  /** How many things about are drawn as each kind. */
  private readonly users = new Map<string, number>();
  /** The kinds each thing about has been drawn as. */
  private readonly worn = new WeakMap<Object3D, Set<string>>();
  private readonly watched = new WeakSet<Material>();

  /**
   * The kinds the visible things of the scene are drawn as that have not been marked readied, and the
   * things drawn as them.
   */
  unreadied(scene: Object3D): { readonly kinds: string[]; readonly things: Object3D[] } {
    const fresh = new Set<string>();
    const things: Object3D[] = [];
    scene.traverseVisible((object) => {
      const drawn = object as Drawable;
      if (!(drawn.isMesh || drawn.isSprite || drawn.isPoints || drawn.isLine)) return;
      const { material, geometry } = drawn;
      if (!material || !geometry) return;
      const materials = Array.isArray(material) ? material : [material];
      let isNew = false;
      materials.forEach((one, index) => {
        const kind = this.kindOf(object, one, geometry, index);
        if (this.readied.has(kind)) return;
        fresh.add(kind);
        isNew = true;
      });
      if (isNew) things.push(object);
    });
    return { kinds: [...fresh], things };
  }

  /** Marks kinds as readied, so they are not handed back again; not one nothing about is drawn as any more. */
  markReadied(kinds: readonly string[]): void {
    for (const kind of kinds) if (this.users.has(kind)) this.readied.add(kind);
  }

  private kindOf(object: Drawable, material: Material, geometry: BufferGeometry, index: number): string {
    const kept = this.seen.get(object);
    const known = kept?.[index];
    if (
      known &&
      known.material === material &&
      known.version === material.version &&
      known.geometry === geometry &&
      known.castShadow === object.castShadow
    ) {
      return known.kind;
    }
    const carried = Object.keys(geometry.attributes).sort().join(',');
    const type = `${object.type}${object.isInstancedMesh ? '*' : ''}`;
    const kind = `${material.id}:${material.version}:${type}:${object.castShadow ? 1 : 0}:${carried}`;
    const seen = kept ?? [];
    seen[index] = { material, version: material.version, geometry, castShadow: object.castShadow, kind };
    if (!kept) this.seen.set(object, seen);
    this.wear(object, material, kind);
    return kind;
  }

  /** Counts a thing among those drawn as a kind until it is let go of, and watches its material. */
  private wear(object: Object3D, material: Material, kind: string): void {
    let kinds = this.worn.get(object);
    if (!kinds) {
      kinds = new Set();
      this.worn.set(object, kinds);
      disposable(object).addEventListener('dispose', () => this.letGo(object));
    }
    if (kinds.has(kind)) return;
    kinds.add(kind);
    this.users.set(kind, (this.users.get(kind) ?? 0) + 1);
    if (this.watched.has(material)) return;
    this.watched.add(material);
    lookedAtEveryTime(material);
    const prefix = `${material.id}:`;
    disposable(material).addEventListener('dispose', () => {
      for (const one of this.readied) if (one.startsWith(prefix)) this.readied.delete(one);
    });
  }

  /** Takes a thing let go of from those drawn as its kinds, forgetting a kind nothing is drawn as any more. */
  private letGo(object: Object3D): void {
    const kinds = this.worn.get(object);
    if (!kinds) return;
    this.worn.delete(object);
    this.seen.delete(object);
    for (const kind of kinds) {
      const left = (this.users.get(kind) ?? 1) - 1;
      if (left > 0) {
        this.users.set(kind, left);
        continue;
      }
      this.users.delete(kind);
      this.readied.delete(kind);
    }
  }
}

/**
 * Has the pictures a material is drawn with looked at every time it is drawn. Three does so only where something of the
 * thing drawn has changed, unless its material has a node of its own. But every material of a table reads the pictures the
 * page lays over the board as well, by the glow all of them write (see `TablePost`), and those are let go of and made anew
 * as the board is lit further out: a thing drawn on with one let go of has the card refuse the whole picture, and every one
 * after it. One with no node of its own is given the one it is drawn by all the same, for its colour.
 */
function lookedAtEveryTime(material: Material): void {
  const hasNode = Object.values(material).some((one: { isNode?: boolean } | null | undefined) => one?.isNode);
  if (!hasNode) (material as NodeMaterial).colorNode = materialColor;
}

function disposable(thing: Object3D | Material): EventDispatcher<{ dispose: object }> {
  return thing as unknown as EventDispatcher<{ dispose: object }>;
}
