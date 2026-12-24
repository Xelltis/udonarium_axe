import type { ThrownPicture } from '@axe/domain/effect/scene/effect-scene';
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
} from 'three/webgpu';

/** How thick a board cut to a picture is, against its length, and of how many sheets it is laid to look solid from its edge. */
const THICK = 0.05;
const SHEETS = 9;

/** A picture fetched to be thrown. */
interface Fetched {
  readonly picture: Texture;
  /** How wide it is against its height; nothing until it has come. */
  broad: number;
  failed: boolean;
}

/** Fetches the pictures effects throw, each once, and tells when one has come. */
export class ThingPictures {
  /** A picture with nothing on it, for the graphics card to be readied with before any has come. */
  readonly blank = new DataTexture(new Uint8Array(4), 1, 1);
  private readonly loader = new TextureLoader();
  private readonly fetched = new Map<string, Fetched>();

  constructor(private readonly come: () => void) {
    this.blank.colorSpace = SRGBColorSpace;
    this.blank.needsUpdate = true;
  }

  /** A picture and how wide it is against its height, null while it is still on its way, or 'failed' where it cannot be had. */
  of(url: string): { readonly picture: Texture; readonly broad: number } | 'failed' | null {
    const kept = this.fetched.get(url) ?? this.fetch(url);
    if (kept.failed) return 'failed';
    return kept.broad > 0 ? kept : null;
  }

  /** Lets go of a picture. */
  drop(url: string): void {
    this.fetched.get(url)?.picture.dispose();
    this.fetched.delete(url);
  }

  /** Lets go of them all. */
  dispose(): void {
    for (const url of [...this.fetched.keys()]) this.drop(url);
    this.blank.dispose();
  }

  private fetch(url: string): Fetched {
    const picture = this.loader.load(
      url,
      ({ image }) => {
        const { width, height } = image as { width: number; height: number };
        made.broad = width > 0 && height > 0 ? width / height : 1;
        this.come();
      },
      undefined,
      () => {
        made.failed = true;
        this.come();
      }
    );
    picture.colorSpace = SRGBColorSpace;
    const made: Fetched = { picture, broad: 0, failed: false };
    this.fetched.set(url, made);
    return made;
  }
}

/**
 * A board cut to a picture, lying as the other things do: its tip, whichever way that points in the
 * picture, along x, as long that way as the thing is. It is sheets of the picture laid a little apart,
 * the inner ones to be shaded as its edge.
 */
export function boardShape(turn: ThrownPicture['turn'], broad: number): BufferGeometry {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const scale = 1 / (Math.abs(c) + broad * Math.abs(s));
  const corners = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ];
  const points: number[] = [];
  const normals: number[] = [];
  const places: number[] = [];
  const edges: number[] = [];
  const triangles: number[] = [];
  for (let sheet = 0; sheet < SHEETS; sheet++) {
    const off = sheet / (SHEETS - 1) - 0.5;
    const outer = sheet === 0 || sheet === SHEETS - 1;
    const first = points.length / 3;
    for (const [right, up] of corners) {
      const across = right * broad;
      points.push((across * s + up * c) * scale, (up * s - across * c) * scale, off * THICK);
      normals.push(0, 0, off < 0 ? -1 : 1);
      places.push(right + 0.5, up + 0.5);
      edges.push(outer ? 0 : 1);
    }
    triangles.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  shape.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  shape.setAttribute('uv', new BufferAttribute(new Float32Array(places), 2));
  shape.setAttribute('edge', new BufferAttribute(new Float32Array(edges), 1));
  shape.setIndex(triangles);
  return shape;
}
