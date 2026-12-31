import { TestBed } from '@angular/core/testing';
import { EffectFrameService } from '@axe/application/effect/effect-frame.service';
import { EffectPlaybackService } from '@axe/application/effect/effect-playback.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ImageService } from '@axe/application/storage/image.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { BundledModelsService } from '@axe/application/tabletop/bundled-models.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { HeldPlacesService } from '@axe/application/tabletop/held-places.service';
import { JoinedWallsService } from '@axe/application/tabletop/joined-walls.service';
import { LightSlotsService } from '@axe/application/tabletop/light-slots.service';
import { ModelFitService } from '@axe/application/tabletop/model-fit.service';
import { TABLE_3D_ENGINES, TABLE_GRAPHICS, Table3dService } from '@axe/application/tabletop/table-3d.service';
import { Table3dQualityService } from '@axe/application/tabletop/table-3d-quality.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TableCoverService } from '@axe/application/tabletop/table-cover.service';
import { TableEyeService } from '@axe/application/tabletop/table-eye.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TableVeilService } from '@axe/application/tabletop/table-veil.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TransientPlacementService } from '@axe/application/tabletop/transient-placement.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { BUNDLED_PIECE_MODELS } from '@axe/core/storage/bundled-models';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { TableGraphics } from '@axe/core/util/graphics-acceleration';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { ambiencePalette } from '@axe/domain/effect/ambience/ambience-kind';
import { effectBlowsOf } from '@axe/domain/effect/effect-blows';
import { strongestEffectLights } from '@axe/domain/effect/effect-light';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { sceneLingerMsOf } from '@axe/domain/effect/scene/effect-frame';
import type { EffectFrame } from '@axe/domain/effect/scene/effect-scene';
import { DEFAULT_GAME_CLOCK } from '@axe/domain/game-clock/game-clock';
import { ModelTag } from '@axe/domain/media/model-tag';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { DEFAULT_TABLE_CAMERA_VIEW } from '@axe/domain/tabletop/camera/table-camera';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { cellCenterOf, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import type { SceneLight } from '@axe/domain/tabletop/vision-scene';
import type { WaterSpout } from '@axe/domain/tabletop/water/water-falls';
import type { LowWalls } from '@axe/domain/tabletop/world/near-walls';
import { type SkyDome, skyDomeAt } from '@axe/domain/tabletop/world/sky-dome';
import { type SkyLight, skyLightAt } from '@axe/domain/tabletop/world/sky-light';
import type { TableWorldSpellWall } from '@axe/domain/tabletop/world/spell-walls';
import type { TableWorldSprite } from '@axe/domain/tabletop/world/table-sprites';
import type { TableWorld, TableWorldCap } from '@axe/domain/tabletop/world/table-world';
import { readiesAhead, readyAhead } from '@axe/infrastructure/table-3d/ready-ahead';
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
  Table3dVeil,
  Table3dWeather,
} from '@axe/infrastructure/table-3d/table-3d-port';
import { TABLE_3D_QUALITY, type Table3dQualityPlan } from '@axe/infrastructure/table-3d/table-3d-quality';
import { binaryGltf } from '@axe/testing/binary-gltf';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** An engine that keeps what it is told and counts what it draws. */
class FakeEngine implements Table3dEngine {
  floorCanvases: readonly Table3dFloorCanvas[] = [];
  readonly backend: 'webgpu' | 'webgl2';
  /** How many times it was asked to ready what nobody has asked for yet. */
  restReadied = 0;
  worlds: TableWorld[] = [];
  cameras: Table3dCamera[] = [];
  sizes: [number, number][] = [];
  grids: (Table3dGrid | null)[] = [];
  veils: (Table3dVeil | null)[] = [];
  skies: SkyLight[] = [];
  lightMaps: (Table3dLightMap | null)[] = [];
  shadowLights: (readonly Table3dShadowLight[])[] = [];
  effectLights: (readonly Table3dEffectLight[])[] = [];
  effectFrames: EffectFrame[] = [];
  glows: (Table3dVeil | null)[] = [];
  fogAirSheets: (readonly Table3dFogAirSheet[])[] = [];
  spellWalls: readonly TableWorldSpellWall[] = [];
  spoutsHeard: (spouts: readonly WaterSpout[]) => void = () => undefined;
  modelMotions: boolean[] = [];
  weathers: (Table3dWeather | null)[] = [];
  areasLaid: { areas: readonly Table3dArea[]; moving: boolean }[] = [];
  diceThrows: (readonly Table3dDiceThrow[])[] = [];
  domes: (SkyDome | null)[] = [];
  qualities: Table3dQualityPlan[] = [];
  moving: boolean | 'slowly' | number | ((timeMs: number) => number) = false;
  advanced = 0;
  advancedTo: number[] = [];
  flickeredAt: number[] = [];
  drawn = 0;
  disposed = false;
  lose: () => void = () => undefined;
  arrive: () => void = () => undefined;
  loading = false;
  /** Whether what keeps it loading is only held back a moment, which it can draw at once. */
  heldBack = false;
  private changed = false;

  constructor(readonly options: Table3dEngineOptions) {
    this.backend = options.forceWebGL ? 'webgl2' : 'webgpu';
  }

  setWorld(world: TableWorld): void {
    this.worlds.push(world);
    this.changed = true;
  }

  setCamera(camera: Table3dCamera): void {
    this.cameras.push(camera);
    this.changed = true;
  }

  setGrid(grid: Table3dGrid | null): void {
    this.grids.push(grid);
    this.changed = true;
  }

  setFloorCanvases(canvases: readonly Table3dFloorCanvas[]): void {
    this.floorCanvases = canvases;
  }

  setVeil(veil: Table3dVeil | null): void {
    this.veils.push(veil);
    this.changed = true;
  }

  setLightMap(map: Table3dLightMap | null): void {
    this.lightMaps.push(map);
    this.changed = true;
  }

  setGlow(glow: Table3dVeil | null): void {
    this.glows.push(glow);
  }

  setSky(sky: SkyDome | null): void {
    this.domes.push(sky);
    this.changed = true;
  }

  lowWalls: LowWalls | null = null;
  setLowWalls(low: LowWalls | null): void {
    this.lowWalls = low;
  }
  setFogAir(sheets: readonly Table3dFogAirSheet[]): void {
    this.fogAirSheets.push(sheets);
  }
  setSpellWalls(walls: readonly TableWorldSpellWall[]): void {
    this.spellWalls = walls;
  }

  setModelMotion(moving: boolean): void {
    this.modelMotions.push(moving);
  }

  onSpouts(heard: (spouts: readonly WaterSpout[]) => void): void {
    this.spoutsHeard = heard;
  }

  setWeather(weather: Table3dWeather | null): void {
    this.weathers.push(weather);
  }

  setAreas(areas: readonly Table3dArea[], moving: boolean): void {
    this.areasLaid.push({ areas, moving });
  }

  setDice(throws: readonly Table3dDiceThrow[]): void {
    this.diceThrows.push(throws);
    this.changed = true;
  }

  warmDice(): void {}

  readyTheRest(): void {
    this.restReadied++;
  }

  flicker(timeMs: number): void {
    this.flickeredAt.push(timeMs);
  }

  setShadowLights(lights: readonly Table3dShadowLight[]): void {
    this.shadowLights.push(lights);
  }

  setEffectLights(lights: readonly Table3dEffectLight[]): void {
    this.effectLights.push(lights);
  }

  setEffects(frame: EffectFrame): void {
    this.effectFrames.push(frame);
  }

  /** How often it was handed the ground's heights for the marks effects leave on the floor. */
  grounds = 0;

  setEffectGround(): void {
    this.grounds++;
  }

  setQuality(plan: Table3dQualityPlan): void {
    this.qualities.push(plan);
    this.changed = true;
  }

  /** How many times the light of the sky was handed over, the same light again included. */
  skyLightsTold = 0;
  setSkyLight(light: SkyLight): void {
    this.skyLightsTold++;
    if (JSON.stringify(light) === JSON.stringify(this.skies.at(-1))) return;
    this.skies.push(light);
    this.changed = true;
  }

  resize(width: number, height: number): void {
    this.sizes.push([width, height]);
  }

  advance(timeMs: number): boolean | 'slowly' | number {
    this.advancedTo.push(timeMs);
    this.advanced++;
    return typeof this.moving === 'function' ? this.moving(timeMs) : this.moving;
  }

  renderIfChanged(): boolean {
    if (!this.changed) return false;
    this.changed = false;
    this.drawn++;
    return true;
  }

  dispose(): void {
    this.disposed = true;
  }

  onLost(listener: () => void): void {
    this.lose = listener;
  }

  onPictureShown(): void {}

  onNeedsFrame(listener: () => void): void {
    this.arrive = () => {
      this.loading = false;
      this.changed = true;
      listener();
    };
  }

  isLoading(): boolean {
    return this.loading;
  }

  held = 0;
  heldMs(): number {
    return this.held;
  }

  modelFaceAt(): null {
    return null;
  }

  /** The waits on the graphics card not yet over, settled by {@link finishDrawing}. */
  drawing: (() => void)[] = [];

  whenDrawn(): Promise<void> {
    return new Promise((resolve) => this.drawing.push(resolve));
  }

  inHand = 0;
  framesInHand(): number {
    return this.inHand;
  }

  finishDrawing(): void {
    for (const resolve of this.drawing.splice(0)) resolve();
  }

  stopHoldingBack(): void {
    if (!this.heldBack) return;
    this.heldBack = false;
    this.loading = false;
    this.changed = true;
  }

  stats() {
    return {
      chunks: 0,
      boardGridTriangles: 0,
      topsGridTriangles: 0,
      sprites: 0,
      coins: 0,
      floorCanvases: 0,
      solids: 0,
      layers: 0,
      floorPictures: 0,
      waterParts: 0,
      fogAirSheets: 0,
      spellWalls: 0,
      weatherDrops: 0,
      areas: 0,
      sky: false,
      backdrops: 0,
      models: 0,
      modelMeshes: 0,
      dice: 0,
      movingPictures: 0,
      effects: 0,
      veilRevision: 0,
      lightMapRevision: 0,
      shadowLights: 0,
      glowRevision: 0,
      shadowCasters: 0,
      pictureEffects: 0,
      draws: this.drawn,
      drawCalls: 0,
    };
  }
}

describe('Table3dService', () => {
  let engines: FakeEngine[];
  let graphics: TableGraphics;
  /** How many times the engine was loaded for the service made last; each service counts its own. */
  let loaded: { count: number };
  /** Whether the graphics card refuses an engine asked for so, once it is asked; none is refused unless set. */
  let refused: (options: Table3dEngineOptions) => boolean = () => false;

  function service(): Table3dService {
    engines = [];
    const counted = { count: 0 };
    loaded = counted;
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        {
          provide: TABLE_3D_ENGINES,
          useValue: () => {
            counted.count++;
            return Promise.resolve({
              createTable3dEngine: (_canvas: HTMLCanvasElement, options: Table3dEngineOptions) => {
                if (refused(options)) return Promise.reject(new Error('the graphics card refused'));
                const engine = new FakeEngine(options);
                engines.push(engine);
                return Promise.resolve(engine);
              },
            });
          },
        },
        { provide: TABLE_GRAPHICS, useValue: () => Promise.resolve(graphics) },
      ],
    });
    const camera = TestBed.inject(TableCameraService);
    camera.setLayout({ left: 0, top: 0, width: 1280, height: 800, boardWidth: 1000, boardHeight: 750 });
    camera.showView(DEFAULT_TABLE_CAMERA_VIEW);
    return TestBed.inject(Table3dService);
  }

  beforeEach(() => {
    graphics = { webgpu: true, webgl2: true };
    localStorage.removeItem(STORAGE_KEYS.tableRenderer);
    localStorage.removeItem(STORAGE_KEYS.tableQuality);
  });

  afterEach(() => {
    readyAhead(true);
    localStorage.removeItem(STORAGE_KEYS.tableRenderer);
    localStorage.removeItem(STORAGE_KEYS.tableQuality);
    refused = () => false;
  });

  it('draws through WebGPU until a seat asks for WebGL2 alone, and remembers the choice', () => {
    const scene = service();
    expect(scene.renderer()).toBe('three');

    scene.choose('three-webgl2');

    expect(scene.renderer()).toBe('three-webgl2');
    expect(localStorage.getItem(STORAGE_KEYS.tableRenderer)).toBe('three-webgl2');
  });

  it('lets go of the page’s own table that a browser remembers asking for, and draws on the canvas', () => {
    localStorage.setItem(STORAGE_KEYS.tableRenderer, 'css');

    expect(service().renderer()).toBe('three');
  });

  it('takes up the choice this browser remembers, and leaves one it does not know', () => {
    localStorage.setItem(STORAGE_KEYS.tableRenderer, 'three-webgl2');
    expect(service().renderer()).toBe('three-webgl2');

    TestBed.resetTestingModule();
    localStorage.setItem(STORAGE_KEYS.tableRenderer, 'something else');
    expect(service().renderer()).toBe('three');
  });

  it('has every scene ready the graphics card before drawing unless told otherwise, and again once told', () => {
    const scene = service();
    expect(readiesAhead()).toBe(true);

    scene.readyBeforeDrawing(false);
    expect(readiesAhead()).toBe(false);
    scene.readyBeforeDrawing(true);
    expect(readiesAhead()).toBe(true);
  });

  it('waits on the graphics card through its engine to have drawn what it was handed, and on nothing with no canvas', async () => {
    const scene = service();
    await expect(scene.whenDrawn()).resolves.toBeUndefined();

    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    let drawn = false;
    void scene.whenDrawn().then(() => (drawn = true));
    await Promise.resolve();
    expect(drawn).toBe(false);

    engines[0].finishDrawing();
    await Promise.resolve();
    expect(drawn).toBe(true);
  });

  it('draws what moves by itself where it stands at the moment it is held at, and by the clock again once let go', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];
    scene.holdMotion(true);

    scene.holdSceneAt(5000);
    TestBed.inject(TableCameraService).showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateZ: 40 });
    TestBed.tick();
    expect(scene.drawDueNow()).toBe(true);
    expect(engine.advancedTo.at(-1)).toBe(5000);

    scene.holdSceneAt(null);
    TestBed.inject(TableCameraService).showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateZ: 60 });
    TestBed.tick();
    expect(scene.drawDueNow()).toBe(true);
    expect(engine.advancedTo.at(-1)).not.toBe(5000);
  });

  it('pours water from the spouts the engine tells of, down to the floor of a table with no water on it', async () => {
    const scene = service();
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    expect(scene.world().water.falls.points.length).toBe(0);

    engines[0].spoutsHeard([{ key: 'pipe:0', x: 125, y: 100, mouthPx: 60, outX: 0, outY: 1, widthPx: 12 }]);
    await Promise.resolve();
    TestBed.tick();

    const water = engines[0].worlds.at(-1)!.water;
    expect(water.falls.points.length / 3).toBe(4 * 6);
    expect(Math.max(...[...water.falls.points].filter((_, index) => index % 3 === 2))).toBe(60);
    expect(water.splashes.points.length).toBeGreaterThan(0);

    engines[0].spoutsHeard([]);
    await Promise.resolve();
    TestBed.tick();

    expect(engines[0].worlds.at(-1)!.water.falls.points.length).toBe(0);
  });

  it('lands the water of a spout on the top of a block under it, and on the floor again once the block is moved away', async () => {
    const scene = service();
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const block = Terrain.create('台', 1, 1, 0.5, '', '');
    block.location = { name: 'table', x: 100, y: 100 };
    table.appendChild(block);
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();
    const lowestOf = () =>
      Math.min(...[...engines[0].worlds.at(-1)!.water.falls.points].filter((_, index) => index % 3 === 2));

    engines[0].spoutsHeard([{ key: 'pipe:0', x: 125, y: 100, mouthPx: 60, outX: 0, outY: 1, widthPx: 12 }]);
    await Promise.resolve();
    TestBed.tick();
    expect(lowestOf()).toBe(25);

    block.location = { name: 'table', x: 300, y: 300 };
    block.update();
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();
    expect(lowestOf()).toBe(0);

    // A block moved where no water lands leaves the water as it was worked out, not laid again.
    const waterOf = () => (scene as unknown as { water: () => unknown }).water();
    const laid = waterOf();
    block.location = { name: 'table', x: 400, y: 350 };
    block.update();
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();
    expect(waterOf()).toBe(laid);
    table.destroy();
  });

  it('draws the scene and the camera on the frame after it is given a canvas, and once only', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();

    const engine = engines[0];
    expect(scene.backend()).toBe('webgpu');
    expect(engine.options.forceWebGL).toBe(false);
    expect(engine.worlds.at(-1)).toBe(scene.world());
    expect(engine.cameras.at(-1)).toMatchObject({ width: 1280, height: 800, orthographic: false });
    expect(engine.sizes).toEqual([[1280, 800]]);
    expect(engine.drawn).toBe(1);
  });

  it('draws again when the camera moves, and not otherwise', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();

    TestBed.inject(TableCameraService).showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateZ: 40 });
    TestBed.tick();
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();

    expect(engines[0].drawn).toBe(2);
  });

  it('draws at once what it waits on a frame to draw, for a page whose clock is held, and says when it is drawn through', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];

    TestBed.inject(TableCameraService).showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateZ: 40 });
    TestBed.tick();
    expect(engine.drawn).toBe(1);

    expect(scene.drawDueNow()).toBe(true);
    expect(engine.drawn).toBe(2);
    engine.loading = true;
    expect(scene.drawDueNow()).toBe(false);
    engine.heldBack = true;
    expect(scene.drawDueNow()).toBe(true);
    expect(engine.drawn).toBe(3);
    const loaded = TestBed.inject(TableVeilService).pictureLoading();
    expect(scene.drawDueNow()).toBe(false);
    loaded();
    expect(scene.drawDueNow()).toBe(true);
  });

  it('draws what moves by itself only as it is asked to draw at once while motion is held, and frame after frame again once let go', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];
    engine.moving = true;

    scene.holdMotion(true);
    TestBed.inject(TableCameraService).showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateZ: 40 });
    TestBed.tick();
    await scene.whenIdle();
    const advanced = engine.advanced;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(engine.advanced).toBe(advanced);

    expect(scene.drawDueNow()).toBe(true);
    expect(engine.advanced).toBe(advanced + 1);
    scene.holdMotion(false);
    TestBed.inject(TableCameraService).showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateZ: 60 });
    TestBed.tick();
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    );
    expect(engine.advanced).toBeGreaterThan(advanced + 2);
  });

  it('waits for a graphics card with two frames in hand, whatever asked for the next, and draws it as one is done', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
    const runFrames = (from: number, count: number) => {
      const before = engine.advanced;
      for (let i = 0; i < count; i++) for (const callback of frames.splice(0)) callback(from + i * (1000 / 60));
      return engine.advanced - before;
    };
    try {
      engine.moving = true;
      TestBed.inject(TableCameraService).showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateZ: 20 });
      TestBed.tick();
      engine.inHand = 1;
      expect(runFrames(0, 4)).toBe(4);
      engine.inHand = 2;
      expect(runFrames(100, 4)).toBe(0);

      TestBed.inject(TableCameraService).showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateZ: 25 });
      TestBed.tick();
      expect(runFrames(200, 4)).toBe(0);
      engine.inHand = 1;
      expect(runFrames(300, 1)).toBe(1);

      // With motion held the clock is the test's own, which no card is waited for by.
      scene.holdMotion(true);
      engine.inHand = 2;
      TestBed.inject(TableCameraService).showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateZ: 30 });
      TestBed.tick();
      expect(runFrames(400, 1)).toBe(1);
    } finally {
      scene.holdMotion(false);
      engine.inHand = 0;
      engine.moving = false;
      runFrames(3000, 4);
      vi.unstubAllGlobals();
    }
  });

  it('draws frame after frame while something moves fast, and every other frame while all that moves drifts slowly', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
    const runFrames = (from: number, count: number) => {
      for (let i = 0; i < count; i++) for (const callback of frames.splice(0)) callback(from + i * (1000 / 60));
    };
    try {
      engine.moving = true;
      TestBed.inject(TableCameraService).showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateZ: 20 });
      TestBed.tick();
      let advanced = engine.advanced;
      runFrames(0, 12);
      expect(engine.advanced - advanced).toBe(12);

      engine.moving = 'slowly';
      runFrames(1000, 1);
      advanced = engine.advanced;
      runFrames(1000 + 1000 / 60, 12);
      expect(engine.advanced - advanced).toBe(6);

      engine.moving = (timeMs) => timeMs + 100;
      runFrames(1500, 1);
      advanced = engine.advanced;
      runFrames(1500 + 1000 / 60, 12);
      expect(engine.advanced - advanced).toBe(2);
      engine.moving = 'slowly';
      runFrames(1800, 2);

      advanced = engine.advanced;
      TestBed.inject(TableCameraService).showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateZ: 25 });
      TestBed.tick();
      runFrames(2000, 1);
      expect(engine.advanced - advanced).toBe(1);
    } finally {
      engine.moving = false;
      runFrames(3000, 4);
      vi.unstubAllGlobals();
    }
  });

  it('stops drawing and lets its engine go once it goes itself, with its canvas still held', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    const engine = engines[0];
    engine.moving = true;
    TestBed.inject(TableCameraService).showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateZ: 30 });
    TestBed.tick();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    TestBed.resetTestingModule();
    const advanced = engine.advanced;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    );

    expect(engine.disposed).toBe(true);
    expect(engine.advanced).toBe(advanced);
  });

  it('lights a flickering light as it was at the moment held, however the clock runs on, until let go', async () => {
    const scene = service();
    const torch = { sourceId: 'torch', animation: 'flicker' } as SceneLight;
    vi.spyOn(TestBed.inject(LightSlotsService), 'lights').mockReturnValue([torch]);
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];

    scene.holdFlicker(2000);
    TestBed.tick();
    const held = engine.flickeredAt.length;
    await new Promise((resolve) => setTimeout(resolve, 120));

    expect(engine.flickeredAt.length).toBeGreaterThan(held);
    expect(new Set(engine.flickeredAt.slice(held - 1))).toEqual(new Set([2000]));
    scene.holdFlicker(null);
    TestBed.tick();
    expect(engine.flickeredAt.at(-1)).not.toBe(2000);
  });

  it('draws nothing for what moves by itself nor for a flickering light while something lies over the table, and goes on once nothing does', async () => {
    const scene = service();
    const torch = { sourceId: 'torch', animation: 'flicker' } as SceneLight;
    vi.spyOn(TestBed.inject(LightSlotsService), 'lights').mockReturnValue([torch]);
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];
    engine.moving = true;
    const cover = TestBed.inject(TableCoverService);
    const frames = (count: number) =>
      new Promise((resolve) => {
        const next = (left: number) => (left < 1 ? resolve(null) : requestAnimationFrame(() => next(left - 1)));
        next(count);
      });

    cover.cover('call', true);
    TestBed.tick();
    await frames(2);
    const [advanced, flickered] = [engine.advanced, engine.flickeredAt.length];
    await new Promise((resolve) => setTimeout(resolve, 160));
    await frames(3);
    expect([engine.advanced, engine.flickeredAt.length]).toEqual([advanced, flickered]);

    cover.cover('call', false);
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 160));
    await frames(3);
    expect(engine.advanced).toBeGreaterThan(advanced + 2);
    expect(engine.flickeredAt.length).toBeGreaterThan(flickered);
  });

  it('goes on drawing what moves by itself once nothing lies over the table, on a table with no light to flicker', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];
    engine.moving = true;
    const cover = TestBed.inject(TableCoverService);
    const frames = (count: number) =>
      new Promise((resolve) => {
        const next = (left: number) => (left < 1 ? resolve(null) : requestAnimationFrame(() => next(left - 1)));
        next(count);
      });

    cover.cover('call', true);
    TestBed.tick();
    await frames(3);
    const advanced = engine.advanced;
    cover.cover('call', false);
    TestBed.tick();
    await frames(4);
    expect(engine.advanced).toBeGreaterThan(advanced + 2);
  });

  it('hands the engine the pieces again as one is moved, with the blocks’ faces as they were', async () => {
    const scene = service();
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const die = DiceSymbol.create('D6', DiceType.D6, 1);
    die.location = { name: 'table', x: 100, y: 100 };
    await new Promise((resolve) => setTimeout(resolve, 0));
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const before = engines[0].worlds.at(-1)!;

    TestBed.inject(TransientPlacementService).place(die.identifier, { surface: 'floor', x: 10, y: 20, z: 0 });
    TestBed.tick();
    await scene.whenIdle();

    const after = engines[0].worlds.at(-1)!;
    expect(after).not.toBe(before);
    expect(after.walls).toBe(before.walls);
    expect(after.caps).toBe(before.caps);
  });

  it('draws for an eye standing among the pieces on the canvas lent to its view, then gives the canvas back', async () => {
    const scene = service();
    vi.spyOn(TestBed.inject(TablePiecesService), 'sprites').mockReturnValue([
      { id: 'viewer#picture', owner: 'viewer' },
      { id: 'other#picture', owner: 'other' },
    ] as unknown as TableWorldSprite[]);
    const home = document.createElement('div');
    const canvas = document.createElement('canvas');
    home.append(canvas);
    scene.attach(canvas);
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];
    const host = document.createElement('div');
    const ceiling = { id: 'ceiling:3', zPx: 100, facing: 'down', colour: '#000000' } as unknown as TableWorldCap;
    const eyes = TestBed.inject(TableEyeService);

    const giveBack = scene.lend(host);
    eyes.show({
      camera: {
        eye: [],
        axes: { right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 0, z: 1 } },
        orthographic: false,
        width: 640,
        height: 360,
        focalPx: 320,
      },
      standsAt: { x: 75, y: 125 },
      without: 'viewer',
      ceilings: [ceiling],
    });
    TestBed.tick();
    await scene.whenIdle();

    expect(canvas.parentNode).toBe(host);
    expect(engine.cameras.at(-1)).toMatchObject({ width: 640, height: 360, focalPx: 320 });
    expect(engine.sizes.at(-1)).toEqual([640, 360]);
    expect(engine.worlds.at(-1)!.sprites.map((sprite) => sprite.owner)).toEqual(['other']);
    expect(engine.worlds.at(-1)!.caps).toContain(ceiling);
    expect(engine.grids.at(-1)).toBeNull();

    eyes.clear();
    giveBack();
    TestBed.tick();
    await scene.whenIdle();

    expect(canvas.parentNode).toBe(home);
    expect(engine.cameras.at(-1)).toMatchObject({ width: 1280, height: 800 });
    expect(engine.worlds.at(-1)!.sprites.map((sprite) => sprite.owner)).toEqual(['viewer', 'other']);
  });

  it('hands the engine no scene again when the pieces are worked out afresh with nothing in them changed', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const handed = engines[0].worlds.length;

    TestBed.inject(ObjectChangeService).networkVersion.update((version) => version + 1);
    TestBed.tick();
    await scene.whenIdle();

    expect(engines[0].worlds).toHaveLength(handed);
  });

  it('draws through WebGL2 where it is asked to, or where WebGPU cannot be had', async () => {
    localStorage.setItem(STORAGE_KEYS.tableRenderer, 'three-webgl2');
    const asked = service();
    asked.attach(document.createElement('canvas'));
    await asked.whenIdle();
    expect(engines[0].options.forceWebGL).toBe(true);

    TestBed.resetTestingModule();
    localStorage.removeItem(STORAGE_KEYS.tableRenderer);
    graphics = { webgpu: false, webgl2: true };
    const without = service();
    without.attach(document.createElement('canvas'));
    await without.whenIdle();
    expect(engines[0].options.forceWebGL).toBe(true);
  });

  it('draws through WebGL2 where WebGPU was offered but refused once asked, and says so where both are refused', async () => {
    graphics = { webgpu: true, webgl2: true };
    refused = (options) => !options.forceWebGL;
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();

    expect(engines.map((engine) => engine.options.forceWebGL)).toEqual([true]);
    expect(scene.preparing()).toBe(false);

    TestBed.resetTestingModule();
    refused = () => true;
    const none = service();
    none.attach(document.createElement('canvas'));
    await none.whenIdle();

    expect(none.unavailable()).toBe(true);
    expect(none.preparing()).toBe(false);
  });

  it('tells the quality whether a graphics card draws the table, as asking the browser found', async () => {
    graphics = { webgpu: true, webgl2: true, hardware: true };
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();

    expect(TestBed.inject(Table3dQualityService).quality()).toBe('high');
  });

  it('says so, and makes no engine, where neither interface can be had', async () => {
    graphics = { webgpu: false, webgl2: false };
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();

    expect(scene.unavailable()).toBe(true);
    expect(engines).toHaveLength(0);
  });

  it('lets the canvas go when it is taken away', async () => {
    const scene = service();
    const detach = scene.attach(document.createElement('canvas'));
    await scene.whenIdle();

    detach();

    expect(engines[0].disposed).toBe(true);
    expect(scene.backend()).toBeNull();
  });

  it('has a fresh canvas made when the graphics card lets the drawing go, a few times at most', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();

    engines[0].lose();

    expect(scene.backend()).toBeNull();
    expect(scene.canvasGeneration()).toBe(1);
    for (let again = 0; again < 5; again++) engines[0].lose();
    expect(scene.canvasGeneration()).toBe(3);
  });

  it('draws nothing where a seat asks for no drawing: no engine is loaded or made, and nothing covers the table', async () => {
    localStorage.setItem(STORAGE_KEYS.tableRenderer, 'none');
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(loaded.count).toBe(0);
    expect(engines).toHaveLength(0);
    expect(scene.backend()).toBeNull();
    expect(scene.preparing()).toBe(false);
    expect(scene.unavailable()).toBe(false);
  });

  it('loads the engine while the page is idle', async () => {
    service();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(loaded.count).toBe(1);
  });

  it('is preparing from when the canvas is asked for until it draws', async () => {
    localStorage.setItem(STORAGE_KEYS.tableRenderer, 'three');
    const scene = service();
    expect(scene.preparing()).toBe(true);

    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();

    expect(scene.preparing()).toBe(false);
  });

  it('waits for what the engine is loading, and draws once it has come', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];
    engine.loading = true;

    let settled = false;
    void scene.whenIdle().then(() => (settled = true));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(settled).toBe(false);

    engine.arrive();
    await scene.whenIdle();
    expect(settled).toBe(true);
    expect(engine.drawn).toBe(2);
  });

  it('reads the pictures the scene names from where this browser keeps them', () => {
    const scene = service();
    expect(scene.world().board?.pictureUrl).toBe(
      TestBed.inject(ImageService).getEmptyOr(TestBed.inject(TabletopService).currentTable.imageIdentifier).url
    );
  });

  it('builds the faces of a block again as a picture it wears comes, and not as the other files come', () => {
    const scene = service();
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const wall = Terrain.create('壁', 1, 1, 2, 'blob:wall-face', 'blob:floor-face');
    table.appendChild(wall);
    vi.spyOn(TestBed.inject(TablePiecesService), 'isBlockShown').mockReturnValue(true);
    const files = TestBed.inject(ObjectChangeService).fileVersion;
    const storage = TestBed.inject(ImageStorage);
    const wallFaces = () => scene.world().walls.filter((face) => face.id.startsWith(wall.identifier));

    try {
      const before = wallFaces();
      expect(before.length).toBeGreaterThan(0);
      expect(before.every((face) => face.pictureUrl === '')).toBe(true);

      storage.add('blob:elsewhere');
      files.update((version) => version + 1);
      expect(wallFaces()).toEqual(before);
      expect(wallFaces()[0]).toBe(before[0]);

      storage.add('blob:wall-face');
      files.update((version) => version + 1);
      expect(wallFaces().some((face) => face.pictureUrl === 'blob:wall-face')).toBe(true);
    } finally {
      vi.restoreAllMocks();
      storage.delete('blob:elsewhere');
      storage.delete('blob:wall-face');
      wall.destroy();
      table.destroy();
    }
  });

  it('draws no light that went with the wall it hangs on, as the wall is drawn low', () => {
    const scene = service();
    const sprite = (owner: string) => ({ id: `${owner}#mark`, owner }) as TableWorldSprite;
    vi.spyOn(TestBed.inject(TablePiecesService), 'sprites').mockReturnValue([sprite('lamp'), sprite('hero')]);
    vi.spyOn(TestBed.inject(JoinedWallsService), 'goneLights').mockReturnValue(new Set(['lamp']));

    expect(scene.world().sprites.map(({ owner }) => owner)).toEqual(['hero']);
    vi.restoreAllMocks();
  });

  it('draws a block the master put out of sight faint where it stood, as the block it was', async () => {
    const scene = service();
    PeerCursor.createMyCursor().role = PeerRole.GameMaster;
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const wall = Terrain.create('隠し扉', 1, 1, 2, 'blob:wall-face', 'blob:floor-face');
    wall.location = { name: 'table', x: 100, y: 150 } as never;
    table.appendChild(wall);
    vi.spyOn(TestBed.inject(TablePiecesService), 'isBlockShown').mockReturnValue(true);
    const faces = () => {
      const world = scene.world();
      return [...world.walls, ...world.caps].filter((face) => face.id.startsWith(wall.identifier));
    };

    try {
      const shown = faces();
      expect(shown.length).toBeGreaterThan(0);
      expect(shown.some((face) => face.faint)).toBe(false);

      TestBed.inject(ConcealmentService).conceal(wall);
      await Promise.resolve();

      const faint = faces();
      expect(faint.map((face) => face.id)).toEqual(shown.map((face) => face.id));
      expect(faint.every((face) => face.faint)).toBe(true);
    } finally {
      vi.restoreAllMocks();
      PeerCursor.myCursor = null!;
      table.destroy();
    }
  });

  it('hands the engine the grid the page draws, and draws it on the next frame', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];
    const grid = {
      canvas: document.createElement('canvas'),
      box: { x: 0, y: 0, width: 1000, height: 750 },
      opacity: 1,
      revision: 1,
    };

    scene.showGrid(grid);
    TestBed.tick();
    await scene.whenIdle();

    expect(engine.grids.at(-1)).toBe(grid);
    expect(engine.drawn).toBe(2);
  });

  it('hands the engine the veil and the darkness the page draws each time they are drawn again', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];
    const drawn = engine.drawn;
    const canvas = document.createElement('canvas');
    Object.assign(canvas.style, { left: '-40px', top: '-40px', width: '1080px', height: '830px' });
    const veil = TestBed.inject(TableVeilService);

    veil.show(canvas);
    TestBed.tick();
    await scene.whenIdle();
    veil.show(canvas);
    TestBed.tick();
    await scene.whenIdle();

    expect(engine.veils.at(-1)).toEqual({ canvas, box: { x: -40, y: -40, width: 1080, height: 830 }, revision: 2 });
    expect(engine.drawn).toBe(drawn + 2);

    veil.showDarkness(canvas, 0.8);
    TestBed.tick();

    expect(engine.lightMaps.at(-1)).toEqual({
      canvas,
      box: { x: -40, y: -40, width: 1080, height: 830 },
      revision: 1,
      darkness: 0.8,
    });

    veil.forget();
    TestBed.tick();

    expect(engine.veils.at(-1)).toBeNull();
    expect(engine.lightMaps.at(-1)).toBeNull();
  });

  it('lights the scene as the sky does at the hour the room’s clock tells, and again as the clock moves on', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];
    const atHour = async (hour: number) => {
      Config.instance.gameClock = { ...DEFAULT_GAME_CLOCK, mode: 'hours', minutes: hour * 60 };
      await new Promise((resolve) => setTimeout(resolve, 0));
      TestBed.tick();
    };

    await atHour(12);
    expect(engine.skies.at(-1)).toEqual(skyLightAt(0.5));

    await atHour(0);
    expect(engine.skies.at(-1)).toEqual(skyLightAt(0));
  });

  it('reads the heights of the ground for the floor marks of effects only while an effect is drawn, once as it begins', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    const engine = engines[0];
    expect(engine.grounds).toBe(0);
    const preset = new EffectPreset();
    preset.kind = 'bisect';
    preset.grade = 3;
    preset.durationMs = 600;
    ObjectStore.instance.add(preset, false);
    const playback = TestBed.inject(EffectPlaybackService);
    const active = playback.play({
      presetIdentifier: preset.identifier,
      targets: [{ identifier: 'somewhere', x: 120, y: 80, z: 0 }],
      seed: 1,
    })!;

    playback.now.set(active.startedAt + effectBlowsOf(preset)[0].atMs + 20);
    TestBed.tick();
    expect(engine.grounds).toBe(1);

    playback.now.set(active.startedAt + effectBlowsOf(preset)[0].atMs + 60);
    TestBed.tick();
    expect(engine.grounds).toBe(1);

    // Something on the table changes, the board standing as large as it was: the size it is read at holds.
    const board = (scene as unknown as { boardSize: () => unknown }).boardSize;
    const before = board();
    TestBed.inject(TabletopService).currentTable.gridColor = '#123456';
    TestBed.inject(ObjectChangeService).notifyChanged(TestBed.inject(TabletopService).currentTable.identifier);
    await new Promise((resolve) => setTimeout(resolve));
    expect(board()).toBe(before);
    ObjectStore.instance.remove(preset);
  });

  it('lights the scene with the light a look that cuts a piece’s picture throws there, once, and with none once it has faded', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    const engine = engines[0];
    const preset = new EffectPreset();
    preset.kind = 'bisect';
    preset.grade = 3;
    preset.durationMs = 600;
    preset.colorPrimary = '#ff7733';
    ObjectStore.instance.add(preset, false);
    const playback = TestBed.inject(EffectPlaybackService);
    const active = playback.play({
      presetIdentifier: preset.identifier,
      targets: [{ identifier: 'somewhere', x: 120, y: 80, z: 0 }],
      seed: 1,
    })!;

    playback.now.set(active.startedAt + effectBlowsOf(preset)[0].atMs + 20);
    TestBed.tick();
    const thrown = engine.effectLights.at(-1)!;
    expect(thrown.length).toBeGreaterThan(0);
    expect(thrown).toEqual(strongestEffectLights(TestBed.inject(EffectFrameService).frame().lights));

    playback.now.set(active.startedAt + 5000);
    TestBed.tick();
    expect(engine.effectLights.at(-1)).toEqual([]);
    ObjectStore.instance.remove(preset);
  });

  it('draws a look made for the scene among the pieces, lit by its own light, until what it leaves has cleared', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    const engine = engines[0];
    const preset = new EffectPreset();
    preset.kind = 'burst';
    preset.durationMs = 600;
    ObjectStore.instance.add(preset, false);
    const playback = TestBed.inject(EffectPlaybackService);
    const active = playback.play({
      presetIdentifier: preset.identifier,
      targets: [{ identifier: 'somewhere', x: 120, y: 80, z: 0 }],
      seed: 1,
    })!;

    playback.now.set(active.startedAt + effectBlowsOf(preset)[0].atMs + 20);
    TestBed.tick();
    const drawn = engine.effectFrames.at(-1)!;
    expect(drawn.motes.length).toBeGreaterThan(0);
    expect(drawn.floor.length).toBeGreaterThan(0);
    expect(engine.effectLights.at(-1)!.length).toBeGreaterThan(0);

    playback.now.set(active.startedAt + 600 + sceneLingerMsOf(preset) * 0.5);
    TestBed.tick();
    expect(engine.effectFrames.at(-1)!.motes.length).toBeGreaterThan(0);

    playback.now.set(active.startedAt + 600 + sceneLingerMsOf(preset) + 500);
    TestBed.tick();
    expect(engine.effectFrames.at(-1)!.motes).toHaveLength(0);
    expect(engine.effectLights.at(-1)).toEqual([]);
    ObjectStore.instance.remove(preset);
  });

  it('lays the pictures of the grid the page hands it over the faces they are named for', async () => {
    const scene = service();
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const block = Terrain.create('箱', 1, 1, 2, 'wall-picture', 'floor-picture');
    block.location = { name: 'table', x: 100, y: 150 };
    table.appendChild(block);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const side = scene.world().walls.find((wall) => wall.id.startsWith(block.identifier))!;

    scene.showFaceGrids(new Map([[side.id, 'data:image/png;base64,GRID']]));

    const walls = scene.world().walls;
    expect(walls.find((wall) => wall.id === side.id)?.gridUrl).toBe('data:image/png;base64,GRID');
    expect(walls.filter((wall) => wall.gridUrl)).toHaveLength(1);
    table.destroy();
  });

  it('shows a block nobody gave a picture to only to a seat that sees what is hidden, as glass', () => {
    const scene = service();
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const blank = Terrain.create('見えない壁', 1, 1, 2, '', '');
    table.appendChild(blank);
    const sees = vi.spyOn(TestBed.inject(RolePermissionService), 'canSeeHidden').mockReturnValue(false);
    const blankFaces = () => scene.world().walls.filter((wall) => wall.id.startsWith(blank.identifier));

    try {
      expect(blankFaces()).toEqual([]);

      sees.mockReturnValue(true);
      TestBed.inject(ObjectChangeService).notifyChanged(blank.identifier);

      expect(blankFaces().length).toBeGreaterThan(0);
      expect(blankFaces().every((wall) => wall.glass)).toBe(true);
    } finally {
      vi.restoreAllMocks();
      blank.destroy();
      table.destroy();
    }
  });

  it('lays on the floor the pictures of the table in view this seat is shown, back to front, and none of another table', () => {
    const scene = service();
    const table = new GameTable();
    table.initialize();
    const other = new GameTable();
    other.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    vi.spyOn(TestBed.inject(ImageService), 'getEmptyOr').mockImplementation(
      (identifier) => ({ url: identifier ? `blob:${String(identifier)}` : '' }) as never
    );
    const front = FloorPicture.create('前', 'front', 2, 2);
    front.zindex = 2;
    const back = FloorPicture.create('奥', 'back', 2, 2);
    back.zindex = 1;
    const fogged = FloorPicture.create('霧', 'fogged', 2, 2);
    for (const picture of [front, back, fogged]) table.appendChild(picture);
    other.appendChild(FloorPicture.create('別', 'elsewhere', 2, 2));
    vi.spyOn(TestBed.inject(TablePiecesService), 'isShown').mockImplementation((thing) => thing !== fogged);

    try {
      expect(scene.world().floorPictures.map((picture) => [picture.id, picture.pictureUrl])).toEqual([
        [back.identifier, 'blob:back'],
        [front.identifier, 'blob:front'],
      ]);
    } finally {
      vi.restoreAllMocks();
      table.destroy();
      other.destroy();
    }
  });

  it('draws no face of a block this seat is not shown, whatever keeps it from the seat', () => {
    const scene = service();
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const wall = Terrain.create('壁', 1, 1, 2, 'wall-picture', 'floor-picture');
    table.appendChild(wall);
    const shown = vi.spyOn(TestBed.inject(TablePiecesService), 'isBlockShown').mockReturnValue(false);
    const wallFaces = () => scene.world().walls.filter((face) => face.id.startsWith(wall.identifier));

    try {
      expect(wallFaces()).toEqual([]);

      shown.mockReturnValue(true);
      TestBed.inject(ObjectChangeService).notifyChanged(wall.identifier);

      expect(wallFaces().length).toBeGreaterThan(0);
    } finally {
      vi.restoreAllMocks();
      wall.destroy();
      table.destroy();
    }
  });

  it('draws a block given a model held here as the model, in place of its faces', async () => {
    const scene = service();
    vi.spyOn(TestBed.inject(ModelStorage), 'get').mockReturnValue({ isReady: true, url: 'blob:tree' } as never);
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const block = Terrain.create('木', 1, 1, 2, '', '');
    block.location = { name: 'table', x: 100, y: 150 };
    block.modelIdentifier = 'tree';
    table.appendChild(block);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const world = scene.world();

    expect(world.models).toEqual([
      expect.objectContaining({
        owner: block.identifier,
        url: 'blob:tree',
        foot: { x: 125, y: 175, z: 0 },
        footprintPx: 50,
      }),
    ]);
    expect([...world.walls, ...world.caps].filter((face) => face.id.startsWith(block.identifier))).toEqual([]);
    table.destroy();
  });

  it('draws faint a block drawn as a model right in front of a piece in a hand, while it is carried', async () => {
    const scene = service();
    vi.spyOn(TestBed.inject(ModelStorage), 'get').mockImplementation(
      (identifier: string) => ({ isReady: true, url: `blob:${identifier}` }) as never
    );
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const camera = TestBed.inject(TableCameraService);
    camera.setLayout({ left: 0, top: 0, width: 1280, height: 800, boardWidth: 1000, boardHeight: 750 });
    camera.showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateX: 55, rotateZ: 0, orthographic: true });
    const shelf = Terrain.create('本棚', 1, 1, 1.8, '', '');
    shelf.location = { name: 'table', x: 100, y: 150 };
    shelf.modelIdentifier = 'shelf';
    table.appendChild(shelf);
    const piece = GameCharacter.create('騎士', 1, '');
    piece.location = { name: 'table', x: 100, y: 100 };
    await new Promise((resolve) => setTimeout(resolve, 0));
    const opacity = () => scene.world().models.find(({ owner }) => owner === shelf.identifier)?.opacity;
    const held = TestBed.inject(HeldPlacesService);

    try {
      expect(opacity()).toBeUndefined();
      held.hold(piece);
      expect(opacity()).toBe(0.35);
      held.letGo(piece.identifier);
      expect(opacity()).toBeUndefined();
    } finally {
      piece.destroy();
      table.destroy();
    }
  });

  it('draws a block given a model anew once the model is given motions, which are part of how it is read', async () => {
    const scene = service();
    vi.spyOn(TestBed.inject(ModelStorage), 'get').mockImplementation(
      (identifier: string) =>
        (identifier === 'tree' ? { isReady: true, url: 'blob:tree', name: 'tree.glb' } : null) as never
    );
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const block = Terrain.create('木', 1, 1, 2, '', '');
    block.location = { name: 'table', x: 100, y: 150 };
    block.modelIdentifier = 'tree';
    table.appendChild(block);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const before = scene.world().models;

    ModelTag.giveMotions('tree', '["wave"]');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(scene.world().models).not.toBe(before);
    ModelTag.get('tree')?.destroy();
    table.destroy();
  });

  it('hands a block drawn as a model the current of the water flowing under it, and none to one on dry ground', async () => {
    const scene = service();
    vi.spyOn(TestBed.inject(ModelStorage), 'get').mockImplementation(
      (identifier: string) => ({ isReady: true, url: `blob:${identifier}` }) as never
    );
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const stream = TableAmbience.create('小川', 'water', 1, 4);
    stream.location = { name: 'table', x: 100, y: 0 };
    stream.surfaceHeight = 0.5;
    stream.flowSpeed = 0.5;
    stream.flowDirection = 180;
    table.appendChild(stream);
    const mill = Terrain.create('水車小屋', 3, 2, 3, '', '');
    mill.location = { name: 'table', x: 0, y: 50 };
    mill.modelIdentifier = 'watermill';
    mill.blocksClimb = true;
    const tower = Terrain.create('風車', 1, 1, 3, '', '');
    tower.location = { name: 'table', x: 250, y: 250 };
    tower.modelIdentifier = 'windmill';
    table.appendChild(mill);
    table.appendChild(tower);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const currentOf = (block: Terrain) =>
      scene.world().models.find((model) => model.owner === block.identifier)!.current;

    try {
      expect(currentOf(mill)).toEqual({ towardX: 0, towardY: 1, surfacePx: 25 });
      expect(currentOf(tower)).toBeUndefined();

      stream.flowDirection = 0;
      TestBed.inject(ObjectChangeService).notifyChanged(stream.identifier);

      expect(currentOf(mill)).toEqual({ towardX: 0, towardY: -1, surfacePx: 25 });

      vi.spyOn(TestBed.inject(VisionService), 'isHiddenByFog').mockReturnValue(true);
      stream.flowDirection = 180;
      TestBed.inject(ObjectChangeService).notifyChanged(stream.identifier);
      expect(currentOf(mill)).toEqual({ towardX: 0, towardY: 1, surfacePx: 25 });
    } finally {
      table.destroy();
    }
  });

  it('tells a block drawn as a joined wall the arms it reaches out to the walls and the door beside it with', async () => {
    const scene = service();
    vi.spyOn(TestBed.inject(ModelFitService), 'isJoined').mockImplementation((url) => url === 'blob:timber_frame_wall');
    vi.spyOn(TestBed.inject(ModelStorage), 'get').mockImplementation(
      (identifier: string) => ({ isReady: true, url: `blob:${identifier}` }) as never
    );
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const row = Terrain.create('壁', 2, 1, 2, '', '');
    row.location = { name: 'table', x: 50, y: 50 };
    row.modelIdentifier = 'timber_frame_wall';
    const column = Terrain.create('壁', 1, 1, 2, '', '');
    column.location = { name: 'table', x: 50, y: 100 };
    column.modelIdentifier = 'timber_frame_wall';
    const door = Terrain.create('扉', 1, 1, 2, '', '');
    door.location = { name: 'table', x: 150, y: 50 };
    door.doorStyle = DoorStyle.SWING;
    const tree = Terrain.create('木', 1, 1, 3, '', '');
    tree.location = { name: 'table', x: 100, y: 100 };
    tree.modelIdentifier = 'tree';
    const strays = [210, 260].map((x) => {
      const stray = Terrain.create('壁', 1, 1, 2, '', '');
      stray.location = { name: 'table', x, y: 260 };
      stray.modelIdentifier = 'timber_frame_wall';
      return stray;
    });
    const halfway = Terrain.create('壁', 1, 1, 2, '', '');
    halfway.location = { name: 'table', x: 325, y: 325 };
    halfway.modelIdentifier = 'timber_frame_wall';
    const turned = Terrain.create('壁', 2, 1, 2, '', '');
    turned.location = { name: 'table', x: 400, y: 400 };
    turned.rotate = 90;
    turned.modelIdentifier = 'timber_frame_wall';
    strays.push(halfway, turned);
    for (const block of [row, column, door, tree, ...strays]) table.appendChild(block);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const models = new Map(scene.world().models.map((model) => [model.owner, model]));
    const turns = (owner: string) => models.get(owner)!.joins!.map((cell) => cell.arms.map((arm) => arm.deg));

    expect(models.get(row.identifier)!.joins!.map((cell) => [cell.x, cell.y])).toEqual([
      [75, 75],
      [125, 75],
    ]);
    expect(turns(row.identifier)).toEqual([
      [0, 90],
      [0, 180],
    ]);
    expect(turns(column.identifier)).toEqual([[270]]);
    expect(models.get(tree.identifier)!.joins).toBeUndefined();
    expect(strays.map((stray) => models.get(stray.identifier)!.joins)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    table.destroy();
  });

  describe('with a room walled with a kit of many parts', () => {
    /** A room of open ground three cells across and two deep, walled all round, a door in its east wall and an arch in its south one. */
    function room() {
      vi.spyOn(TestBed.inject(ModelFitService), 'isJoined').mockReturnValue(true);
      vi.spyOn(TestBed.inject(ModelStorage), 'get').mockImplementation(
        (identifier: string) => ({ isReady: true, url: `blob:${identifier}` }) as never
      );
      const table = new GameTable();
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      const block = (x: number, y: number, width: number, depth: number, fields: Partial<Terrain> = {}) => {
        const terrain = Terrain.create('壁', width, depth, 2, '', '');
        terrain.location = { name: 'table', x: x * 50, y: y * 50 };
        terrain.modelIdentifier = 'wall_cathedral';
        Object.assign(terrain, fields);
        table.appendChild(terrain);
        return terrain;
      };
      block(0, 0, 5, 1);
      block(0, 1, 1, 3);
      block(4, 1, 1, 1);
      block(1, 3, 1, 1);
      block(4, 3, 1, 1);
      const door = block(4.375, 2, 0.25, 1, { doorStyle: DoorStyle.SWING });
      const arch = block(2, 3, 2, 1, { wallLook: 'arch', altitude: 1.1, height: 0.9 });
      return { table, door, arch };
    }

    it('tells a door and an arch the gap each fills, and the walls beside them that they reach out to one', async () => {
      const scene = service();
      const { table, door, arch } = room();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const models = scene.world().models;
      const gapOf = (terrain: Terrain) => models.find((model) => model.owner === terrain.identifier)!.gap;

      expect(gapOf(door)).toEqual({ look: 'door', cells: 1, deg: 270 });
      expect(gapOf(arch)).toEqual({ look: 'arch', cells: 2, deg: 0 });
      const gaps = models.flatMap((model) => model.joins ?? []).flatMap((cell) => cell.arms.filter((arm) => arm.gap));
      expect(gaps.map((arm) => arm.deg).sort((a, b) => a - b)).toEqual([0, 90, 180, 270]);
      table.destroy();
    });

    it('tells a door no gap where its model is one whole door', async () => {
      const scene = service();
      const { table, door } = room();
      door.modelIdentifier = 'door_wood';
      vi.mocked(TestBed.inject(ModelFitService).isJoined).mockImplementation((url) => !url?.includes('door'));
      TestBed.inject(ObjectChangeService).notifyChanged(door.identifier);
      await new Promise((resolve) => setTimeout(resolve, 0));

      const model = scene.world().models.find(({ owner }) => owner === door.identifier)!;
      expect(model.url).toContain('door');
      expect(model.gap).toBeUndefined();
      table.destroy();
    });

    it('draws low the walls that hide where a piece stands, only for a view seen square-on and aslant', async () => {
      const scene = service();
      const { table } = room();
      const piece = GameCharacter.create('騎士', 1, '');
      piece.location = { name: 'table', x: 50, y: 50 };
      scene.attach(document.createElement('canvas'));
      await scene.whenIdle();
      const look = (view: Partial<typeof DEFAULT_TABLE_CAMERA_VIEW>) => {
        TestBed.inject(TableCameraService).showView({ ...DEFAULT_TABLE_CAMERA_VIEW, ...view });
        TestBed.tick();
        return engines[0].lowWalls && [...engines[0].lowWalls.cells].sort((a, b) => a - b);
      };
      const columns = table.width;

      expect(look({ rotateX: 55, rotateZ: 45, orthographic: true })).toEqual([
        columns + 4,
        columns * 2 + 4,
        ...[1, 2, 3, 4].map((column) => columns * 3 + column),
      ]);
      expect(look({ rotateX: 55, rotateZ: 45, orthographic: false })).toBeNull();
      expect(look({ rotateX: 0, rotateZ: 0, orthographic: true })).toBeNull();

      piece.location = { name: 'table', x: 400, y: 300 };
      TestBed.inject(ObjectChangeService).notifyChanged(piece.identifier);
      expect(look({ rotateX: 55, rotateZ: 45, orthographic: true })).toEqual([]);
      piece.destroy();
      table.destroy();
    });
  });

  it('joins walls once their model is read to be a joined wall, and is not idle until it has read', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    let answer: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    vi.spyOn(TestBed.inject(ModelStorage), 'get').mockReturnValue({ isReady: true, url: 'blob:wall' } as never);
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    for (const x of [50, 100]) {
      const wall = Terrain.create('壁', 1, 1, 2, '', '');
      wall.location = { name: 'table', x, y: 50 };
      wall.modelIdentifier = 'timber_frame_wall';
      table.appendChild(wall);
    }
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(scene.world().models.filter((model) => model.joins)).toEqual([]);
    let idle = false;
    void scene.whenIdle().then(() => (idle = true));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(idle).toBe(false);

    answer(new Response(joinedGlb()));
    await vi.waitFor(() => expect(scene.world().models.filter((model) => model.joins)).toHaveLength(2));
    await vi.waitFor(() => expect(idle).toBe(true));
    table.destroy();
  });

  it('is not idle while a model bundled with the app that a piece is drawn as is still to come from beside the page', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    let answer: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const piece = GameCharacter.create('ゴブリン', 1, '');
    piece.location.name = 'table';
    piece.modelIdentifier = BUNDLED_PIECE_MODELS.goblin;
    table.appendChild(piece);
    await new Promise((resolve) => setTimeout(resolve, 0));

    let idle = false;
    void scene.whenIdle().then(() => (idle = true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(idle).toBe(false);
    expect(scene.busyWith()).toEqual([`bundled models to come: ${BUNDLED_PIECE_MODELS.goblin}`]);

    answer(new Response('', { status: 404 }));
    await vi.waitFor(() => expect(idle).toBe(true));
    expect(scene.busyWith()).toEqual([]);
    table.destroy();
  });

  /** Sets a table in view with a piece on it that is drawn as a model bundled with the app. */
  function tableOfModel(): GameTable {
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const piece = GameCharacter.create('ゴブリン', 1, '');
    piece.location.name = 'table';
    piece.modelIdentifier = BUNDLED_PIECE_MODELS.goblin;
    table.appendChild(piece);
    return table;
  }

  it('sends for the engine and the models of the pieces before it is given a canvas', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => undefined));
    const table = tableOfModel();

    service();
    expect(loaded.count).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();

    expect(fetched.mock.calls.map(([url]) => url)).toEqual(['assets/models/pieces/goblin.glb']);
    table.destroy();
  });

  it('sends for no model in a browser that cannot draw the table, nor for a seat that draws none', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => undefined));
    const table = tableOfModel();
    graphics = { webgpu: false, webgl2: false };

    service();
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();
    expect(fetched).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    graphics = { webgpu: true, webgl2: true };
    localStorage.setItem(STORAGE_KEYS.tableRenderer, 'none');
    service();
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();
    expect(loaded.count).toBe(0);
    expect(fetched).not.toHaveBeenCalled();
    table.destroy();
  });

  it('has the engine ready the rest once asked, whichever of the two comes first', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    expect(engines[0].restReadied).toBe(0);

    scene.readyTheRest();
    expect(engines[0].restReadied).toBe(1);

    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    expect(engines[1].restReadied).toBe(1);
  });

  it('is fit to be shown without the models far from coming, and waits a little for those about to', async () => {
    let answer: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    const table = tableOfModel();
    const scene = service();
    const remaining = vi.spyOn(TestBed.inject(BundledModelsService), 'remainingMs').mockReturnValue(60_000);
    scene.attach(document.createElement('canvas'));
    await scene.whenFitToShow();
    expect(scene.busyWith()).toEqual([`bundled models to come: ${BUNDLED_PIECE_MODELS.goblin}`]);

    remaining.mockReturnValue(100);
    let fit = false;
    void scene.whenFitToShow().then(() => (fit = true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fit).toBe(false);

    answer(new Response('', { status: 404 }));
    await vi.waitFor(() => expect(fit).toBe(true));
    table.destroy();
  });

  it('joins a hex wall on every cell of its flower or its run, and a wall or a door turned by a step of the hexes', async () => {
    const scene = service();
    vi.spyOn(TestBed.inject(ModelFitService), 'isJoined').mockReturnValue(true);
    vi.spyOn(TestBed.inject(ModelStorage), 'get').mockReturnValue({ isReady: true, url: 'blob:wall' } as never);
    const table = new GameTable();
    table.gridType = GridType.HEX_VERTICAL;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    const standOn = (terrain: Terrain, col: number, row: number) => {
      const middle = cellCenterOf(grid, cellIndexOf(grid, col, row));
      terrain.location = {
        name: 'table',
        x: middle.x - (terrain.width * table.gridSize) / 2,
        y: middle.y - (terrain.depth * table.gridSize) / 2,
      };
      terrain.modelIdentifier = 'timber_frame_wall';
      table.appendChild(terrain);
      return terrain;
    };
    const flower = standOn(Terrain.create('壁', 2, 2, 2, '', ''), 4, 4);
    const turned = Terrain.create('壁', 1, 1, 2, '', '');
    turned.rotate = 60;
    standOn(turned, 10, 4);
    standOn(Terrain.create('壁', 1, 1, 2, '', ''), 11, 4);
    const column = standOn(Terrain.create('壁', 1, 3, 2, '', ''), 14, 5);
    standOn(Terrain.create('壁', 1, 1, 2, '', ''), 14, 7);
    const door = Terrain.create('扉', 1, 0.2, 2, '', '');
    door.rotate = 60;
    door.doorStyle = DoorStyle.SWING;
    standOn(door, 4, 9);
    const byDoor = standOn(Terrain.create('壁', 1, 1, 2, '', ''), 4, 8);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const models = new Map(scene.world().models.map((model) => [model.owner, model]));
    expect(models.get(flower.identifier)!.joins).toHaveLength(7);
    expect(models.get(turned.identifier)!.joins![0].arms).toHaveLength(1);
    expect(models.get(column.identifier)!.joins).toHaveLength(3);
    expect(models.get(byDoor.identifier)!.joins![0].arms).toHaveLength(1);
    table.destroy();
  });

  it('lifts a block’s model as high as the block floats, as a container stacked on another is', async () => {
    const scene = service();
    vi.spyOn(TestBed.inject(ModelStorage), 'get').mockReturnValue({ isReady: true, url: 'blob:container' } as never);
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const upper = Terrain.create('コンテナ', 4, 2, 1.7, '', '');
    upper.location = { name: 'table', x: 0, y: 0 };
    upper.altitude = 1.7;
    upper.modelIdentifier = 'container';
    table.appendChild(upper);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(scene.world().models).toEqual([expect.objectContaining({ altitudePx: 85 })]);
    table.destroy();
  });

  it('stands a door’s model in its box, and tells it how far the door’s opening has taken it', async () => {
    const scene = service();
    vi.spyOn(TestBed.inject(ModelStorage), 'get').mockReturnValue({ isReady: true, url: 'blob:door' } as never);
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const door = Terrain.create('扉', 1, 0.2, 2, '', '');
    door.location = { name: 'table', x: 100, y: 150 };
    door.doorStyle = DoorStyle.SWING;
    door.modelIdentifier = 'door';
    table.appendChild(door);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(scene.world().models).toEqual([
      expect.objectContaining({
        foot: { x: 125, y: 155, z: 0 },
        boxPx: { widthPx: 50, depthPx: 10, cellPx: 50 },
        rotateDeg: 0,
        door: { open: false, shiftX: 0, shiftY: 0, turnDeg: 0, liftPx: 0 },
      }),
    ]);

    door.isDoorOpen = true;
    await new Promise((resolve) => setTimeout(resolve, 0));
    const open = scene.world().models[0];
    expect(open.foot).toEqual({ x: 125, y: 155, z: 0 });
    expect(open.door!.open).toBe(true);
    expect(open.door!.turnDeg).toBe(95);
    expect(125 + open.door!.shiftX).toBeCloseTo(100 + 25 * Math.cos((95 * Math.PI) / 180), 6);
    expect(155 + open.door!.shiftY).toBeCloseTo(155 + 25 * Math.sin((95 * Math.PI) / 180), 6);
    table.destroy();
  });

  it('lights the scene again only as its sky or its hour changes, not as anything else of the table does', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];
    const table = TestBed.inject(TabletopService).currentTable;
    const told = engine.skyLightsTold;
    const color = table.gridColor;

    table.gridColor = '#123456';
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();

    expect(engine.skyLightsTold).toBe(told);
    table.gridColor = color;
  });

  it('draws a sky past the board only on a table that asks for one, as it is at the hour the clock tells', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];
    expect(engine.domes.at(-1)).toBeNull();

    Config.instance.gameClock = { ...DEFAULT_GAME_CLOCK, mode: 'hours', minutes: 0 };
    TestBed.inject(TabletopService).currentTable.skyKind = 'clock';
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();

    expect(engine.domes.at(-1)).toEqual(skyDomeAt(0));
  });

  it('lays the weather of the table as high as its walls or ten cells, and takes it away once the sky clears', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    const engine = engines[0];
    expect(engine.weathers.at(-1)).toBeNull();

    const table = TestBed.inject(TabletopService).currentTable;
    Object.assign(table, {
      width: 20,
      height: 10,
      gridSize: 50,
      wallHeight: 3,
      weatherKind: 'rain',
      weatherDensity: 0.5,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();

    expect(engine.weathers.at(-1)).toEqual({
      kind: 'rain',
      density: 0.5,
      ground: 0.5,
      wind: 90,
      tint: { own: ambiencePalette('rain').primary, chosen: null },
      ceilingPx: 500,
      still: false,
    });

    table.weatherKind = '';
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();

    expect(engine.weathers.at(-1)).toBeNull();
  });

  it('lays the areas of the table where they are, but for water, and follows one as it is dragged', async () => {
    const scene = service();
    const table = new GameTable();
    table.gridSize = 50;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const marsh = TableAmbience.create('marsh', 'swamp', 4, 3);
    marsh.location = { name: 'table', x: 100, y: 150 };
    marsh.ambienceDensity = 0.8;
    for (const area of [marsh, TableAmbience.create('pond', 'water', 2, 2)]) table.appendChild(area);

    try {
      scene.attach(document.createElement('canvas'));
      await scene.whenIdle();
      await new Promise((resolve) => setTimeout(resolve, 0));
      TestBed.tick();
      const engine = engines[0];
      const laid = { identifier: marsh.identifier, kind: 'swamp', colour: null, density: 0.8, width: 200, height: 150 };
      expect(engine.areasLaid.at(-1)!.areas).toEqual([expect.objectContaining({ ...laid, left: 100, top: 150 })]);

      TestBed.inject(TransientPlacementService).place(marsh.identifier, { surface: 'table', x: 175, y: 160, z: 0 });
      TestBed.tick();
      expect(engine.areasLaid.at(-1)!.areas).toEqual([expect.objectContaining({ ...laid, left: 175, top: 160 })]);
    } finally {
      TestBed.inject(TransientPlacementService).release(marsh.identifier);
      table.destroy();
    }
  });

  it('draws at the quality the seat chose, and again at another once it chooses that', async () => {
    const scene = service();
    scene.attach(document.createElement('canvas'));
    await scene.whenIdle();
    TestBed.tick();
    await scene.whenIdle();
    const engine = engines[0];
    expect(engine.qualities.at(-1)).toEqual(TABLE_3D_QUALITY.standard);

    TestBed.inject(Table3dQualityService).set('high');
    TestBed.tick();
    await scene.whenIdle();

    expect(engine.qualities.at(-1)).toEqual(TABLE_3D_QUALITY.high);
    expect(engine.drawn).toBe(2);
  });
});

/** A binary glTF file of a JSON chunk alone, its scene made as a wall joined to the walls beside it. */
function joinedGlb(): ArrayBuffer {
  return binaryGltf({ scenes: [{ nodes: [], extras: { fit: 'joined' } }], scene: 0 });
}
