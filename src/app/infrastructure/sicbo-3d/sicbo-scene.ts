import type { MinigameLook } from '@axe/domain/minigame/minigame-look';
import type { SicboDice, SicboSpot } from '@axe/domain/sicbo/sicbo-rules';
import { MINIGAME_LIGHTING, type MinigameLighting } from '@axe/infrastructure/minigame-3d/minigame-lighting';
import {
  chipsFor,
  dieTurnFor,
  lerp,
  type MinigamePose,
  type MinigameView,
  turnOf,
} from '@axe/infrastructure/minigame-3d/minigame-motion';
import {
  callPicture,
  puffPicture,
  ringPicture,
  rushPicture,
  splashPicture,
  stampPicture,
  tagPicture,
  type TagTone,
} from '@axe/infrastructure/minigame-3d/minigame-pictures';
import {
  drawingWithoutGpu,
  frameGeometry,
  lampOf,
  litMaterial,
  place,
  seeThroughCopy,
  spriteOf,
  textureOf,
  tintLit,
} from '@axe/infrastructure/minigame-3d/minigame-scene-kit';
import { BOARD, boxOnCloth, spotAt } from '@axe/infrastructure/sicbo-3d/sicbo-layout';
import { layoutPicture, SICBO_LAYOUT_LOOKS, wonPicture } from '@axe/infrastructure/sicbo-3d/sicbo-layout-picture';
import {
  boardView,
  cameraJolt,
  CHIP_SCALE,
  coverInReveal,
  coverInShake,
  coverStill,
  DEALER_PILE,
  DICE_IN_DISH,
  DIE_SIZE,
  dieInShake,
  dieLightAt,
  DISH_AT,
  dishInShake,
  glowAt,
  impactAt,
  OVERLAY_VIEW,
  PANEL_VIEW,
  pillarAt,
  REVEAL_CUES,
  REVEAL_MS,
  settleAt,
  SHAKE_CUES,
  SHAKE_MS,
  SLIDE_MS,
  splashAt,
  stackHop,
  stackSpot,
  stakeSliding,
  STAMP_POINT,
  stampAt,
  TRIPLE_AT,
  tripleAt,
  viewInReveal,
  viewInShake,
} from '@axe/infrastructure/sicbo-3d/sicbo-motion';
import type {
  SicboCueKind,
  SicboScene,
  SicboSceneDraft,
  SicboSceneOptions,
  SicboScenePoint,
  SicboSceneStake,
  SicboSceneState,
} from '@axe/infrastructure/sicbo-3d/sicbo-scene-port';
import { type BakedLight, bakeLight } from '@axe/infrastructure/three-kit/baked-light';
import { createCanvasRenderer } from '@axe/infrastructure/three-kit/canvas-renderer';
import { disposeObject, letGoOfRenderer } from '@axe/infrastructure/three-kit/dispose';
import { cappedPixelRatio } from '@axe/infrastructure/three-kit/pixel-ratio';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { emissive, mrt, output, pass, vec4 } from 'three/tsl';
import {
  AdditiveBlending,
  Box3,
  BufferGeometry,
  type CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  NormalBlending,
  type Object3D,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  RenderPipeline,
  RingGeometry,
  Scene,
  SpotLight,
  type Sprite,
  Vector2,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';

/** Where each look's models are served from, alongside the app: the chō-han table's and sic bo's own parts. */
function tableUrlOf(look: MinigameLook): string {
  return `assets/models/chohan/${look}.glb`;
}

function partsUrlOf(look: MinigameLook): string {
  return `assets/models/sicbo/${look}.glb`;
}

/** How many samples each pixel is drawn with through the finishing. */
const SAMPLES = 4;
/** The moments told where nothing moves: the slam for a new round; the stamp, the light and the settling for a throw. */
const STILL_SHAKE_CUES: readonly SicboCueKind[] = ['slam'];
const STILL_REVEAL_CUES: readonly SicboCueKind[] = ['stamp', 'glow', 'settle'];
/** How many puffs of dust the dish throws up as it comes down. */
const DUST = 10;
/** The ghosts the cover leaves as it is shaken, how far behind it each trails and how faint. */
const GHOSTS = [
  { behind: 45, opacity: 0.32 },
  { behind: 95, opacity: 0.16 },
] as const;
/** The spots a light stands on as they are won, and how wide it is. */
const PILLAR_WIDTH: Readonly<Partial<Record<string, number>>> = { big: 0.22, small: 0.22, anyTriple: 0.16 };
const PILLAR_HEIGHT = 0.9;
/** The gold a triple is told in. */
const TRIPLE_GOLD = '#ffd23a';

/** The parts of a look's models: what stands still about the cloth, and what moves on it. */
interface Kit {
  readonly look: MinigameLook;
  /** The room, the table, the rim of the layout and what stands on and by the table, with the look's lamps. */
  readonly set: Group;
  /** The room alone, left out where the table floats over the play table. */
  readonly room: Object3D | null;
  readonly dish: Object3D;
  readonly cover: Object3D;
  readonly die: Object3D;
  readonly chip: Object3D;
  readonly chipHeight: number;
  /** The height the dice lie at in the dish. */
  readonly floor: number;
  /**
   * What is see-through in the models, as they were made, for the lighter way to change and change back,
   * and whether it is the cover's, which the lighter way draws solid rather than leaving out.
   */
  readonly seeThrough: readonly { readonly mesh: Mesh; readonly opacity: number; readonly kept: boolean }[];
}

/** A bet's stack on a spot as drawn: its chips, the extra ones a win stacks on, and its tag. */
interface Stack {
  stake: SicboSceneStake;
  readonly index: number;
  readonly group: Group;
  readonly chips: readonly Object3D[];
  readonly extra: readonly Object3D[];
  readonly tag: Sprite;
}

/** This seat's chips laid on a spot but not yet bet, as drawn see-through: the stack and its tag. */
interface DraftStack {
  readonly draft: SicboSceneDraft;
  readonly index: number;
  readonly group: Group;
  readonly tag: Sprite;
}

/** The cloth's top, where a point of the canvas is looked for on the layout. */
const CLOTH_TOP = new Plane(new Vector3(0, 1, 0), 0);
/** How wide the frame lit about a spot under the pointer stands, in the table's units. */
const LIT_EDGE = 0.022;
/** How see-through the chips laid out but not yet bet are drawn. */
const DRAFT_OPACITY = 0.5;

/** What is being played: the shake of a new round or the reveal of its throw, from when. */
interface Playing {
  readonly kind: 'shake' | 'reveal';
  readonly start: number;
  readonly from: MinigameView;
}

/** A light standing on a won spot. */
interface Pillar {
  readonly mesh: Mesh;
  readonly width: number;
}

/**
 * The sic bo table drawn in 3D on a canvas: the look's room and table from the chō-han model, the dish,
 * the cover and the layout's rim from sic bo's, the layout itself drawn in the reader's words, lit and
 * fogged as the look is. It plays what happens as it is shown each new state, the cover put over the
 * dice and the dish shaken and slammed for a new round, a bet slid onto its spot, the cover lifted off
 * the throw, the dice lit one by one, the stamp dropped, the won spots lit and the bets settled, and
 * draws only while something moves.
 */
class SicboScene3d implements SicboScene {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(PANEL_VIEW.fov, 1.71, 0.1, 60);
  private readonly hemi = new HemisphereLight();
  private readonly key = new SpotLight(0xffffff, 30, 0, 0.8, 0.6, 2);
  private readonly world = new Group();
  private readonly shaker = new Group();
  private readonly dishHolder = new Group();
  private readonly coverHolder = new Group();
  private readonly dice: Group[] = [new Group(), new Group(), new Group()];
  private readonly dieLights: Sprite[] = [];
  private readonly stacksGroup = new Group();
  private readonly ghosts: Group[] = [];
  private readonly ghostMaterials: Material[] = [];
  private readonly layout: Mesh;
  private readonly layoutMaterial = new MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  private readonly won: Mesh;
  private readonly wonMaterial = new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  private readonly pillarGeometry = new CylinderGeometry(1, 1.15, 1, 32, 1, true);
  private readonly pillarMaterial: MeshBasicMaterial;
  private pillars: Pillar[] = [];
  private readonly raycaster = new Raycaster();
  private readonly litFillMaterial = litMaterial();
  private readonly litEdgeMaterial = litMaterial();
  private readonly litFill: Mesh;
  private readonly litFrame: Mesh;
  private readonly litDish: Mesh;
  private litKey = '';
  private dishRadius = 0.5;
  private draftChip: Object3D | null = null;
  private readonly draftMaterials: Material[] = [];
  private readonly drafts = new Map<SicboSpot, DraftStack>();
  private readonly stamp = spriteOf(null);
  private readonly call = spriteOf(null);
  private readonly band = spriteOf(null);
  private readonly splash = spriteOf(null);
  private readonly rush = spriteOf(null, true);
  private readonly flash = spriteOf(null);
  private readonly ring: Mesh;
  private readonly goldRings: Mesh[] = [];
  private readonly dust: Sprite[] = [];
  private readonly textures = new Map<string, CanvasTexture>();
  private readonly owned: { dispose(): void }[] = [];
  private readonly loader = new GLTFLoader();
  private readonly baked: BakedLight;
  private kit: Kit | null = null;
  private loading: MinigameLook | null = null;
  private state: SicboSceneState | null = null;
  private stacks = new Map<string, Stack>();
  private playing: Playing | null = null;
  private readonly slides = new Map<string, number>();
  private view: MinigameView;
  private pipeline: RenderPipeline | null = null;
  private pipelineKey = '';
  private layoutKey = '';
  private wonKey = '';
  private lite = false;
  private frame = 0;
  private disposed = false;
  private toldDrawn = false;
  private revealOnArrival: boolean;
  /** How far into what is playing its moments have been told. */
  private cuedTo = -1;

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly canvas: HTMLCanvasElement,
    private readonly options: SicboSceneOptions
  ) {
    this.view = options.overlay ? OVERLAY_VIEW : PANEL_VIEW;
    this.revealOnArrival = options.overlay;
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1;
    const pmrem = new PMREMGenerator(renderer);
    this.baked = bakeLight(pmrem, new RoomEnvironment(), 0.04);
    pmrem.dispose();
    this.scene.environment = this.baked.texture;
    this.key.target.position.set(0, 0, 0.1);
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.bias = -0.0004;
    this.scene.add(this.hemi, this.key, this.key.target, this.world, this.camera);

    const width = BOARD.x1 - BOARD.x0;
    const depth = BOARD.z1 - BOARD.z0;
    const middle = { x: (BOARD.x0 + BOARD.x1) / 2, z: (BOARD.z0 + BOARD.z1) / 2 };
    this.layout = new Mesh(new PlaneGeometry(width, depth), this.layoutMaterial);
    this.layout.rotation.x = -Math.PI / 2;
    this.layout.position.set(middle.x, 0.004, middle.z);
    this.layout.receiveShadow = true;
    this.won = new Mesh(this.layout.geometry, this.wonMaterial);
    this.won.rotation.x = -Math.PI / 2;
    this.won.position.set(middle.x, 0.006, middle.z);
    this.won.renderOrder = 2;
    this.won.visible = false;
    this.owned.push(this.layout.geometry, this.layoutMaterial, this.wonMaterial, this.pillarGeometry);

    this.pillarMaterial = new MeshBasicMaterial({
      map: this.texture('pillar', () => pillarPicture()),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
      side: DoubleSide,
    });
    this.owned.push(this.pillarMaterial);

    this.shaker.position.set(DISH_AT.x, 0, DISH_AT.z);
    this.shaker.add(this.dishHolder);
    this.dishHolder.add(this.coverHolder, ...this.dice);
    for (let i = 0; i < 3; i++) {
      const light = spriteOf(null, true);
      light.renderOrder = 9;
      this.dieLights.push(light);
      this.dishHolder.add(light);
    }
    const flat = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.litFill = new Mesh(flat, this.litFillMaterial);
    this.litFrame = new Mesh(new BufferGeometry(), this.litEdgeMaterial);
    this.litDish = new Mesh(new RingGeometry(1.02, 1.14, 64).rotateX(-Math.PI / 2), this.litEdgeMaterial);
    for (const lit of [this.litFill, this.litFrame, this.litDish]) {
      lit.renderOrder = 3;
      lit.visible = false;
    }
    this.owned.push(flat, this.litDish.geometry, this.litFillMaterial, this.litEdgeMaterial);
    this.world.add(this.layout, this.won, this.shaker, this.stacksGroup, this.litFill, this.litFrame, this.litDish);
    for (const sprite of [this.stamp, this.call, this.band, this.splash]) this.world.add(sprite);
    this.stamp.renderOrder = 13;
    this.call.renderOrder = 13;
    this.band.renderOrder = 13;
    this.splash.renderOrder = 12;
    this.rush.material.map = this.texture('rush', () => rushPicture('#ffffff'));
    this.rush.position.set(0, 0, -1);
    this.rush.renderOrder = 14;
    this.flash.material.map = this.texture('flash', () => puffPicture(TRIPLE_GOLD));
    this.flash.position.set(0, 0, -1.01);
    this.flash.renderOrder = 15;
    this.camera.add(this.rush, this.flash);
    const ringMaterial = new MeshBasicMaterial({
      map: this.texture('ring', () => ringPicture('rgba(255,244,220,0.9)')),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    });
    const ringGeometry = new PlaneGeometry(1, 1);
    this.ring = new Mesh(ringGeometry, ringMaterial);
    this.owned.push(ringMaterial, ringGeometry);
    const goldMaterial = new MeshBasicMaterial({
      map: this.texture('gold-ring', () => ringPicture(TRIPLE_GOLD)),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    });
    this.owned.push(goldMaterial);
    for (let i = 0; i < 2; i++) this.goldRings.push(new Mesh(ringGeometry, goldMaterial.clone()));
    for (const ring of [this.ring, ...this.goldRings]) {
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.world.add(ring);
      if (ring !== this.ring) this.owned.push(ring.material as Material);
    }
    const puff = this.texture('puff', () => puffPicture('rgba(214,200,176,0.8)'));
    for (let i = 0; i < DUST; i++) {
      const sprite = spriteOf(puff);
      sprite.renderOrder = 9;
      sprite.material.depthTest = true;
      this.dust.push(sprite);
      this.world.add(sprite);
    }
    this.resize();
  }

  show(state: SicboSceneState): void {
    if (this.disposed) return;
    const before = this.state;
    this.state = state;
    if (this.kit?.look !== state.look && this.loading !== state.look) void this.loadLook(state.look);
    const now = performance.now();
    if (!state.moving) {
      this.playing = null;
      this.slides.clear();
    }
    if (before && this.kit) {
      const opened = state.phase === 'open' && (before.phase !== 'open' || before.round !== state.round);
      if (opened) this.begin('shake', now, state);
      else if (state.phase === 'shown' && before.phase === 'open' && before.round === state.round) {
        this.begin('reveal', now, state);
      }
      const shaking = this.playing?.kind === 'shake' && now - this.playing.start < SHAKE_MS;
      if (state.phase === 'open' && !opened && !shaking) {
        for (const stake of state.stakes) {
          const was = before.stakes.find((one) => one.key === stake.key);
          if (was && was.amount === stake.amount) continue;
          if (state.moving) this.slides.set(stake.key, now);
          this.tell('slide', `${state.round}|${stake.key}|${stake.amount}`);
        }
      }
    }
    this.lighten(state.lite || drawingWithoutGpu());
    this.layLayout(state);
    this.layStacks(state);
    this.layDrafts(state);
    this.layLit(state);
    this.layStamp(state);
    this.requestDraw();
  }

  pointAt(x: number, y: number): SicboScenePoint | null {
    const kit = this.kit;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (!kit || this.disposed || width < 1 || height < 1) return null;
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), this.camera);
    if (this.raycaster.intersectObjects([kit.dish, kit.cover], true).length > 0) return { kind: 'dish' };
    const onCloth = this.raycaster.ray.intersectPlane(CLOTH_TOP, new Vector3());
    const spot = onCloth ? spotAt(onCloth.x, onCloth.z) : null;
    return spot ? { kind: 'spot', spot } : null;
  }

  resize(): void {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setPixelRatio(cappedPixelRatio());
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const tall = 2 * Math.tan((this.camera.fov * Math.PI) / 360);
    this.rush.scale.set(tall * this.camera.aspect, tall, 1);
    this.flash.scale.set(tall * this.camera.aspect * 1.6, tall * 1.6, 1);
    this.requestDraw();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.pipeline?.dispose();
    this.pipeline = null;
    this.dropKit();
    this.dropPillars();
    this.litFrame.geometry.dispose();
    for (const texture of this.textures.values()) texture.dispose();
    this.textures.clear();
    const sprites = [
      this.stamp,
      this.call,
      this.band,
      this.splash,
      this.rush,
      this.flash,
      ...this.dust,
      ...this.dieLights,
    ];
    for (const sprite of sprites) sprite.material.dispose();
    for (const thing of this.owned) thing.dispose();
    this.baked.dispose();
    void letGoOfRenderer(this.renderer);
  }

  /** Fetches a look's models and stands their parts in the scene, in place of the look before. */
  private async loadLook(look: MinigameLook): Promise<void> {
    this.loading = look;
    let kit: Kit | null = null;
    try {
      const [table, parts] = await Promise.all(
        [tableUrlOf(look), partsUrlOf(look)].map(async (url) => (await fetch(url)).arrayBuffer())
      );
      if (this.disposed || this.loading !== look) return;
      const [tableModel, partsModel] = await Promise.all([
        this.loader.parseAsync(table, ''),
        this.loader.parseAsync(parts, ''),
      ]);
      if (this.disposed || this.loading !== look) {
        disposeObject(tableModel.scene);
        disposeObject(partsModel.scene);
        return;
      }
      kit = kitOf(look, tableModel.scene, partsModel.scene);
    } catch {
      if (this.loading === look) this.loading = null;
      return;
    }
    this.loading = null;
    this.dropKit();
    this.kit = kit;
    this.world.add(kit.set);
    this.dishHolder.add(kit.dish);
    this.coverHolder.add(kit.cover);
    this.dice.forEach((holder) => holder.add(kit.die.clone()));
    const dishSize = new Box3().setFromObject(kit.dish).getSize(new Vector3());
    this.dishRadius = Math.max(dishSize.x, dishSize.z) / 2;
    this.draftChip = seeThroughCopy(kit.chip, DRAFT_OPACITY, this.draftMaterials);
    this.litKey = '';
    for (const { behind, opacity } of GHOSTS) {
      const ghost = this.ghostOf(kit, behind, opacity);
      this.ghosts.push(ghost);
      this.world.add(ghost);
    }
    if (kit.room) kit.room.visible = !this.options.overlay;
    this.light(MINIGAME_LIGHTING[look]);
    this.stacks.forEach((stack) => this.dropStack(stack));
    this.stacks.clear();
    const lights = this.texture(`die-light|${look}`, () => puffPicture(SICBO_LAYOUT_LOOKS[look].glow));
    for (const light of this.dieLights) {
      light.material.map = lights;
      light.material.needsUpdate = true;
    }
    this.layoutKey = '';
    this.wonKey = '';
    const state = this.state;
    if (state) {
      this.lighten(state.lite || drawingWithoutGpu(), true);
      this.layLayout(state);
      this.layStacks(state);
      this.layDrafts(state);
      this.layLit(state);
      this.layStamp(state);
      if (this.revealOnArrival && state.phase === 'shown') this.begin('reveal', performance.now(), state);
    }
    this.revealOnArrival = false;
    this.requestDraw();
  }

  /**
   * Plays the shake of a new round or the reveal of its throw from a moment, or, where nothing moves,
   * tells at once the moments a sound goes with: the slam, or the stamp, the light and the settling.
   */
  private begin(kind: Playing['kind'], now: number, state: SicboSceneState): void {
    if (state.moving) {
      this.playing = { kind, start: now, from: this.view };
      this.cuedTo = -1;
      return;
    }
    for (const cue of kind === 'shake' ? STILL_SHAKE_CUES : STILL_REVEAL_CUES) {
      this.tell(cue, state.round);
      if (cue === 'stamp' && state.stamp?.triple) this.tell('triple', state.round);
    }
  }

  /** Tells a moment of the round, with how the look puts its stamp down for the stamp's. */
  private tell(kind: SicboCueKind, key: string): void {
    const look = this.kit?.look ?? this.state?.look;
    const stamp = kind === 'stamp' && look ? MINIGAME_LIGHTING[look].stamp : undefined;
    this.options.cue?.(stamp ? { kind, key, stamp } : { kind, key });
  }

  /** A faint copy of the cover that trails it by a while as the dish is shaken, in the cover's own colours. */
  private ghostOf(kit: Kit, behind: number, opacity: number): Group {
    const ghost = new Group();
    const copy = kit.cover.clone();
    copy.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      const material = (mesh.material as Material).clone();
      material.transparent = true;
      material.opacity = opacity;
      material.depthWrite = false;
      this.ghostMaterials.push(material);
      mesh.material = material;
      mesh.castShadow = false;
    });
    copy.position.y = kit.floor;
    ghost.add(copy);
    ghost.userData['behind'] = behind;
    ghost.visible = false;
    return ghost;
  }

  /** Takes the look's parts out of the scene and lets go of them. */
  private dropKit(): void {
    const kit = this.kit;
    if (!kit) return;
    this.kit = null;
    this.world.remove(kit.set);
    this.dishHolder.remove(kit.dish);
    this.coverHolder.remove(kit.cover);
    for (const holder of this.dice) holder.clear();
    for (const ghost of this.ghosts) this.world.remove(ghost);
    this.ghosts.length = 0;
    for (const material of this.ghostMaterials) material.dispose();
    this.ghostMaterials.length = 0;
    for (const stack of this.stacks.values()) this.dropStack(stack);
    this.stacks.clear();
    for (const draft of this.drafts.values()) this.dropDraft(draft);
    this.drafts.clear();
    this.draftChip = null;
    for (const material of this.draftMaterials) material.dispose();
    this.draftMaterials.length = 0;
    disposeObject(kit.set);
    disposeObject(kit.dish);
    disposeObject(kit.cover);
    disposeObject(kit.die);
    disposeObject(kit.chip);
  }

  /** Lights and fogs the scene as the look is, and readies the glow it spills. */
  private light(lighting: MinigameLighting): void {
    const overlay = this.options.overlay;
    this.scene.background = overlay ? null : new Color(lighting.background);
    this.scene.fog = overlay ? null : new Fog(lighting.background, lighting.fog[0], lighting.fog[1]);
    this.hemi.color.set(lighting.sky);
    this.hemi.groundColor.set(lighting.ground);
    this.hemi.intensity = lighting.ambient;
    this.key.color.set(lighting.key);
    this.key.intensity = lighting.keyStrength;
    this.key.position.set(...lighting.keyAt);
    this.scene.environmentIntensity = lighting.reflections;
    this.pipelineKey = '';
  }

  /** Draws the lighter way or the full way: shadows, the glow spilled, what is see-through. */
  private lighten(lite: boolean, again = false): void {
    if (lite === this.lite && !again) return;
    this.lite = lite;
    this.renderer.shadowMap.enabled = !lite;
    this.key.castShadow = !lite;
    for (const { mesh, opacity, kept } of this.kit?.seeThrough ?? []) {
      const material = mesh.material as Material;
      mesh.visible = !lite || kept || opacity >= 0.5;
      material.transparent = !lite;
      material.opacity = lite ? 1 : opacity;
      material.needsUpdate = true;
    }
    this.pipelineKey = '';
  }

  /** The finishing the scene is drawn through: what glows spilling its light, unless drawn the lighter way. */
  private finishing(): RenderPipeline | null {
    const lighting = this.kit ? MINIGAME_LIGHTING[this.kit.look] : null;
    const key = this.lite || !lighting ? '' : `${lighting.glow}|${lighting.glowRadius}`;
    if (key === this.pipelineKey) return this.pipeline;
    this.pipelineKey = key;
    this.pipeline?.dispose();
    this.pipeline = null;
    if (!key || !lighting) return null;
    const scenePass = pass(this.scene, this.camera, { samples: SAMPLES });
    scenePass.setMRT(mrt({ output, glow: emissive }));
    const colour = scenePass.getTextureNode('output');
    const glow = bloom(scenePass.getTextureNode('glow'), lighting.glow, lighting.glowRadius, 0);
    const pipeline = new RenderPipeline(this.renderer);
    pipeline.outputNode = vec4(colour.rgb.add(glow.rgb), colour.a);
    this.pipeline = pipeline;
    return pipeline;
  }

  /** A canvas texture kept by a name, drawn the first time it is asked for. */
  private texture(name: string, draw: () => HTMLCanvasElement | null): CanvasTexture | null {
    const kept = this.textures.get(name);
    if (kept) return kept;
    const texture = textureOf(draw());
    if (texture) this.textures.set(name, texture);
    return texture;
  }

  /** Lets go of a canvas texture kept by a name. */
  private forget(name: string): void {
    this.textures.get(name)?.dispose();
    this.textures.delete(name);
  }

  /** Draws the layout in the look and the reader's words, and readies the light over the spots won. */
  private layLayout(state: SicboSceneState): void {
    const kit = this.kit;
    if (!kit) return;
    const words = state.words;
    const layoutKey = `layout|${kit.look}|${Object.values(words).join('|')}`;
    if (layoutKey !== this.layoutKey) {
      if (this.layoutKey) this.forget(this.layoutKey);
      this.layoutKey = layoutKey;
      const map = this.texture(layoutKey, () => layoutPicture(kit.look, words));
      if (map) map.anisotropy = 8;
      const look = SICBO_LAYOUT_LOOKS[kit.look];
      this.layoutMaterial.map = map;
      this.layoutMaterial.roughness = look.neon ? 0.55 : 0.92;
      this.layoutMaterial.emissive.set(look.shine ? 0xffffff : 0x000000);
      this.layoutMaterial.emissiveMap = look.shine ? map : null;
      this.layoutMaterial.emissiveIntensity = look.shine;
      this.layoutMaterial.needsUpdate = true;
    }
    const spots = state.phase === 'shown' ? state.wonSpots : [];
    const wonKey = spots.length ? `won|${kit.look}|${spots.join(',')}` : '';
    if (wonKey === this.wonKey) return;
    if (this.wonKey) this.forget(this.wonKey);
    this.wonKey = wonKey;
    const look = SICBO_LAYOUT_LOOKS[kit.look];
    this.wonMaterial.map = wonKey ? this.texture(wonKey, () => wonPicture(kit.look, spots)) : null;
    this.wonMaterial.blending = look.ink ? NormalBlending : AdditiveBlending;
    this.wonMaterial.needsUpdate = true;
    this.layPillars(spots, look.ink ?? look.glow);
  }

  /** Stands a light on each won spot that is given one: big, small, any triple and the total. */
  private layPillars(spots: readonly SicboSpot[], colour: string): void {
    this.dropPillars();
    this.pillarMaterial.color.set(colour);
    for (const spot of spots) {
      const width = PILLAR_WIDTH[spot] ?? (spot.startsWith('total-') ? 0.12 : 0);
      if (!width) continue;
      const mesh = new Mesh(this.pillarGeometry, this.pillarMaterial);
      const { x, z } = spotMiddle(spot);
      mesh.position.set(x, 0, z);
      mesh.renderOrder = 8;
      mesh.visible = false;
      this.world.add(mesh);
      this.pillars.push({ mesh, width });
    }
  }

  private dropPillars(): void {
    for (const { mesh } of this.pillars) this.world.remove(mesh);
    this.pillars = [];
  }

  /** Stands a stack for each bet on a spot, as many chips as it is large, with its tag, and takes away what is no longer bet. */
  private layStacks(state: SicboSceneState): void {
    const kit = this.kit;
    if (!kit) return;
    const counts = new Map<SicboSpot, number>();
    const keep = new Set<string>();
    for (const stake of state.stakes) {
      const index = counts.get(stake.spot) ?? 0;
      counts.set(stake.spot, index + 1);
      keep.add(stake.key);
      const have = this.stacks.get(stake.key);
      if (have && have.stake.amount === stake.amount && have.index === index) {
        this.retag(have, stake);
        continue;
      }
      if (have) this.dropStack(have);
      this.stacks.set(stake.key, this.stackOf(kit, stake, index));
    }
    for (const [key, stack] of this.stacks) {
      if (!keep.has(key)) {
        this.dropStack(stack);
        this.stacks.delete(key);
        this.slides.delete(key);
      }
    }
  }

  private stackOf(kit: Kit, stake: SicboSceneStake, index: number): Stack {
    const group = new Group();
    group.scale.setScalar(CHIP_SCALE);
    const count = chipsFor(stake.amount);
    const chips: Object3D[] = [];
    const extra: Object3D[] = [];
    for (let i = 0; i < count * 2; i++) {
      const chip = kit.chip.clone();
      chip.position.set(Math.sin(i * 2.3 + index) * 0.012, i * kit.chipHeight, Math.cos(i * 1.7 + index) * 0.012);
      chip.rotation.y = Math.sin(i * 3.1 + index * 1.3) * 0.35;
      (i < count ? chips : extra).push(chip);
      group.add(chip);
    }
    const tag = spriteOf(null);
    tag.renderOrder = 11;
    this.world.add(tag);
    this.stacksGroup.add(group);
    const stack = { stake, index, group, chips, extra, tag };
    this.retag(stack, stake);
    return stack;
  }

  private retag(stack: Stack, stake: SicboSceneStake): void {
    const tone: TagTone =
      stake.outcome === 'won' ? 'won' : stake.outcome === 'lost' ? 'lost' : stake.outcome === 'void' ? 'void' : 'plain';
    const name = `tag|${stake.label}|${stake.change ?? ''}|${tone}|${stake.mine}`;
    stack.tag.material.map = this.texture(name, () => tagPicture(stake.label, stake.change, tone, stake.mine));
    stack.tag.material.needsUpdate = true;
    stack.stake = stake;
  }

  private dropStack(stack: Stack): void {
    this.stacksGroup.remove(stack.group);
    this.world.remove(stack.tag);
    stack.tag.material.dispose();
  }

  /**
   * Stands this seat's chips laid out but not yet bet see-through on their spots, beside the bets there,
   * each with a tag of how much, and takes away those no longer laid.
   */
  private layDrafts(state: SicboSceneState): void {
    const kit = this.kit;
    const chip = this.draftChip;
    if (!kit || !chip) return;
    const keep = new Set<SicboSpot>();
    for (const draft of state.drafts) {
      keep.add(draft.spot);
      const index = state.stakes.filter((stake) => stake.spot === draft.spot).length;
      const have = this.drafts.get(draft.spot);
      if (have && have.index === index && sameDraft(have.draft, draft)) {
        continue;
      }
      if (have) this.dropDraft(have);
      this.drafts.set(draft.spot, this.draftOf(kit, chip, draft, index));
    }
    for (const [spot, draft] of this.drafts) {
      if (keep.has(spot)) continue;
      this.dropDraft(draft);
      this.drafts.delete(spot);
    }
  }

  private draftOf(kit: Kit, chip: Object3D, draft: SicboSceneDraft, index: number): DraftStack {
    const at = stackSpot(draft.spot, index);
    const group = new Group();
    group.scale.setScalar(CHIP_SCALE);
    group.position.set(at.x, 0, at.z);
    const count = chipsFor(draft.amount);
    for (let i = 0; i < count; i++) {
      const one = chip.clone();
      one.position.set(0, i * kit.chipHeight, 0);
      one.rotation.y = Math.sin(i * 3.1) * 0.35;
      group.add(one);
    }
    const name = `draft|${draft.label}|${draft.change}`;
    const tag = spriteOf(this.texture(name, () => tagPicture(draft.label, draft.change, 'draft', true)));
    tag.renderOrder = 11;
    tag.visible = true;
    tag.position.set(at.x, count * kit.chipHeight * CHIP_SCALE + 0.17, at.z);
    tag.scale.set(0.62, 0.62 * (150 / 640), 1);
    this.stacksGroup.add(group);
    this.world.add(tag);
    return { draft, index, group, tag };
  }

  private dropDraft(draft: DraftStack): void {
    this.stacksGroup.remove(draft.group);
    this.world.remove(draft.tag);
    draft.tag.material.dispose();
  }

  /** Lights what the pointer is on that may be pressed: a frame about a spot, or a ring about the dish. */
  private layLit(state: SicboSceneState): void {
    const kit = this.kit;
    const lit = kit ? state.lit : null;
    const spot = lit?.kind === 'spot' ? lit.spot : null;
    const key = kit && lit ? `${kit.look}|${lit.kind}|${spot ?? ''}` : '';
    if (key === this.litKey) return;
    this.litKey = key;
    this.litFill.visible = !!spot;
    this.litFrame.visible = !!spot;
    this.litDish.visible = lit?.kind === 'dish';
    if (!kit || !lit) return;
    const look = SICBO_LAYOUT_LOOKS[kit.look];
    tintLit(this.litFillMaterial, look.glow, look.ink, look.ink ? 0.16 : 0.28);
    tintLit(this.litEdgeMaterial, look.glow, look.ink, 0.95);
    if (spot) {
      const box = boxOnCloth(spot);
      const width = box.x1 - box.x0;
      const depth = box.z1 - box.z0;
      this.litFill.position.set((box.x0 + box.x1) / 2, 0.008, (box.z0 + box.z1) / 2);
      this.litFill.scale.set(width, 1, depth);
      this.litFrame.geometry.dispose();
      this.litFrame.geometry = frameGeometry(width, depth, LIT_EDGE);
      this.litFrame.position.copy(this.litFill.position);
    } else {
      this.litDish.position.set(DISH_AT.x, 0.012, DISH_AT.z);
      this.litDish.scale.setScalar(this.dishRadius);
    }
  }

  /** Readies the stamp of big, small or the triple, the throw called out under it, the ink it throws and the triple's band. */
  private layStamp(state: SicboSceneState): void {
    const kit = this.kit;
    if (!kit || !state.stamp) return;
    const lighting = MINIGAME_LIGHTING[kit.look];
    const { glyph, call, triple } = state.stamp;
    const ink = triple ? TRIPLE_GOLD : lighting.ink;
    this.stamp.material.map = this.texture(`stamp|${glyph}|${kit.look}|${triple}`, () =>
      stampPicture(glyph, triple ? 'struck' : lighting.stamp, ink)
    );
    this.call.material.map = this.texture(`call|${call}|${kit.look}`, () =>
      callPicture(call, lighting.stamp, lighting.ink)
    );
    this.band.material.map = this.texture(`band|${state.houseTakes}`, () =>
      callPicture(state.houseTakes, 'struck', TRIPLE_GOLD)
    );
    this.splash.material.map = this.texture(`splash|${kit.look}|${triple}`, () =>
      splashPicture(triple ? TRIPLE_GOLD : lighting.splash, glyph.charCodeAt(0))
    );
    this.splash.material.blending = lighting.stamp === 'light' || triple ? AdditiveBlending : NormalBlending;
    for (const sprite of [this.stamp, this.call, this.band, this.splash]) sprite.material.needsUpdate = true;
  }

  private requestDraw(): void {
    if (this.frame || this.disposed || typeof requestAnimationFrame !== 'function') return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      this.draw(now);
    });
  }

  private draw(now: number): void {
    if (this.disposed) return;
    const moving = this.compose(now);
    const pipeline = this.finishing();
    if (pipeline) pipeline.render();
    else this.renderer.render(this.scene, this.camera);
    if (this.kit && !this.toldDrawn) {
      this.toldDrawn = true;
      this.options.drawn?.();
    }
    if (moving) this.requestDraw();
  }

  /** Stands everything where it is at a moment; whether anything is still moving. */
  private compose(now: number): boolean {
    const kit = this.kit;
    const state = this.state;
    if (!kit || !state) return false;
    let playing = this.playing;
    const t = playing ? now - playing.start : 0;
    if (playing) {
      for (const cue of playing.kind === 'shake' ? SHAKE_CUES : REVEAL_CUES) {
        if (this.cuedTo < cue.at && cue.at <= t) this.tell(cue.kind, state.round);
      }
      if (playing.kind === 'reveal' && state.stamp?.triple && this.cuedTo < TRIPLE_AT && TRIPLE_AT <= t) {
        this.tell('triple', state.round);
      }
      this.cuedTo = t;
    }
    if (playing && t >= (playing.kind === 'shake' ? SHAKE_MS : REVEAL_MS)) {
      this.playing = playing = null;
    }
    let moving = !!playing;
    const shake = playing?.kind === 'shake' ? t : null;
    const reveal = playing?.kind === 'reveal' ? t : null;

    const dish = shake !== null ? dishInShake(shake) : null;
    place(this.dishHolder, dish ?? NO_POSE);
    const cover =
      shake !== null
        ? coverInShake(shake, kit.floor)
        : reveal !== null
          ? coverInReveal(reveal, kit.floor)
          : coverStill(state.phase, kit.floor);
    place(this.coverHolder, cover);
    this.layGhosts(shake, kit);
    this.layDice(state, shake, reveal, kit);

    const rest = state.enlarged ? boardView(this.camera.aspect) : PANEL_VIEW;
    let view: MinigameView;
    if (this.options.overlay) view = OVERLAY_VIEW;
    else if (shake !== null && playing) view = viewInShake(shake, playing.from, rest);
    else if (reveal !== null) view = viewInReveal(reveal, rest);
    else view = rest;
    this.view = view;
    const jolt = shake !== null ? cameraJolt(shake) : { dx: 0, dy: 0 };
    this.camera.position.set(view.at[0] + jolt.dx, view.at[1] + jolt.dy, view.at[2]);
    this.camera.lookAt(view.look[0] + jolt.dx * 0.5, view.look[1] + jolt.dy * 0.5, view.look[2]);
    if (this.camera.fov !== view.fov) {
      this.camera.fov = view.fov;
      this.camera.updateProjectionMatrix();
    }

    this.layImpact(shake);
    this.layGlow(state, reveal);
    if (this.layStacksAt(now, state, shake, reveal, kit)) moving = true;
    this.layStampAt(state, reveal);
    this.layTriple(state, reveal);
    return moving;
  }

  private layGhosts(shake: number | null, kit: Kit): void {
    for (const ghost of this.ghosts) {
      const behind = ghost.userData['behind'] as number;
      const at = shake === null ? null : shake - behind;
      const shown = at !== null && !this.lite && at > 600 && at < 1100;
      ghost.visible = shown;
      if (shown && at !== null) {
        const pose = dishInShake(at);
        place(ghost, { ...pose, x: pose.x + DISH_AT.x, z: pose.z + DISH_AT.z });
        ghost.children[0]?.position.set(0, kit.floor, 0);
      }
    }
  }

  private layDice(state: SicboSceneState, shake: number | null, reveal: number | null, kit: Kit): void {
    const lying: SicboDice | null =
      state.phase === 'shown' ? state.dice : state.phase === 'idle' ? state.lastDice : null;
    this.dice.forEach((holder, index) => {
      const die = holder.children[0];
      const light = this.dieLights[index];
      if (!die) return;
      holder.scale.setScalar(DIE_SIZE);
      const [dx, dz, yaw] = DICE_IN_DISH[index];
      if (shake !== null) {
        const point = dieInShake(shake, index, kit.floor);
        holder.visible = point !== null;
        light.visible = false;
        if (point) {
          holder.position.set(point.x, point.y, point.z);
          holder.rotation.set(shake * 0.012 * (index - 1), shake * 0.008, shake * 0.01);
          die.rotation.set(0, 0, 0);
        }
        return;
      }
      const faces = reveal !== null ? state.dice : lying;
      holder.visible = !!faces;
      if (!faces) {
        light.visible = false;
        return;
      }
      const turn = dieTurnFor(faces[index], yaw + turnOf(state.round, index) * 0.4);
      holder.position.set(dx, kit.floor + DIE_SIZE / 2, dz);
      holder.rotation.set(0, turn.yaw, 0);
      die.rotation.set(turn.face[0], turn.face[1], turn.face[2]);
      const brightness = state.phase === 'shown' ? dieLightAt(reveal, index) : 0;
      light.visible = brightness > 0 && !this.lite;
      light.position.set(dx, kit.floor + DIE_SIZE * 0.9, dz);
      light.scale.setScalar(0.55 + 0.25 * brightness);
      light.material.opacity = brightness;
    });
  }

  private layImpact(shake: number | null): void {
    const u = shake === null ? null : impactAt(shake);
    this.ring.visible = u !== null;
    this.rush.visible = u !== null && u < 0.7;
    for (const puff of this.dust) puff.visible = u !== null && !this.lite;
    if (u === null) return;
    const ringMaterial = this.ring.material as MeshBasicMaterial;
    this.ring.position.set(DISH_AT.x, 0.012, DISH_AT.z);
    this.ring.scale.setScalar(1.4 + 3.2 * u);
    ringMaterial.opacity = (1 - u) ** 1.5;
    this.rush.material.opacity = 0.75 * (1 - u / 0.7);
    this.dust.forEach((puff, i) => {
      const a = (i / DUST) * Math.PI * 2 + 0.3;
      const reach = 0.72 + 1.0 * u;
      puff.position.set(
        DISH_AT.x + Math.cos(a) * reach,
        0.06 + 0.32 * u * (0.6 + (i % 3) * 0.2),
        DISH_AT.z + Math.sin(a) * reach * 0.7
      );
      puff.scale.setScalar(0.35 + 0.7 * u);
      puff.material.opacity = 0.7 * (1 - u);
    });
  }

  /** Lights the won spots and stands their lights, rising as the reveal reaches them. */
  private layGlow(state: SicboSceneState, reveal: number | null): void {
    const shown = state.phase === 'shown' && !!this.wonKey;
    const glow = !shown ? 0 : reveal === null ? 1 : glowAt(reveal);
    this.won.visible = glow > 0;
    this.wonMaterial.opacity = glow;
    const rise = !shown ? 0 : reveal === null ? 1 : pillarAt(reveal);
    for (const { mesh, width } of this.pillars) {
      mesh.visible = rise > 0 && !this.lite;
      mesh.scale.set(width, PILLAR_HEIGHT * Math.max(rise, 0.001), width);
      mesh.position.y = (PILLAR_HEIGHT * rise) / 2;
    }
    this.pillarMaterial.opacity = reveal === null ? 0.55 : 0.85;
  }

  /** Stands the stacks and their tags where they are at a moment; whether any is still moving. */
  private layStacksAt(
    now: number,
    state: SicboSceneState,
    shake: number | null,
    reveal: number | null,
    kit: Kit
  ): boolean {
    let moving = false;
    const hop = shake !== null ? stackHop(shake) : 0;
    const settled = reveal !== null ? settleAt(reveal) : state.phase === 'shown' ? 1 : 0;
    let lost = 0;
    for (const [key, stack] of this.stacks) {
      const spot = stackSpot(stack.stake.spot, stack.index);
      let x = spot.x;
      let y = hop;
      let z = spot.z;
      const slideStart = this.slides.get(key);
      if (slideStart !== undefined) {
        const t = now - slideStart;
        if (t >= SLIDE_MS) this.slides.delete(key);
        else {
          ({ x, y, z } = stakeSliding(t, spot));
          moving = true;
        }
      }
      const outcome = state.phase === 'shown' ? stack.stake.outcome : null;
      if (outcome === 'lost') {
        const slot = lost++;
        x = lerp(spot.x, DEALER_PILE.x + ((slot % 4) - 1.5) * 0.09, settled);
        z = lerp(spot.z, DEALER_PILE.z + Math.floor(slot / 4) * 0.08, settled);
      }
      stack.group.position.set(x, y, z);
      const extraShown = outcome === 'won' ? Math.round(settled * stack.extra.length) : 0;
      stack.extra.forEach((chip, i) => (chip.visible = i < extraShown));
      const height = (stack.chips.length + extraShown) * kit.chipHeight * CHIP_SCALE;
      const away = outcome === 'lost' && settled > 0.5;
      stack.tag.visible = !away;
      stack.tag.position.set(spot.x, height + 0.17, spot.z);
      stack.tag.scale.set(0.62, 0.62 * (150 / 640), 1);
    }
    return moving;
  }

  private layStampAt(state: SicboSceneState, reveal: number | null): void {
    const shown = state.phase === 'shown' && !!state.stamp;
    const drop = !shown ? null : reveal === null ? { scale: 1, opacity: 1 } : stampAt(reveal);
    const spread = !shown ? null : reveal === null ? 1 : splashAt(reveal);
    const { x, y, z } = STAMP_POINT;
    this.stamp.visible = !!drop;
    this.call.visible = !!drop;
    this.band.visible = !!drop && !!state.stamp?.triple;
    if (drop) {
      this.stamp.position.set(x, y, z);
      this.stamp.scale.setScalar(0.85 * drop.scale);
      this.stamp.material.opacity = drop.opacity;
      this.call.position.set(x, y - 0.5, z);
      this.call.scale.set(1.15, 1.15 * (140 / 640), 1);
      this.call.material.opacity = drop.opacity;
      this.band.position.set(x, y - 0.76, z);
      this.band.scale.set(1.3, 1.3 * (140 / 640), 1);
      this.band.material.opacity = drop.opacity;
    }
    this.splash.visible = spread !== null;
    if (spread !== null) {
      this.splash.position.set(x, y, z - 0.01);
      this.splash.scale.setScalar(0.65 + 0.85 * spread);
      this.splash.material.opacity = 0.9 - 0.2 * spread;
    }
  }

  /** Sends out a triple's golden rings from the dish and flashes the view gold. */
  private layTriple(state: SicboSceneState, reveal: number | null): void {
    const at = reveal !== null && state.stamp?.triple ? tripleAt(reveal) : null;
    this.goldRings.forEach((ring, i) => {
      ring.visible = at !== null;
      if (!at) return;
      const spread = Math.max(0, at.spread - i * 0.18);
      ring.position.set(DISH_AT.x, 0.014 + i * 0.002, DISH_AT.z);
      ring.scale.setScalar(1.2 + 4.2 * spread);
      (ring.material as MeshBasicMaterial).opacity = (1 - spread) ** 1.2;
    });
    this.flash.visible = !!at && at.flash > 0 && !this.lite;
    if (at) this.flash.material.opacity = at.flash;
  }
}

/** Where nothing is moved from where it stands. */
const NO_POSE: MinigamePose = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };

/** Whether two drafts stand the same stack under the same tag. */
function sameDraft(a: SicboSceneDraft, b: SicboSceneDraft): boolean {
  return a.amount === b.amount && a.label === b.label && a.change === b.change;
}

/** The middle of a spot on the cloth. */
function spotMiddle(spot: SicboSpot): { readonly x: number; readonly z: number } {
  return stackSpot(spot, 0);
}

/** A light fading to nothing upwards, for the light standing on a won spot. */
function pillarPicture(): HTMLCanvasElement | null {
  const canvas = globalThis.document?.createElement('canvas');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return null;
  canvas.width = 8;
  canvas.height = 128;
  const fade = g.createLinearGradient(0, 0, 0, 128);
  fade.addColorStop(0, 'rgba(255,255,255,0)');
  fade.addColorStop(1, 'rgba(255,255,255,0.8)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 8, 128);
  return canvas;
}

/**
 * Takes a look's models apart into the parts the scene moves and what stands still, its lamps lit: the
 * chō-han table's room, table, props, die and chip, and sic bo's dish, cover and the layout's rim.
 */
function kitOf(look: MinigameLook, table: Object3D, parts: Object3D): Kit {
  const set = new Group();
  let room: Object3D | null = null;
  let dish: Object3D | null = null;
  let cover: Object3D | null = null;
  let die: Object3D | null = null;
  let chip: Object3D | null = null;
  let chipHeight = 0.02;
  let floor = 0.05;
  const unused: Object3D[] = [];
  for (const child of [...table.children, ...parts.children]) {
    const lamp = lampOf(child);
    if (lamp) {
      set.add(lamp);
      continue;
    }
    child.removeFromParent();
    const part = child.userData['part'];
    if (part === 'dish' || part === 'cover' || part === 'die' || part === 'chip') {
      child.position.set(0, 0, 0);
      child.rotation.set(0, 0, 0);
    }
    if (part === 'dish') {
      dish = child;
      floor = Number(child.userData['floor']) || floor;
    } else if (part === 'cover') cover = child;
    else if (part === 'die') die = child;
    else if (part === 'chip') {
      chip = child;
      chipHeight = Number(child.userData['height']) || chipHeight;
    } else if (part === 'cup') unused.push(child);
    else {
      if (part === 'room') room = child;
      set.add(child);
    }
  }
  for (const thing of unused) disposeObject(thing);
  if (!dish || !cover || !die || !chip) throw new Error(`the ${look} models lack a part`);
  const seeThrough: { mesh: Mesh; opacity: number; kept: boolean }[] = [];
  for (const part of [set, dish, cover, die, chip]) {
    part.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = object.parent !== room;
      mesh.receiveShadow = true;
      const material = mesh.material as Material;
      if (material.transparent) seeThrough.push({ mesh, opacity: material.opacity, kept: part === cover });
    });
  }
  if (room) room.traverse((object) => ((object as Mesh).castShadow = false));
  return { look, set, room, dish, cover, die, chip, chipHeight, floor, seeThrough };
}

/**
 * Makes the sic bo table's scene on a canvas, or null where the browser cannot draw one. The scene is
 * handed back at once; its look's models are fetched as it is first shown.
 */
export async function createSicboScene(
  canvas: HTMLCanvasElement,
  options: SicboSceneOptions
): Promise<SicboScene | null> {
  try {
    const renderer = await createCanvasRenderer(canvas, { alpha: options.overlay });
    return new SicboScene3d(renderer, canvas, options);
  } catch {
    return null;
  }
}
