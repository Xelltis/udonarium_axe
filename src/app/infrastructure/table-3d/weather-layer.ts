import { weatherShare } from '@axe/domain/tabletop/world/weather/weather-air';
import { weatherLookOf } from '@axe/domain/tabletop/world/weather/weather-looks';
import { changesGround, staysWithoutMotion, type WeatherPart } from '@axe/domain/tabletop/world/weather/weather-parts';
import { type WeatherStrike, weatherStrikeAt } from '@axe/domain/tabletop/world/weather/weather-strike';
import { weatherFallCount, weatherFallSpanPx, weatherFallSquarePx } from '@axe/domain/tabletop/world/weather-fall';
import type { Table3dWeather } from '@axe/infrastructure/table-3d/table-3d-port';
import type { LightningBolt } from '@axe/infrastructure/table-3d/weather/lightning-bolt';
import { butterflies, cards, litter } from '@axe/infrastructure/table-3d/weather/weather-cards';
import { bubbles, crystals, drops, fireflies } from '@axe/infrastructure/table-3d/weather/weather-drops';
import {
  weatherGroundGeometry,
  type WeatherGroundSource,
  weatherHeightsOf,
} from '@axe/infrastructure/table-3d/weather/weather-ground';
import { fires, hail, splash } from '@axe/infrastructure/table-3d/weather/weather-landing';
import {
  BOARD_FADE_PX,
  SharedNoise,
  type WeatherBuilder,
  type WeatherCovering,
  WeatherNodes,
  type WeatherPiece,
} from '@axe/infrastructure/table-3d/weather/weather-nodes';
import {
  cover,
  FOLLOWS_BELOW_PX,
  mist,
  MIST_REACH_PX,
  shade,
  wet,
} from '@axe/infrastructure/table-3d/weather/weather-sheets';
import {
  bolts,
  curtains,
  gusts,
  meteors,
  rainbow,
  shafts,
  signs,
} from '@axe/infrastructure/table-3d/weather/weather-skies';
import { forgetDrawn } from '@axe/infrastructure/three-kit/dispose';
import {
  BufferGeometry,
  type Camera,
  Group,
  InstancedBufferGeometry,
  type Material,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  type Texture,
  Vector3,
} from 'three/webgpu';

/** How far off along the way the camera looks the drops fall round, where it looks at no floor. */
const NO_FLOOR_REACH_PX = 600;
/** How far off a corner of the view counts as reaching, where it looks past the floor or at none. */
const FAR_CORNER_PX = 4000;
/**
 * How long the time the weather is carried by runs before it starts over, in seconds: a graphics card
 * tells a place carried along for longer than this ever more roughly, and what falls would stutter.
 */
const TIME_RUNS_S = 1800;
/** How long the ground is left as it was laid while it goes on changing, in milliseconds. */
const LAID_AGAIN_MS = 200;
/** How much of the ground is changed at the usual setting. */
const USUAL_GROUND = 0.5;
/** How much further than usual the ground is changed under weather laid at its thickest. */
const MOST_LAID = 1.2;
/** How many sheets of fog at most are drawn where the table is drawn sparingly, and what share of everything else. */
const LIGHT_SHEETS = 2;
const LIGHT_SHARE = 0.5;

/** How high a view is taken to be, in pixels of the screen, where it is not told. */
const USUAL_VIEW_PX = 1000;

/** How much of the weather is drawn: all of it, or less where a seat's screen is to be spared. */
export type WeatherDetail = 'full' | 'light';

/** What makes each part of the weather. */
const BUILDERS: { readonly [K in WeatherPart['part']]: WeatherBuilder<Extract<WeatherPart, { part: K }>> } = {
  drops,
  cards,
  litter,
  splash,
  hail,
  fires,
  butterflies,
  bubbles,
  crystals,
  fireflies,
  mist,
  gusts,
  shafts,
  wet,
  cover,
  shade,
  curtains,
  rainbow,
  meteors,
  bolts,
  signs,
};

/**
 * The weather over the whole board, put together in the scene from the parts its kind is made of: what
 * falls and flutters round where the camera looks, the sheets of fog, what changes the ground, and what
 * stands in the sky beyond the far side of the board.
 *
 * Everything that moves is moved by the graphics card, from a start of its own and the time alone, so
 * nothing is worked out on the page's side but where the camera looks. What lies on the ground is drawn
 * on the shapes the board and the tops of the blocks are drawn as, and what lands is read from the same.
 */
export class WeatherLayer {
  readonly group = new Group();
  private nodes: WeatherNodes | null = null;
  private pieces: WeatherPiece[] = [];
  private laid: Table3dWeather | null = null;
  private laidKey = '';
  private detail: WeatherDetail = 'full';
  private source: WeatherGroundSource | null = null;
  private groundLaid = false;
  /** When the ground was last laid, in milliseconds of the scene, or null where what lies on it has none yet. */
  private laidAt: number | null = null;
  /** The ground as one shape, and a level sheet over it, shared by everything that lies or hangs. */
  private groundShape: BufferGeometry | null = null;
  private level: BufferGeometry | null = null;
  private bolt: LightningBolt | null = null;
  private struck: WeatherStrike = { nth: 0, power: 0 };
  private viewHeightPx = USUAL_VIEW_PX;
  private ambient = 1;
  private changed = false;

  constructor(
    private readonly covering: WeatherCovering = () => undefined,
    private readonly noise = new SharedNoise()
  ) {}

  /** How many things are in the air now, a sheet of fog counted as one. */
  get shown(): number {
    return this.pieces.reduce((sum, { mesh }) => {
      const { geometry } = mesh;
      return sum + (geometry instanceof InstancedBufferGeometry ? geometry.instanceCount : 1);
    }, 0);
  }

  /** How hard lightning flashes now, from 0 to 1. */
  get flash(): number {
    return this.struck.power;
  }

  /** Lays the weather given over the board, or none. A pull at how thick it is, its colour or its wind builds nothing again. */
  set(weather: Table3dWeather | null): void {
    if (JSON.stringify(weather) === JSON.stringify(this.laid)) return;
    this.laid = weather;
    this.changed = true;
    this.build();
    this.tune();
  }

  /** Draws all of the weather, or less of it. */
  setDetail(detail: WeatherDetail): void {
    if (detail === this.detail) return;
    this.detail = detail;
    this.build();
    this.tune();
    this.changed = true;
  }

  /** Tells the weather how much light there is where no lamp reaches, from 0 to 1; it is built again as the table turns dark or light. */
  setAmbient(ambient: number): void {
    if (ambient === this.ambient) return;
    const wasDark = this.ambient < 1;
    this.ambient = ambient;
    if (this.nodes) this.nodes.ambient.value = ambient;
    if (wasDark === ambient < 1) return;
    this.build();
    this.tune();
    this.changed = true;
  }

  /** Has the weather lie on the ground as the scene draws it now, or on none. */
  layOver(source: WeatherGroundSource | null): void {
    const before = this.source;
    this.source = source;
    this.group.visible = source !== null;
    const same =
      before?.boardKey === source?.boardKey && before?.caps === source?.caps && before?.water === source?.water;
    if (same) return;
    this.groundLaid = false;
    if (this.pieces.length > 0) this.changed = true;
  }

  /**
   * Carries the weather to where it is at a moment, in milliseconds, round where the camera now looks;
   * answers whether anything of it moves, and whether slowly.
   */
  advance(timeMs: number, camera: Camera, viewHeightPx = USUAL_VIEW_PX): boolean | 'slowly' {
    this.viewHeightPx = viewHeightPx;
    const { laid, nodes, source } = this;
    if (!laid || !nodes || !source || this.pieces.length === 0) return false;
    const pending = !this.layGround(nodes, source, timeMs);
    this.follow(camera, nodes, source, laid);
    if (laid.still) return pending ? 'slowly' : false;
    nodes.seconds.value = (timeMs / 1000) % TIME_RUNS_S;
    this.changed = true;
    if (this.bolt) {
      this.struck = weatherStrikeAt(timeMs, laid.density);
      const eye = new Vector3().setFromMatrixPosition(camera.matrixWorld);
      this.bolt.strike(this.struck, eye, nodes.far.value, source.box);
    }
    return weatherLookOf(laid.kind)?.slow ? 'slowly' : true;
  }

  /** Whether anything was laid or moved since this was last asked, which wants drawing. */
  takeChanged(): boolean {
    const changed = this.changed;
    this.changed = false;
    return changed;
  }

  /** Lets go of everything the weather is drawn with. */
  dispose(): void {
    this.clear();
    this.nodes?.dispose();
    this.nodes = null;
  }

  /** Builds the parts of the weather laid now, where its kind, what of it is drawn or whether it moves has changed. */
  private build(): void {
    const { laid } = this;
    const look = laid ? weatherLookOf(laid.kind) : null;
    const lays = (laid?.ground ?? 0) > 0;
    const key = laid && look ? JSON.stringify([laid.kind, laid.still, lays, this.detail, this.ambient < 1]) : '';
    if (key === this.laidKey) return;
    this.clear();
    this.laidKey = key;
    if (!laid || !look) return;
    const nodes = (this.nodes ??= new WeatherNodes(this.noise, this.covering));
    nodes.plain = this.detail === 'light';
    nodes.dark = this.ambient < 1;
    nodes.ambient.value = this.ambient;
    for (const part of look.parts) {
      if (laid.still && !staysWithoutMotion(part)) continue;
      if (!lays && changesGround(part)) continue;
      if (this.detail === 'light' && part.part === 'splash') continue;
      this.pieces.push(...this.made(part, nodes));
    }
    for (const { mesh } of this.pieces) {
      this.group.add(mesh);
      this.bolt ??= (mesh.userData['bolt'] as LightningBolt | undefined) ?? null;
    }
    this.groundLaid = false;
  }

  private made(part: WeatherPart, nodes: WeatherNodes): WeatherPiece[] {
    const build = BUILDERS[part.part] as WeatherBuilder<WeatherPart>;
    const spared = this.detail === 'light' && part.part === 'mist';
    return build(spared ? { ...part, sheets: Math.min(part.sheets, LIGHT_SHEETS) } : part, nodes);
  }

  /** Takes up how thick the weather is laid, its colour, its wind and how much it changes the ground. */
  private tune(): void {
    const { laid, nodes } = this;
    if (!laid || !nodes) return;
    nodes.thick.value = weatherShare(laid.density);
    nodes.laid.value = (laid.ground / USUAL_GROUND) * Math.min(weatherShare(laid.density), MOST_LAID);
    const blows = (laid.wind * Math.PI) / 180;
    nodes.wind.value.set(Math.sin(blows), -Math.cos(blows));
    nodes.setTint(laid.tint);
  }

  /**
   * Lays what lies on the ground over it as it is now, and has what lands read its heights; answers
   * whether it lies so. A block being dragged changes the ground with every frame, and over a great
   * map laying it takes most of one, so it is laid again only once in a while.
   */
  private layGround(nodes: WeatherNodes, source: WeatherGroundSource, timeMs: number): boolean {
    if (this.groundLaid) return true;
    if (this.laidAt !== null && Math.abs(timeMs - this.laidAt) < LAID_AGAIN_MS) return false;
    this.groundLaid = true;
    this.laidAt = timeMs;
    this.changed = true;
    this.dropGround();
    const shape = weatherGroundGeometry(source);
    this.groundShape = shape;
    nodes.setHeights(weatherHeightsOf(shape, source), source.box);
    const { box } = source;
    nodes.boardMin.value.set(box.x, box.y);
    nodes.boardSize.value.set(box.width, box.height);
    for (const { mesh, onGround } of this.pieces) {
      if (!onGround) continue;
      const hangs = mesh.userData['hangsAtPx'] as number | undefined;
      mesh.position.y = hangs ?? 0;
      mesh.geometry = hangs !== undefined && hangs >= FOLLOWS_BELOW_PX ? this.sheetOver(source) : shape;
    }
    return true;
  }

  /** A level sheet over the board and a little past it, shared by every sheet that hangs level. */
  private sheetOver({ box }: WeatherGroundSource): BufferGeometry {
    if (!this.level) {
      const sheet = new PlaneGeometry(box.width + MIST_REACH_PX * 2, box.height + MIST_REACH_PX * 2);
      sheet.rotateX(-Math.PI / 2);
      sheet.translate(box.x + box.width / 2, 0, box.y + box.height / 2);
      this.level = sheet;
    }
    return this.level;
  }

  /**
   * Keeps the square things fall over round where the camera looks, as wide as it takes in, and no
   * wider than takes in the whole board, round the board's middle then, since none falls past it.
   */
  private follow(camera: Camera, nodes: WeatherNodes, { box }: WeatherGroundSource, laid: Table3dWeather): void {
    camera.updateMatrixWorld();
    const eye = new Vector3().setFromMatrixPosition(camera.matrixWorld);
    const middle = floorAt(camera, 0, 0) ?? ahead(camera, eye);
    let reach = eye.distanceTo(middle);
    for (const [x, y] of CORNERS_OF_VIEW) {
      const corner = floorAt(camera, x, y);
      const off = corner ? Math.hypot(corner.x - middle.x, corner.z - middle.z) : FAR_CORNER_PX;
      reach = Math.max(reach, Math.min(off, FAR_CORNER_PX) * 2);
    }
    const whole = weatherFallSquarePx(Math.max(box.width, box.height) + BOARD_FADE_PX * 2);
    const span = Math.min(weatherFallSpanPx(reach), whole);
    const held = (at: number, from: number, size: number) =>
      span >= whole ? from + size / 2 : Math.min(Math.max(at, from), from + size);
    const [x, z] = [held(middle.x, box.x, box.width), held(middle.z, box.y, box.height)];
    nodes.boxMin.value.set(x - span / 2, 0, z - span / 2);
    nodes.boxSize.value.set(span, Math.max(1, laid.ceilingPx), span);
    const drawn = laid.density * (this.detail === 'light' ? LIGHT_SHARE : 1);
    for (const { mesh, perMegapixel } of this.pieces) {
      if (perMegapixel === undefined) continue;
      (mesh.geometry as InstancedBufferGeometry).instanceCount = weatherFallCount(perMegapixel * drawn, span);
    }
    nodes.right.value.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    nodes.up.value.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    nodes.far.value.copy(farWayOf(camera));
    nodes.pixelAt.value = pixelAtOneOff(camera, this.viewHeightPx, eye.distanceTo(middle));
  }

  private clear(): void {
    for (const { mesh } of this.pieces) {
      this.group.remove(mesh);
      forgetDrawn(mesh);
      if (mesh.geometry !== this.groundShape && mesh.geometry !== this.level) mesh.geometry.dispose();
      (mesh.userData['picture'] as Texture | undefined)?.dispose();
      (mesh.material as Material).dispose();
    }
    this.pieces = [];
    this.laidKey = '';
    this.laidAt = null;
    this.bolt = null;
    this.struck = { nth: 0, power: 0 };
    this.nodes?.forgetColours();
    this.dropGround();
  }

  private dropGround(): void {
    this.groundShape?.dispose();
    this.groundShape = null;
    this.level?.dispose();
    this.level = null;
  }
}

const CORNERS_OF_VIEW = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;

/** Where the line through a point of the view, from -1 to 1 either way, meets the floor in front of the camera, or null. */
function floorAt(camera: Camera, x: number, y: number): Vector3 | null {
  const near = new Vector3(x, y, -1).unproject(camera);
  const far = new Vector3(x, y, 1).unproject(camera);
  const direction = far.sub(near);
  if (!(direction.y < -1e-6)) return null;
  const along = -near.y / direction.y;
  if (!(along > 0)) return null;
  return near.add(direction.multiplyScalar(along));
}

/** A point some way ahead of the camera, along the way it looks. */
function ahead(camera: Camera, eye: Vector3): Vector3 {
  const forward = new Vector3();
  camera.getWorldDirection(forward);
  return eye.clone().add(forward.multiplyScalar(NO_FLOOR_REACH_PX));
}

/** The way to the far side of the board, level: the way the camera looks, or the way up its view where it looks straight down. */
function farWayOf(camera: Camera): Vector3 {
  const way = new Vector3();
  camera.getWorldDirection(way);
  way.y = 0;
  if (way.length() < 0.05) {
    way.setFromMatrixColumn(camera.matrixWorld, 1);
    way.y = 0;
  }
  return way.lengthSq() > 0 ? way.normalize() : way.set(0, 0, -1);
}

/**
 * How wide a pixel of the screen is a table pixel off the eye. A camera without perspective has them all
 * one width, which is told as it comes to at the middle of what it looks at.
 */
function pixelAtOneOff(camera: Camera, viewHeightPx: number, middleOffPx: number): number {
  const high = Math.max(1, viewHeightPx);
  if (camera instanceof PerspectiveCamera) return (2 * Math.tan((camera.fov * Math.PI) / 360)) / high;
  if (!(camera instanceof OrthographicCamera)) return 0;
  return (camera.top - camera.bottom) / camera.zoom / high / Math.max(1, middleOffPx);
}
