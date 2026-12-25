import { ambiencePalette } from '@axe/domain/effect/ambience/ambience-kind';
import { areaLookOf } from '@axe/infrastructure/table-3d/areas/area-looks';
import { AreaNodes, type AreaPiece } from '@axe/infrastructure/table-3d/areas/area-nodes';
import {
  apartFrom,
  coverOf,
  groundUnder,
  type Heights,
  type SortedGround,
  sortedGround,
  spotsOver,
} from '@axe/infrastructure/table-3d/areas/area-spread';
import type { Table3dArea } from '@axe/infrastructure/table-3d/table-3d-port';
import {
  weatherGroundGeometry,
  type WeatherGroundSource,
  weatherHeightsOf,
} from '@axe/infrastructure/table-3d/weather/weather-ground';
import { SharedNoise, type WeatherCovering } from '@axe/infrastructure/table-3d/weather/weather-nodes';
import type { WeatherDetail } from '@axe/infrastructure/table-3d/weather-layer';
import { forgetDrawn } from '@axe/infrastructure/three-kit/dispose';
import {
  BufferAttribute,
  BufferGeometry,
  type Camera,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type Material,
  OrthographicCamera,
  PerspectiveCamera,
  Vector3,
} from 'three/webgpu';

/** How long the areas are left as they were laid while they or the ground go on changing, in milliseconds. */
const LAID_AGAIN_MS = 60;
/** How long the time they are moved by runs before it starts over, in seconds; see `WeatherLayer`. */
const TIME_RUNS_S = 1800;
/** What share of the things set out over the areas is drawn where the table is drawn sparingly. */
const LIGHT_SHARE = 0.5;
/**
 * How many meshes of the areas are drawn as often as the screen is where any of them goes fast. Past
 * that a frame of them is dear, each costing the page about as much as the next, and they go slowly.
 */
const MOST_DRAWN_ALWAYS = 12;
/** How far off the middle of the view a camera without perspective is taken to stand, in table pixels. */
const FLAT_OFF_PX = 3000;

/** The ground the areas are laid over: its shape, sorted for being cut up, and how high it stands. */
interface LaidOver {
  readonly sorted: SortedGround;
  readonly heights: Heights;
}

/** The areas of one kind in one colour, which are drawn together. */
interface Drawn {
  readonly nodes: AreaNodes;
  readonly pieces: readonly AreaPiece[];
  readonly group: Group;
  readonly fast: boolean;
  areas: readonly Table3dArea[];
  laidKey: string;
}

/** What the layer asks of whoever draws the scene. */
export interface AreaHost {
  /** Has a material taken into the darkness and the fog of war as a thing the scene lights. */
  readonly coverLit: (material: Material) => void;
  /** Has the shadows drawn again, as what throws them has come, gone or moved. */
  readonly shadowsMoved: () => void;
}

/**
 * The looks laid over parts of the board: marshes, fires, webs, circles of magic. All the areas of a kind
 * are drawn as one, in as many calls as the kind is made of parts however many areas there are, and two
 * laid side by side run into each other without a seam.
 *
 * They lie on the ground as the scene draws it, over steps and slopes, and what stands on them stands at
 * its height. Everything that moves is moved by the graphics card from the time alone, as the weather is.
 */
export class AreaLayer {
  readonly group = new Group();
  private readonly drawn = new Map<string, Drawn>();
  private areas: readonly Table3dArea[] = [];
  private moving = false;
  private dark = false;
  private detail: WeatherDetail = 'full';
  private source: WeatherGroundSource | null = null;
  private ground: LaidOver | null = null;
  private groundKey: readonly unknown[] = [];
  private pending = false;
  private laidAt: number | null = null;
  private changed = false;

  constructor(
    private readonly covering: WeatherCovering = () => undefined,
    private readonly host: AreaHost = { coverLit: () => undefined, shadowsMoved: () => undefined },
    private readonly noise = new SharedNoise()
  ) {}

  /** How many kinds of area are drawn, each colour of a kind counted apart. */
  get shown(): number {
    return this.drawn.size;
  }

  /** Lays the areas given over the board, moving where things may move. */
  set(areas: readonly Table3dArea[], moving: boolean): void {
    if (moving === this.moving && JSON.stringify(areas) === JSON.stringify(this.areas)) return;
    this.areas = areas.filter((area) => areaLookOf(area.kind) !== null);
    this.moving = moving;
    this.build();
  }

  /** Draws all of the things set out over the areas, or half of them. */
  setDetail(detail: WeatherDetail): void {
    if (detail === this.detail) return;
    this.detail = detail;
    for (const drawn of this.drawn.values()) drawn.laidKey = '';
    this.askToLay();
  }

  /** Tells the areas whether the table is dark, where the lamps on it light what does not light itself. */
  setAmbient(ambient: number): void {
    if (ambient < 1 === this.dark) return;
    this.dark = ambient < 1;
    this.clear();
    this.build();
  }

  /** Has the areas lie on the ground as the scene draws it now, or on none. */
  layOver(source: WeatherGroundSource | null): void {
    const key = [source?.boardKey, source?.caps, source?.water];
    this.source = source;
    this.group.visible = source !== null;
    if (key.every((part, at) => part === this.groundKey[at])) return;
    this.groundKey = key;
    this.ground = null;
    for (const drawn of this.drawn.values()) drawn.laidKey = '';
    this.askToLay();
  }

  /**
   * Moves the areas to where they are at a moment, in milliseconds, turned to the camera; answers
   * whether anything of them moves, and whether slowly.
   */
  advance(timeMs: number, camera: Camera, viewHeightPx: number): boolean | 'slowly' {
    if (this.drawn.size === 0 || !this.source) return false;
    if (this.pending && (this.laidAt === null || Math.abs(timeMs - this.laidAt) >= LAID_AGAIN_MS)) {
      this.pending = false;
      this.laidAt = timeMs;
      this.lay(this.source);
    }
    this.look(camera, viewHeightPx);
    if (!this.moving) return this.pending ? 'slowly' : false;
    const seconds = (timeMs / 1000) % TIME_RUNS_S;
    for (const { nodes } of this.drawn.values()) nodes.seconds.value = seconds;
    this.changed = true;
    const drawn = [...this.drawn.values()];
    const pieces = drawn.reduce((count, one) => count + one.pieces.length, 0);
    return drawn.some(({ fast }) => fast) && pieces <= MOST_DRAWN_ALWAYS ? true : 'slowly';
  }

  /** Whether anything was laid or moved since this was last asked, which wants drawing. */
  takeChanged(): boolean {
    const changed = this.changed;
    this.changed = false;
    return changed;
  }

  /** Lets go of everything the areas are drawn with. */
  dispose(): void {
    this.clear();
    this.ground = null;
  }

  /** Makes what the kinds laid now are drawn with, keeping what is drawn already and letting go of the rest. */
  private build(): void {
    const byLook = new Map<string, Table3dArea[]>();
    for (const area of this.areas) {
      const key = `${area.kind}|${area.colour ?? ''}`;
      const same = byLook.get(key);
      if (same) same.push(area);
      else byLook.set(key, [area]);
    }
    for (const [key, drawn] of this.drawn) if (!byLook.has(key)) this.drop(key, drawn);
    for (const [key, areas] of byLook) {
      const drawn = this.drawn.get(key) ?? this.make(key, areas[0]);
      drawn.areas = areas;
    }
    this.askToLay();
  }

  private make(key: string, { kind, colour }: Table3dArea): Drawn {
    const look = areaLookOf(kind)!;
    const nodes = new AreaNodes(this.noise, this.covering);
    nodes.dark = this.dark;
    nodes.setTint({ own: ambiencePalette(kind).primary, chosen: colour });
    const pieces = look.build(nodes, this.host.coverLit);
    const group = new Group();
    for (const { mesh } of pieces) group.add(mesh);
    this.group.add(group);
    const drawn: Drawn = { nodes, pieces, group, fast: look.fast === true, areas: [], laidKey: '' };
    this.drawn.set(key, drawn);
    return drawn;
  }

  private askToLay(): void {
    this.pending = this.drawn.size > 0;
    this.changed = true;
  }

  /** Lays every kind whose areas or ground have changed since it was last laid. */
  private lay(source: WeatherGroundSource): void {
    let shadows = false;
    for (const drawn of this.drawn.values()) {
      const key = JSON.stringify(drawn.areas);
      if (key === drawn.laidKey) continue;
      drawn.laidKey = key;
      this.layKind(drawn, source);
      shadows ||= drawn.pieces.some(({ mesh }) => mesh.castShadow);
    }
    if (shadows) this.host.shadowsMoved();
    this.changed = true;
  }

  private layKind({ nodes, pieces, areas }: Drawn, source: WeatherGroundSource): void {
    const { sorted, heights } = this.groundOf(source);
    const cellPx = source.gridSize;
    nodes.cellPx.value = cellPx;
    nodes.setCover(coverOf(areas, cellPx));
    const lies = groundUnder(sorted, apartFrom(areas));
    const laid = new BufferGeometry();
    laid.setAttribute('position', new BufferAttribute(lies.points, 3));
    laid.setAttribute('about', new BufferAttribute(lies.about, 4));
    laid.setAttribute('thick', new BufferAttribute(lies.thick, 1));
    let taken = false;
    for (const piece of pieces) {
      if (piece.on === 'ground') {
        if (piece.mesh.geometry !== laid) piece.mesh.geometry.dispose();
        piece.mesh.geometry = laid;
        piece.mesh.position.y = piece.liftPx;
        taken = true;
        continue;
      }
      const share = this.detail === 'light' && piece.setting.as !== 'rows' && piece.setting.as !== 'each';
      const most = Math.round(piece.most * (share ? LIGHT_SHARE : 1));
      const setting =
        share && 'perCell' in piece.setting
          ? { ...piece.setting, perCell: piece.setting.perCell * LIGHT_SHARE }
          : piece.setting;
      const spots = spotsOver(areas, setting, cellPx, most, heights);
      const many = new InstancedBufferGeometry();
      many.index = piece.shape.index;
      for (const name of ['position', 'uv']) many.setAttribute(name, piece.shape.getAttribute(name));
      for (const [name, numbers] of Object.entries({
        spot: spots.spot,
        own: spots.own,
        about: spots.about,
        clump: spots.clump,
      })) {
        many.setAttribute(name, new InstancedBufferAttribute(numbers, 4));
      }
      many.instanceCount = spots.count;
      piece.mesh.geometry.dispose();
      piece.mesh.geometry = many;
    }
    if (!taken) laid.dispose();
  }

  /** The ground as one shape and how high it stands, read once for as long as it stays as it is. */
  private groundOf(source: WeatherGroundSource): LaidOver {
    if (this.ground) return this.ground;
    const shape = weatherGroundGeometry(source);
    const heights = { ...weatherHeightsOf(shape, source), x: source.box.x, y: source.box.y };
    const sorted = sortedGround(shape.getAttribute('position').array, shape.index!.array);
    shape.dispose();
    this.ground = { sorted, heights };
    return this.ground;
  }

  /** Turns what faces the eye to it. */
  private look(camera: Camera, viewHeightPx: number): void {
    camera.updateMatrixWorld();
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    const high = Math.max(1, viewHeightPx);
    const pixel =
      camera instanceof PerspectiveCamera
        ? (2 * Math.tan((camera.fov * Math.PI) / 360)) / high
        : camera instanceof OrthographicCamera
          ? (camera.top - camera.bottom) / camera.zoom / high / FLAT_OFF_PX
          : 0;
    for (const { nodes } of this.drawn.values()) {
      nodes.right.value.copy(right);
      nodes.up.value.copy(up);
      nodes.pixelAt.value = pixel;
    }
  }

  private drop(key: string, { nodes, pieces, group }: Drawn): void {
    this.drawn.delete(key);
    this.group.remove(group);
    forgetDrawn(group);
    for (const piece of pieces) {
      piece.mesh.geometry.dispose();
      if (piece.on === 'spots') piece.shape.dispose();
      (piece.mesh.material as Material).dispose();
    }
    nodes.dispose();
    if (pieces.some(({ mesh }) => mesh.castShadow)) this.host.shadowsMoved();
    this.changed = true;
  }

  private clear(): void {
    for (const [key, drawn] of this.drawn) this.drop(key, drawn);
  }
}
