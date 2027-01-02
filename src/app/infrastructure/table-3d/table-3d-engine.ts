import { LONG_FRAME_MS } from '@axe/core/util/held-clock';
import type { DiceMaterial } from '@axe/domain/dice/dice-3d/dice-look';
import { MAX_EFFECT_LIGHTS } from '@axe/domain/effect/effect-light';
import type { EffectFrame, EffectGround } from '@axe/domain/effect/scene/effect-scene';
import { cameraDepthOver, squareDepthOver } from '@axe/domain/tabletop/camera/camera-depth';
import { GROUND_PAINT_PICTURES, GROUND_PAINT_TILE_CELLS } from '@axe/domain/tabletop/ground/ground-face-pictures';
import { TABLE_PERSPECTIVE_PX } from '@axe/domain/tabletop/physical-scale';
import type { WaterSpout } from '@axe/domain/tabletop/water/water-falls';
import { boardGroundOf, floorGroundOf } from '@axe/domain/tabletop/world/board-ground';
import type { GroundMesh } from '@axe/domain/tabletop/world/ground-mesh';
import type { LowWalls } from '@axe/domain/tabletop/world/near-walls';
import type { SkyDome } from '@axe/domain/tabletop/world/sky-dome';
import { type SkyLight, skyLightAt } from '@axe/domain/tabletop/world/sky-light';
import type { TableWorldSpellWall } from '@axe/domain/tabletop/world/spell-walls';
import type { GroundFaceMesh } from '@axe/domain/tabletop/world/stepped-ground-mesh';
import { sameThrowers, type TableWorld, type TableWorldBoard } from '@axe/domain/tabletop/world/table-world';
import { lightUnder, skyUnder, type WeatherOverhead } from '@axe/domain/tabletop/world/weather/under-weather';
import { AreaLayer } from '@axe/infrastructure/table-3d/areas/area-layer';
import { BackdropRing } from '@axe/infrastructure/table-3d/backdrop-ring';
import { BoardLayers } from '@axe/infrastructure/table-3d/board-layers';
import { BoardSkirt, type SkirtedBoard } from '@axe/infrastructure/table-3d/board-skirt';
import { letGoOfPixelsOnceSent, takeInReadPicture, wearFittedFrame } from '@axe/infrastructure/table-3d/canvas-picture';
import { CoinLayer } from '@axe/infrastructure/table-3d/coin-layer';
import { decodedAhead } from '@axe/infrastructure/table-3d/decoded-ahead';
import { DrawnKinds } from '@axe/infrastructure/table-3d/drawn-kinds';
import { EffectLayer } from '@axe/infrastructure/table-3d/effect-layer';
import {
  deepestGroundOf,
  fieldOfViewDeg,
  finishingKey,
  finishingOf,
  nodeWornPictures,
  orthographicFrustumOf,
  pictureKey,
  seenOrShadowSeen,
  shadowLightsOf,
  sharedPictureKey,
  unwornPictureKeys,
  wornPictures,
} from '@axe/infrastructure/table-3d/engine-rules';
import { boardGeometry, boardOverGround, groundGeometry } from '@axe/infrastructure/table-3d/face-geometry';
import { FloorCanvasLayer } from '@axe/infrastructure/table-3d/floor-canvas-layer';
import { FloorPictureLayer } from '@axe/infrastructure/table-3d/floor-picture-layer';
import { FogAirLayer } from '@axe/infrastructure/table-3d/fog-air-layer';
import { FramesInHand } from '@axe/infrastructure/table-3d/frames-in-hand';
import { furthestFirst } from '@axe/infrastructure/table-3d/furthest-first';
import { GroundFacesLayer } from '@axe/infrastructure/table-3d/ground-faces';
import { ModelLayer } from '@axe/infrastructure/table-3d/model-layer';
import { MovingPictures, type PictureWearer } from '@axe/infrastructure/table-3d/moving-pictures';
import { QuietWork } from '@axe/infrastructure/table-3d/quiet-work';
import { readiesAhead } from '@axe/infrastructure/table-3d/ready-ahead';
import { SkyLayer } from '@axe/infrastructure/table-3d/sky-layer';
import { SolidLayer } from '@axe/infrastructure/table-3d/solid-layer';
import { SpellWallLayer } from '@axe/infrastructure/table-3d/spell-wall-layer';
import { SpriteLayer, throwsShadow } from '@axe/infrastructure/table-3d/sprite-layer';
import type {
  Table3dArea,
  Table3dCamera,
  Table3dDiceThrow,
  Table3dEffectLight,
  Table3dEngine,
  Table3dEngineOptions,
  Table3dFloorCanvas,
  Table3dFogAirSheet,
  Table3dGrid,
  Table3dLightMap,
  Table3dShadowLight,
  Table3dStats,
  Table3dVeil,
  Table3dWeather,
} from '@axe/infrastructure/table-3d/table-3d-port';
import { FRAME_SLACK_MS, LONGEST_PICTURE_PX, SLOW_MOTION_FRAME_MS } from '@axe/infrastructure/table-3d/table-3d-port';
import { TABLE_3D_QUALITY, type Table3dQualityPlan } from '@axe/infrastructure/table-3d/table-3d-quality';
import { TableDiceLayer } from '@axe/infrastructure/table-3d/table-dice-layer';
import { TableFaces } from '@axe/infrastructure/table-3d/table-faces';
import { SHADOW_LIGHTS, TableLights, TALLEST_PX } from '@axe/infrastructure/table-3d/table-lights';
import { TablePost } from '@axe/infrastructure/table-3d/table-post';
import { SceneVeil } from '@axe/infrastructure/table-3d/veil';
import { WaterLayer } from '@axe/infrastructure/table-3d/water-layer';
import { SharedNoise } from '@axe/infrastructure/table-3d/weather/weather-nodes';
import { WeatherLayer } from '@axe/infrastructure/table-3d/weather-layer';
import { BOARD_TO_SCENE } from '@axe/infrastructure/three-kit/board-space';
import { createCanvasRenderer } from '@axe/infrastructure/three-kit/canvas-renderer';
import { colourNode } from '@axe/infrastructure/three-kit/colour-node';
import { disposeObject } from '@axe/infrastructure/three-kit/dispose';
import { sourceTriangleOf } from '@axe/infrastructure/three-kit/model-faces';
import {
  attribute,
  float,
  max,
  mix,
  positionLocal,
  sRGBTransferEOTF,
  sRGBTransferOETF,
  step,
  texture,
  vec2,
  vec4,
} from 'three/tsl';
import {
  Camera,
  DoubleSide,
  Fog,
  type FogExp2,
  Frustum,
  Matrix4,
  Mesh,
  MeshLambertNodeMaterial,
  type Node,
  type Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  Raycaster,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';

/**
 * How near and far the camera draws, in table pixels from the eye. The near plane stands well off
 * the eye, since how finely depth is told apart falls with how near it is, and the grid lies only a
 * hair above the board.
 */
const NEAR_PX = 100;
const FAR_PX = 50000;
/**
 * The furthest off the table's camera draws from, standing far off the board: well within the sky
 * that stands round it, which would otherwise be left out.
 */
const MOST_NEAR_PX = 10000;

/** How much white the board is veiled with while nothing is laid under it, as the page veils it. */
const BOARD_VEIL = 0.15;
/**
 * How clear the floor's picture has to be, from 0 solid to 1 clear, to be cut out of a board that shows what is under
 * its floor.
 */
const FLOOR_HOLE_CLEARNESS = 0.5;
/**
 * The alpha test a board with holes in it is drawn with: low enough to keep all of it but the holes, which are drawn
 * wholly clear.
 */
const BOARD_HOLE_TEST = 0.01;

/**
 * Where the board comes in the order things are drawn: before the blocks and everything standing on
 * it, so the soft edge of a picture standing at the far side of the board is laid over the board
 * rather than over nothing.
 */
const BOARD_ORDER = -2;

/** What the faces of ground levelled nowhere come to. */
const NO_FACES: readonly GroundFaceMesh[] = [];

/**
 * How many samples a picture laid on a face is read with along the way the face runs off from the
 * eye: the board and the blocks are seen aslant, and read with one they blur ever more towards the
 * far side, where the page draws them sharp.
 */
const PICTURE_ANISOTROPY = 8;

/** The room the canvas has to draw in, read afresh each time it is asked. */
const drawingRoom = new Vector2();

/** The eye's y, which runs down the page, turned to run up it as the camera's does. */
const PAGE_UP = new Matrix4().makeScale(1, -1, 1);

/**
 * The eye of the view the camera is set to, and the board's points carried into the camera's space, worked out afresh
 * each time it is set.
 */
const eyeOfView = new Matrix4();
const toCamera = new Matrix4();
/** Where the camera stands in the scene, read afresh each time it is set. */
const cameraAt = new Vector3();

/** Makes the engine that draws the table on a canvas, through WebGPU where it can and WebGL2 elsewhere. */
export async function createTable3dEngine(
  canvas: HTMLCanvasElement,
  options: Table3dEngineOptions
): Promise<Table3dEngine> {
  const renderer = await createCanvasRenderer(canvas, { alpha: true, forceWebGL: options.forceWebGL });
  renderer.shadowMap.enabled = true;
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
  return new ThreeTableEngine(renderer, backend);
}

class ThreeTableEngine implements Table3dEngine {
  private readonly scene = new Scene();
  private readonly perspective = new PerspectiveCamera(50, 1, NEAR_PX, FAR_PX);
  private readonly orthographic = new OrthographicCamera(-1, 1, 1, -1, NEAR_PX, FAR_PX);
  private camera: Camera = this.perspective;
  /** The way the camera looks, by which what is see-through is drawn from the furthest to the nearest. */
  private readonly looks = new Vector3(0, 0, -1);
  private board: Mesh | null = null;
  private boardShape = '';
  /** Where the board lies and how it is laid out, told in full; null while there is none. */
  private boardPlace: string | null = null;
  private boardFace: BoardFace | null = null;
  private boardGround: GroundMesh | null = null;
  /** Goes up each time the ground the board is laid over changes, which what is laid over the board follows. */
  private groundGeneration = 0;
  private changed = true;
  private lost = false;
  private loading = 0;
  /** The kinds of thing the scene draws, and which the graphics card has been readied for. */
  private readonly kinds = new DrawnKinds();
  /** The graphics card being readied for kinds of thing it has not drawn, which nothing is drawn during. */
  private readying: Promise<void> | null = null;
  /** When the engine began readying the graphics card for what it is readying it for now. */
  private readyingFrom = 0;
  /** How long the scene stood still on the screen, readying the graphics card or over long frames, until now. */
  private held = 0;
  private needsFrame: () => void = () => undefined;
  private pictureShown: (url: string) => void = () => undefined;
  private readonly pictures = new TextureLoader();
  /** The pictures painted ground is drawn with, read the first time any ground is painted. */
  private groundPictures: Texture[] | null = null;
  private readonly loaded = new Map<string, Texture>();
  /** The world last laid, for the pictures its layers, backdrops and board wear. */
  private laidWorld: TableWorld | null = null;
  /** The deepest the ground of the board laid now goes, which a shadow may fall down to (see `deepestGroundOf`). */
  private laidFloor = 0;
  /** The ground `laidFloor` was read from, so that it is read again only once the ground changes. */
  private floorOf: GroundMesh | null | undefined;
  private readonly veil = new SceneVeil(SHADOW_LIGHTS, MAX_EFFECT_LIGHTS);
  /** The faces of the blocks and the walls, and the grid over the board and the tops of the blocks. */
  private readonly faces = new TableFaces(this.scene, this.veil, {
    sharedPicture: (url, tiled) => this.sharedPicture(url, tiled),
    shadowsMoved: () => this.lights.shadowsMoved(),
  });
  /** The sun or the moon, the sky, the lamps of the slots and the lights effects throw. */
  private readonly lights = new TableLights(this.veil, {
    redraw: () => {
      this.changed = true;
      this.needsFrame();
    },
  });
  /** What the quality the table is drawn at draws. */
  private plan: Table3dQualityPlan = TABLE_3D_QUALITY.standard;
  private readonly post: TablePost;
  private readonly inHand: FramesInHand;
  private draws = 0;
  private drawCalls = 0;
  private laidSprites: TableWorld['sprites'] = [];
  private boardBox = { x: 0, y: 0, width: 0, height: 0 };
  /** What the board last placed covers of the floor, which is a new one only where its shape is. */
  private boardEdge: SkirtedBoard | null = null;
  private readonly sprites = new SpriteLayer(
    (url) => this.spritePicture(url),
    (material, taking) => this.veil.cover(material, taking, false)
  );
  private readonly movingPictures = new MovingPictures(
    (shadows) => {
      this.changed = true;
      if (shadows) this.lights.piecesMoved();
      this.needsFrame();
    },
    undefined,
    FRAME_SLACK_MS
  );
  private readonly floorCanvases = new FloorCanvasLayer();
  private readonly solids = new SolidLayer();
  private readonly fogAir = new FogAirLayer();
  private readonly spellWalls = new SpellWallLayer((material, taking) => this.veil.cover(material, taking, true));
  /** The noise the weather and the looks laid over the ground are both read from. */
  private readonly noise = new SharedNoise();
  private readonly weather = new WeatherLayer(
    (material, taking) => this.veil.cover(material, taking, true),
    this.noise
  );
  private readonly areas = new AreaLayer(
    (material, taking) => this.veil.cover(material, taking, true),
    {
      coverLit: (material) => this.veil.cover(material, 'lit', true),
      shadowsMoved: () => this.lights.shadowsMoved(),
    },
    this.noise
  );
  private readonly effects = new EffectLayer();
  private readonly effectBatches = this.effects.leaveOutAtRest();
  /** The finishing the card was last readied to draw effects through, or was asked to be. */
  private effectsReadiedFor = '';
  /** The finishing the scene was last drawn through. */
  private drawnThrough = '';
  /** What is readied ahead of its being wanted, once the table has first been drawn and {@link readyTheRest} is asked. */
  private readonly behind = new QuietWork();
  private restWanted = false;
  private readonly models = new ModelLayer(
    (material, moonlit, taking) => this.veil.cover(material, taking, moonlit, true),
    () => {
      this.lights.piecesMoved();
      this.needsFrame();
    },
    () => this.renderer,
    (spouts) => {
      this.spouts = spouts;
      this.spoutsHeard?.(spouts);
    },
    () => this.lights.piecesMoved()
  );
  private readonly skirt = new BoardSkirt();
  /** The faces the board's ground drops by where it is levelled, and the stairs on it. */
  private readonly groundFaces = new GroundFacesLayer({
    pictureOf: (url) => this.picture(url),
    cover: (material) => this.veil.cover(material, 'lit', true),
  });
  private spouts: readonly WaterSpout[] = [];
  private spoutsHeard: ((spouts: readonly WaterSpout[]) => void) | null = null;
  private readonly dice = new TableDiceLayer(
    () => this.renderer,
    (material, lit) => this.veil.cover(material, lit ? 'lit' : 'unlit', false),
    BOARD_TO_SCENE
  );
  private readonly skyDome = new SkyLayer();
  private readonly backdrops = new BackdropRing((url) => this.sharedPicture(url, true));
  private laidBackdrops: TableWorld['backdrops'] = [];
  /** The light and the sky as they are without the weather, and the weather they are drawn under. */
  private clearLight: SkyLight = skyLightAt(0.5);
  private clearSky: SkyDome | null = null;
  private laidWeather: WeatherOverhead | null = null;
  private laidSky: SkyDome | null = null;
  private laidModels: TableWorld['models'] = [];
  private laidSkyKey = 'null';
  private skyFog: FogExp2 | null = null;
  private readonly darkFog = new Fog(0x000000, 0, 1);
  private fadePx = 0;
  private readonly water = new WaterLayer(
    (material, taking) => this.veil.cover(material, taking, true),
    (url) => this.picture(url)
  );
  private readonly layers = new BoardLayers(
    (url) => this.sharedPicture(url, true),
    (material) => this.veil.cover(material, 'lit', true)
  );
  private readonly floorPictures = new FloorPictureLayer(
    (url, longestPx, came) => this.picture(url, came, {}, longestPx),
    (material) => this.veil.cover(material, 'lit', true)
  );
  private readonly coins = new CoinLayer(
    () => {
      this.changed = true;
      this.needsFrame();
    },
    (material) => this.veil.cover(material, 'unlit', false),
    (url, wearer) => this.movingPictures.wear(url, { ...wearer, judged: true }),
    (texture) => this.movingPictures.redress(texture)
  );

  constructor(
    private readonly renderer: WebGPURenderer,
    readonly backend: 'webgpu' | 'webgl2'
  ) {
    this.post = new TablePost(renderer, this.veil.glowNode as unknown as Node<'vec3'>);
    this.inHand = new FramesInHand(renderer.backend as ConstructorParameters<typeof FramesInHand>[0]);
    for (const camera of [this.perspective, this.orthographic]) camera.matrixAutoUpdate = false;
    renderer.setTransparentSort(furthestFirst(this.looks));
    this.scene.add(this.faces.root);
    this.scene.add(this.sprites.group);
    this.scene.add(this.coins.group);
    this.scene.add(this.floorCanvases.group);
    this.scene.add(this.solids.group);
    this.scene.add(this.spellWalls.group);
    this.scene.add(this.layers.group);
    this.scene.add(this.floorPictures.group);
    this.scene.add(this.water.group);
    this.scene.add(this.fogAir.group);
    this.scene.add(this.weather.group);
    this.scene.add(this.areas.group);
    this.scene.add(this.effects.group);
    this.scene.add(this.models.group);
    this.scene.add(this.skirt.mesh);
    this.scene.add(this.groundFaces.group);
    this.scene.add(this.dice.group);
    this.scene.add(this.skyDome.group);
    this.scene.add(this.backdrops.group);
    this.lights.addTo(this.scene);
    this.setQuality(TABLE_3D_QUALITY.standard);
    this.setSkyLight(this.clearLight);
  }

  setQuality(plan: Table3dQualityPlan): void {
    if (plan !== this.plan) this.changed = true;
    this.plan = plan;
    this.models.setDetail(plan.modelDetail, plan.modelPicturePx);
    this.models.setStanding(plan.standingMotion);
    this.spellWalls.setStanding(plan.standingMotion);
    this.floorPictures.setLongest(plan.floorPicturePx);
    this.sprites.setEffectDetail(plan.pictureEffects);
    this.models.setPictureEffects(plan.pictureEffects);
    this.weather.setDetail(plan.weather);
    this.areas.setDetail(plan.weather);
    if (this.lights.setSlots(plan.shadowedLights, plan.skyShadows)) this.changed = true;
  }

  setShadowLights(lights: readonly Table3dShadowLight[]): void {
    if (this.lights.setShadowLights(lights)) this.changed = true;
  }

  setEffectLights(lights: readonly Table3dEffectLight[]): void {
    if (this.lights.setEffectLights(lights)) this.changed = true;
  }

  flicker(timeMs: number): void {
    if (this.lights.flicker(timeMs)) this.changed = true;
  }

  setSkyLight(light: SkyLight): void {
    this.clearLight = light;
    if (this.lights.setSkyLight(lightUnder(this.laidWeather, light))) this.changed = true;
  }

  onPictureShown(listener: (url: string) => void): void {
    this.pictureShown = listener;
  }

  onNeedsFrame(listener: () => void): void {
    this.needsFrame = listener;
  }

  isLoading(): boolean {
    return this.loading > 0 || this.lights.holdingShadows || this.models.isLoading || this.readying !== null;
  }

  modelFaceAt(pageX: number, pageY: number): { owner: string; mesh: number; triangle: number } | null {
    const box = this.renderer.domElement.getBoundingClientRect();
    if (!(box.width > 0) || !(box.height > 0)) return null;
    const ndc = new Vector2(((pageX - box.left) / box.width) * 2 - 1, -((pageY - box.top) / box.height) * 2 + 1);
    const ray = new Raycaster();
    ray.setFromCamera(ndc, this.camera);
    for (const hit of ray.intersectObject(this.models.group, true)) {
      const mesh = hit.object.userData['partMesh'];
      if (typeof mesh !== 'number' || hit.faceIndex === undefined || hit.faceIndex === null) continue;
      let at: Object3D | null = hit.object;
      while (at && typeof at.userData['owner'] !== 'string') at = at.parent;
      // A copy with the faces of a lost part cut out counts its triangles afresh; the parts are told
      // by the triangles of the model as it was read.
      const geometry = (hit.object as Partial<Mesh>).geometry;
      const triangle = geometry ? sourceTriangleOf(geometry, hit.faceIndex) : hit.faceIndex;
      if (at) return { owner: at.userData['owner'] as string, mesh, triangle };
    }
    return null;
  }

  heldMs(): number {
    return this.held + (this.readying !== null ? performance.now() - this.readyingFrom : 0);
  }

  whenDrawn(): Promise<void> {
    const device = (this.renderer.backend as { device?: { queue: { onSubmittedWorkDone(): Promise<void> } } }).device;
    return device ? device.queue.onSubmittedWorkDone() : Promise.resolve();
  }

  framesInHand(): number {
    return this.inHand.count();
  }

  stopHoldingBack(): void {
    if (this.lights.stopHoldingShadows()) this.changed = true;
  }

  stats(): Table3dStats {
    return {
      chunks: this.faces.chunkCount,
      boardGridTriangles: this.faces.boardGridTriangles,
      topsGridTriangles: this.faces.topsGridTriangles,
      sprites: this.sprites.group.children.length,
      coins: this.coins.group.children.length,
      floorCanvases: this.floorCanvases.group.children.length,
      solids: this.solids.count,
      spellWalls: this.spellWalls.shown,
      layers: this.layers.shown,
      floorPictures: this.floorPictures.shown,
      waterParts: this.water.shown,
      fogAirSheets: this.fogAir.shown,
      weatherDrops: this.weather.shown,
      areas: this.areas.shown,
      sky: this.skyDome.shown,
      backdrops: this.backdrops.shown,
      models: this.models.shown,
      dice: this.dice.shown,
      movingPictures: this.movingPictures.shown,
      effects: this.effects.shown,
      modelMeshes: this.models.meshes,
      veilRevision: this.veil.revision,
      lightMapRevision: this.veil.lightRevision,
      shadowLights: this.lights.shadowLights,
      glowRevision: this.veil.glowRevision,
      shadowCasters: this.sprites.casterCount,
      pictureEffects: this.sprites.effectedCount + this.models.effectedCount,
      draws: this.draws,
      drawCalls: this.drawCalls,
    };
  }

  onLost(listener: () => void): void {
    this.renderer.onDeviceLost = () => {
      this.lost = true;
      listener();
    };
  }

  setWorld(world: TableWorld): void {
    this.laidWorld = world;
    const board = world.board;
    const ground = board && boardGroundOf(board);
    if (ground !== this.floorOf) {
      this.floorOf = ground;
      this.laidFloor = deepestGroundOf(ground);
    }
    this.placeBoard(board);
    const shape = board ? () => (ground ? groundGeometry(ground) : boardGeometry(board)) : null;
    const shapeKey = `${this.boardShape}|${this.groundGeneration}`;
    this.layers.place(world.layers, board, shape, shapeKey);
    this.floorPictures.place(world.floorPictures, board, shapeKey);
    this.faces.set(world.walls, world.caps, world.board?.gridSize ?? 50);
    this.sprites.set(world.sprites);
    this.coins.set(world.coins);
    this.solids.set(world.solids);
    this.solids.setGuides(world.guides);
    const before = { models: this.laidModels, sprites: this.laidSprites };
    if (world.models !== before.models) {
      this.laidModels = world.models;
      this.models.set(world.models);
    }
    this.laidBackdrops = world.backdrops;
    this.standBackdrops();
    this.water.set(world.water, shape, shapeKey);
    const lies =
      board && shape
        ? {
            board: shape,
            boardKey: shapeKey,
            caps: world.caps,
            water: world.water.surface.points,
            box: board.shape.box,
            gridSize: board.gridSize,
          }
        : null;
    this.weather.layOver(lies);
    this.areas.layOver(lies);
    this.laidSprites = world.sprites;
    const areThrowersSame =
      sameThrowers(before.models, world.models, ({ throwsNoShadow }) => !throwsNoShadow) &&
      sameThrowers(before.sprites, world.sprites, throwsShadow);
    if (!areThrowersSame) this.lights.piecesMoved();
    this.forgetPictures(world);
    this.changed = true;
  }

  /**
   * Lets go of the pictures nothing in the scene wears any more, as the old picture of a note
   * written in again, and of the materials that wore them.
   */
  private forgetPictures(world: TableWorld): void {
    const worn = wornPictures(world);
    // One the board wears while it waits for the next is worn yet.
    if (this.boardFace?.next) worn.add(this.boardFace.url);
    for (const key of unwornPictureKeys(this.loaded.keys(), worn)) {
      this.loaded.get(key)!.dispose();
      this.loaded.delete(key);
    }
    this.faces.forgetLooks(worn);
  }

  setCamera(view: Table3dCamera): void {
    const focal = view.focalPx ?? TABLE_PERSPECTIVE_PX;
    eyeOfView.fromArray(view.eye as number[]);
    toCamera.makeTranslation(0, 0, -focal).premultiply(PAGE_UP).multiply(eyeOfView).multiply(BOARD_TO_SCENE);
    if (view.orthographic) {
      Object.assign(this.orthographic, orthographicFrustumOf(toCamera, view.width, view.height));
      this.orthographic.updateProjectionMatrix();
      this.camera = this.orthographic;
    } else {
      this.perspective.fov = fieldOfViewDeg(view.height, focal);
      this.perspective.aspect = view.width / Math.max(1, view.height);
      this.perspective.near = view.nearPx ?? NEAR_PX;
      this.perspective.updateProjectionMatrix();
      this.camera = this.perspective;
    }
    this.camera.matrix.copy(toCamera).invert();
    this.camera.updateMatrixWorld(true);
    const at = cameraAt.setFromMatrixPosition(this.camera.matrixWorld);
    const least = { near: view.nearPx ?? NEAR_PX, far: FAR_PX };
    const eye = { x: at.x, y: at.z, z: at.y };
    const looking = this.camera.getWorldDirection(this.looks);
    const depth = view.orthographic
      ? squareDepthOver(eye, { x: looking.x, y: looking.z, z: looking.y }, this.boardBox, TALLEST_PX, least)
      : cameraDepthOver(eye, this.boardBox, TALLEST_PX, least, view.nearPx === undefined ? MOST_NEAR_PX : least.near);
    const drawing = view.orthographic ? this.orthographic : this.perspective;
    if (drawing.near !== depth.near || drawing.far !== depth.far) {
      drawing.near = depth.near;
      drawing.far = depth.far;
      drawing.updateProjectionMatrix();
    }
    this.skyDome.follow(at, this.camera, view.nearPx !== undefined);
    this.models.face(this.camera.matrixWorld);
    this.sprites.face(view.axes, { at: view.orthographic ? null : at, looks: this.looks });
    this.fadePx = view.fadePx ?? 0;
    this.water.lookFromAmongPieces(view.nearPx !== undefined);
    this.effects.seeFromWithin(view.nearPx !== undefined);
    this.layFog();
    this.changed = true;
  }

  /**
   * The fog the scene is drawn in: the sky's haze where there is a sky, a fade into the dark for an
   * eye that sees into the distance under none, and nothing otherwise. The same fog is kept while it
   * is wanted, its reach changed, so moving the eye builds no shader anew.
   */
  private layFog(): void {
    if (this.skyFog) {
      this.scene.fog = this.skyFog;
      return;
    }
    if (this.fadePx <= 0) {
      this.scene.fog = null;
      return;
    }
    this.darkFog.far = this.fadePx;
    this.scene.fog = this.darkFog;
  }

  setGrid(grid: Table3dGrid | null): void {
    this.faces.setGrid(grid);
    this.changed = true;
  }

  setFloorCanvases(canvases: readonly Table3dFloorCanvas[]): void {
    this.floorCanvases.set(canvases);
    this.changed = true;
  }

  setVeil(veil: Table3dVeil | null): void {
    if (this.veil.setVeil(veil)) this.changed = true;
  }

  setGlow(glow: Table3dVeil | null): void {
    if (this.veil.setGlow(glow)) this.changed = true;
  }

  setLightMap(map: Table3dLightMap | null): void {
    if (!this.veil.setLightMap(map)) return;
    this.weather.setAmbient(this.veil.ambient);
    this.areas.setAmbient(this.veil.ambient);
    this.lights.relight();
    this.changed = true;
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.changed = true;
  }

  advance(timeMs: number): boolean | 'slowly' | number {
    const drifting = this.layers.advance(timeMs);
    const flowing = this.water.advance(timeMs);
    const hanging = this.fogAir.advance(timeMs);
    const flickering = this.spellWalls.advance(timeMs);
    const passing = this.backdrops.advance(timeMs);
    const modelled = this.models.advance(timeMs);
    this.skirt.lay(this.boardEdge, this.models.hasSunk);
    const weathering = this.weather.advance(timeMs, this.camera, this.renderer.domElement.height);
    const laid = this.areas.advance(timeMs, this.camera, this.renderer.domElement.height);
    const due = earlierOf(this.movingPictures.advance(timeMs), this.models.burn(timeMs));
    const posed = this.sprites.advance(timeMs);
    if (posed !== false) this.changed = true;
    if (this.lights.flashTo(this.weather.flash)) this.changed = true;
    this.takeChanges();
    if (modelled === true || weathering === true || laid === true || posed === true) return true;
    const slowly =
      drifting ||
      flowing ||
      hanging ||
      flickering ||
      passing ||
      weathering === 'slowly' ||
      laid === 'slowly' ||
      modelled === 'slowly' ||
      posed === 'slowly';
    if (due === null) return slowly ? 'slowly' : false;
    return slowly ? Math.min(due, timeMs + SLOW_MOTION_FRAME_MS) : due;
  }

  setSky(clear: SkyDome | null): void {
    this.clearSky = clear;
    const sky = skyUnder(this.laidWeather, clear);
    const laid = JSON.stringify([sky, this.board ? this.boardBox : null]);
    if (laid === this.laidSkyKey) return;
    this.laidSkyKey = laid;
    this.laidSky = sky;
    this.skyFog = this.skyDome.set(sky, this.board ? this.boardBox : null);
    this.layFog();
    this.standBackdrops();
    this.changed = true;
  }

  /** Stands the backdrops round the board where a sky is drawn, and takes them away where none is. */
  private standBackdrops(): void {
    this.backdrops.place(this.laidSky ? this.laidBackdrops : [], this.laidSky && this.board ? this.boardBox : null);
  }

  setDice(throws: readonly Table3dDiceThrow[]): void {
    this.dice.set(throws);
    this.takeChanges();
  }

  warmDice(materials: readonly DiceMaterial[]): void {
    for (const material of materials) {
      this.behind.add(() =>
        this.dice.warm(material, (staging) =>
          this.post.compileApart(this.scene, this.camera, this.finishing(), staging)
        )
      );
    }
  }

  readyTheRest(): void {
    this.restWanted = true;
    if (this.draws > 0) this.behind.begin();
  }

  onSpouts(heard: (spouts: readonly WaterSpout[]) => void): void {
    this.spoutsHeard = heard;
    heard(this.spouts);
  }

  setModelMotion(moving: boolean): void {
    this.models.setTurning(moving);
    this.movingPictures.setTurning(moving);
    if (this.sprites.setEffectsMoving(moving)) this.changed = true;
    this.takeChanges();
  }

  setLowWalls(low: LowWalls | null): void {
    this.models.setLowWalls(low);
    this.changed = true;
  }

  setFogAir(sheets: readonly Table3dFogAirSheet[], moving: boolean): void {
    this.fogAir.set(sheets, moving);
    this.takeChanges();
  }

  setSpellWalls(walls: readonly TableWorldSpellWall[], cellPx: number, moving: boolean): void {
    this.spellWalls.set(walls, cellPx, moving);
    this.takeChanges();
  }

  setEffects(frame: EffectFrame): void {
    this.effects.set(frame);
    this.takeChanges();
  }

  setEffectGround(ground: EffectGround | null): void {
    this.effects.setGround(ground);
  }

  setAreas(areas: readonly Table3dArea[], moving: boolean): void {
    this.areas.set(areas, moving);
    this.takeChanges();
  }

  setWeather(weather: Table3dWeather | null): void {
    this.weather.set(weather);
    this.laidWeather = weather;
    this.setSkyLight(this.clearLight);
    this.setSky(this.clearSky);
    if (!weather) this.lights.calm();
    this.takeChanges();
  }

  renderIfChanged(): boolean {
    this.takeChanges();
    if (!this.changed || this.lost || !this.hasRoom()) return false;
    if (this.readying !== null || (readiesAhead() && this.readyForNewKinds())) return false;
    this.changed = false;
    this.renderer.info.reset();
    const began = performance.now();
    const finishing = this.finishing();
    const through = finishingKey(finishing);
    // What draws nothing now is built with the rest where nothing readies the card ahead, and as it is drawn another way.
    if (!readiesAhead() || through !== this.drawnThrough) this.models.spares.areDrawn = true;
    this.drawnThrough = through;
    this.post.render(this.scene, this.camera, finishing);
    this.models.spares.areDrawn = false;
    const spent = performance.now() - began;
    if (spent > LONG_FRAME_MS) this.held += spent;
    this.inHand.handed();
    this.drawCalls = this.renderer.info.render.drawCalls;
    this.draws++;
    this.seeMovingPictures();
    this.readyEffectsBehind();
    return true;
  }

  /**
   * Has the card readied, once the table has been drawn, for what effects are drawn with, so that the
   * first one to play is not held up by it, nor the first table by effects nobody has played: a batch
   * at a time, at quiet moments, and again where the finishing the scene is drawn through is another.
   */
  private readyEffectsBehind(): void {
    if (this.restWanted) this.behind.begin();
    const finishing = this.finishing();
    const through = finishingKey(finishing);
    if (!readiesAhead() || through === this.effectsReadiedFor) return;
    this.effectsReadiedFor = through;
    for (const batch of this.effectBatches) {
      this.behind.add(async () => {
        if (this.lost || through !== this.effectsReadiedFor) return;
        const { kinds } = this.kinds.unreadied(batch);
        await this.post.compileApart(this.scene, this.camera, this.finishing(), batch);
        this.kinds.markReadied(kinds);
      });
    }
  }

  /**
   * Tells the moving pictures which of the textures it can judge are in sight as just drawn: worn as
   * the map of a piece's board, a coin's face or a face of a block or a wall that is shown and in the
   * camera's view, or that throws a shadow that may fall in it (see `shadowReachBox`), a piece's board
   * standing for its shadow alone included; looked for among the pieces, the coins and the faces alone;
   * and worn by the board, its layers and its backdrops laid now, which are drawn through nodes and
   * taken as always seen (see `nodeWornPictures`). A picture come into sight has a frame drawn for it.
   */
  private seeMovingPictures(): void {
    const judged = this.movingPictures.judged();
    if (judged.size === 0) {
      this.movingPictures.see(judged);
      return;
    }
    const view = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
    );
    const seen = this.laidWorld
      ? nodeWornPictures(this.laidWorld, this.laidSky !== null, (key) => this.loaded.get(key))
      : new Set<Texture>();
    const board = this.laidWorld?.board;
    const shadows = {
      lights: shadowLightsOf(this.lights.sun, this.lights.lamps),
      reach: board ? Math.hypot(board.widthPx, board.depthPx) : 0,
      floor: this.laidFloor,
    };
    const look = (object: Object3D) => {
      const worn = (object as Mesh).material;
      if (!worn) return;
      for (const material of Array.isArray(worn) ? worn : [worn]) {
        const picture = (material as { map?: Texture | null }).map;
        if (!picture || !judged.has(picture) || seen.has(picture)) continue;
        if (seenOrShadowSeen(object, this.camera.layers, view, shadows)) seen.add(picture);
      }
    };
    this.sprites.group.traverseVisible(look);
    this.coins.group.traverseVisible(look);
    this.faces.root.traverseVisible(look);
    if (this.movingPictures.see(seen)) this.needsFrame();
  }

  /**
   * Whether the canvas has any room to draw in. One laid out with none, as for a moment while the
   * view it stands in is laid out, is drawn once it has: the graphics card refuses a picture of no
   * size to keep how near what is drawn lies, and nothing would show anyway.
   */
  private hasRoom(): boolean {
    this.renderer.getDrawingBufferSize(drawingRoom);
    return drawingRoom.x > 0 && drawingRoom.y > 0;
  }

  /**
   * Starts readying the graphics card for the kinds of thing in the scene it has not drawn yet, and
   * answers whether it did; the scene is drawn once that is done. Built on the frame that first draws
   * them, they hold the page up for as long as that takes, most of a second on first opening a table.
   */
  private readyForNewKinds(): boolean {
    const fresh = this.kinds.unreadied(this.scene);
    if (fresh.kinds.length === 0) return false;
    this.readyingFrom = performance.now();
    this.models.spares.areDrawn = true;
    const readying = this.post
      .compileAsync(this.scene, this.camera, this.finishing(), fresh.things)
      .catch(() => undefined)
      .then(() => {
        this.kinds.markReadied(fresh.kinds);
        if (this.readying === readying) {
          this.held += performance.now() - this.readyingFrom;
          this.readying = null;
        }
        this.needsFrame();
      });
    this.readying = readying;
    return true;
  }

  /** The finishing the scene is drawn through now, as {@link finishingOf} has it. */
  private finishing(): Table3dQualityPlan {
    return finishingOf(this.plan, this.veil.glowRevision > 0);
  }

  /**
   * Takes up what the layers drifting past the board and behind it, the pictures laid on its floor, the
   * water, the fog in the air, the walls of magic and the models built or moved, which wants drawing.
   */
  private takeChanges(): void {
    const drifted = this.layers.takeChanged();
    const laid = this.floorPictures.takeChanged();
    const flowed = this.water.takeChanged();
    const hung = this.fogAir.takeChanged();
    const blew = this.weather.takeChanged();
    const covered = this.areas.takeChanged();
    const stood = this.backdrops.takeChanged();
    const modelled = this.models.takeChanged();
    const thrown = this.dice.takeChanged();
    const played = this.effects.takeChanged();
    const raised = this.spellWalls.takeChanged();
    if (drifted || laid || flowed || hung || blew || covered || stood || modelled || thrown || played || raised)
      this.changed = true;
  }

  dispose(): void {
    this.behind.dispose();
    this.lights.dispose();
    this.post.dispose();
    this.sprites.dispose();
    this.coins.dispose();
    this.movingPictures.dispose();
    this.floorCanvases.dispose();
    this.solids.dispose();
    this.spellWalls.dispose();
    this.layers.dispose();
    this.floorPictures.dispose();
    this.water.dispose();
    this.fogAir.dispose();
    this.weather.dispose();
    this.areas.dispose();
    this.noise.dispose();
    this.effects.dispose();
    this.skyDome.dispose();
    this.backdrops.dispose();
    this.models.dispose();
    this.skirt.dispose();
    this.groundFaces.dispose();
    this.dice.dispose();
    this.veil.dispose();
    disposeObject(this.scene);
    for (const picture of this.loaded.values()) picture.dispose();
    for (const picture of this.groundPictures ?? []) picture.dispose();
    this.faces.dispose();
    try {
      this.renderer.dispose();
    } catch {
      // A renderer whose card let it go has nothing left to give back.
    }
  }

  /**
   * Lays the board flat at the floor with its picture stretched over its box, cut to its cells on a
   * hex board, and builds it again only when any of that changes.
   */
  private placeBoard(board: TableWorldBoard | null): void {
    const place =
      board && JSON.stringify([board.shape.box, board.shape.hexes?.length ?? 0, board.gridSize, board.gridType]);
    const isSamePlace = place === this.boardPlace;
    this.boardPlace = place;
    const shape = board ? JSON.stringify([place, board.pictureUrl, board.veiled, board.seesUnder]) : '';
    const ground = board && boardGroundOf(board);
    this.floorCanvases.setGround(board && floorGroundOf(board));
    this.sprites.setGround(
      board && !board.floorSurface.isFlat
        ? { surface: board.floorSurface, gridSize: board.gridSize, gridType: board.gridType }
        : null
    );
    if (shape === this.boardShape && ground === this.boardGround) return;
    this.boardShape = shape;
    if (this.boardGround !== ground) this.groundGeneration++;
    this.boardGround = ground;
    if (this.faces.layOver(this.boardGround, board?.shape.hexes ?? null)) this.changed = true;
    if (this.groundFaces.set(this.boardGround?.stepped?.faces ?? NO_FACES)) this.lights.shadowsMoved();
    if (board && this.redressBoard(board, isSamePlace)) return;
    if (this.board) {
      this.scene.remove(this.board);
      disposeObject(this.board);
      this.board = null;
      this.boardFace = null;
    }
    if (!board) return;
    const material = new MeshLambertNodeMaterial({ transparent: true, side: DoubleSide });
    const picture = board.pictureUrl ? this.sharedPicture(board.pictureUrl, false) : null;
    const holed = board.seesUnder && picture !== null;
    const sampled = picture && sampledPicture(picture);
    this.boardFace = { look: lookOfBoard(board), sampled, url: board.pictureUrl, next: null };
    material.colorNode = boardColour(
      sampled,
      board.veiled,
      ground?.paint ? { pictures: this.paintedGround(), tilePx: board.gridSize * GROUND_PAINT_TILE_CELLS } : null,
      holed,
      !!ground?.stepped
    );
    if (holed) material.alphaTest = BOARD_HOLE_TEST;
    this.veil.cover(material, 'lit', true);
    this.board = new Mesh(shapeOf(board), material);
    this.board.receiveShadow = true;
    this.boardBox = board.shape.box;
    this.boardEdge = board.shape;
    this.lights.standSunOver(this.boardBox);
    this.board.renderOrder = BOARD_ORDER;
    this.scene.add(this.board);
    if (this.clearSky) this.setSky(this.clearSky);
  }

  /**
   * Gives the board another ground, or another picture, where it is drawn with the very same stuff all the same, and
   * answers whether it did. Made anew instead, the card would be readied for it afresh and the scene held still
   * meanwhile, at every step of a hand that shapes the ground. A picture not read yet is put on once it is, the board
   * wearing the one before it until then, unless it has become another board.
   */
  private redressBoard(board: TableWorldBoard, isSamePlace: boolean): boolean {
    const { board: mesh, boardFace: face } = this;
    if (!mesh || !face || face.look !== lookOfBoard(board)) return false;
    mesh.geometry.dispose();
    mesh.geometry = shapeOf(board);
    if (face.sampled && face.url !== board.pictureUrl) {
      const picture = this.sharedPicture(board.pictureUrl, false);
      face.next = isSamePlace && !picture.image ? { url: board.pictureUrl, picture, isWorkedOut: false } : null;
      if (!face.next) {
        face.sampled.value = picture;
        face.url = board.pictureUrl;
      }
    } else face.next = null;
    this.boardBox = board.shape.box;
    this.boardEdge = board.shape;
    if (!isSamePlace) this.lights.standSunOver(this.boardBox);
    if (this.clearSky) this.setSky(this.clearSky);
    return true;
  }

  /**
   * Puts on the board the picture it was waiting for, once that is read, and worked out apart from the page. One that
   * could not be read is put on it all the same, for the board not to go on wearing the one before it.
   */
  private dressBoard(): void {
    const next = this.boardFace?.next;
    if (!next || next.isWorkedOut) return;
    next.isWorkedOut = true;
    void (next.picture.image ? decodedAhead(next.url) : Promise.resolve(null)).then((pixels) => {
      const { boardFace: face } = this;
      if (face?.next !== next || !face.sampled || this.lost) {
        pixels?.close();
        return;
      }
      if (pixels) {
        next.picture.image = pixels;
        next.picture.flipY = false;
        next.picture.needsUpdate = true;
        letGoOfPixelsOnceSent(next.picture, pixels);
      }
      face.sampled.value = next.picture;
      face.url = next.url;
      face.next = null;
      if (this.laidWorld) this.forgetPictures(this.laidWorld);
      this.changed = true;
      this.needsFrame();
      this.pictureShown(next.url);
    });
  }

  /**
   * A picture shared by everything that wears it the same way, tiled or stretched. Where a face of a
   * block or a wall wears it, a shadow is cut to it, and its frames draw the shadows again.
   */
  private sharedPicture(url: string, tiled: boolean): Texture {
    const key = sharedPictureKey(url, tiled);
    let picture = this.loaded.get(key);
    if (!picture) {
      const shared: Texture = this.picture(url, (read) => this.faces.pictureCame(url, read), {
        judged: true,
        shadows: () => this.faces.throwsShadowWith(shared),
      });
      picture = shared;
      if (tiled) picture.wrapS = picture.wrapT = RepeatWrapping;
      this.loaded.set(key, picture);
    }
    return picture;
  }

  /**
   * A picture a sprite wears, shared by every sprite that wears it, with its colours made to carry
   * its clearness: drawn smaller, a picture's clear parts would otherwise run their colour, often
   * white, into the edge of what is solid.
   */
  private spritePicture(url: string): Texture {
    const key = pictureKey(url, 'sprite');
    let picture = this.loaded.get(key);
    if (!picture) {
      const worn: Texture = this.picture(url, () => this.sprites.picturesCame(), {
        judged: true,
        shadows: () => this.sprites.throwsShadowWith(worn),
      });
      picture = worn;
      picture.premultiplyAlpha = true;
      this.loaded.set(key, picture);
    }
    return picture;
  }

  /** The pictures of the kinds of ground, tiled across the board, read once and kept until the engine goes. */
  private paintedGround(): Texture[] {
    this.groundPictures ??= GROUND_PAINT_PICTURES.map((url) => {
      const picture = this.picture(url);
      picture.wrapS = RepeatWrapping;
      picture.wrapT = RepeatWrapping;
      return picture;
    });
    return this.groundPictures;
  }

  /**
   * A picture to draw, which asks for a frame once it has come, and has the shadows drawn again: a
   * board throwing a piece's shadow is cut to the picture it wears. What wears it is told as well, with
   * the pixels it was read into (see `takeInReadPicture`). A moving picture, an APNG or a GIF, is moved
   * frame by frame (see `MovingPictures`). It is brought down to the longest side the card takes, or to
   * a shorter one given, still and moving alike.
   */
  private picture(
    url: string,
    came: (read: unknown) => void = () => undefined,
    how: Omit<PictureWearer, 'texture' | 'paint'> = {},
    longestPx = LONGEST_PICTURE_PX
  ): Texture {
    this.loading++;
    const settle = () => {
      this.loading--;
      takeInReadPicture(picture, longestPx, (worn) => this.movingPictures.redress(worn), came);
      this.changed = true;
      this.lights.shadowsMoved();
      this.needsFrame();
      if (this.boardFace?.next?.url === url) this.dressBoard();
      else this.pictureShown(url);
    };
    const picture = this.pictures.load(url, settle, undefined, settle);
    picture.colorSpace = SRGBColorSpace;
    picture.anisotropy = Math.min(PICTURE_ANISOTROPY, this.renderer.getMaxAnisotropy());
    const fitted = longestPx < LONGEST_PICTURE_PX;
    this.movingPictures.follow(
      url,
      picture,
      fitted ? { ...how, longestPx, paint: (frame, source) => wearFittedFrame(picture, frame, longestPx, source) } : how
    );
    return picture;
  }
}

/** A picture as a material reads it, another of which may be put in its place without the material being built anew. */
const sampledPicture = (picture: Texture) => texture(picture);
type SampledPicture = ReturnType<typeof sampledPicture>;

/**
 * What the board as it is drawn now is made of: what its material is built by, and the picture it wears, by where that
 * is read from.
 */
interface BoardFace {
  readonly look: string;
  /** What reads the picture, for another to be put in its place; null where the board wears none. */
  readonly sampled: SampledPicture | null;
  url: string;
  /** The picture to be worn once it is read. */
  next: { readonly url: string; readonly picture: Texture; isWorkedOut: boolean } | null;
}

/**
 * All that the stuff a board is drawn with is built by; boards told alike differ in no more than their shape and their
 * picture.
 */
function lookOfBoard(board: TableWorldBoard): string {
  const { veiled, seesUnder, pictureUrl, gridSize } = board;
  const ground = boardGroundOf(board);
  return JSON.stringify([
    veiled,
    seesUnder,
    pictureUrl !== '',
    ground?.paint ? gridSize : 0,
    !!ground,
    !!ground?.stepped,
  ]);
}

function shapeOf(board: TableWorldBoard) {
  const ground = boardGroundOf(board);
  return ground ? boardOverGround(ground) : boardGeometry(board);
}

/** The pictures painted ground is drawn with, in the order of `GROUND_PAINT_LAYERS`, and how wide a tile of them is. */
interface PaintedGroundLook {
  readonly pictures: readonly Texture[];
  readonly tilePx: number;
}

/**
 * The board's picture as the page draws it, in sRGB: over a little white where nothing is laid
 * under the board, which shows through where the picture is clear, and over what lies behind. Where
 * the ground is painted, the pictures of its kinds are tiled across the board and laid over it in
 * the shares the ground is painted in. Along the edge of a face the shares are read a little past it, and
 * are held to none there, for less than none of a picture would be drawn as light.
 *
 * With `holed`, wherever the picture is clearer than {@link FLOOR_HOLE_CLEARNESS} and no ground is
 * painted over it, the board is not there at all: it is drawn wholly clear, which the material's
 * alpha test throws away, so that it neither covers nor hides from the depth what lies under the floor.
 *
 * With `shaded`, it is as light as each point of its shape says it is, as at the foot of ground that rises sheer.
 */
function boardColour(
  picture: SampledPicture | null,
  veiled: boolean,
  painted: PaintedGroundLook | null = null,
  holed = false,
  shaded = false
) {
  const veil = float(veiled ? BOARD_VEIL : 0);
  const sampled = picture ?? vec4(0, 0, 0, 0);
  const clear = float(1).sub(sampled.a);
  const alpha = float(1).sub(float(1).sub(veil).mul(clear));
  const shown = colourNode(sRGBTransferOETF(sampled.rgb))
    .mul(sampled.a)
    .add(veil.mul(clear))
    .div(max(alpha, float(0.0001)));
  const kept = (solid: Node<'float'>) => (holed ? step(float(1 - FLOOR_HOLE_CLEARNESS), solid) : float(1));
  const lit = (colour: Node<'vec3'>) => (shaded ? colourNode(colour.mul(attribute('shade', 'float'))) : colour);
  if (!painted) return vec4(colourNode(sRGBTransferEOTF(lit(shown))), alpha.mul(kept(sampled.a)));
  const shares = max(attribute('paint', 'vec4'), vec4(0, 0, 0, 0));
  const at = vec2(positionLocal.x, positionLocal.z).div(painted.tilePx);
  const [grass, dirt, rock, sand] = painted.pictures.map((kind) => colourNode(sRGBTransferOETF(texture(kind, at).rgb)));
  const covered = shares.x.add(shares.y).add(shares.z).add(shares.w);
  const laid = grass
    .mul(shares.x)
    .add(dirt.mul(shares.y))
    .add(rock.mul(shares.z))
    .add(sand.mul(shares.w))
    .div(max(covered, float(0.0001)));
  const over = colourNode(mix(shown, laid, covered));
  return vec4(colourNode(sRGBTransferEOTF(lit(over))), max(alpha, covered).mul(kept(max(sampled.a, covered))));
}

/** The earlier of two moments something is due at, either of which may be none. */
function earlierOf(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return a ?? b;
  return Math.min(a, b);
}
