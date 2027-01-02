import type { TableWorldBoardShape } from '@axe/domain/tabletop/world/board-shape';
import type { GroundMesh } from '@axe/domain/tabletop/world/ground-mesh';
import type { TableWorldCap, TableWorldWall } from '@axe/domain/tabletop/world/table-world';
import { canvasOfPicture, retakeCanvasPicture } from '@axe/infrastructure/table-3d/canvas-picture';
import { shadowCastingPictures } from '@axe/infrastructure/table-3d/engine-rules';
import { changedChunks, chunkSignatures, facesByOwner, OwnedFaces } from '@axe/infrastructure/table-3d/face-chunks';
import {
  capGeometry,
  griddedTops,
  gridOverBoard,
  gridOverGround,
  mergedFaces,
  shapeOf,
  wallGeometry,
} from '@axe/infrastructure/table-3d/face-geometry';
import { type FaceLook, faceMaterialOf, lookOf, pictureOfLook } from '@axe/infrastructure/table-3d/face-materials';
import { LAID_OVER_FACES } from '@axe/infrastructure/table-3d/floor-order';
import { standOn } from '@axe/infrastructure/table-3d/furthest-first';
import { isHalfClear } from '@axe/infrastructure/table-3d/half-clear';
import { SHADOW_CASTERS_LAYER, STANDING_ORDER } from '@axe/infrastructure/table-3d/sprite-layer';
import type { Table3dGrid } from '@axe/infrastructure/table-3d/table-3d-port';
import type { SceneVeil } from '@axe/infrastructure/table-3d/veil';
import { forgetDrawn } from '@axe/infrastructure/three-kit/dispose';
import {
  type BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  type MeshLambertNodeMaterial,
  type Scene,
  SRGBColorSpace,
  type Texture,
} from 'three/webgpu';

/**
 * Where the blocks come in the order things are drawn: after the board and before everything standing
 * on them, so the soft edge of a picture standing at the far side of a block is laid over the block
 * rather than over nothing.
 */
const BLOCKS_ORDER = -1;

/**
 * Where the page's grid laid over a half clear wall comes in the order things are drawn: after the wall,
 * which is drawn among the pictures standing on the table, and before what lies on the faces.
 */
const GRID_OVER_CLEAR_ORDER = STANDING_ORDER + 1;

/**
 * How many half clear faces of a chunk are drawn each by itself, so that they and what stands on the table
 * are drawn from the furthest to the nearest. A chunk with more, as a maze walled in a tinted sheet, draws
 * those wearing one picture as one shape, in no more calls than its other faces.
 */
const MOST_CLEAR_APART = 64;

/** How far above the board the grid is laid, as the page lifts it. */
const GRID_LIFT_PX = 0.15;

/** What the faces of the table ask of whoever draws them. */
export interface TableFacesHost {
  /** A picture shared by everything that wears it the same way, tiled or stretched. */
  sharedPicture(url: string, tiled: boolean): Texture;
  /** Has the shadows drawn again, as what throws them has moved. */
  shadowsMoved(): void;
}

/**
 * The faces of the blocks and of the table's walls, laid out in chunks of the table's cells, and the
 * page's grid laid over the board and over the tops of the blocks that wear it.
 */
export class TableFaces {
  /** What the faces of the blocks and the walls hang from, chunk by chunk. */
  readonly root = new Group();
  private readonly chunks = new Map<string, { owners: Map<string, string>; meshes: Group }>();
  private readonly looks = new Map<string, MeshBasicNodeMaterial | MeshLambertNodeMaterial>();
  private grid: Mesh | null = null;
  private gridPicture: CanvasTexture | null = null;
  private gridDrawn = '';
  private boardHexes: TableWorldBoardShape['hexes'] = null;
  private boardGround: GroundMesh | null = null;
  private lastGrid: Table3dGrid | null = null;
  private gridded: readonly TableWorldCap[] = [];
  private topsGrid: Mesh | null = null;
  private laidWalls: readonly TableWorldWall[] | null = null;
  private laidCaps: readonly TableWorldCap[] | null = null;
  /** The shared pictures the faces of blocks and walls laid now wear and throw a shadow cut to. */
  private facePictures = new Set<Texture>();
  /** The addresses of the pictures come so far that are half clear, as {@link isHalfClear} tells. */
  private readonly halfClear = new Set<string>();
  /** The pictures come so far that no face has worn yet, with the pixels each was read into. */
  private readonly unjudged = new Map<string, unknown>();
  private gridSize = 0;

  constructor(
    private readonly scene: Scene,
    private readonly veil: SceneVeil,
    private readonly host: TableFacesHost
  ) {}

  /** How many chunks of faces are laid. */
  get chunkCount(): number {
    return this.chunks.size;
  }

  /** How many triangles of the grid over the board are shown. */
  get boardGridTriangles(): number {
    return shownTriangles(this.grid);
  }

  /** How many triangles of the grid over the tops of the blocks are shown. */
  get topsGridTriangles(): number {
    return shownTriangles(this.topsGrid);
  }

  /** Whether the faces laid now throw a shadow cut to a picture. */
  throwsShadowWith(picture: Texture): boolean {
    return this.facePictures.has(picture);
  }

  /** Lays the faces of the walls and the blocks, where either changed since they were last laid. */
  set(walls: readonly TableWorldWall[], caps: readonly TableWorldCap[], gridSize: number): void {
    if (walls === this.laidWalls && caps === this.laidCaps) return;
    this.laidWalls = walls;
    this.laidCaps = caps;
    if (this.unjudged.size > 0) {
      for (const { pictureUrl } of [...walls, ...caps]) {
        if (this.unjudged.has(pictureUrl) && this.judge(pictureUrl, this.unjudged.get(pictureUrl)))
          this.halfClear.add(pictureUrl);
      }
    }
    this.gridSize = gridSize;
    this.placeFaces(walls, caps, gridSize);
  }

  /**
   * Takes note of a picture that has come, with the pixels it was read into: where it is half clear, the
   * faces wearing it are laid again for what stands behind them to show through; see {@link FacePart}.
   */
  pictureCame(url: string, read: unknown): void {
    if (this.halfClear.has(url)) return;
    // One no face wears, as the floor of the board, is left until one does: reading a large picture back takes long.
    if (![...(this.laidWalls ?? []), ...(this.laidCaps ?? [])].some((face) => face.pictureUrl === url)) {
      this.unjudged.set(url, read);
      return;
    }
    if (!this.judge(url, read)) return;
    this.halfClear.add(url);
    const owned = facesByOwner(this.laidWalls ?? [], this.laidCaps ?? [], this.gridSize);
    const wanted = chunkSignatures(owned);
    const wearing = new Set<string>();
    for (const { chunk, walls, caps } of owned.values()) {
      if ([...walls, ...caps].some((face) => face.pictureUrl === url)) wearing.add(chunk);
    }
    for (const key of wearing) this.buildChunk(key, wanted.get(key) ?? null, owned);
    if (wearing.size > 0) this.noteFacePictures();
  }

  private judge(url: string, read: unknown): boolean {
    this.unjudged.delete(url);
    return isHalfClear(read);
  }

  /**
   * Lays the grid over the board as it now lies, on its ground or cut to its cells, laying the grid
   * last asked for again; whether there was one to lay.
   */
  layOver(ground: GroundMesh | null, hexes: TableWorldBoardShape['hexes']): boolean {
    this.boardGround = ground;
    this.boardHexes = hexes;
    this.gridDrawn = '';
    if (!this.lastGrid) return false;
    this.setGrid(this.lastGrid);
    return true;
  }

  /**
   * Lays the page's grid over the board and the tops of the blocks, building it again only where the
   * page drew it again or moved it, and shows it as opaque as the page does.
   */
  setGrid(grid: Table3dGrid | null): void {
    const drawn = grid ? JSON.stringify([grid.box, grid.revision]) : '';
    this.lastGrid = grid;
    if (drawn !== this.gridDrawn) {
      this.gridDrawn = drawn;
      this.placeGrid(grid);
      this.placeTopsGrid();
    } else if (grid) {
      for (const mesh of [this.grid, this.topsGrid]) {
        if (mesh) (mesh.material as MeshBasicNodeMaterial).opacity = grid.opacity;
      }
    }
    for (const mesh of [this.grid, this.topsGrid]) {
      if (mesh) mesh.visible = (grid?.opacity ?? 0) > 0;
    }
  }

  /** Lets go of the materials of the faces wearing a picture nothing in the scene wears any more. */
  forgetLooks(worn: ReadonlySet<string>): void {
    for (const url of this.halfClear) if (!worn.has(url)) this.halfClear.delete(url);
    for (const url of this.unjudged.keys()) if (!worn.has(url)) this.unjudged.delete(url);
    for (const [look, material] of this.looks) {
      const url = pictureOfLook(look);
      if (url === null || worn.has(url)) continue;
      material.dispose();
      this.looks.delete(look);
    }
  }

  /** Lets go of the materials of the faces, once the scene the faces hung in has let go of the rest. */
  dispose(): void {
    for (const material of this.looks.values()) material.dispose();
  }

  /**
   * Lays the page's grid canvas over the board where the page lays it, a hair above the board as the
   * page lifts it, drawn again from the canvas whenever the page draws on it.
   */
  private placeGrid(grid: Table3dGrid | null): void {
    if (this.grid) {
      this.scene.remove(this.grid);
      this.grid.geometry.dispose();
      (this.grid.material as MeshBasicNodeMaterial).dispose();
      this.grid = null;
    }
    if (!grid) {
      this.gridPicture?.dispose();
      this.gridPicture = null;
      return;
    }
    if (!this.gridPicture || canvasOfPicture(this.gridPicture) !== grid.canvas) {
      this.gridPicture?.dispose();
      this.gridPicture = new CanvasTexture(grid.canvas);
      this.gridPicture.colorSpace = SRGBColorSpace;
    }
    retakeCanvasPicture(this.gridPicture, grid.canvas);
    const geometry = this.boardGround
      ? gridOverGround(this.boardGround, grid.box, GRID_LIFT_PX)
      : gridOverBoard(this.boardHexes, grid.box, GRID_LIFT_PX);
    this.grid = new Mesh(geometry, this.gridMaterial(grid.opacity));
    this.grid.renderOrder = 1;
    this.scene.add(this.grid);
  }

  /**
   * Lays out the faces of the blocks and of the table's walls in chunks of the table's cells, and
   * builds again only the chunks where anything changed: a block moved takes the chunk it left and
   * the one it came to. Within a chunk the faces wearing the same picture the same way are drawn as
   * one shape, so a chunk is drawn in as many calls as it has pictures rather than faces.
   */
  private placeFaces(walls: readonly TableWorldWall[], caps: readonly TableWorldCap[], gridSize: number): void {
    const owned = facesByOwner(walls, caps, gridSize);
    const wanted = chunkSignatures(owned);
    const before = new Map([...this.chunks].map(([key, chunk]) => [key, chunk.owners]));
    for (const key of changedChunks(before, wanted)) this.buildChunk(key, wanted.get(key) ?? null, owned);
    this.gridded = caps.filter((cap) => cap.gridded);
    this.placeTopsGrid();
    this.noteFacePictures();
  }

  /** Takes down which pictures the faces laid now throw a shadow cut to, as the faces are laid. */
  private noteFacePictures(): void {
    this.facePictures = shadowCastingPictures(this.root);
  }

  private buildChunk(key: string, owners: Map<string, string> | null, owned: ReadonlyMap<string, OwnedFaces>): void {
    const old = this.chunks.get(key);
    if (old) {
      this.root.remove(old.meshes);
      forgetDrawn(old.meshes);
      old.meshes.traverse((object) => (object as Mesh).geometry?.dispose());
      this.chunks.delete(key);
    }
    this.host.shadowsMoved();
    if (!owners) return;
    const byLook: FacesByLook = new Map();
    const thrown: FacesByLook = new Map();
    const clear: FacesByLook = new Map();
    const add = (face: FaceLook, shape: BufferGeometry) => {
      if (!this.showsThrough(face)) return addTo(byLook, face, shape);
      addTo(byLook, { ...face, part: 'solid' }, shape);
      addTo(thrown, face, shape);
      addTo(clear, { ...face, part: 'clear' }, shape);
    };
    for (const owner of owners.keys()) {
      const entry = owned.get(owner)!;
      for (const wall of entry.walls) {
        add(wall, shapeOf(wall, wallGeometry));
        if (wall.gridUrl) {
          const grid = { pictureUrl: wall.gridUrl, tilePx: 0, glass: false, laidOver: true };
          addTo(
            this.showsThrough(wall) ? clear : byLook,
            grid,
            wallGeometry({ ...wall, tilePx: 0, uvs: wall.gridUvs ?? (wall.tilePx > 0 ? undefined : wall.uvs) })
          );
        }
      }
      for (const cap of entry.caps) add(cap, shapeOf(cap, capGeometry));
    }
    const meshes = new Group();
    const lay = (look: string, face: FaceLook, geometry: BufferGeometry) => {
      const mesh = new Mesh(geometry, this.sharedLook(look, face));
      mesh.receiveShadow = true;
      mesh.renderOrder = BLOCKS_ORDER;
      meshes.add(mesh);
      return mesh;
    };
    for (const [look, { face, shapes }] of byLook) {
      const mesh = lay(look, face, mergedFaces(shapes));
      mesh.castShadow = !face.glass && !face.colour && !face.laidOver && !face.faint && !face.part;
    }
    // A half clear face throws the shadow of the whole of it, as one drawn in a piece does.
    for (const [look, { face, shapes }] of thrown) {
      const mesh = lay(look, face, mergedFaces(shapes));
      mesh.castShadow = true;
      mesh.layers.set(SHADOW_CASTERS_LAYER);
    }
    const apart = [...thrown.values()].reduce((count, { shapes }) => count + shapes.length, 0) <= MOST_CLEAR_APART;
    for (const [look, { face, shapes }] of clear) {
      for (const part of apart && !face.laidOver ? shapes.map((shape) => [shape]) : [shapes]) {
        const mesh = lay(look, face, mergedFaces(part));
        mesh.renderOrder = face.laidOver ? GRID_OVER_CLEAR_ORDER : STANDING_ORDER;
        standAtMiddle(mesh);
      }
    }
    const shapes = [...byLook.values(), ...thrown.values(), ...clear.values()].flatMap((faces) => faces.shapes);
    for (const shape of new Set(shapes)) shape.dispose();
    this.chunks.set(key, { owners, meshes });
    this.root.add(meshes);
  }

  /**
   * Whether what stands behind a face is to show through it: not the top of a block that wears the table's
   * grid, which is laid over it before anything standing on the table is drawn.
   */
  private showsThrough(face: FaceLook & { readonly gridded?: boolean }): boolean {
    return !face.faint && !face.glass && !face.laidOver && !face.gridded && this.halfClear.has(face.pictureUrl);
  }

  /** The material every face wearing one picture one way is drawn with, made once. */
  private sharedLook(look: string, face: FaceLook): MeshBasicNodeMaterial | MeshLambertNodeMaterial {
    let material = this.looks.get(look);
    if (!material) {
      material = this.faceMaterial(face);
      this.looks.set(look, material);
    }
    return material;
  }

  /** Lays the table's grid over the tops of the blocks that wear it, as it shows on the board. */
  private placeTopsGrid(): void {
    if (this.topsGrid) {
      this.scene.remove(this.topsGrid);
      this.topsGrid.geometry.dispose();
      (this.topsGrid.material as MeshBasicNodeMaterial).dispose();
      this.topsGrid = null;
    }
    const grid = this.lastGrid;
    if (!grid || !this.gridPicture || this.gridded.length === 0) return;
    this.topsGrid = new Mesh(griddedTops(this.gridded, grid.box, GRID_LIFT_PX), this.gridMaterial(grid.opacity));
    this.topsGrid.renderOrder = 1;
    this.topsGrid.visible = grid.opacity > 0;
    this.scene.add(this.topsGrid);
  }

  /** The material the grid is drawn with, on the board or on the tops of the blocks: its picture, as opaque as it is shown, laid over the faces. */
  private gridMaterial(opacity: number): MeshBasicNodeMaterial {
    const material = new MeshBasicNodeMaterial({
      map: this.gridPicture,
      transparent: true,
      opacity,
      depthWrite: false,
      side: DoubleSide,
      ...LAID_OVER_FACES,
    });
    this.veil.cover(material, 'unlit', true);
    return material;
  }

  private faceMaterial(face: FaceLook): MeshBasicNodeMaterial | MeshLambertNodeMaterial {
    return faceMaterialOf(
      face,
      (url, tiled) => this.host.sharedPicture(url, tiled),
      (material, taking) => this.veil.cover(material, taking, true)
    );
  }
}

/** The faces of a chunk that are drawn alike, by the key of their look. */
type FacesByLook = Map<string, { readonly face: FaceLook; readonly shapes: BufferGeometry[] }>;

function addTo(faces: FacesByLook, face: FaceLook, shape: BufferGeometry): void {
  const look = lookOf(face);
  const alike = faces.get(look) ?? { face, shapes: [] };
  alike.shapes.push(shape);
  faces.set(look, alike);
}

/** Has a mesh stand at the middle of its own shape, drawn where it was, and be told from what stands about it as standing as high as it is. */
function standAtMiddle(mesh: Mesh): void {
  mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox!;
  mesh.geometry.boundingBox!.getCenter(mesh.position);
  standOn(mesh, { from: min.y, to: max.y });
  mesh.geometry.translate(-mesh.position.x, -mesh.position.y, -mesh.position.z);
}

/** How many triangles of a mesh are shown: none while it is hidden or not laid. */
function shownTriangles(mesh: Mesh | null): number {
  return mesh?.visible ? mesh.geometry.getAttribute('position').count / 3 : 0;
}
